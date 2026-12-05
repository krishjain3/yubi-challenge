package com.voiceguard.ingestion;

import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.exception.ConversationValidationException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class ConversationNormalizer {

    @SuppressWarnings("unchecked")
    public NormalizedConversation normalize(Map<String, Object> rawPayload) {
        if (rawPayload == null || rawPayload.isEmpty()) {
            throw new ConversationValidationException("Conversation payload must be a non-empty JSON object");
        }

        String conversationId = stringVal(rawPayload.get("conversation_id"));
        if (conversationId == null || conversationId.isBlank()) {
            throw new ConversationValidationException("conversation_id: Field is required and cannot be empty");
        }
        if (conversationId.length() > 128) {
            throw new ConversationValidationException("conversation_id exceeds max length of 128");
        }

        String agentId = stringVal(rawPayload.get("agent_id"));
        if (agentId == null || agentId.isBlank()) {
            agentId = "agent-unknown";
        }

        String sessionId = stringVal(rawPayload.get("session_id"));
        if (sessionId == null || sessionId.isBlank()) {
            sessionId = "sess-" + conversationId;
        }

        OffsetDateTime convTs = parseTimestamp(rawPayload.get("timestamp"));
        Map<String, Object> metadata = rawPayload.get("metadata") instanceof Map<?, ?> m
                ? (Map<String, Object>) m
                : Collections.emptyMap();

        List<ConversationTurn> turns = new ArrayList<>();
        Object rawTurns = rawPayload.get("turns");

        if (rawTurns != null) {
            if (!(rawTurns instanceof List<?> turnList) || turnList.isEmpty()) {
                throw new ConversationValidationException("Multi-turn conversation 'turns' must be a non-empty list");
            }
            for (int i = 0; i < turnList.size(); i++) {
                Object item = turnList.get(i);
                if (!(item instanceof Map<?, ?> turnMap)) {
                    throw new ConversationValidationException("Turn " + i + " must be an object with speaker and message");
                }
                Object speakerObj = turnMap.containsKey("speaker") ? turnMap.get("speaker") : turnMap.get("role");
                String speakerRaw = speakerObj == null ? "" : speakerObj.toString().trim().toLowerCase(Locale.ROOT);
                String speaker;
                if (Set.of("user", "caller", "customer").contains(speakerRaw)) {
                    speaker = "customer";
                } else if (Set.of("agent", "assistant", "bot", "voice_agent").contains(speakerRaw)) {
                    speaker = "agent";
                } else {
                    throw new ConversationValidationException(
                            "Turn " + i + " has invalid speaker '" + speakerRaw + "'. Expected 'customer' or 'agent'."
                    );
                }

                Object msgObj = turnMap.containsKey("message") ? turnMap.get("message")
                        : (turnMap.containsKey("text") ? turnMap.get("text") : turnMap.get("content"));
                String message = msgObj == null ? "" : msgObj.toString().trim();
                if (message.isEmpty()) {
                    throw new ConversationValidationException("Turn " + i + " has an empty message");
                }
                if (message.length() > 20000) {
                    throw new ConversationValidationException("Turn " + i + " message exceeds 20000 characters");
                }
                OffsetDateTime turnTs = turnMap.get("timestamp") != null
                        ? parseTimestamp(turnMap.get("timestamp"))
                        : convTs;
                turns.add(new ConversationTurn(i, speaker, message, turnTs));
            }
        } else {
            String customerMsg = stringVal(rawPayload.get("customer_message"));
            String agentResp = stringVal(rawPayload.get("agent_response"));
            if ((customerMsg == null || customerMsg.isBlank()) && (agentResp == null || agentResp.isBlank())) {
                throw new ConversationValidationException(
                        "Conversation must include either 'turns' or 'customer_message' and 'agent_response'"
                );
            }
            if (agentResp == null || agentResp.isBlank()) {
                throw new ConversationValidationException("Missing or empty 'agent_response'");
            }
            if (agentResp.length() > 20000) {
                throw new ConversationValidationException("agent_response exceeds 20000 characters");
            }
            if (customerMsg != null && !customerMsg.isBlank()) {
                turns.add(new ConversationTurn(0, "customer", customerMsg, convTs));
            }
            turns.add(new ConversationTurn(turns.size(), "agent", agentResp, convTs));
        }

        boolean hasAgentTurn = turns.stream().anyMatch(t -> "agent".equals(t.speaker()));
        if (!hasAgentTurn) {
            throw new ConversationValidationException("Conversation must contain at least one agent turn to audit");
        }

        return new NormalizedConversation(conversationId, agentId, sessionId, convTs, turns, metadata);
    }

    private String stringVal(Object obj) {
        return obj == null ? null : obj.toString().trim();
    }

    private OffsetDateTime parseTimestamp(Object val) {
        if (val == null || val.toString().isBlank()) {
            return OffsetDateTime.now(ZoneOffset.UTC);
        }
        String raw = val.toString().trim();
        try {
            return OffsetDateTime.parse(raw);
        } catch (DateTimeParseException ignored) {
            try {
                return Instant.parse(raw).atOffset(ZoneOffset.UTC);
            } catch (DateTimeParseException ex) {
                throw new ConversationValidationException("Invalid ISO timestamp format: '" + raw + "'");
            }
        }
    }
}
