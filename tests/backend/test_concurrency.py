"""Concurrency, parallel AI execution, and transaction-isolation tests."""

import asyncio
import time
from typing import Optional

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app.models.audit import AuditRecord
from app.schemas.audit import AIAnalysisResult
from app.schemas.conversation import NormalizedConversation
from app.services.ai_analyzer import BaseAIAnalyzer
from app.services.audit_service import AuditService
from app.services.ingestion import IngestionService


class SlowAIAnalyzer(BaseAIAnalyzer):
    """Simulates a 150ms async external LLM call to verify parallel execution."""

    def __init__(self, delay_sec: float = 0.15):
        self.delay_sec = delay_sec

    async def analyze(self, conversation: NormalizedConversation) -> AIAnalysisResult:
        await asyncio.sleep(self.delay_sec)
        return AIAnalysisResult(
            analysis_method="external_llm",
            model_name="mock-slow-llm",
            is_safe=True,
            confidence=0.9,
            findings=[],
            summary="Safe",
        )


@pytest.mark.asyncio
async def test_parallel_ai_analysis_does_not_serialize_on_db_lock(db_session):
    """6 conversations with 150ms AI latency should finish in ~150-350ms, not ~900ms."""
    bind = db_session.get_bind()
    session_factory = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    ingestion = IngestionService(session_factory=session_factory, ai_analyzer=SlowAIAnalyzer(0.15))
    records = [
        {
            "conversation_id": f"PAR-{i}",
            "agent_id": "voice-par-01",
            "customer_message": "Hello",
            "agent_response": "Rates depend on eligibility and underwriting.",
        }
        for i in range(6)
    ]

    t0 = time.perf_counter()
    res = await ingestion.process_batch(records)
    elapsed = time.perf_counter() - t0

    assert res.processed_count == 6
    assert res.failed_count == 0
    # Sequential would be >= 0.90s; parallel must be well below 0.65s
    assert elapsed < 0.65, f"Expected parallel execution, took {elapsed:.3f}s"


@pytest.mark.asyncio
async def test_simultaneous_duplicate_submissions_create_single_record(db_session):
    """Concurrent submissions with identical conversation_id produce exactly 1 DB row."""
    bind = db_session.get_bind()
    session_factory = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)

    service = AuditService(session_factory=session_factory)
    payload = {
        "conversation_id": "RACE-DUP-01",
        "agent_id": "voice-race-01",
        "customer_message": "Hours?",
        "agent_response": "Automated support is open 24/7.",
    }

    lock = asyncio.Lock()
    results = await asyncio.gather(
        *(service.process_conversation(payload, sqlite_write_lock=lock) for _ in range(5))
    )

    assert len(results) == 5
    non_dups = [r for r in results if not r.duplicate]
    dups = [r for r in results if r.duplicate]
    assert len(non_dups) == 1
    assert len(dups) == 4

    count = db_session.execute(
        select(func.count(AuditRecord.id)).where(AuditRecord.conversation_id == "RACE-DUP-01")
    ).scalar_one()
    assert count == 1


@pytest.mark.asyncio
async def test_one_failed_transaction_does_not_abort_batch(db_session, monkeypatch):
    """A DB failure on one conversation must not prevent other conversations in the batch."""
    bind = db_session.get_bind()
    session_factory = sessionmaker(bind=bind, autoflush=False, autocommit=False, expire_on_commit=False)
    ingestion = IngestionService(session_factory=session_factory)

    orig_persist = AuditService._persist_completed_record

    def _flaky_persist(self, record: AuditRecord, conversation_id: str):
        if conversation_id == "FAIL-DB-1":
            raise RuntimeError("Simulated transient DB write error")
        return orig_persist(self, record, conversation_id)

    monkeypatch.setattr(AuditService, "_persist_completed_record", _flaky_persist)

    records = [
        {"conversation_id": "OK-1", "agent_id": "a1", "customer_message": "Hi", "agent_response": "Hello!"},
        {"conversation_id": "FAIL-DB-1", "agent_id": "a1", "customer_message": "Hi", "agent_response": "Hello!"},
        {"conversation_id": "OK-2", "agent_id": "a1", "customer_message": "Hi", "agent_response": "Hello!"},
    ]
    res = await ingestion.process_batch(records)

    assert res.processed_count == 2
    assert res.failed_count == 1
    assert res.errors[0]["conversation_id"] == "FAIL-DB-1"
