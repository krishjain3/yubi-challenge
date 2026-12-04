"""Celery background tasks for asynchronous conversation auditing with atomic job claiming."""

import asyncio
import time
from typing import Any, Callable, Dict, Optional

from celery.exceptions import SoftTimeLimitExceeded
from sqlalchemy import update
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
    """Core idempotent worker execution logic using atomic DB-level job claiming.

    Only a single worker across processes/threads can transition a record from
    PENDING/FAILED -> PROCESSING via a conditional SQL UPDATE.
    """
    start_ns = time.perf_counter_ns()

    # 1. Atomic conditional claim: prevents two workers from claiming the same conversation
    session = session_factory()
    try:
        claim_values: Dict[str, Any] = {
            "processing_status": "PROCESSING",
            "error_message": None,
        }
        if job_id:
            claim_values["job_id"] = job_id

        claim_stmt = (
            update(AuditRecord)
            .where(
                AuditRecord.conversation_id == conversation_id,
                AuditRecord.processing_status.in_(["PENDING", "FAILED"]),
            )
            .values(**claim_values)
        )
        claim_result = session.execute(claim_stmt)
        session.commit()

        repo = AuditRepository(session)
        record: Optional[AuditRecord] = repo.get_by_conversation_id(conversation_id)

        if claim_result.rowcount == 0:
            if record is None:
                logger.warning("Worker job skipped: conversation_id=%s not found", conversation_id)
                return {"conversation_id": conversation_id, "processing_status": "NOT_FOUND"}
            logger.info(
                "Worker job deduplicated: conversation_id=%s already in state=%s",
                conversation_id,
                record.processing_status,
            )
            return {
                "conversation_id": conversation_id,
                "processing_status": record.processing_status,
                "duplicate": True,
                "already_claimed": record.processing_status == "PROCESSING",
            }

        if record is None:
            return {"conversation_id": conversation_id, "processing_status": "NOT_FOUND"}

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

    # 3. Short atomic transaction: persist COMPLETED result only if still PROCESSING
    session = session_factory()
    try:
        complete_stmt = (
            update(AuditRecord)
            .where(
                AuditRecord.conversation_id == conversation_id,
                AuditRecord.processing_status == "PROCESSING",
            )
            .values(
                processing_status="COMPLETED",
                status=status,
                risk_level=risk_level,
                risk_score=risk_score,
                violation_count=len(violations),
                analysis_method=analysis_method,
                model_name=ai_result.model_name,
                ai_confidence=ai_result.confidence,
                processing_duration_ms=duration_ms,
                violations_json=[v.model_dump() for v in violations],
                rule_findings_json=[r.model_dump() for r in rule_findings],
                ai_findings_json=ai_result.model_dump(),
                error_message=None,
            )
        )
        upd = session.execute(complete_stmt)
        session.commit()

        if upd.rowcount == 0:
            return {"conversation_id": conversation_id, "processing_status": "COMPLETED", "duplicate": True}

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
    """Persist retry count and FAILED/PENDING status safely without corrupting COMPLETED records."""
    session = session_factory()
    try:
        new_proc_status = "FAILED" if final_failure else "PENDING"
        values: Dict[str, Any] = {
            "processing_status": new_proc_status,
            "error_message": error_message[:500],
        }
        if final_failure:
            values["status"] = "failed"
        if increment_retry:
            values["retry_count"] = AuditRecord.retry_count + 1

        stmt = (
            update(AuditRecord)
            .where(
                AuditRecord.conversation_id == conversation_id,
                AuditRecord.processing_status != "COMPLETED",
            )
            .values(**values)
        )
        session.execute(stmt)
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
