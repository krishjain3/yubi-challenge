"""Conversation ingestion and analysis endpoints."""

import json
from pathlib import Path
from typing import Any, Dict

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.audit import (
    AsyncBatchResponse,
    AuditReportResponse,
    BatchProcessResponse,
    JobSubmitResponse,
)
from app.schemas.conversation import BatchConversationRequest
from app.services.audit_service import AuditService
from app.services.ingestion import (
    FileIngestionError,
    IngestionService,
    parse_csv_bytes,
    parse_json_bytes,
)
from app.services.normalizer import ConversationValidationError
from app.services.queue_service import QueueService

router = APIRouter(prefix="/api/conversations", tags=["Conversations"])

SAMPLE_DATA_PATH = Path(__file__).resolve().parents[4] / "data" / "sample_conversations" / "synthetic_conversations.json"


@router.post("/analyze", response_model=AuditReportResponse)
async def analyze_single_conversation(
    payload: Dict[str, Any],
    db: Session = Depends(get_db),
):
    """Analyze and persist a single conversation transcript."""
    service = AuditService(db)
    try:
        return await service.process_conversation(payload)
    except ConversationValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


@router.post("/batch", response_model=BatchProcessResponse)
async def analyze_batch_conversations(
    request: BatchConversationRequest,
    db: Session = Depends(get_db),
):
    """Analyze a batch of conversations with bounded concurrency."""
    service = IngestionService(db)
    try:
        return await service.process_batch(request.conversations)
    except FileIngestionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/upload", response_model=BatchProcessResponse)
async def upload_conversation_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Upload a CSV or JSON file containing conversation transcripts."""
    settings = get_settings()
    filename = (file.filename or "").lower()
    if not (filename.endswith(".csv") or filename.endswith(".json")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Please upload a .csv or .json file.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(raw_bytes) > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    try:
        records = parse_csv_bytes(raw_bytes) if filename.endswith(".csv") else parse_json_bytes(raw_bytes)
        service = IngestionService(db)
        return await service.process_batch(records)
    except FileIngestionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/load-sample", response_model=BatchProcessResponse)
async def load_synthetic_sample_dataset(db: Session = Depends(get_db)):
    """Load the clearly labelled synthetic demonstration dataset into the database."""
    if not SAMPLE_DATA_PATH.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Synthetic sample dataset file not found.",
        )
    data = json.loads(SAMPLE_DATA_PATH.read_text(encoding="utf-8"))
    records = data if isinstance(data, list) else data.get("conversations", [])
    service = IngestionService(db)
    return await service.process_batch(records)


@router.post("/submit", response_model=JobSubmitResponse, status_code=status.HTTP_202_ACCEPTED)
def submit_conversation_async(
    payload: Dict[str, Any],
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Queue a single conversation for asynchronous background auditing."""
    queue_service = QueueService(db)
    try:
        return queue_service.submit_single(payload, background_tasks=background_tasks)
    except ConversationValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


@router.post("/upload-async", response_model=AsyncBatchResponse, status_code=status.HTTP_202_ACCEPTED)
async def upload_conversation_file_async(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Validate and queue a CSV or JSON file for non-blocking background processing."""
    settings = get_settings()
    filename = (file.filename or "").lower()
    if not (filename.endswith(".csv") or filename.endswith(".json")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Please upload a .csv or .json file.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(raw_bytes) > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    try:
        records = parse_csv_bytes(raw_bytes) if filename.endswith(".csv") else parse_json_bytes(raw_bytes)
        queue_service = QueueService(db)
        return queue_service.submit_batch(records, background_tasks=background_tasks)
    except FileIngestionError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
