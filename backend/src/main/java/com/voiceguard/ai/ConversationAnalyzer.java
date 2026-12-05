package com.voiceguard.ai;

import com.voiceguard.dto.AuditDtos.AIAnalysisResult;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;

public interface ConversationAnalyzer {
    AIAnalysisResult analyze(NormalizedConversation conversation);
}
