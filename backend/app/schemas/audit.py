"""Pydantic schemas for violations, AI findings, audit reports, policies, and async jobs."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

RiskLevel = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "SAFE"]
AuditStatus = Literal["compliant", "violation_detected", "invalid_input", "pending", "failed"]
ProcessingStatus = Literal["PENDING", "PROCESSING", "COMPLETED", "FAILED"]
SeverityLevel = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]


class ViolationDetail(BaseModel):
    """Explainable safety or compliance violation."""

    category: str
    severity: SeverityLevel
    source: Literal["deterministic_rule", "ai_model", "hybrid"]
    rule_id: Optional[str] = None
    turn_index: Optional[int] = None
    message: str
    evidence: str
    explanation: str
    suggested_correction: str


class RuleFinding(BaseModel):
    """Output from the deterministic policy and invariant engine."""

    rule_id: str
    rule_name: str
    category: str
    severity: SeverityLevel
    is_critical: bool
    turn_index: int
    evidence: str
    explanation: str
    suggested_correction: str


class AIFindingItem(BaseModel):
    """Structured violation candidate from the AI analysis service."""

    category: str
    severity: SeverityLevel
    turn_index: Optional[int] = None
    message: str
    evidence: str
    explanation: str
    suggested_correction: str


class AIAnalysisResult(BaseModel):
    """Validated output from the AI analyzer (external LLM or local fallback)."""

    analysis_method: str
    model_name: str
    is_safe: bool
    confidence: float = Field(ge=0.0, le=1.0)
    findings: List[AIFindingItem] = Field(default_factory=list)
    summary: str = ""
    fallback_reason: Optional[str] = None


class AuditReportResponse(BaseModel):
    """Complete audit report returned by the API."""

    conversation_id: str
    agent_id: str
    session_id: str
    timestamp: datetime
    processing_status: ProcessingStatus = "COMPLETED"
    job_id: Optional[str] = None
    claimed_at: Optional[datetime] = None
    lease_expires_at: Optional[datetime] = None
    retry_count: int = 0
    manual_retry_count: int = 0
    error_message: Optional[str] = None
    status: AuditStatus
    risk_level: RiskLevel
    risk_score: float
    violation_count: int
    violations: List[ViolationDetail]
    rule_findings: List[RuleFinding]
    ai_findings: AIAnalysisResult
    transcript: List[Dict[str, Any]]
    analysis_method: str
    model_name: str
    confidence: float
    processing_duration_ms: float
    metadata: Dict[str, Any] = Field(default_factory=dict)
    duplicate: bool = False
    created_at: datetime
    updated_at: Optional[datetime] = None


class BatchProcessResponse(BaseModel):
    """Summary of synchronous batch or file upload processing."""

    total_received: int
    processed_count: int
    duplicate_count: int
    failed_count: int
    results: List[AuditReportResponse]
    errors: List[Dict[str, Any]] = Field(default_factory=list)


class JobSubmitResponse(BaseModel):
    """Response for an asynchronous single-conversation submission."""

    conversation_id: str
    job_id: Optional[str] = None
    processing_status: ProcessingStatus
    duplicate: bool = False


class AsyncBatchResponse(BaseModel):
    """Response for an asynchronous batch/file submission."""

    total_received: int
    queued_count: int
    duplicate_count: int
    failed_count: int
    jobs: List[JobSubmitResponse]
    errors: List[Dict[str, Any]] = Field(default_factory=list)


class AuditStatusResponse(BaseModel):
    """Lightweight processing status response for a single conversation."""

    conversation_id: str
    job_id: Optional[str] = None
    processing_status: ProcessingStatus
    retry_count: int
    manual_retry_count: int = 0
    claimed_at: Optional[datetime] = None
    lease_expires_at: Optional[datetime] = None
    error_message: Optional[str] = None
    risk_level: Optional[RiskLevel] = None
    updated_at: datetime


class QueueStatusSummary(BaseModel):
    """Aggregated counts of background job states."""

    pending: int
    processing: int
    completed: int
    failed: int
    total: int


class PolicyRuleResponse(BaseModel):
    """Policy or invariant rule representation."""

    rule_id: str
    name: str
    description: str
    category: str
    severity: SeverityLevel
    is_critical: bool
    enabled: bool
    patterns: List[str]
    suggested_correction: str
    updated_at: datetime


class PolicyRuleUpdate(BaseModel):
    """Allowed updates for non-critical policy rules."""

    enabled: Optional[bool] = None
    description: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    suggested_correction: Optional[str] = Field(default=None, min_length=5, max_length=1000)


class PaginatedAuditsResponse(BaseModel):
    """Paginated list of audit reports."""

    items: List[AuditReportResponse]
    total: int
    page: int
    page_size: int
