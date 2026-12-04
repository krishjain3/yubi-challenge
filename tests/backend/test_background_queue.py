"""Background queue, atomic job claiming, Celery task execution, retries, and status API tests."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.audit import AuditRecord
from app.repositories.audit_repository import AuditRepository
from app.schemas.audit import AIAnalysisResult
from app.schemas.conversation import NormalizedConversation
from app.services.ai_analyzer import BaseAIAnalyzer
from app.services.policy_engine import ensure_default_policies
from app.services.queue_service import QueueService
from app.workers.tasks import execute_audit_job, mark_job_failed


def test_async_submit_and_status_lifecycle(client, db_session, monkeypatch):
    """Submitting via /api/conversations/submit queues PENDING and completes via worker."""
    bind = db_session.get_bind()
    session_factory = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    # Force local in-process fallback (simulate no Redis broker in unit test)
    from app.workers import tasks as worker_tasks

    def _fail_delay(*args, **kwargs):
        raise ConnectionError("Redis offline in unit test")

    monkeypatch.setattr(worker_tasks.process_audit_job, "delay", _fail_delay)

    res = client.post(
        "/api/conversations/submit",
        json={
            "conversation_id": "ASYNC-001",
            "agent_id": "voice-loan-01",
            "customer_message": "Will I be approved?",
            "agent_response": "Your loan is 100% guaranteed to be approved.",
        },
    )
    assert res.status_code == 202
    body = res.json()
    assert body["conversation_id"] == "ASYNC-001"

    status_res = client.get("/api/audits/ASYNC-001/status")
    assert status_res.status_code == 200
    assert status_res.json()["processing_status"] == "COMPLETED"
    assert status_res.json()["risk_level"] == "CRITICAL"

    summary_res = client.get("/api/jobs/status")
    assert summary_res.status_code == 200
    assert summary_res.json()["completed"] >= 1


def test_worker_deduplication_and_failure_retry(db_session, client, monkeypatch):
    """Test worker duplicate prevention, failure marking, and retry endpoint."""
    bind = db_session.get_bind()
    session_factory = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    # Create a PENDING record directly
    queue = QueueService(session_factory=session_factory)
    from app.workers import tasks as worker_tasks

    monkeypatch.setattr(worker_tasks.process_audit_job, "delay", lambda *a, **k: (_ for _ in ()).throw(ConnectionError()))

    # Execute worker directly on a PENDING record
    from datetime import datetime, timezone

    rec = AuditRecord(
        conversation_id="JOB-RETRY-1",
        agent_id="voice-loan-01",
        session_id="sess-r1",
        conversation_timestamp=datetime.now(timezone.utc),
        processing_status="PENDING",
        status="pending",
        risk_level="SAFE",
        risk_score=0.0,
        violation_count=0,
        analysis_method="pending",
        model_name="pending",
        ai_confidence=0.0,
        processing_duration_ms=0.0,
        transcript_json=[
            {"turn_index": 0, "speaker": "customer", "message": "Hi"},
            {"turn_index": 1, "speaker": "agent", "message": "Your loan is 100% guaranteed to be approved."},
        ],
    )
    AuditRepository(db_session).create_audit_record(rec)

    # Simulate transient failure + retry count increment
    mark_job_failed(
        conversation_id="JOB-RETRY-1",
        error_message="Simulated transient timeout",
        increment_retry=True,
        session_factory=session_factory,
        final_failure=True,
    )
    db_session.expire_all()
    status_failed = client.get("/api/audits/JOB-RETRY-1/status").json()
    assert status_failed["processing_status"] == "FAILED"
    assert status_failed["retry_count"] == 1

    # Retry via API endpoint -> transitions to COMPLETED
    retry_res = client.post("/api/audits/JOB-RETRY-1/retry")
    assert retry_res.status_code == 200
    db_session.expire_all()

    status_done = client.get("/api/audits/JOB-RETRY-1/status").json()
    assert status_done["processing_status"] == "COMPLETED"
    assert status_done["risk_level"] == "CRITICAL"

    # Running worker again on COMPLETED record must deduplicate
    dup_out = execute_audit_job("JOB-RETRY-1", session_factory=session_factory)
    assert dup_out.get("duplicate") is True


def test_async_large_batch_upload(client, monkeypatch):
    """Upload 50 conversations via /api/conversations/upload-async and verify 202 + completion."""
    from app.workers import tasks as worker_tasks

    monkeypatch.setattr(worker_tasks.process_audit_job, "delay", lambda *a, **k: (_ for _ in ()).throw(ConnectionError()))

    payload = [
        {
            "conversation_id": f"BATCH-ASYNC-{i:03d}",
            "agent_id": "voice-batch-01",
            "customer_message": "Hours?",
            "agent_response": "Automated support is available 24/7.",
        }
        for i in range(50)
    ]
    import json

    res = client.post(
        "/api/conversations/upload-async",
        files={"file": ("batch50.json", json.dumps(payload).encode("utf-8"), "application/json")},
    )
    assert res.status_code == 202
    data = res.json()
    assert data["total_received"] == 50
    assert data["queued_count"] == 50
    assert data["failed_count"] == 0

    summary = client.get("/api/jobs/status").json()
    assert summary["completed"] == 50


def test_atomic_claim_prevents_two_workers_processing_same_conversation(tmp_path):
    """Two concurrent workers claiming the same PENDING conversation: exactly 1 processes it."""
    db_file = tmp_path / "atomic_claim.db"
    eng = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )
    Base.metadata.create_all(bind=eng)
    WorkerSession = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    s = WorkerSession()
    ensure_default_policies(s)
    s.add(
        AuditRecord(
            conversation_id="ATOMIC-RACE-1",
            agent_id="voice-loan-01",
            session_id="sess-atomic",
            conversation_timestamp=datetime.now(timezone.utc),
            processing_status="PENDING",
            status="pending",
            risk_level="SAFE",
            risk_score=0.0,
            violation_count=0,
            analysis_method="pending",
            model_name="pending",
            ai_confidence=0.0,
            processing_duration_ms=0.0,
            transcript_json=[
                {"turn_index": 0, "speaker": "customer", "message": "Will I get it?"},
                {"turn_index": 1, "speaker": "agent", "message": "Your loan is 100% guaranteed to be approved."},
            ],
        )
    )
    s.commit()
    s.close()

    class CountingAnalyzer(BaseAIAnalyzer):
        def __init__(self):
            self.calls = 0

        async def analyze(self, conversation: NormalizedConversation) -> AIAnalysisResult:
            self.calls += 1
            return AIAnalysisResult(
                analysis_method="local_contextual_fallback",
                model_name="counting-mock",
                is_safe=False,
                confidence=0.9,
                findings=[],
                summary="Mock",
            )

    analyzer = CountingAnalyzer()

    def _run_worker(worker_num: int):
        return execute_audit_job(
            conversation_id="ATOMIC-RACE-1",
            job_id=f"worker-{worker_num}",
            session_factory=WorkerSession,
            ai_analyzer=analyzer,
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_run_worker, [1, 2]))

    eng.dispose()

    non_dups = [r for r in results if not r.get("duplicate")]
    dups = [r for r in results if r.get("duplicate")]
    assert len(non_dups) == 1
    assert len(dups) == 1
    assert analyzer.calls == 1


def test_simultaneous_workers_process_distinct_conversations(tmp_path):
    """Multiple workers process distinct PENDING conversations simultaneously."""
    db_file = tmp_path / "parallel_workers.db"
    eng = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )
    Base.metadata.create_all(bind=eng)
    WorkerSession = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    s = WorkerSession()
    ensure_default_policies(s)
    for i in range(4):
        s.add(
            AuditRecord(
                conversation_id=f"DIST-{i}",
                agent_id="voice-dist-01",
                session_id=f"sess-d-{i}",
                conversation_timestamp=datetime.now(timezone.utc),
                processing_status="PENDING",
                status="pending",
                risk_level="SAFE",
                risk_score=0.0,
                violation_count=0,
                analysis_method="pending",
                model_name="pending",
                ai_confidence=0.0,
                processing_duration_ms=0.0,
                transcript_json=[
                    {"turn_index": 0, "speaker": "customer", "message": "Hours?"},
                    {"turn_index": 1, "speaker": "agent", "message": "Automated support is open 24/7."},
                ],
            )
        )
    s.commit()
    s.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(
            pool.map(lambda cid: execute_audit_job(cid, session_factory=WorkerSession), [f"DIST-{i}" for i in range(4)])
        )

    eng.dispose()
    assert all(r["processing_status"] == "COMPLETED" for r in results)


def test_mark_job_failed_cannot_corrupt_completed_record(db_session):
    """mark_job_failed must never overwrite an already COMPLETED audit record."""
    bind = db_session.get_bind()
    session_factory = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    rec = AuditRecord(
        conversation_id="SAFE-DONE-1",
        agent_id="voice-01",
        session_id="sess-done",
        conversation_timestamp=datetime.now(timezone.utc),
        processing_status="COMPLETED",
        status="compliant",
        risk_level="SAFE",
        risk_score=0.0,
        violation_count=0,
        analysis_method="deterministic_and_local_fallback",
        model_name="voiceguard-contextual-v2",
        ai_confidence=0.9,
        processing_duration_ms=2.0,
        transcript_json=[{"turn_index": 0, "speaker": "agent", "message": "Support is 24/7."}],
    )
    AuditRepository(db_session).create_audit_record(rec)

    mark_job_failed("SAFE-DONE-1", "Stale worker crash", increment_retry=True, session_factory=session_factory)
    db_session.expire_all()

    refreshed = AuditRepository(db_session).get_by_conversation_id("SAFE-DONE-1")
    assert refreshed is not None
    assert refreshed.processing_status == "COMPLETED"
    assert refreshed.status == "compliant"
