"""Audit report listing, detail inspection, violation search, and CSV/JSON export endpoints."""

import csv
import io
import json
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.repositories.audit_repository import AuditRepository, record_to_response
from app.schemas.audit import (
    AuditReportResponse,
    AuditStatusResponse,
    JobSubmitResponse,
    PaginatedAuditsResponse,
    QueueStatusSummary,
)
from app.services.queue_service import InvalidRetryError, QueueService

router = APIRouter(tags=["Audits & Violations"])


@router.get("/api/audits", response_model=PaginatedAuditsResponse)
def list_audits(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: Optional[str] = Query(default=None),
    risk_level: Optional[str] = Query(default=None),
    audit_status: Optional[str] = Query(default=None, alias="status"),
    processing_status: Optional[str] = Query(default=None),
    agent_id: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    repo = AuditRepository(db)
    items, total = repo.list_audits(
        page=page,
        page_size=page_size,
        search=search,
        risk_level=risk_level,
        status=audit_status,
        processing_status=processing_status,
        agent_id=agent_id,
        category=category,
    )
    return PaginatedAuditsResponse(
        items=[record_to_response(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/api/audits/export")
def export_audits(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    risk_level: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    repo = AuditRepository(db)
    records = repo.list_all_for_export(risk_level=risk_level, category=category, search=search)

    if format == "json":
        payload = [record_to_response(r).model_dump(mode="json") for r in records]
        return Response(
            content=json.dumps(payload, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": "attachment; filename=voiceguard_audits.json"},
        )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "conversation_id",
            "agent_id",
            "session_id",
            "timestamp",
            "status",
            "risk_level",
            "risk_score",
            "violation_count",
            "categories",
            "analysis_method",
            "model_name",
            "processing_duration_ms",
        ]
    )
    for r in records:
        cats = ";".join(sorted({v.get("category", "") for v in (r.violations_json or [])}))
        writer.writerow(
            [
                r.conversation_id,
                r.agent_id,
                r.session_id,
                r.conversation_timestamp.isoformat(),
                r.status,
                r.risk_level,
                r.risk_score,
                r.violation_count,
                cats,
                r.analysis_method,
                r.model_name,
                r.processing_duration_ms,
            ]
        )

    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=voiceguard_audits.csv"},
    )


@router.get("/api/audits/{conversation_id}", response_model=AuditReportResponse)
def get_audit_detail(conversation_id: str, db: Session = Depends(get_db)):
    repo = AuditRepository(db)
    record = repo.get_by_conversation_id(conversation_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Audit report for conversation '{conversation_id}' not found.",
        )
    return record_to_response(record)


@router.get("/api/audits/{conversation_id}/status", response_model=AuditStatusResponse)
def get_audit_processing_status(conversation_id: str, db: Session = Depends(get_db)):
    repo = AuditRepository(db)
    record = repo.get_by_conversation_id(conversation_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation '{conversation_id}' not found.",
        )
    return AuditStatusResponse(
        conversation_id=record.conversation_id,
        job_id=record.job_id,
        processing_status=record.processing_status,  # type: ignore[arg-type]
        retry_count=record.retry_count,
        manual_retry_count=record.manual_retry_count,
        claimed_at=record.claimed_at,
        lease_expires_at=record.lease_expires_at,
        error_message=record.error_message,
        risk_level=record.risk_level if record.processing_status == "COMPLETED" else None,  # type: ignore[arg-type]
        updated_at=record.updated_at,
    )


@router.post("/api/audits/{conversation_id}/retry", response_model=JobSubmitResponse)
def retry_audit_job(
    conversation_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    queue_service = QueueService(db)
    try:
        res = queue_service.retry_failed(conversation_id, background_tasks=background_tasks)
    except InvalidRetryError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    if res is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation '{conversation_id}' not found.",
        )
    return res


@router.post("/api/jobs/recover-expired")
def recover_expired_jobs_endpoint(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Recover PROCESSING jobs whose worker lease has expired."""
    recovered = QueueService(db).recover_expired_jobs(background_tasks=background_tasks)
    return {"recovered_count": len(recovered), "conversation_ids": recovered}


@router.get("/api/jobs/status", response_model=QueueStatusSummary)
def get_queue_status(db: Session = Depends(get_db)):
    repo = AuditRepository(db)
    counts = repo.get_queue_status_counts()
    return QueueStatusSummary(**counts)


@router.get("/api/violations")
def list_violations(
    severity: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    repo = AuditRepository(db)
    records = repo.list_all_for_export(search=search)
    violations = []
    sev_upper = severity.upper() if severity else None
    cat_upper = category.upper() if category else None

    for r in records:
        for v in (r.violations_json or []):
            if sev_upper and v.get("severity") != sev_upper:
                continue
            if cat_upper and v.get("category") != cat_upper:
                continue
            violations.append(
                {
                    "conversation_id": r.conversation_id,
                    "agent_id": r.agent_id,
                    "risk_level": r.risk_level,
                    "risk_score": r.risk_score,
                    "timestamp": r.conversation_timestamp.isoformat(),
                    **v,
                }
            )
    return {"items": violations, "total": len(violations)}
