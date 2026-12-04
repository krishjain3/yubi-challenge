"""Celery background tasks for asynchronous conversation auditing."""

import asyncio
import time
from typing import Any, Callable, Dict, Optional

from celery.exceptions import SoftTimeLimitExceeded
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.logging import logger
from app.models.audit import AuditRecord
from app.repositories.audit_repository import AuditRepository
from app.schemas.conversation import ConversationTurn, NormalizedConversation
from app.services.ai_analyzer import BaseAIAnalyzer, get_ai_analyzer
from app.services.policy_engine import DeterministicPolicyEngine, ensure_default_policies
from app.services.risk_scoring import RiskScoringEngine
from app.workers.celery_app import celery_app


class TransientAuditError(RuntimeError):
    """Raised on temporary worker/dependency failures eligible for retry."""


def execute_audit_job(
    conversation_id: str,
    job_id: Optional[str] = None,
    session_factory: Callable[[], Session] = SessionLocal,
    ai_analyzer: Optional[BaseAIAnalyzer] = None,
) -> Dict[str, Any]:
    """Core idempotent worker execution logic, testable independently of Celery broker."""
    start_ns = time.perf_counter_ns()

    # 1. Short transaction: claim job & prevent duplicate processing
    session = session_factory()
    try:
        repo = AuditRepository(session)
        record: Optional[AuditRecord] = repo.get_by_conversation_id(conversation_id)
        if record is None:
            logger.warning("Worker job skipped: conversation_id=%s not found", conversation_id)
            return {"conversation_id": conversation_id, "processing_status": "NOT_FOUND"}

        if record.processing_status == "COMPLETED":
            logger.info("Worker job deduplicated: conversation_id=%s already COMPLETED", conversation_id)
            return {"conversation_id": conversation_id, "processing_status": "COMPLETED", "duplicate": True}

        record.processing_status = "PROCESSING"
        if job_id:
            record.job_id = job_id
        record.error_message = None
        session.commit()

        rules = ensure_default_policies(session)
        turns = [
            ConversationTurn(
                turn_index=t["turn_index"],
                speaker=t["speaker"],
                message=t["message"],
            )
            for t in record.transcript_json
        ]
        normalized = NormalizedConversation(
            conversation_id=record.conversation_id,
            agent_id=record.agent_id,
            session_id=record.session_id,
            timestamp=record.conversation_timestamp,
            turns=turns,
            metadata=record.metadata_json or {},
        )
    finally:
        session.close()

    # 2. Run deterministic rules + async AI analysis outside any DB transaction
    policy_engine = DeterministicPolicyEngine(rules=rules)
    rule_findings = policy_engine.evaluate(normalized)

    analyzer = ai_analyzer or get_ai_analyzer()
    ai_result = asyncio.run(analyzer.analyze(normalized))

    scoring = RiskScoringEngine()
    status, risk_level, risk_score, violations, analysis_method = scoring.score(
        rule_findings=rule_findings,
        ai_result=ai_result,
    )
    duration_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 3)

    # 3. Short atomic transaction: persist COMPLETED result
    session = session_factory()
    try:
        repo = AuditRepository(session)
        record = repo.get_by_conversation_id(conversation_id)
        if record is None:
            return {"conversation_id": conversation_id, "processing_status": "NOT_FOUND"}

        record.processing_status = "COMPLETED"
        record.status = status
        record.risk_level = risk_level
        record.risk_score = risk_score
        record.violation_count = len(violations)
        record.analysis_method = analysis_method
        record.model_name = ai_result.model_name
        record.ai_confidence = ai_result.confidence
        record.processing_duration_ms = duration_ms
        record.violations_json = [v.model_dump() for v in violations]
        record.rule_findings_json = [r.model_dump() for r in rule_findings]
        record.ai_findings_json = ai_result.model_dump()
        record.error_message = None
        session.commit()

        logger.info(
            "Worker completed conversation_id=%s risk=%s score=%.1f duration_ms=%.2f",
            conversation_id,
            risk_level,
            risk_score,
            duration_ms,
        )
        return {
            "conversation_id": conversation_id,
            "processing_status": "COMPLETED",
            "risk_level": risk_level,
            "risk_score": risk_score,
        }
    finally:
        session.close()


def mark_job_failed(
    conversation_id: str,
    error_message: str,
    increment_retry: bool = False,
    session_factory: Callable[[], Session] = SessionLocal,
    final_failure: bool = True,
) -> None:
    """Persist retry count and FAILED status safely."""
    session = session_factory()
    try:
        repo = AuditRepository(session)
        record = repo.get_by_conversation_id(conversation_id)
        if record is not None:
            if increment_retry:
                record.retry_count = (record.retry_count or 0) + 1
            record.processing_status = "FAILED" if final_failure else "PENDING"
            if final_failure:
                record.status = "failed"
            record.error_message = error_message[:500]
            session.commit()
    except Exception:
        session.rollback()
    finally:
        session.close()


@celery_app.task(
    bind=True,
    name="voiceguard.process_audit_job",
    max_retries=get_settings().CELERY_MAX_RETRIES,
    acks_late=True,
)
def process_audit_job(self, conversation_id: str) -> Dict[str, Any]:
    """Celery task wrapper with automatic exponential-backoff retries and timeout handling."""
    job_id = str(self.request.id) if self.request and self.request.id else None
    try:
        return execute_audit_job(conversation_id=conversation_id, job_id=job_id)
    except (TransientAuditError, OperationalError, SoftTimeLimitExceeded) as exc:
        retries = self.request.retries if self.request else 0
        max_retries = self.max_retries or 3
        if retries < max_retries:
            mark_job_failed(
                conversation_id=conversation_id,
                error_message=f"Retrying after {type(exc).__name__}: {exc}",
                increment_retry=True,
                final_failure=False,
            )
            countdown = min(30, 2 ** (retries + 1))
            raise self.retry(exc=exc, countdown=countdown)
        mark_job_failed(
            conversation_id=conversation_id,
            error_message=f"Max retries exceeded ({type(exc).__name__}): {exc}",
            increment_retry=False,
            final_failure=True,
        )
        return {"conversation_id": conversation_id, "processing_status": "FAILED"}
    except Exception as exc:
        logger.error("Permanent worker error conversation_id=%s err=%s", conversation_id, type(exc).__name__)
        mark_job_failed(
            conversation_id=conversation_id,
            error_message=f"{type(exc).__name__}: {exc}",
            final_failure=True,
        )
        return {"conversation_id": conversation_id, "processing_status": "FAILED"}
