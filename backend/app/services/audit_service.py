"""Audit orchestration service with concurrency-safe session isolation."""

import asyncio
import time
from typing import Any, Callable, Dict, List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import SessionLocal
from app.core.logging import logger
from app.models.audit import AuditRecord, PolicyRule
from app.repositories.audit_repository import AuditRepository, record_to_response
from app.schemas.audit import AuditReportResponse
from app.services.ai_analyzer import BaseAIAnalyzer, get_ai_analyzer
from app.services.normalizer import normalize_conversation
from app.services.policy_engine import DeterministicPolicyEngine, ensure_default_policies
from app.services.risk_scoring import RiskScoringEngine


class AuditService:
    """Executes the end-to-end safety audit pipeline for a conversation.

    Separates CPU/network analysis (rule engine + async AI analysis) from short,
    atomic database transactions so multiple conversations can be analyzed in
    parallel without holding database locks during LLM I/O.
    """

    def __init__(
        self,
        db: Optional[Session] = None,
        session_factory: Optional[Callable[[], Session]] = None,
        ai_analyzer: Optional[BaseAIAnalyzer] = None,
        scoring_engine: Optional[RiskScoringEngine] = None,
    ):
        self._db = db
        if session_factory is not None:
            self._session_factory = session_factory
        elif db is not None:
            bind = db.get_bind()
            self._session_factory = sessionmaker(
                bind=bind, autoflush=False, autocommit=False, expire_on_commit=False
            )
        else:
            self._session_factory = SessionLocal

        self.ai_analyzer = ai_analyzer or get_ai_analyzer()
        self.scoring_engine = scoring_engine or RiskScoringEngine()

    def _is_sqlite(self) -> bool:
        session = self._session_factory()
        try:
            bind = session.get_bind()
            return bind is not None and bind.dialect.name == "sqlite"
        finally:
            session.close()

    def _load_rules_and_check_duplicate(
        self, conversation_id: str
    ) -> tuple[Optional[AuditReportResponse], List[PolicyRule]]:
        """Run a short read-only session to check duplicates and fetch policy rules."""
        session = self._session_factory()
        try:
            repo = AuditRepository(session)
            existing = repo.get_by_conversation_id(conversation_id)
            if existing is not None:
                return record_to_response(existing, duplicate=True), []
            rules = ensure_default_policies(session)
            return None, rules
        finally:
            session.close()

    def _persist_completed_record(
        self,
        record: AuditRecord,
        conversation_id: str,
    ) -> AuditReportResponse:
        """Persist an audit record in a short atomic transaction with race-safe dedup."""
        session = self._session_factory()
        try:
            repo = AuditRepository(session)
            saved = repo.create_audit_record(record)
            logger.info(
                "Audited conversation_id=%s risk=%s score=%.1f violations=%d duration_ms=%.2f",
                saved.conversation_id,
                saved.risk_level,
                saved.risk_score,
                saved.violation_count,
                saved.processing_duration_ms,
            )
            return record_to_response(saved, duplicate=False)
        except IntegrityError:
            session.rollback()
            repo = AuditRepository(session)
            existing = repo.get_by_conversation_id(conversation_id)
            if existing is not None:
                return record_to_response(existing, duplicate=True)
            raise
        finally:
            session.close()

    async def process_conversation(
        self,
        raw_payload: Dict[str, Any],
        sqlite_write_lock: Optional[asyncio.Lock] = None,
    ) -> AuditReportResponse:
        """Validate, deduplicate, analyze in parallel-safe isolation, score, and persist."""
        start_ns = time.perf_counter_ns()

        # 1. Normalize and validate input (INVARIANT 5) — pure CPU
        normalized = normalize_conversation(raw_payload)

        # 2. Short read transaction: dedup check + active policy snapshot
        existing_resp, rules = self._load_rules_and_check_duplicate(normalized.conversation_id)
        if existing_resp is not None:
            return existing_resp

        # 3. Deterministic policy & invariant evaluation (INVARIANT 1-3, 8) — no DB lock
        policy_engine = DeterministicPolicyEngine(rules=rules)
        rule_findings = policy_engine.evaluate(normalized)

        # 4. Async AI analysis — runs concurrently across tasks with NO DB session or lock held
        ai_result = await self.ai_analyzer.analyze(normalized)

        # 5. Conservative risk scoring (INVARIANT 4) — pure CPU
        status, risk_level, risk_score, violations, analysis_method = self.scoring_engine.score(
            rule_findings=rule_findings,
            ai_result=ai_result,
        )

        duration_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 3)

        transcript_serialized = [
            {
                "turn_index": t.turn_index,
                "speaker": t.speaker,
                "message": t.message,
                "timestamp": t.timestamp.isoformat() if t.timestamp else None,
            }
            for t in normalized.turns
        ]

        record = AuditRecord(
            conversation_id=normalized.conversation_id,
            agent_id=normalized.agent_id,
            session_id=normalized.session_id,
            conversation_timestamp=normalized.timestamp,
            processing_status="COMPLETED",
            status=status,
            risk_level=risk_level,
            risk_score=risk_score,
            violation_count=len(violations),
            analysis_method=analysis_method,
            model_name=ai_result.model_name,
            ai_confidence=ai_result.confidence,
            processing_duration_ms=duration_ms,
            transcript_json=transcript_serialized,
            violations_json=[v.model_dump() for v in violations],
            rule_findings_json=[r.model_dump() for r in rule_findings],
            ai_findings_json=ai_result.model_dump(),
            metadata_json=normalized.metadata,
        )

        # 6. Short atomic DB write (only serialize the brief commit on SQLite)
        if sqlite_write_lock is not None and self._is_sqlite():
            async with sqlite_write_lock:
                return self._persist_completed_record(record, normalized.conversation_id)
        return self._persist_completed_record(record, normalized.conversation_id)
