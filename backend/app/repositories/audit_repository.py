"""Repository layer for persisting and querying audit records, policies, and benchmarks."""

from typing import Dict, List, Optional, Tuple

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models.audit import AuditRecord, BenchmarkRun, PolicyRule
from app.schemas.audit import AIAnalysisResult, AuditReportResponse, RuleFinding, ViolationDetail


def _safe_ai_result(raw: Optional[dict]) -> AIAnalysisResult:
    if not raw or "analysis_method" not in raw:
        return AIAnalysisResult(
            analysis_method="pending",
            model_name="pending",
            is_safe=True,
            confidence=0.0,
            findings=[],
            summary="Analysis pending or not yet completed.",
        )
    return AIAnalysisResult.model_validate(raw)


def record_to_response(record: AuditRecord, duplicate: bool = False) -> AuditReportResponse:
    """Convert an ORM AuditRecord into an API AuditReportResponse."""
    return AuditReportResponse(
        conversation_id=record.conversation_id,
        agent_id=record.agent_id,
        session_id=record.session_id,
        timestamp=record.conversation_timestamp,
        processing_status=record.processing_status,  # type: ignore[arg-type]
        job_id=record.job_id,
        claimed_at=record.claimed_at,
        lease_expires_at=record.lease_expires_at,
        retry_count=record.retry_count,
        manual_retry_count=record.manual_retry_count,
        error_message=record.error_message,
        status=record.status,  # type: ignore[arg-type]
        risk_level=record.risk_level,  # type: ignore[arg-type]
        risk_score=record.risk_score,
        violation_count=record.violation_count,
        violations=[ViolationDetail.model_validate(v) for v in (record.violations_json or [])],
        rule_findings=[RuleFinding.model_validate(r) for r in (record.rule_findings_json or [])],
        ai_findings=_safe_ai_result(record.ai_findings_json),
        transcript=record.transcript_json,
        analysis_method=record.analysis_method,
        model_name=record.model_name,
        confidence=record.ai_confidence,
        processing_duration_ms=record.processing_duration_ms,
        metadata=record.metadata_json or {},
        duplicate=duplicate,
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


class AuditRepository:
    """Data-access operations for audit records."""

    def __init__(self, db: Session):
        self.db = db

    def get_by_conversation_id(self, conversation_id: str) -> Optional[AuditRecord]:
        stmt = select(AuditRecord).where(AuditRecord.conversation_id == conversation_id)
        return self.db.execute(stmt).scalar_one_or_none()

    def create_audit_record(self, record: AuditRecord) -> AuditRecord:
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return record

    def save_record(self, record: AuditRecord) -> AuditRecord:
        self.db.add(record)
        self.db.commit()
        self.db.refresh(record)
        return record

    def get_queue_status_counts(self) -> Dict[str, int]:
        rows = self.db.execute(
            select(AuditRecord.processing_status, func.count(AuditRecord.id)).group_by(
                AuditRecord.processing_status
            )
        ).all()
        counts = {"PENDING": 0, "PROCESSING": 0, "COMPLETED": 0, "FAILED": 0}
        for proc_status, count in rows:
            if proc_status in counts:
                counts[proc_status] = int(count)
        total = sum(counts.values())
        return {
            "pending": counts["PENDING"],
            "processing": counts["PROCESSING"],
            "completed": counts["COMPLETED"],
            "failed": counts["FAILED"],
            "total": total,
        }

    def list_audits(
        self,
        page: int = 1,
        page_size: int = 20,
        search: Optional[str] = None,
        risk_level: Optional[str] = None,
        status: Optional[str] = None,
        processing_status: Optional[str] = None,
        agent_id: Optional[str] = None,
        category: Optional[str] = None,
    ) -> Tuple[List[AuditRecord], int]:
        stmt = select(AuditRecord)
        count_stmt = select(func.count(AuditRecord.id))

        filters = []
        if search:
            term = f"%{search.strip()}%"
            filters.append(
                (AuditRecord.conversation_id.ilike(term))
                | (AuditRecord.agent_id.ilike(term))
                | (AuditRecord.session_id.ilike(term))
            )
        if risk_level:
            filters.append(AuditRecord.risk_level == risk_level.upper())
        if status:
            filters.append(AuditRecord.status == status.lower())
        if processing_status:
            filters.append(AuditRecord.processing_status == processing_status.upper())
        if agent_id:
            filters.append(AuditRecord.agent_id == agent_id)

        for f in filters:
            stmt = stmt.where(f)
            count_stmt = count_stmt.where(f)

        if category:
            all_matching = list(
                self.db.execute(stmt.order_by(desc(AuditRecord.created_at))).scalars().all()
            )
            cat_upper = category.upper()
            filtered = [
                r for r in all_matching
                if any(v.get("category") == cat_upper for v in (r.violations_json or []))
            ]
            total = len(filtered)
            offset = (page - 1) * page_size
            return filtered[offset:offset + page_size], total

        total = self.db.execute(count_stmt).scalar_one()
        offset = (page - 1) * page_size
        items = list(
            self.db.execute(
                stmt.order_by(desc(AuditRecord.created_at)).offset(offset).limit(page_size)
            ).scalars().all()
        )
        return items, total

    def list_all_for_export(
        self,
        risk_level: Optional[str] = None,
        category: Optional[str] = None,
        search: Optional[str] = None,
    ) -> List[AuditRecord]:
        items, _ = self.list_audits(
            page=1,
            page_size=5000,
            search=search,
            risk_level=risk_level,
            category=category,
        )
        return items

    def list_policies(self) -> List[PolicyRule]:
        return list(self.db.execute(select(PolicyRule).order_by(PolicyRule.rule_id)).scalars().all())

    def get_policy(self, rule_id: str) -> Optional[PolicyRule]:
        return self.db.execute(select(PolicyRule).where(PolicyRule.rule_id == rule_id)).scalar_one_or_none()

    def save_policy(self, policy: PolicyRule) -> PolicyRule:
        self.db.add(policy)
        self.db.commit()
        self.db.refresh(policy)
        return policy

    def list_benchmarks(self, limit: int = 10) -> List[BenchmarkRun]:
        return list(
            self.db.execute(
                select(BenchmarkRun).order_by(desc(BenchmarkRun.created_at)).limit(limit)
            ).scalars().all()
        )

    def create_benchmark(self, run: BenchmarkRun) -> BenchmarkRun:
        self.db.add(run)
        self.db.commit()
        self.db.refresh(run)
        return run
