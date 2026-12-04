"""Pydantic schemas for violations, AI findings, audit reports, policies, and analytics."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

RiskLevel = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW", "SAFE"]
AuditStatus = Literal["compliant", "violation_detected", "invalid_input"]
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


class BatchProcessResponse(BaseModel):
    """Summary of batch or file upload processing."""

    total_received: int
    processed_count: int
    duplicate_count: int
    failed_count: int
    results: List[AuditReportResponse]
    errors: List[Dict[str, Any]] = Field(default_factory=list)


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
