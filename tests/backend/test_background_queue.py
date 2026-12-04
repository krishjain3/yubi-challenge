"""Background queue, Celery task execution, retries, and status API tests."""

from sqlalchemy.orm import sessionmaker

from app.models.audit import AuditRecord
from app.repositories.audit_repository import AuditRepository
from app.services.queue_service import QueueService
from app.workers.tasks import TransientAuditError, execute_audit_job, mark_job_failed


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
