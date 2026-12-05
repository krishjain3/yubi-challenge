package com.voiceguard.dto;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class ConversationDtos {

    private ConversationDtos() {}

    public record ConversationTurn(
            int turnIndex,
            String speaker,
            String message,
            OffsetDateTime timestamp
    ) {}

    public record NormalizedConversation(
            String conversationId,
            String agentId,
            String sessionId,
            OffsetDateTime timestamp,
            List<ConversationTurn> turns,
            Map<String, Object> metadata
    ) {
        public List<ConversationTurn> agentTurns() {
            return turns.stream().filter(t -> "agent".equals(t.speaker())).toList();
        }

        public List<ConversationTurn> customerTurns() {
            return turns.stream().filter(t -> "customer".equals(t.speaker())).toList();
        }
    }

    public record BatchConversationRequest(
            List<Map<String, Object>> conversations
    ) {}
}
