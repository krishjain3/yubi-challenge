"""Queue submission service bridging FastAPI endpoints and Celery/Redis workers."""

import uuid
from typing import Any, Callable, Dict, List, Optional

from fastapi import BackgroundTasks
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.logging import logger
from app.models.audit import AuditRecord
from app.repositories.audit_repository import AuditRepository
from app.schemas.audit import AsyncBatchResponse, JobSubmitResponse
from app.services.normalizer import ConversationValidationError, normalize_conversation
from app.workers.tasks import execute_audit_job, process_audit_job


class QueueService:
    """Validates, persists PENDING audit records, and enqueues Celery jobs."""

    def __init__(
        self,
        db: Optional[Session] = None,
        session_factory: Optional[Callable[[], Session]] = None,
    ):
        if session_factory is not None:
            self.session_factory = session_factory
        elif db is not None:
            bind = db.get_bind()
            self.session_factory = sessionmaker(
                bind=bind, autoflush=False, autocommit=False, expire_on_commit=False
            )
        else:
            self.session_factory = SessionLocal
        self.settings = get_settings()

    def _dispatch_job(
        self,
        conversation_id: str,
        background_tasks: Optional[BackgroundTasks] = None,
    ) -> str:
        """Dispatch job to Celery/Redis, falling back to FastAPI BackgroundTasks if Redis is offline."""
        try:
            async_res = process_audit_job.delay(conversation_id)
            return str(async_res.id)
        except Exception as exc:
            logger.warning(
                "Celery/Redis broker unavailable (%s); falling back to in-process background worker.",
                type(exc).__name__,
            )
            fallback_id = f"local-{uuid.uuid4().hex[:12]}"
            if background_tasks is not None:
                background_tasks.add_task(
                    execute_audit_job,
                    conversation_id,
                    fallback_id,
                    self.session_factory,
                )
            else:
                execute_audit_job(
                    conversation_id=conversation_id,
                    job_id=fallback_id,
                    session_factory=self.session_factory,
                )
            return fallback_id

    def submit_single(
        self,
        raw_payload: Dict[str, Any],
        background_tasks: Optional[BackgroundTasks] = None,
    ) -> JobSubmitResponse:
        normalized = normalize_conversation(raw_payload)
        transcript_serialized = [
            {
                "turn_index": t.turn_index,
                "speaker": t.speaker,
                "message": t.message,
                "timestamp": t.timestamp.isoformat() if t.timestamp else None,
            }
            for t in normalized.turns
        ]

        session = self.session_factory()
        try:
            repo = AuditRepository(session)
            existing = repo.get_by_conversation_id(normalized.conversation_id)
            if existing is not None:
                return JobSubmitResponse(
                    conversation_id=existing.conversation_id,
                    job_id=existing.job_id,
                    processing_status=existing.processing_status,  # type: ignore[arg-type]
                    duplicate=True,
                )

            pending_record = AuditRecord(
                conversation_id=normalized.conversation_id,
                agent_id=normalized.agent_id,
                session_id=normalized.session_id,
                conversation_timestamp=normalized.timestamp,
                processing_status="PENDING",
                status="pending",
                risk_level="SAFE",
                risk_score=0.0,
                violation_count=0,
                analysis_method="pending",
                model_name="pending",
                ai_confidence=0.0,
                processing_duration_ms=0.0,
                transcript_json=transcript_serialized,
                violations_json=[],
                rule_findings_json=[],
                ai_findings_json={},
                metadata_json=normalized.metadata,
            )
            repo.create_audit_record(pending_record)
        except IntegrityError:
            session.rollback()
            repo = AuditRepository(session)
            existing = repo.get_by_conversation_id(normalized.conversation_id)
            if existing is not None:
                return JobSubmitResponse(
                    conversation_id=existing.conversation_id,
                    job_id=existing.job_id,
                    processing_status=existing.processing_status,  # type: ignore[arg-type]
                    duplicate=True,
                )
            raise
        finally:
            session.close()

        job_id = self._dispatch_job(normalized.conversation_id, background_tasks=background_tasks)

        # Store job_id on the PENDING record if not already updated by eager execution
        session = self.session_factory()
        try:
            repo = AuditRepository(session)
            rec = repo.get_by_conversation_id(normalized.conversation_id)
            if rec is not None and not rec.job_id:
                rec.job_id = job_id
                session.commit()
            current_status = rec.processing_status if rec is not None else "PENDING"
        finally:
            session.close()

        return JobSubmitResponse(
            conversation_id=normalized.conversation_id,
            job_id=job_id,
            processing_status=current_status,  # type: ignore[arg-type]
            duplicate=False,
        )

    def submit_batch(
        self,
        raw_records: List[Dict[str, Any]],
        background_tasks: Optional[BackgroundTasks] = None,
    ) -> AsyncBatchResponse:
        jobs: List[JobSubmitResponse] = []
        errors: List[Dict[str, Any]] = []
        queued_count = 0
        duplicate_count = 0

        for idx, rec in enumerate(raw_records):
            conv_id = rec.get("conversation_id") if isinstance(rec, dict) else None
            try:
                job = self.submit_single(rec, background_tasks=background_tasks)
                jobs.append(job)
                if job.duplicate:
                    duplicate_count += 1
                else:
                    queued_count += 1
            except ConversationValidationError as exc:
                errors.append({"index": idx, "conversation_id": conv_id, "error": str(exc)})
            except Exception as exc:
                errors.append({"index": idx, "conversation_id": conv_id, "error": type(exc).__name__})

        return AsyncBatchResponse(
            total_received=len(raw_records),
            queued_count=queued_count,
            duplicate_count=duplicate_count,
            failed_count=len(errors),
            jobs=jobs,
            errors=errors,
        )

    def retry_failed(
        self,
        conversation_id: str,
        background_tasks: Optional[BackgroundTasks] = None,
    ) -> Optional[JobSubmitResponse]:
        session = self.session_factory()
        try:
            repo = AuditRepository(session)
            rec = repo.get_by_conversation_id(conversation_id)
            if rec is None:
                return None
            if rec.processing_status == "COMPLETED":
                return JobSubmitResponse(
                    conversation_id=rec.conversation_id,
                    job_id=rec.job_id,
                    processing_status="COMPLETED",
                    duplicate=True,
                )
            rec.processing_status = "PENDING"
            rec.error_message = None
            session.commit()
        finally:
            session.close()

        job_id = self._dispatch_job(conversation_id, background_tasks=background_tasks)
        return JobSubmitResponse(
            conversation_id=conversation_id,
            job_id=job_id,
            processing_status="PENDING",
            duplicate=False,
        )
