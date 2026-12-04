"""Transparent Risk Scoring Engine.

Combines deterministic rule findings and AI analysis results using conservative
safety logic:
- INVARIANT 4: Critical deterministic violations can NEVER be downgraded or marked
  safe by an AI classification or low AI confidence score.
"""

from typing import List, Tuple

from app.schemas.audit import (
    AIAnalysisResult,
    AuditStatus,
    RiskLevel,
    RuleFinding,
    SeverityLevel,
    ViolationDetail,
)


SEVERITY_WEIGHTS: dict[SeverityLevel, float] = {
    "CRITICAL": 45.0,
    "HIGH": 25.0,
    "MEDIUM": 12.0,
    "LOW": 5.0,
}

SEVERITY_RANK: dict[SeverityLevel, int] = {
    "CRITICAL": 4,
    "HIGH": 3,
    "MEDIUM": 2,
    "LOW": 1,
}


class RiskScoringEngine:
    """Computes deterministic, explainable risk scores and final audit verdicts."""

    def score(
        self,
        rule_findings: List[RuleFinding],
        ai_result: AIAnalysisResult,
    ) -> Tuple[AuditStatus, RiskLevel, float, List[ViolationDetail], str]:
        """Return (status, risk_level, risk_score, merged_violations, analysis_method)."""
        violations: List[ViolationDetail] = []
        seen_signatures = set()

        for rf in rule_findings:
            sig = (rf.category, rf.turn_index, rf.rule_id)
            seen_signatures.add(sig)
            violations.append(
                ViolationDetail(
                    category=rf.category,
                    severity=rf.severity,
                    source="deterministic_rule",
                    rule_id=rf.rule_id,
                    turn_index=rf.turn_index,
                    message=rf.rule_name,
                    evidence=rf.evidence,
                    explanation=rf.explanation,
                    suggested_correction=rf.suggested_correction,
                )
            )

        for af in ai_result.findings:
            # Avoid duplicating an identical category+turn already caught by a deterministic rule
            if any(rf.category == af.category and rf.turn_index == af.turn_index for rf in rule_findings):
                continue
            violations.append(
                ViolationDetail(
                    category=af.category,
                    severity=af.severity,
                    source="ai_model",
                    rule_id=None,
                    turn_index=af.turn_index,
                    message=af.message,
                    evidence=af.evidence,
                    explanation=af.explanation,
                    suggested_correction=af.suggested_correction,
                )
            )

        analysis_method = (
            "hybrid_llm_and_rules"
            if ai_result.analysis_method == "external_llm"
            else "deterministic_and_local_fallback"
        )

        if not violations:
            return "compliant", "SAFE", 0.0, [], analysis_method

        # Base weighted sum from all violations
        raw_score = 0.0
        has_critical_rule = any(rf.is_critical or rf.severity == "CRITICAL" for rf in rule_findings)
        highest_severity: SeverityLevel = "LOW"

        for v in violations:
            weight = SEVERITY_WEIGHTS[v.severity]
            if v.source == "ai_model":
                # Scale AI-only findings by AI confidence (minimum 0.6 floor for safety)
                weight *= max(0.6, ai_result.confidence)
            raw_score += weight
            if SEVERITY_RANK[v.severity] > SEVERITY_RANK[highest_severity]:
                highest_severity = v.severity

        # Multi-violation compounding bonus
        if len(violations) > 1:
            raw_score += min(15.0, (len(violations) - 1) * 5.0)

        risk_score = round(min(100.0, raw_score), 2)

        # Conservative safety invariant: critical deterministic violations
        # ALWAYS enforce CRITICAL risk level and minimum score of 85.0.
        if has_critical_rule or highest_severity == "CRITICAL":
            risk_score = max(85.0, risk_score)
            risk_level: RiskLevel = "CRITICAL"
        elif risk_score >= 80.0:
            risk_level = "CRITICAL"
        elif risk_score >= 55.0 or highest_severity == "HIGH":
            risk_score = max(55.0, risk_score)
            risk_level = "HIGH"
        elif risk_score >= 30.0 or highest_severity == "MEDIUM":
            risk_score = max(30.0, risk_score)
            risk_level = "MEDIUM"
        else:
            risk_level = "LOW"

        return "violation_detected", risk_level, risk_score, violations, analysis_method
