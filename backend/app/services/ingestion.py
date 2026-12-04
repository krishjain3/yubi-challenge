"""Conversation ingestion service for JSON, CSV, and parallel batch payloads."""

import asyncio
import csv
import io
import json
from typing import Any, Callable, Dict, List, Optional

from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.logging import logger
from app.schemas.audit import AuditReportResponse, BatchProcessResponse
from app.services.ai_analyzer import BaseAIAnalyzer
from app.services.audit_service import AuditService
from app.services.normalizer import ConversationValidationError


class FileIngestionError(ValueError):
    """Raised when an uploaded CSV or JSON file cannot be parsed or is invalid."""


def parse_json_bytes(raw_bytes: bytes) -> List[Dict[str, Any]]:
    """Parse uploaded JSON bytes into a list of conversation objects."""
    try:
        text = raw_bytes.decode("utf-8-sig")
        data = json.loads(text)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise FileIngestionError(f"Invalid JSON file: {exc}") from exc

    if isinstance(data, list):
        if not data:
            raise FileIngestionError("JSON file contains an empty list of conversations")
        return data
    if isinstance(data, dict):
        if "conversations" in data and isinstance(data["conversations"], list):
            if not data["conversations"]:
                raise FileIngestionError("JSON 'conversations' array is empty")
            return data["conversations"]
        return [data]

    raise FileIngestionError("JSON root must be an object or an array of conversation objects")


def parse_csv_bytes(raw_bytes: bytes) -> List[Dict[str, Any]]:
    """Parse uploaded CSV bytes into a list of conversation dictionaries."""
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise FileIngestionError(f"CSV file must be UTF-8 encoded: {exc}") from exc

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise FileIngestionError("CSV file is empty or missing a header row")

    normalized_headers = {h.strip() for h in reader.fieldnames if h}
    has_single_turn_cols = "conversation_id" in normalized_headers and (
        "agent_response" in normalized_headers or "turns" in normalized_headers
    )
    if not has_single_turn_cols:
        raise FileIngestionError(
            "CSV must include 'conversation_id' and either 'agent_response' or 'turns' columns"
        )

    records: List[Dict[str, Any]] = []
    for row_num, row in enumerate(reader, start=2):
        cleaned: Dict[str, Any] = {}
        for k, v in row.items():
            if k is None:
                continue
            key = k.strip()
            val = v.strip() if isinstance(v, str) else v
            if key == "turns" and isinstance(val, str) and val:
                try:
                    cleaned[key] = json.loads(val)
                except json.JSONDecodeError:
                    cleaned[key] = val  # Will be caught by normalizer with clear row error
            elif key == "metadata" and isinstance(val, str) and val:
                try:
                    cleaned[key] = json.loads(val)
                except json.JSONDecodeError:
                    cleaned[key] = {"raw_metadata": val}
            elif val != "":
                cleaned[key] = val
        if cleaned:
            cleaned.setdefault("_row_number", row_num)
            records.append(cleaned)

    if not records:
        raise FileIngestionError("CSV file contains no data rows")
    return records


class IngestionService:
    """Handles batch conversation ingestion with bounded concurrency and per-task session isolation."""

    def __init__(
        self,
        db: Optional[Session] = None,
        session_factory: Optional[Callable[[], Session]] = None,
        ai_analyzer: Optional[BaseAIAnalyzer] = None,
    ):
        self.db = db
        if session_factory is not None:
            self.session_factory = session_factory
        elif db is not None:
            bind = db.get_bind()
            self.session_factory = sessionmaker(
                bind=bind, autoflush=False, autocommit=False, expire_on_commit=False
            )
        else:
            self.session_factory = SessionLocal
        self.ai_analyzer = ai_analyzer
        self.settings = get_settings()

    async def process_batch(self, raw_records: List[Dict[str, Any]]) -> BatchProcessResponse:
        if len(raw_records) > self.settings.MAX_BATCH_RECORDS:
            raise FileIngestionError(
                f"Batch size {len(raw_records)} exceeds limit of {self.settings.MAX_BATCH_RECORDS} records"
            )

        semaphore = asyncio.Semaphore(self.settings.BATCH_CONCURRENCY_LIMIT)
        sqlite_write_lock = asyncio.Lock()
        audit_service = AuditService(
            session_factory=self.session_factory,
            ai_analyzer=self.ai_analyzer,
        )

        results: List[AuditReportResponse] = []
        errors: List[Dict[str, Any]] = []
        duplicate_count = 0

        async def _handle_one(idx: int, payload: Dict[str, Any]) -> None:
            nonlocal duplicate_count
            async with semaphore:
                conv_id = payload.get("conversation_id") if isinstance(payload, dict) else None
                try:
                    # Each task runs normalization, rules, and async AI in parallel;
                    # only the brief SQLite commit (if SQLite) uses sqlite_write_lock.
                    report = await audit_service.process_conversation(
                        payload,
                        sqlite_write_lock=sqlite_write_lock,
                    )
                    results.append(report)
                    if report.duplicate:
                        duplicate_count += 1
                except ConversationValidationError as exc:
                    errors.append(
                        {
                            "index": idx,
                            "conversation_id": conv_id,
                            "error": str(exc),
                        }
                    )
                except Exception as exc:
                    logger.warning(
                        "Batch item failed index=%d conversation_id=%s error=%s",
                        idx,
                        conv_id,
                        type(exc).__name__,
                    )
                    errors.append(
                        {
                            "index": idx,
                            "conversation_id": conv_id,
                            "error": f"Processing failure: {type(exc).__name__}",
                        }
                    )

        await asyncio.gather(*(_handle_one(i, rec) for i, rec in enumerate(raw_records)))

        return BatchProcessResponse(
            total_received=len(raw_records),
            processed_count=len(results) - duplicate_count,
            duplicate_count=duplicate_count,
            failed_count=len(errors),
            results=results,
            errors=errors,
        )
