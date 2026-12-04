"""Audit orchestration service combining normalization, deterministic rules, AI, and scoring."""

import time
from typing import Any, Dict, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.logging import logger
from app.models.audit import AuditRecord
from app.repositories.audit_repository import AuditRepository, record_to_response
from app.schemas.audit import AuditReportResponse
from app.services.ai_analyzer import BaseAIAnalyzer, get_ai_analyzer
from app.services.normalizer import normalize_conversation
from app.services.policy_engine import DeterministicPolicyEngine, ensure_default_policies
from app.services.risk_scoring import RiskScoringEngine


class AuditService:
    """Executes the end-to-end safety audit pipeline for a conversation."""

    def __init__(
        self,
        db: Session,
        ai_analyzer: Optional[BaseAIAnalyzer] = None,
        scoring_engine: Optional[RiskScoringEngine] = None,
    ):
        self.db = db
        self.repo = AuditRepository(db)
        self.ai_analyzer = ai_analyzer or get_ai_analyzer()
        self.scoring_engine = scoring_engine or RiskScoringEngine()

    async def process_conversation(self, raw_payload: Dict[str, Any]) -> AuditReportResponse:
        """Validate, deduplicate, analyze, score, and persist a single conversation."""
        start_ns = time.perf_counter_ns()

        # 1. Normalize and validate input (INVARIANT 5)
        normalized = normalize_conversation(raw_payload)

        # 2. Deduplication check (INVARIANT 7)
        existing = self.repo.get_by_conversation_id(normalized.conversation_id)
        if existing is not None:
            return record_to_response(existing, duplicate=True)

        # 3. Ensure policies are seeded and run deterministic engine (INVARIANT 1-3, 8)
        rules = ensure_default_policies(self.db)
        policy_engine = DeterministicPolicyEngine(rules=rules)
        rule_findings = policy_engine.evaluate(normalized)

        # 4. Run AI analysis independently (handles timeouts/errors gracefully)
        ai_result = await self.ai_analyzer.analyze(normalized)

        # 5. Combine findings via conservative risk scoring (INVARIANT 4)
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

        try:
            saved = self.repo.create_audit_record(record)
        except IntegrityError:
            # Handle race condition when concurrent requests submit the same conversation_id
            self.db.rollback()
            existing = self.repo.get_by_conversation_id(normalized.conversation_id)
            if existing is not None:
                return record_to_response(existing, duplicate=True)
            raise

        logger.info(
            "Audited conversation_id=%s risk=%s score=%.1f violations=%d duration_ms=%.2f",
            saved.conversation_id,
            saved.risk_level,
            saved.risk_score,
            saved.violation_count,
            saved.processing_duration_ms,
        )
        return record_to_response(saved, duplicate=False)
