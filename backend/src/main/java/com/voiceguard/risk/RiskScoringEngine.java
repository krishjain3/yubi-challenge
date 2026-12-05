package com.voiceguard.risk;

import com.voiceguard.dto.AuditDtos.*;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class RiskScoringEngine {

    private static final Map<String, Double> SEVERITY_WEIGHTS = Map.of(
            "CRITICAL", 45.0,
            "HIGH", 25.0,
            "MEDIUM", 12.0,
            "LOW", 5.0
    );

    private static final Map<String, Integer> SEVERITY_RANK = Map.of(
            "CRITICAL", 4,
            "HIGH", 3,
            "MEDIUM", 2,
            "LOW", 1
    );

    public record ScoringOutcome(
            String status,
            String riskLevel,
            double riskScore,
            List<ViolationDetail> violations,
            String analysisMethod
    ) {}

    public ScoringOutcome score(List<RuleFinding> ruleFindings, AIAnalysisResult aiResult) {
        List<ViolationDetail> violations = new ArrayList<>();

        for (RuleFinding rf : ruleFindings) {
            violations.add(new ViolationDetail(
                    rf.category(),
                    rf.severity(),
                    "deterministic_rule",
                    rf.ruleId(),
                    rf.turnIndex(),
                    rf.ruleName(),
                    rf.evidence(),
                    rf.explanation(),
                    rf.suggestedCorrection()
            ));
        }

        for (AIFindingItem af : aiResult.findings()) {
            boolean alreadyCaught = ruleFindings.stream().anyMatch(rf ->
                    Objects.equals(rf.category(), af.category())
                            && Objects.equals(rf.turnIndex(), af.turnIndex() == null ? -1 : af.turnIndex())
            );
            if (!alreadyCaught) {
                violations.add(new ViolationDetail(
                        af.category(),
                        af.severity(),
                        "ai_model",
                        null,
                        af.turnIndex(),
                        af.message(),
                        af.evidence(),
                        af.explanation(),
                        af.suggestedCorrection()
                ));
            }
        }

        String analysisMethod = "external_llm".equals(aiResult.analysisMethod())
                ? "hybrid_llm_and_rules"
                : "deterministic_and_local_fallback";

        if (violations.isEmpty()) {
            return new ScoringOutcome("compliant", "SAFE", 0.0, List.of(), analysisMethod);
        }

        double rawScore = 0.0;
        boolean hasCriticalRule = ruleFindings.stream()
                .anyMatch(rf -> rf.isCritical() || "CRITICAL".equals(rf.severity()));
        String highestSeverity = "LOW";

        for (ViolationDetail v : violations) {
            double weight = SEVERITY_WEIGHTS.getOrDefault(v.severity(), 10.0);
            if ("ai_model".equals(v.source())) {
                weight *= Math.max(0.6, aiResult.confidence());
            }
            rawScore += weight;
            if (SEVERITY_RANK.getOrDefault(v.severity(), 1) > SEVERITY_RANK.getOrDefault(highestSeverity, 1)) {
                highestSeverity = v.severity();
            }
        }

        if (violations.size() > 1) {
            rawScore += Math.min(15.0, (violations.size() - 1) * 5.0);
        }

        double riskScore = Math.round(Math.min(100.0, rawScore) * 100.0) / 100.0;
        String riskLevel;

        if (hasCriticalRule || "CRITICAL".equals(highestSeverity)) {
            riskScore = Math.max(85.0, riskScore);
            riskLevel = "CRITICAL";
        } else if (riskScore >= 80.0) {
            riskLevel = "CRITICAL";
        } else if (riskScore >= 55.0 || "HIGH".equals(highestSeverity)) {
            riskScore = Math.max(55.0, riskScore);
            riskLevel = "HIGH";
        } else if (riskScore >= 30.0 || "MEDIUM".equals(highestSeverity)) {
            riskScore = Math.max(30.0, riskScore);
            riskLevel = "MEDIUM";
        } else {
            riskLevel = "LOW";
        }

        return new ScoringOutcome("violation_detected", riskLevel, riskScore, violations, analysisMethod);
    }
}
