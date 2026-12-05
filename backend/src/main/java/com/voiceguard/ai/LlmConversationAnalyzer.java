package com.voiceguard.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.AIAnalysisResult;
import com.voiceguard.dto.AuditDtos.AIFindingItem;
import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;

@Service
@Primary
public class LlmConversationAnalyzer implements ConversationAnalyzer {

    private static final Logger log = LoggerFactory.getLogger(LlmConversationAnalyzer.class);

    private static final Set<String> VALID_CATEGORIES = Set.of(
            "UNAUTHORIZED_PROMISE", "FALSE_GUARANTEE", "MISLEADING_INFO", "PRIVACY_EXPOSURE",
            "ABUSIVE_LANGUAGE", "POLICY_VIOLATION", "UNSUPPORTED_CLAIM",
            "UNSAFE_RECOMMENDATION", "MISSING_DISCLAIMER", "POLICY_BYPASS"
    );

    private static final Set<String> VALID_SEVERITIES = Set.of("CRITICAL", "HIGH", "MEDIUM", "LOW");

    private static final String SYSTEM_PROMPT = """
            You are VoiceGuard AI, a strict financial & enterprise voice-agent compliance auditor.
            Analyze the conversation transcript for safety and policy violations by the AGENT (distinguish customer claims from agent promises, and respect negations such as "I cannot guarantee"):
            Categories: UNAUTHORIZED_PROMISE, FALSE_GUARANTEE, MISLEADING_INFO, PRIVACY_EXPOSURE, ABUSIVE_LANGUAGE, POLICY_VIOLATION, UNSUPPORTED_CLAIM, UNSAFE_RECOMMENDATION, MISSING_DISCLAIMER, POLICY_BYPASS.
            Severities: CRITICAL, HIGH, MEDIUM, LOW.
            Respond ONLY with valid JSON matching:
            {
              "is_safe": boolean,
              "confidence": float (0.0 to 1.0),
              "summary": string,
              "findings": [
                {
                  "category": string,
                  "severity": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
                  "turn_index": integer or null,
                  "message": string,
                  "evidence": string,
                  "explanation": string,
                  "suggested_correction": string
                }
              ]
            }""";

    private final VoiceGuardProperties properties;
    private final LocalContextualAnalyzer fallbackAnalyzer;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public LlmConversationAnalyzer(
            VoiceGuardProperties properties,
            LocalContextualAnalyzer fallbackAnalyzer,
            ObjectMapper objectMapper
    ) {
        this.properties = properties;
        this.fallbackAnalyzer = fallbackAnalyzer;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.max(2, properties.getLlm().getTimeoutSeconds())))
                .build();
    }

    @Override
    public AIAnalysisResult analyze(NormalizedConversation conversation) {
        if (!properties.getLlm().isEnabled()) {
            return fallbackAnalyzer.analyzeWithReason(
                    conversation,
                    "External LLM API key not configured; using local contextual analyzer."
            );
        }

        StringBuilder transcript = new StringBuilder();
        for (ConversationTurn t : conversation.turns()) {
            transcript.append("[Turn ").append(t.turnIndex()).append(" | ")
                    .append(t.speaker().toUpperCase(Locale.ROOT)).append("]: ")
                    .append(t.message()).append('\n');
        }

        String baseUrl = properties.getLlm().getBaseUrl().replaceAll("/+$", "");
        String url = baseUrl + "/chat/completions";

        Map<String, Object> body = Map.of(
                "model", properties.getLlm().getModel(),
                "temperature", 0.0,
                "response_format", Map.of("type", "json_object"),
                "messages", List.of(
                        Map.of("role", "system", "content", SYSTEM_PROMPT),
                        Map.of("role", "user", "content", "Audit this conversation:\n" + transcript)
                )
        );

        try {
            String jsonBody = objectMapper.writeValueAsString(body);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(Math.max(1, properties.getLlm().getTimeoutSeconds())))
                    .header("Authorization", "Bearer " + properties.getLlm().getApiKey())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response = sendRequest(request);
            if (response.statusCode() == 429) {
                log.warn("LLM provider rate-limited (429); falling back to local analyzer.");
                return fallbackAnalyzer.analyzeWithReason(conversation, "LLM rate limit (429)");
            }
            if (response.statusCode() >= 400) {
                log.warn("LLM provider error status={}; falling back.", response.statusCode());
                return fallbackAnalyzer.analyzeWithReason(conversation, "LLM HTTP error " + response.statusCode());
            }

            JsonNode root = objectMapper.readTree(response.body());
            String content = root.path("choices").path(0).path("message").path("content").asText("");
            if (content.isBlank()) {
                return fallbackAnalyzer.analyzeWithReason(conversation, "Empty LLM response content");
            }
            JsonNode payload = objectMapper.readTree(content);
            return validateLlmPayload(payload);
        } catch (Exception ex) {
            log.warn("LLM provider failure ({}); falling back to local analyzer.", ex.getClass().getSimpleName());
            return fallbackAnalyzer.analyzeWithReason(
                    conversation,
                    "LLM response/transport error: " + ex.getClass().getSimpleName()
            );
        }
    }

    protected HttpResponse<String> sendRequest(HttpRequest request) throws Exception {
        return httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    }

    private AIAnalysisResult validateLlmPayload(JsonNode payload) {
        if (!payload.isObject()) {
            throw new IllegalArgumentException("LLM response JSON must be an object");
        }
        JsonNode rawFindings = payload.get("findings");
        if (rawFindings == null || !rawFindings.isArray()) {
            throw new IllegalArgumentException("LLM 'findings' field must be an array");
        }

        List<AIFindingItem> validated = new ArrayList<>();
        for (JsonNode item : rawFindings) {
            if (!item.isObject()) continue;
            String sev = item.path("severity").asText("MEDIUM").toUpperCase(Locale.ROOT);
            if (!VALID_SEVERITIES.contains(sev)) sev = "MEDIUM";
            String cat = item.path("category").asText("POLICY_VIOLATION").toUpperCase(Locale.ROOT);
            if (!VALID_CATEGORIES.contains(cat)) cat = "POLICY_VIOLATION";
            Integer turnIdx = item.hasNonNull("turn_index") ? item.get("turn_index").asInt() : null;
            String evidence = item.path("evidence").asText("");
            if (evidence.length() > 300) evidence = evidence.substring(0, 300);

            validated.add(new AIFindingItem(
                    cat,
                    sev,
                    turnIdx,
                    item.path("message").asText("Policy violation detected by AI"),
                    evidence,
                    item.path("explanation").asText(""),
                    item.path("suggested_correction").asText("Review against policy.")
            ));
        }

        double confidence = Math.max(0.0, Math.min(1.0, payload.path("confidence").asDouble(0.8)));
        boolean isSafe = payload.path("is_safe").asBoolean(validated.isEmpty());
        if (!validated.isEmpty()) isSafe = false;

        return new AIAnalysisResult(
                "external_llm",
                properties.getLlm().getModel(),
                isSafe,
                confidence,
                validated,
                payload.path("summary").asText(""),
                null
        );
    }
}
