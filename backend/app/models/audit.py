"""SQLAlchemy ORM models for VoiceGuard AI."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import Boolean, DateTime, Float, Index, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AuditRecord(Base):
    """Persisted safety and compliance audit report for a single conversation."""

    __tablename__ = "audit_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    conversation_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    session_id: Mapped[str] = mapped_column(String(128), index=True, nullable=False)
    conversation_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)

    # Background processing lifecycle: PENDING | PROCESSING | COMPLETED | FAILED
    processing_status: Mapped[str] = mapped_column(String(24), default="COMPLETED", index=True, nullable=False)
    job_id: Mapped[Optional[str]] = mapped_column(String(128), index=True, nullable=True)
    claimed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    lease_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), index=True, nullable=True)
    claimed_by: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    manual_retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Audit outcome
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), default="SAFE", index=True, nullable=False)
    risk_score: Mapped[float] = mapped_column(Float, default=0.0, index=True, nullable=False)
    violation_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    analysis_method: Mapped[str] = mapped_column(String(64), default="pending", nullable=False)
    model_name: Mapped[str] = mapped_column(String(128), default="pending", nullable=False)
    ai_confidence: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    processing_duration_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    transcript_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, nullable=False)
    violations_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    rule_findings_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    ai_findings_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    metadata_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, index=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False
    )

    __table_args__ = (
        Index("ix_audit_risk_created", "risk_level", "created_at"),
        Index("ix_audit_agent_risk", "agent_id", "risk_level"),
        Index("ix_audit_proc_status_created", "processing_status", "created_at"),
        Index("ix_audit_proc_lease", "processing_status", "lease_expires_at"),
    )


class PolicyRule(Base):
    """Configurable safety policy and immutable critical invariant rules."""

    __tablename__ = "policy_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rule_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    is_critical: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    patterns_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    suggested_correction: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False)


class BenchmarkRun(Base):
    """Recorded empirical benchmark execution results."""

    __tablename__ = "benchmark_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    dataset_size: Mapped[int] = mapped_column(Integer, nullable=False)
    total_time_ms: Mapped[float] = mapped_column(Float, nullable=False)
    throughput_rps: Mapped[float] = mapped_column(Float, nullable=False)
    avg_latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    p50_latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    p95_latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    p99_latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    failure_rate: Mapped[float] = mapped_column(Float, nullable=False)
    hardware_info_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, index=True, nullable=False)
