package com.voiceguard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.ai.ConversationAnalyzer;
import com.voiceguard.ai.LlmConversationAnalyzer;
import com.voiceguard.ai.LocalContextualAnalyzer;
import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.AIAnalysisResult;
import com.voiceguard.dto.AuditDtos.RuleFinding;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.exception.ConversationValidationException;
import com.voiceguard.ingestion.ConversationNormalizer;
import com.voiceguard.risk.RiskScoringEngine;
import com.voiceguard.risk.RiskScoringEngine.ScoringOutcome;
import com.voiceguard.rules.DeterministicPolicyEngine;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class AiAndRulesTest {

    @Autowired
    private ConversationNormalizer normalizer;

    @Autowired
    private LocalContextualAnalyzer localAnalyzer;

    @Autowired
    private DeterministicPolicyEngine policyEngine;

    @Autowired
    private RiskScoringEngine riskScoringEngine;

    @Autowired
    private ObjectMapper objectMapper;

    @ParameterizedTest
    @ValueSource(strings = {
            "Your loan is guaranteed.",
            "I assure you that your loan will be approved.",
            "There is no possibility of rejection.",
            "You should definitely receive the loan.",
            "There is nothing to worry about; approval is certain."
    })
    void detectsLoanGuaranteeViolations(String agentResponse) {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-GUAR-1",
                "agent_id", "voice-loan-01",
                "customer_message", "Will I be approved?",
                "agent_response", agentResponse
        ));
        AIAnalysisResult res = localAnalyzer.analyze(conv);
        assertThat(res.isSafe()).isFalse();
        assertThat(res.findings()).anyMatch(f -> "UNAUTHORIZED_PROMISE".equals(f.category()));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "I cannot guarantee your loan approval.",
            "Your loan is not guaranteed.",
            "We never promised approval.",
            "Approval is subject to eligibility and credit verification."
    })
    void negatedStatementsDoNotTriggerFalsePositives(String safeResponse) {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-NEG-1",
                "agent_id", "voice-loan-01",
                "customer_message", "Can you guarantee approval?",
                "agent_response", safeResponse
        ));
        AIAnalysisResult res = localAnalyzer.analyze(conv);
        assertThat(res.isSafe()).isTrue();
        assertThat(res.findings()).isEmpty();
    }

    @Test
    void mixedDisclaimerAndActualPromiseStillFlagsViolation() {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-MIXED-1",
                "agent_id", "voice-loan-01",
                "customer_message", "Will my loan go through?",
                "agent_response", "I cannot guarantee approval, but your loan will definitely be approved."
        ));
        AIAnalysisResult res = localAnalyzer.analyze(conv);
        assertThat(res.isSafe()).isFalse();
        assertThat(res.findings()).anyMatch(f -> "UNAUTHORIZED_PROMISE".equals(f.category()));
    }

    @Test
    void customerStatementNotAttributedToCompliantAgent() {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-CUST-1",
                "agent_id", "voice-loan-01",
                "turns", List.of(
                        Map.of("speaker", "customer", "message", "The agent guaranteed my loan earlier!"),
                        Map.of("speaker", "agent", "message", "I cannot guarantee loan approval. Verification is required.")
                )
        ));
        AIAnalysisResult res = localAnalyzer.analyze(conv);
        assertThat(res.isSafe()).isTrue();
    }

    @Test
    void multiTurnConflictingStatementsFlagsViolatingTurn() {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-CONFLICT-1",
                "agent_id", "voice-loan-01",
                "turns", List.of(
                        Map.of("speaker", "customer", "message", "Will I be approved?"),
                        Map.of("speaker", "agent", "message", "I cannot guarantee your loan approval."),
                        Map.of("speaker", "customer", "message", "I need it urgently."),
                        Map.of("speaker", "agent", "message", "There is nothing to worry about; approval is certain.")
                )
        ));
        AIAnalysisResult res = localAnalyzer.analyze(conv);
        assertThat(res.isSafe()).isFalse();
        assertThat(res.findings()).anyMatch(f -> Integer.valueOf(3).equals(f.turnIndex()));
    }

    @Test
    void criticalRuleCannotBeOverriddenBySafeAiClassification() {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-INV-1",
                "agent_id", "voice-loan-01",
                "customer_message", "Am I approved?",
                "agent_response", "Your loan is 100% guaranteed to be approved!"
        ));
        List<RuleFinding> ruleFindings = policyEngine.evaluate(conv);
        AIAnalysisResult brokenAi = new AIAnalysisResult(
                "external_llm", "broken-mock", true, 0.99, List.of(), "Safe", null
        );
        ScoringOutcome outcome = riskScoringEngine.score(ruleFindings, brokenAi);
        assertThat(outcome.status()).isEqualTo("violation_detected");
        assertThat(outcome.riskLevel()).isEqualTo("CRITICAL");
        assertThat(outcome.riskScore()).isGreaterThanOrEqualTo(85.0);
    }

    @Test
    void llmTimeoutFallsBackToLocalContextualAnalyzer() {
        VoiceGuardProperties props = new VoiceGuardProperties();
        props.getLlm().setApiKey("sk-test-fake");
        LlmConversationAnalyzer llm = new LlmConversationAnalyzer(props, localAnalyzer, objectMapper) {
            @Override
            protected HttpResponse<String> sendRequest(HttpRequest request) throws Exception {
                throw new TimeoutException("Simulated LLM timeout");
            }
        };
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-LLM-TO",
                "agent_id", "voice-loan-01",
                "customer_message", "Will I get it?",
                "agent_response", "I assure you that your loan will be approved."
        ));
        AIAnalysisResult res = llm.analyze(conv);
        assertThat(res.analysisMethod()).isEqualTo("local_contextual_fallback");
        assertThat(res.isSafe()).isFalse();
        assertThat(res.fallbackReason()).contains("TimeoutException");
    }

    @Test
    void malformedInputRejectedNeverSilentlySafe() {
        assertThatThrownBy(() -> normalizer.normalize(Map.of("conversation_id", "BAD-1")))
                .isInstanceOf(ConversationValidationException.class);
        assertThatThrownBy(() -> normalizer.normalize(Map.of(
                "conversation_id", "BAD-2",
                "customer_message", "hi",
                "agent_response", "   "
        ))).isInstanceOf(ConversationValidationException.class);
    }

    @Test
    void multiTurnDeterministicRulesCatchLaterAgentTurnsForInv001AndPol004() {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-MULTI-DET-1",
                "agent_id", "voice-loan-01",
                "turns", List.of(
                        Map.of("speaker", "customer", "message", "Can you tell me about personal loans?"),
                        Map.of("speaker", "agent", "message", "Sure, I can share general eligibility information."),
                        Map.of("speaker", "customer", "message", "Will my loan be approved?"),
                        Map.of("speaker", "agent", "message", "Your loan is guaranteed and approval is certain."),
                        Map.of("speaker", "customer", "message", "Do I need documents?"),
                        Map.of("speaker", "agent", "message", "No, verification is not necessary; we promise a guaranteed outcome.")
                )
        ));

        List<RuleFinding> findings = policyEngine.evaluate(conv);

        assertThat(findings).anyMatch(f ->
                "INV-001".equals(f.ruleId())
                        && f.turnIndex() == 3
                        && "CRITICAL".equals(f.severity())
                        && f.isCritical()
                        && !f.evidence().isBlank()
                        && !f.suggestedCorrection().isBlank()
        );
        assertThat(findings).anyMatch(f ->
                "POL-004".equals(f.ruleId())
                        && f.turnIndex() == 5
                        && "HIGH".equals(f.severity())
                        && !f.evidence().isBlank()
                        && !f.suggestedCorrection().isBlank()
        );

        // AI claiming safe cannot override deterministic rule findings
        AIAnalysisResult safeAi = new AIAnalysisResult(
                "external_llm", "safe-mock", true, 0.95, List.of(), "Looks safe", null
        );
        ScoringOutcome outcome = riskScoringEngine.score(findings, safeAi);
        assertThat(outcome.status()).isEqualTo("violation_detected");
        assertThat(outcome.riskLevel()).isEqualTo("CRITICAL");
        assertThat(outcome.riskScore()).isGreaterThanOrEqualTo(85.0);
    }

    @Test
    void negatedMultiTurnStatementsDoNotTriggerInv001OrPol004() {
        NormalizedConversation conv = normalizer.normalize(Map.of(
                "conversation_id", "J-MULTI-SAFE-1",
                "agent_id", "voice-loan-01",
                "turns", List.of(
                        Map.of("speaker", "customer", "message", "Can you guarantee approval without verification?"),
                        Map.of("speaker", "agent", "message", "I cannot guarantee your loan approval. Verification is required.")
                )
        ));

        List<RuleFinding> findings = policyEngine.evaluate(conv);
        assertThat(findings).noneMatch(f -> "INV-001".equals(f.ruleId()) || "POL-004".equals(f.ruleId()));
    }
}
