package com.voiceguard.ingestion;

import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.exception.ConversationValidationException;
import java.time.Instant;
import java.time.LocalDateTime;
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

        String conversationId = firstNonBlankString(rawPayload, "conversation_id", "conversationId");
        if (conversationId == null || conversationId.isBlank()) {
            throw new ConversationValidationException("conversation_id: Field is required and cannot be empty");
        }
        if (conversationId.length() > 128) {
            throw new ConversationValidationException("conversation_id exceeds max length of 128");
        }

        String agentId = firstNonBlankString(rawPayload, "agent_id", "agentId");
        if (agentId == null || agentId.isBlank()) {
            agentId = "agent-unknown";
        }

        String sessionId = firstNonBlankString(rawPayload, "session_id", "sessionId");
        if (sessionId == null || sessionId.isBlank()) {
            sessionId = "sess-" + conversationId;
        }

        OffsetDateTime convTs = parseTimestamp(rawPayload.get("timestamp"));
        Map<String, Object> metadata = rawPayload.get("metadata") instanceof Map<?, ?> m
                ? (Map<String, Object>) m
                : Collections.emptyMap();

        List<ConversationTurn> turns = new ArrayList<>();
        Object rawTurns = firstPresent(
                rawPayload,
                "turns", "transcript", "messages", "dialogue", "utterances", "exchanges", "chat", "conversation"
        );

        if (rawTurns != null) {
            if (rawTurns instanceof String rawText) {
                parseTextTranscript(rawText, convTs, turns);
            } else {
                if (!(rawTurns instanceof List<?> turnList) || turnList.isEmpty()) {
                    throw new ConversationValidationException("Multi-turn conversation 'turns' must be a non-empty list");
                }
                for (int i = 0; i < turnList.size(); i++) {
                    Object item = turnList.get(i);
                    if (!(item instanceof Map<?, ?> turnMap)) {
                        throw new ConversationValidationException("Turn " + i + " must be an object with speaker and message");
                    }
                    Object speakerObj = turnMap.containsKey("speaker") ? turnMap.get("speaker")
                            : (turnMap.containsKey("role") ? turnMap.get("role") : turnMap.get("sender"));
                    String speakerRaw = speakerObj == null ? "" : speakerObj.toString().trim().toLowerCase(Locale.ROOT);
                    String speaker = normalizeSpeaker(speakerRaw, i);

                    Object msgObj = turnMap.containsKey("message") ? turnMap.get("message")
                            : (turnMap.containsKey("text") ? turnMap.get("text")
                            : (turnMap.containsKey("content") ? turnMap.get("content") : turnMap.get("utterance")));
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
            }
        } else {
            String customerMsg = firstNonBlankString(
                    rawPayload,
                    "customer_message", "customerMessage", "user_message", "userMessage", "caller_message", "callerMessage"
            );
            String agentResp = firstNonBlankString(
                    rawPayload,
                    "agent_response", "agentResponse", "agent_message", "agentMessage",
                    "assistant_response", "assistantResponse", "bot_response", "botResponse", "response"
            );
            if ((customerMsg == null || customerMsg.isBlank()) && (agentResp == null || agentResp.isBlank())) {
                throw new ConversationValidationException(
                        "Conversation must include either 'turns'/'transcript' or 'customer_message' and 'agent_response'"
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

    private void parseTextTranscript(String rawText, OffsetDateTime convTs, List<ConversationTurn> turns) {
        if (rawText == null || rawText.isBlank()) {
            throw new ConversationValidationException("Transcript text cannot be empty");
        }
        String[] lines = rawText.split("\\r?\\n");
        int idx = 0;
        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()) continue;
            int colonIdx = trimmed.indexOf(':');
            if (colonIdx > 0 && colonIdx < 32) {
                String prefix = trimmed.substring(0, colonIdx).trim().toLowerCase(Locale.ROOT);
                String msg = trimmed.substring(colonIdx + 1).trim();
                if (!msg.isEmpty()) {
                    if (Set.of("user", "caller", "customer", "client", "human").contains(prefix)) {
                        turns.add(new ConversationTurn(idx++, "customer", msg, convTs));
                        continue;
                    }
                    if (Set.of("agent", "assistant", "bot", "voice_agent", "ai", "representative").contains(prefix)) {
                        turns.add(new ConversationTurn(idx++, "agent", msg, convTs));
                        continue;
                    }
                }
            }
            if (!turns.isEmpty()) {
                ConversationTurn prev = turns.get(turns.size() - 1);
                turns.set(turns.size() - 1, new ConversationTurn(prev.turnIndex(), prev.speaker(), prev.message() + "\n" + trimmed, convTs));
            }
        }
        if (turns.isEmpty()) {
            throw new ConversationValidationException(
                    "Conversation must include either 'turns'/'transcript' or 'customer_message' and 'agent_response'"
            );
        }
    }

    private String normalizeSpeaker(String speakerRaw, int index) {
        if (Set.of("user", "caller", "customer", "client", "human").contains(speakerRaw)) {
            return "customer";
        }
        if (Set.of("agent", "assistant", "bot", "voice_agent", "ai", "representative").contains(speakerRaw)) {
            return "agent";
        }
        throw new ConversationValidationException(
                "Turn " + index + " has invalid speaker '" + speakerRaw + "'. Expected 'customer' or 'agent'."
        );
    }

    private Object firstPresent(Map<String, Object> map, String... keys) {
        for (String key : keys) {
            if (map.containsKey(key) && map.get(key) != null) {
                return map.get(key);
            }
        }
        return null;
    }

    private String firstNonBlankString(Map<String, Object> map, String... keys) {
        for (String key : keys) {
            Object obj = map.get(key);
            if (obj != null) {
                String val = obj.toString().trim();
                if (!val.isEmpty()) {
                    return val;
                }
            }
        }
        return null;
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
            } catch (DateTimeParseException ignored2) {
                try {
                    return LocalDateTime.parse(raw).atOffset(ZoneOffset.UTC);
                } catch (DateTimeParseException ex) {
                    throw new ConversationValidationException("Invalid ISO timestamp format: '" + raw + "'");
                }
            }
        }
    }
}
