"""Celery background tasks with atomic lease claiming and crash recovery."""

import asyncio
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional

from celery.exceptions import SoftTimeLimitExceeded
from sqlalchemy import and_, or_, select, update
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
    """Raised on temporary worker/dependency failures eligible for automatic retry."""


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def execute_audit_job(
    conversation_id: str,
    job_id: Optional[str] = None,
    session_factory: Callable[[], Session] = SessionLocal,
    ai_analyzer: Optional[BaseAIAnalyzer] = None,
    lease_seconds: Optional[int] = None,
) -> Dict[str, Any]:
    """Execute an audit job using atomic DB-level lease claiming and expired-lease recovery.

    - Claims PENDING jobs atomically via conditional SQL UPDATE.
    - Recovers PROCESSING jobs ONLY if `lease_expires_at < now` (crashed worker).
    - Protects active workers holding a valid lease (`lease_expires_at >= now`).
    - Guards final completion with `claimed_by == claim_token` so stale workers
      cannot overwrite a recovered job's results.
    """
    start_ns = time.perf_counter_ns()
    settings = get_settings()
    effective_lease = lease_seconds if lease_seconds is not None else settings.JOB_LEASE_SECONDS
    claim_token = job_id or f"worker-{uuid.uuid4().hex[:12]}"
    now = _utc_now()
    lease_until = now + timedelta(seconds=effective_lease)

    # 1. Atomic conditional lease claim / expired-lease recovery
    session = session_factory()
    try:
        claim_stmt = (
            update(AuditRecord)
            .where(
                AuditRecord.conversation_id == conversation_id,
                or_(
                    AuditRecord.processing_status == "PENDING",
                    and_(
                        AuditRecord.processing_status == "PROCESSING",
                        AuditRecord.lease_expires_at.is_not(None),
                        AuditRecord.lease_expires_at < now,
                    ),
                ),
            )
            .values(
                processing_status="PROCESSING",
                claimed_at=now,
                lease_expires_at=lease_until,
                claimed_by=claim_token,
                job_id=claim_token,
                error_message=None,
            )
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
                "Worker job skipped: conversation_id=%s already in state=%s (active_lease=%s)",
                conversation_id,
                record.processing_status,
                record.lease_expires_at,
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

    # 3. Atomic completion guarded by `claimed_by == claim_token`
    session = session_factory()
    try:
        complete_stmt = (
            update(AuditRecord)
            .where(
                AuditRecord.conversation_id == conversation_id,
                AuditRecord.processing_status == "PROCESSING",
                AuditRecord.claimed_by == claim_token,
            )
            .values(
                processing_status="COMPLETED",
                lease_expires_at=None,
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
            logger.warning(
                "Stale worker completion ignored for conversation_id=%s claim=%s",
                conversation_id,
                claim_token,
            )
            return {
                "conversation_id": conversation_id,
                "processing_status": "STALE_LEASE",
                "duplicate": True,
            }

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
    claim_token: Optional[str] = None,
) -> None:
    """Persist automatic retry count and FAILED/PENDING status without corrupting COMPLETED records."""
    session = session_factory()
    try:
        new_proc_status = "FAILED" if final_failure else "PENDING"
        values: Dict[str, Any] = {
            "processing_status": new_proc_status,
            "lease_expires_at": None,
            "error_message": error_message[:500],
        }
        if final_failure:
            values["status"] = "failed"
        if increment_retry:
            values["retry_count"] = AuditRecord.retry_count + 1

        conditions = [
            AuditRecord.conversation_id == conversation_id,
            AuditRecord.processing_status != "COMPLETED",
        ]
        if claim_token is not None:
            conditions.append(
                or_(AuditRecord.claimed_by == claim_token, AuditRecord.claimed_by.is_(None))
            )

        stmt = update(AuditRecord).where(*conditions).values(**values)
        session.execute(stmt)
        session.commit()
    except Exception:
        session.rollback()
    finally:
        session.close()


def find_and_reset_expired_leases(
    session_factory: Callable[[], Session] = SessionLocal,
    limit: int = 100,
) -> List[str]:
    """Reset PROCESSING jobs whose lease has expired back to PENDING for re-queueing."""
    now = _utc_now()
    session = session_factory()
    recovered_ids: List[str] = []
    try:
        expired_ids = list(
            session.execute(
                select(AuditRecord.conversation_id)
                .where(
                    AuditRecord.processing_status == "PROCESSING",
                    AuditRecord.lease_expires_at.is_not(None),
                    AuditRecord.lease_expires_at < now,
                )
                .limit(limit)
            )
            .scalars()
            .all()
        )
        for cid in expired_ids:
            res = session.execute(
                update(AuditRecord)
                .where(
                    AuditRecord.conversation_id == cid,
                    AuditRecord.processing_status == "PROCESSING",
                    AuditRecord.lease_expires_at.is_not(None),
                    AuditRecord.lease_expires_at < now,
                )
                .values(
                    processing_status="PENDING",
                    lease_expires_at=None,
                    claimed_by=None,
                    error_message="Recovered from expired worker lease",
                )
            )
            if res.rowcount == 1:
                recovered_ids.append(cid)
        session.commit()
        return recovered_ids
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


@celery_app.task(
    bind=True,
    name="voiceguard.process_audit_job",
    max_retries=get_settings().CELERY_MAX_RETRIES,
    acks_late=True,
)
def process_audit_job(self, conversation_id: str) -> Dict[str, Any]:
    """Celery task wrapper with automatic exponential-backoff retries and lease safety."""
    job_id = str(self.request.id) if self.request and self.request.id else None
    try:
        return execute_audit_job(conversation_id=conversation_id, job_id=job_id)
    except (TransientAuditError, OperationalError, SoftTimeLimitExceeded) as exc:
        retries = self.request.retries if self.request else 0
        max_retries = self.max_retries or 3
        if retries < max_retries:
            mark_job_failed(
                conversation_id=conversation_id,
                error_message=f"Automatic retry {retries + 1}/{max_retries} after {type(exc).__name__}: {exc}",
                increment_retry=True,
                final_failure=False,
                claim_token=job_id,
            )
            countdown = min(30, 2 ** (retries + 1))
            raise self.retry(exc=exc, countdown=countdown)
        mark_job_failed(
            conversation_id=conversation_id,
            error_message=f"Max automatic retries exceeded ({type(exc).__name__}): {exc}",
            increment_retry=False,
            final_failure=True,
            claim_token=job_id,
        )
        return {"conversation_id": conversation_id, "processing_status": "FAILED"}
    except Exception as exc:
        logger.error("Permanent worker error conversation_id=%s err=%s", conversation_id, type(exc).__name__)
        mark_job_failed(
            conversation_id=conversation_id,
            error_message=f"{type(exc).__name__}: {exc}",
            final_failure=True,
            claim_token=job_id,
        )
        return {"conversation_id": conversation_id, "processing_status": "FAILED"}
