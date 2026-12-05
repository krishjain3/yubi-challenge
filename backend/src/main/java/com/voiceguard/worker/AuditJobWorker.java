package com.voiceguard.worker;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.ai.ConversationAnalyzer;
import com.voiceguard.audit.AuditService;
import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.AIAnalysisResult;
import com.voiceguard.dto.AuditDtos.RuleFinding;
import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.entity.AuditRecord;
import com.voiceguard.entity.PolicyRule;
import com.voiceguard.repository.AuditRecordRepository;
import com.voiceguard.risk.RiskScoringEngine;
import com.voiceguard.risk.RiskScoringEngine.ScoringOutcome;
import com.voiceguard.rules.DeterministicPolicyEngine;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class AuditJobWorker {

    private static final Logger log = LoggerFactory.getLogger(AuditJobWorker.class);

    public static class TransientAuditException extends RuntimeException {
        public TransientAuditException(String message) { super(message); }
    }

    public record WorkerExecutionResult(
            String conversationId,
            String processingStatus,
            boolean duplicate,
            boolean alreadyClaimed,
            String riskLevel,
            Double riskScore
    ) {}

    private final AuditRecordRepository auditRepo;
    private final DeterministicPolicyEngine policyEngine;
    private final ConversationAnalyzer defaultAnalyzer;
    private final RiskScoringEngine scoringEngine;
    private final AuditService auditService;
    private final VoiceGuardProperties properties;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate txTemplate;

    public AuditJobWorker(
            AuditRecordRepository auditRepo,
            DeterministicPolicyEngine policyEngine,
            ConversationAnalyzer defaultAnalyzer,
            RiskScoringEngine scoringEngine,
            AuditService auditService,
            VoiceGuardProperties properties,
            ObjectMapper objectMapper,
            PlatformTransactionManager txManager
    ) {
        this.auditRepo = auditRepo;
        this.policyEngine = policyEngine;
        this.defaultAnalyzer = defaultAnalyzer;
        this.scoringEngine = scoringEngine;
        this.auditService = auditService;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.txTemplate = new TransactionTemplate(txManager);
    }

    public WorkerExecutionResult executeAuditJob(String conversationId, String jobId) {
        return executeAuditJob(conversationId, jobId, defaultAnalyzer, null);
    }

    public WorkerExecutionResult executeAuditJob(
            String conversationId,
            String jobId,
            ConversationAnalyzer analyzerOverride,
            Integer leaseSecondsOverride
    ) {
        long startNs = System.nanoTime();
        int leaseSec = leaseSecondsOverride != null
                ? leaseSecondsOverride
                : properties.getQueue().getJobLeaseSeconds();
        String claimToken = (jobId != null && !jobId.isBlank())
                ? jobId
                : "worker-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        OffsetDateTime leaseUntil = now.plusSeconds(leaseSec);

        // 1. Atomic conditional lease claim / expired-lease recovery
        Integer claimedRows = txTemplate.execute(status ->
                auditRepo.atomicClaimOrRecoverJob(conversationId, now, leaseUntil, claimToken)
        );

        if (claimedRows == null || claimedRows == 0) {
            Optional<AuditRecord> current = txTemplate.execute(status -> auditRepo.findByConversationId(conversationId));
            if (current == null || current.isEmpty()) {
                log.warn("Worker job skipped: conversation_id={} not found", conversationId);
                return new WorkerExecutionResult(conversationId, "NOT_FOUND", false, false, null, null);
            }
            AuditRecord rec = current.get();
            log.info("Worker job skipped: conversation_id={} already in state={}", conversationId, rec.getProcessingStatus());
            return new WorkerExecutionResult(
                    conversationId,
                    rec.getProcessingStatus(),
                    true,
                    "PROCESSING".equals(rec.getProcessingStatus()),
                    null,
                    null
            );
        }

        // Load claimed record + active policies in short read transaction
        AuditRecord claimed = txTemplate.execute(status -> auditRepo.findByConversationId(conversationId).orElse(null));
        if (claimed == null) {
            return new WorkerExecutionResult(conversationId, "NOT_FOUND", false, false, null, null);
        }
        List<PolicyRule> rules = txTemplate.execute(status -> policyEngine.ensureDefaultPolicies());
        if (rules == null) rules = List.of();

        NormalizedConversation normalized = reconstructNormalized(claimed);

        // 2. Run deterministic rules + AI analysis outside any DB transaction
        try {
            List<RuleFinding> ruleFindings = policyEngine.evaluate(normalized, rules);
            AIAnalysisResult aiResult = analyzerOverride.analyze(normalized);
            ScoringOutcome outcome = scoringEngine.score(ruleFindings, aiResult);
            double durationMs = Math.round(((System.nanoTime() - startNs) / 1_000_000.0) * 1000.0) / 1000.0;

            OffsetDateTime completedAt = OffsetDateTime.now(ZoneOffset.UTC);
            Integer updated = txTemplate.execute(status -> auditRepo.atomicCompleteJob(
                    conversationId,
                    claimToken,
                    outcome.status(),
                    outcome.riskLevel(),
                    outcome.riskScore(),
                    outcome.violations().size(),
                    outcome.analysisMethod(),
                    aiResult.modelName(),
                    aiResult.confidence(),
                    durationMs,
                    auditService.toJson(outcome.violations()),
                    auditService.toJson(ruleFindings),
                    auditService.toJson(aiResult),
                    completedAt
            ));

            if (updated == null || updated == 0) {
                log.warn("Stale worker completion ignored for conversation_id={} claim={}", conversationId, claimToken);
                return new WorkerExecutionResult(conversationId, "STALE_LEASE", true, false, null, null);
            }

            log.info("Worker completed conversation_id={} risk={} score={} duration_ms={}",
                    conversationId, outcome.riskLevel(), outcome.riskScore(), durationMs);
            return new WorkerExecutionResult(
                    conversationId,
                    "COMPLETED",
                    false,
                    false,
                    outcome.riskLevel(),
                    outcome.riskScore()
            );
        } catch (TransientAuditException ex) {
            int maxAuto = properties.getQueue().getMaxAutoRetries();
            if (claimed.getRetryCount() < maxAuto) {
                String msg = "Automatic retry " + (claimed.getRetryCount() + 1) + "/" + maxAuto + ": " + ex.getMessage();
                markJobStatus(conversationId, "PENDING", msg, true, claimToken);
                throw ex;
            }
            markJobStatus(conversationId, "FAILED", "Max automatic retries exceeded: " + ex.getMessage(), false, claimToken);
            return new WorkerExecutionResult(conversationId, "FAILED", false, false, null, null);
        } catch (Exception ex) {
            log.error("Permanent worker error conversation_id={} err={}", conversationId, ex.getClass().getSimpleName());
            markJobStatus(conversationId, "FAILED", ex.getClass().getSimpleName() + ": " + ex.getMessage(), false, claimToken);
            return new WorkerExecutionResult(conversationId, "FAILED", false, false, null, null);
        }
    }

    public void markJobStatus(
            String conversationId,
            String newStatus,
            String errorMessage,
            boolean incrementRetry,
            String claimToken
    ) {
        String truncated = errorMessage == null ? null : errorMessage.substring(0, Math.min(500, errorMessage.length()));
        txTemplate.executeWithoutResult(status ->
                auditRepo.atomicMarkFailedOrPending(
                        conversationId,
                        newStatus,
                        truncated,
                        incrementRetry,
                        claimToken,
                        OffsetDateTime.now(ZoneOffset.UTC)
                )
        );
    }

    private NormalizedConversation reconstructNormalized(AuditRecord rec) {
        List<Map<String, Object>> rawTurns;
        try {
            rawTurns = objectMapper.readValue(rec.getTranscriptJson(), new TypeReference<>() {});
        } catch (Exception e) {
            rawTurns = List.of();
        }
        List<ConversationTurn> turns = rawTurns.stream()
                .map(t -> new ConversationTurn(
                        ((Number) t.getOrDefault("turn_index", 0)).intValue(),
                        String.valueOf(t.getOrDefault("speaker", "agent")),
                        String.valueOf(t.getOrDefault("message", "")),
                        rec.getConversationTimestamp()
                ))
                .toList();
        Map<String, Object> meta = Map.of();
        try {
            meta = objectMapper.readValue(rec.getMetadataJson(), new TypeReference<>() {});
        } catch (Exception ignored) {}

        return new NormalizedConversation(
                rec.getConversationId(),
                rec.getAgentId(),
                rec.getSessionId(),
                rec.getConversationTimestamp(),
                turns,
                meta
        );
    }
}
