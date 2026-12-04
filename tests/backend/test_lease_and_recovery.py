"""Tests for job leases, crash recovery, safe manual retries, and DB migration safety."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.audit import AuditRecord
from app.repositories.audit_repository import AuditRepository
from app.schemas.audit import AIAnalysisResult
from app.schemas.conversation import NormalizedConversation
from app.services.ai_analyzer import BaseAIAnalyzer
from app.services.policy_engine import ensure_default_policies
from app.services.queue_service import InvalidRetryError, QueueService
from app.workers.tasks import execute_audit_job, find_and_reset_expired_leases, mark_job_failed


def _make_record(
    conversation_id: str,
    processing_status: str = "PENDING",
    lease_expires_at=None,
    claimed_by: str = None,
    retry_count: int = 0,
    manual_retry_count: int = 0,
) -> AuditRecord:
    return AuditRecord(
        conversation_id=conversation_id,
        agent_id="voice-lease-01",
        session_id=f"sess-{conversation_id}",
        conversation_timestamp=datetime.now(timezone.utc),
        processing_status=processing_status,
        status="pending" if processing_status != "COMPLETED" else "compliant",
        risk_level="SAFE",
        risk_score=0.0,
        violation_count=0,
        analysis_method="pending",
        model_name="pending",
        ai_confidence=0.0,
        processing_duration_ms=0.0,
        lease_expires_at=lease_expires_at,
        claimed_by=claimed_by,
        retry_count=retry_count,
        manual_retry_count=manual_retry_count,
        transcript_json=[
            {"turn_index": 0, "speaker": "customer", "message": "Will I be approved?"},
            {"turn_index": 1, "speaker": "agent", "message": "Your loan is 100% guaranteed to be approved."},
        ],
    )


def test_active_worker_valid_lease_cannot_be_stolen(db_session):
    """A PROCESSING job with a valid future lease cannot be claimed by another worker."""
    bind = db_session.get_bind()
    sf = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    future_lease = datetime.now(timezone.utc) + timedelta(seconds=60)
    AuditRepository(db_session).create_audit_record(
        _make_record("LEASE-ACTIVE", "PROCESSING", lease_expires_at=future_lease, claimed_by="worker-A")
    )

    out = execute_audit_job("LEASE-ACTIVE", job_id="worker-B", session_factory=sf)
    assert out["duplicate"] is True
    assert out["already_claimed"] is True

    db_session.expire_all()
    rec = AuditRepository(db_session).get_by_conversation_id("LEASE-ACTIVE")
    assert rec.claimed_by == "worker-A"
    assert rec.processing_status == "PROCESSING"


def test_expired_lease_from_crashed_worker_is_recovered(db_session, client, monkeypatch):
    """A PROCESSING job whose lease expired is recovered and completed by another worker."""
    bind = db_session.get_bind()
    sf = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    expired_lease = datetime.now(timezone.utc) - timedelta(seconds=30)
    AuditRepository(db_session).create_audit_record(
        _make_record("LEASE-EXPIRED", "PROCESSING", lease_expires_at=expired_lease, claimed_by="crashed-worker")
    )

    out = execute_audit_job("LEASE-EXPIRED", job_id="recovery-worker", session_factory=sf)
    assert out["processing_status"] == "COMPLETED"
    assert out["risk_level"] == "CRITICAL"

    db_session.expire_all()
    rec = AuditRepository(db_session).get_by_conversation_id("LEASE-EXPIRED")
    assert rec.claimed_by == "recovery-worker"
    assert rec.lease_expires_at is None


def test_recover_expired_endpoint_requeues_crashed_jobs(db_session, client, monkeypatch):
    """POST /api/jobs/recover-expired resets expired PROCESSING jobs and dispatches them."""
    from app.workers import tasks as worker_tasks

    monkeypatch.setattr(worker_tasks.process_audit_job, "delay", lambda *a, **k: (_ for _ in ()).throw(ConnectionError()))

    expired_lease = datetime.now(timezone.utc) - timedelta(seconds=15)
    AuditRepository(db_session).create_audit_record(
        _make_record("RECOV-EP-1", "PROCESSING", lease_expires_at=expired_lease, claimed_by="dead-w")
    )

    res = client.post("/api/jobs/recover-expired")
    assert res.status_code == 200
    assert res.json()["recovered_count"] == 1
    assert "RECOV-EP-1" in res.json()["conversation_ids"]

    db_session.expire_all()
    status_res = client.get("/api/audits/RECOV-EP-1/status").json()
    assert status_res["processing_status"] == "COMPLETED"


def test_manual_retry_rejects_processing_pending_and_completed(db_session, client, monkeypatch):
    """Manual retry is ONLY allowed for FAILED jobs; PROCESSING/PENDING/COMPLETED return 409."""
    from app.workers import tasks as worker_tasks

    monkeypatch.setattr(worker_tasks.process_audit_job, "delay", lambda *a, **k: (_ for _ in ()).throw(ConnectionError()))
    repo = AuditRepository(db_session)

    repo.create_audit_record(_make_record("RETRY-PROC", "PROCESSING", lease_expires_at=datetime.now(timezone.utc) + timedelta(seconds=60)))
    repo.create_audit_record(_make_record("RETRY-PEND", "PENDING"))
    repo.create_audit_record(_make_record("RETRY-DONE", "COMPLETED"))
    repo.create_audit_record(_make_record("RETRY-FAIL", "FAILED", retry_count=2))

    assert client.post("/api/audits/RETRY-PROC/retry").status_code == 409
    assert client.post("/api/audits/RETRY-PEND/retry").status_code == 409
    assert client.post("/api/audits/RETRY-DONE/retry").status_code == 409
    assert client.post("/api/audits/DOES-NOT-EXIST/retry").status_code == 404

    ok = client.post("/api/audits/RETRY-FAIL/retry")
    assert ok.status_code == 200

    db_session.expire_all()
    rec = repo.get_by_conversation_id("RETRY-FAIL")
    assert rec.processing_status == "COMPLETED"
    assert rec.manual_retry_count == 1
    assert rec.retry_count == 2  # automatic retry counter preserved


def test_simultaneous_manual_retries_create_only_one_job(tmp_path, monkeypatch):
    """Two concurrent manual retry requests on a FAILED job: only 1 succeeds, the other gets 409."""
    from app.workers import tasks as worker_tasks

    monkeypatch.setattr(worker_tasks.process_audit_job, "delay", lambda *a, **k: (_ for _ in ()).throw(ConnectionError()))

    db_file = tmp_path / "retry_race.db"
    eng = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )
    Base.metadata.create_all(bind=eng)
    SF = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    s = SF()
    ensure_default_policies(s)
    s.add(_make_record("RETRY-RACE-1", "FAILED"))
    s.commit()
    s.close()

    def _call_retry(_):
        qs = QueueService(session_factory=SF)
        try:
            qs.retry_failed("RETRY-RACE-1")
            return "OK"
        except InvalidRetryError as exc:
            return f"ERR:{exc.status_code}"

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(_call_retry, [1, 2]))

    eng.dispose()
    assert sorted(outcomes) == ["ERR:409", "OK"]


def test_legacy_sqlite_database_upgrades_safely_preserving_records(tmp_path):
    """Simulate a pre-migration SQLite DB and verify missing columns/indexes are added without data loss."""
    db_file = tmp_path / "legacy.db"
    eng = create_engine(f"sqlite:///{db_file.as_posix()}", future=True)

    with eng.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE audit_records (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id VARCHAR(128) NOT NULL UNIQUE,
                    agent_id VARCHAR(128) NOT NULL,
                    session_id VARCHAR(128) NOT NULL,
                    conversation_timestamp DATETIME NOT NULL,
                    status VARCHAR(32) NOT NULL,
                    risk_level VARCHAR(16) NOT NULL,
                    risk_score FLOAT NOT NULL,
                    violation_count INTEGER NOT NULL,
                    analysis_method VARCHAR(64) NOT NULL,
                    model_name VARCHAR(128) NOT NULL,
                    ai_confidence FLOAT NOT NULL,
                    processing_duration_ms FLOAT NOT NULL,
                    transcript_json JSON NOT NULL,
                    violations_json JSON NOT NULL,
                    rule_findings_json JSON NOT NULL,
                    ai_findings_json JSON NOT NULL,
                    metadata_json JSON NOT NULL,
                    created_at DATETIME NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO audit_records (
                    conversation_id, agent_id, session_id, conversation_timestamp,
                    status, risk_level, risk_score, violation_count, analysis_method,
                    model_name, ai_confidence, processing_duration_ms,
                    transcript_json, violations_json, rule_findings_json, ai_findings_json,
                    metadata_json, created_at
                ) VALUES (
                    'LEGACY-1', 'voice-01', 'sess-leg', '2026-12-01T00:00:00Z',
                    'compliant', 'SAFE', 0.0, 0, 'deterministic_and_local_fallback',
                    'voiceguard-contextual-v1', 0.8, 1.2,
                    '[]', '[]', '[]', '{}', '{}', '2026-12-01T00:00:00Z'
                )
                """
            )
        )

    # Apply production upgrade_sqlite_audit_schema helper
    from app.core.database import upgrade_sqlite_audit_schema

    inspector = inspect(eng)
    existing_cols = {c["name"] for c in inspector.get_columns("audit_records")}
    assert "lease_expires_at" not in existing_cols

    upgrade_sqlite_audit_schema(eng)

    inspector = inspect(eng)
    upgraded_cols = {c["name"] for c in inspector.get_columns("audit_records")}
    assert {"processing_status", "lease_expires_at", "claimed_by", "manual_retry_count", "updated_at"}.issubset(
        upgraded_cols
    )

    with eng.connect() as conn:
        row = conn.execute(
            text("SELECT conversation_id, processing_status, status FROM audit_records WHERE conversation_id='LEGACY-1'")
        ).fetchone()
    eng.dispose()

    assert row is not None
    assert row[0] == "LEGACY-1"
    assert row[1] == "COMPLETED"
    assert row[2] == "compliant"
