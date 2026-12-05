package com.voiceguard.queue;

import com.voiceguard.audit.AuditService;
import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.*;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.entity.AuditRecord;
import com.voiceguard.exception.ConversationValidationException;
import com.voiceguard.exception.InvalidRetryException;
import com.voiceguard.ingestion.ConversationNormalizer;
import com.voiceguard.repository.AuditRecordRepository;
import com.voiceguard.worker.AuditJobWorker;
import com.voiceguard.worker.AuditJobWorker.TransientAuditException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class QueueService {

    private static final Logger log = LoggerFactory.getLogger(QueueService.class);

    private final AuditRecordRepository auditRepo;
    private final ConversationNormalizer normalizer;
    private final AuditService auditService;
    private final AuditJobWorker worker;
    private final VoiceGuardProperties properties;
    private final StringRedisTemplate redisTemplate;
    private final ThreadPoolTaskExecutor workerExecutor;
    private final TransactionTemplate txTemplate;

    public QueueService(
            AuditRecordRepository auditRepo,
            ConversationNormalizer normalizer,
            AuditService auditService,
            AuditJobWorker worker,
            VoiceGuardProperties properties,
            StringRedisTemplate redisTemplate,
            @Qualifier("workerTaskExecutor") ThreadPoolTaskExecutor workerExecutor,
            PlatformTransactionManager txManager
    ) {
        this.auditRepo = auditRepo;
        this.normalizer = normalizer;
        this.auditService = auditService;
        this.worker = worker;
        this.properties = properties;
        this.redisTemplate = redisTemplate;
        this.workerExecutor = workerExecutor;
        this.txTemplate = new TransactionTemplate(txManager);
    }

    public JobSubmitResponse submitSingle(Map<String, Object> rawPayload) {
        NormalizedConversation normalized = normalizer.normalize(rawPayload);

        Optional<AuditRecord> existing = txTemplate.execute(status ->
                auditRepo.findByConversationId(normalized.conversationId())
        );
        if (existing != null && existing.isPresent()) {
            AuditRecord rec = existing.get();
            return new JobSubmitResponse(rec.getConversationId(), rec.getJobId(), rec.getProcessingStatus(), true);
        }

        String jobId = "job-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        AuditRecord pending = new AuditRecord();
        pending.setConversationId(normalized.conversationId());
        pending.setAgentId(normalized.agentId());
        pending.setSessionId(normalized.sessionId());
        pending.setConversationTimestamp(normalized.timestamp());
        pending.setProcessingStatus("PENDING");
        pending.setJobId(jobId);
        pending.setStatus("pending");
        pending.setRiskLevel("SAFE");
        pending.setRiskScore(0.0);
        pending.setViolationCount(0);
        pending.setAnalysisMethod("pending");
        pending.setModelName("pending");
        pending.setAiConfidence(0.0);
        pending.setProcessingDurationMs(0.0);
        pending.setTranscriptJson(auditService.serializeTranscript(normalized.turns()));
        pending.setMetadataJson(auditService.toJson(normalized.metadata()));

        try {
            txTemplate.executeWithoutResult(status -> auditRepo.saveAndFlush(pending));
        } catch (DataIntegrityViolationException ex) {
            Optional<AuditRecord> race = txTemplate.execute(status ->
                    auditRepo.findByConversationId(normalized.conversationId())
            );
            if (race != null && race.isPresent()) {
                AuditRecord rec = race.get();
                return new JobSubmitResponse(rec.getConversationId(), rec.getJobId(), rec.getProcessingStatus(), true);
            }
            throw ex;
        }

        String dispatchedJobId = dispatchJob(normalized.conversationId(), jobId);
        return new JobSubmitResponse(normalized.conversationId(), dispatchedJobId, "PENDING", false);
    }

    public AsyncBatchResponse submitBatch(List<Map<String, Object>> rawRecords) {
        List<JobSubmitResponse> jobs = new ArrayList<>();
        List<BatchErrorItem> errors = new ArrayList<>();
        int queuedCount = 0;
        int duplicateCount = 0;

        for (int i = 0; i < rawRecords.size(); i++) {
            Map<String, Object> rec = rawRecords.get(i);
            String convId = rec != null && rec.get("conversation_id") != null
                    ? rec.get("conversation_id").toString()
                    : null;
            try {
                JobSubmitResponse job = submitSingle(rec);
                jobs.add(job);
                if (job.duplicate()) duplicateCount++;
                else queuedCount++;
            } catch (ConversationValidationException ex) {
                log.warn("Batch async validation failed index={} conversation_id={} reason={}", i, convId, ex.getMessage());
                errors.add(new BatchErrorItem(i, convId, ex.getMessage()));
            } catch (Exception ex) {
                log.error("Batch async enqueue failed index={} conversation_id={}", i, convId, ex);
                String msg = ex.getMessage() != null && !ex.getMessage().isBlank()
                        ? ex.getClass().getSimpleName() + ": " + ex.getMessage()
                        : ex.getClass().getSimpleName();
                errors.add(new BatchErrorItem(i, convId, msg));
            }
        }

        return new AsyncBatchResponse(rawRecords.size(), queuedCount, duplicateCount, errors.size(), jobs, errors);
    }

    public JobSubmitResponse retryFailed(String conversationId) {
        Optional<AuditRecord> existingOpt = txTemplate.execute(status ->
                auditRepo.findByConversationId(conversationId)
        );
        if (existingOpt == null || existingOpt.isEmpty()) {
            return null;
        }

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        int maxManual = properties.getQueue().getMaxManualRetries();
        Integer updated = txTemplate.execute(status ->
                auditRepo.atomicManualRetry(conversationId, maxManual, now)
        );

        if (updated == null || updated == 0) {
            AuditRecord latest = txTemplate.execute(status ->
                    auditRepo.findByConversationId(conversationId).orElse(null)
            );
            if (latest == null) return null;
            switch (latest.getProcessingStatus()) {
                case "PROCESSING" -> throw new InvalidRetryException(
                        "Cannot retry conversation '" + conversationId + "' while it is actively PROCESSING.",
                        HttpStatus.CONFLICT);
                case "PENDING" -> throw new InvalidRetryException(
                        "Conversation '" + conversationId + "' is already PENDING in the queue.",
                        HttpStatus.CONFLICT);
                case "COMPLETED" -> throw new InvalidRetryException(
                        "Conversation '" + conversationId + "' is already COMPLETED and cannot be retried.",
                        HttpStatus.CONFLICT);
                default -> throw new InvalidRetryException(
                        "Maximum manual retry limit (" + maxManual + ") reached for '" + conversationId + "'.",
                        HttpStatus.BAD_REQUEST);
            }
        }

        String jobId = dispatchJob(conversationId);
        return new JobSubmitResponse(conversationId, jobId, "PENDING", false);
    }

    public List<String> recoverExpiredJobs() {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        List<String> expiredIds = txTemplate.execute(status ->
                auditRepo.findExpiredProcessingConversationIds(now)
        );
        if (expiredIds == null || expiredIds.isEmpty()) {
            return List.of();
        }
        List<String> recovered = new ArrayList<>();
        for (String cid : expiredIds) {
            Integer res = txTemplate.execute(status -> auditRepo.atomicResetExpiredLease(cid, now));
            if (res != null && res == 1) {
                recovered.add(cid);
                dispatchJob(cid);
            }
        }
        return recovered;
    }

    public String dispatchJob(String conversationId) {
        String jobId = "job-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return dispatchJob(conversationId, jobId);
    }

    public String dispatchJob(String conversationId, String jobId) {
        if (properties.getQueue().isRedisEnabled()) {
            try {
                redisTemplate.opsForStream().add(
                        properties.getQueue().getStreamKey(),
                        Map.of("conversation_id", conversationId, "job_id", jobId)
                );
                return jobId;
            } catch (Exception ex) {
                log.warn("Redis stream unavailable ({}); falling back to local ThreadPoolTaskExecutor.",
                        ex.getClass().getSimpleName());
            }
        }

        String localId = (jobId != null && !jobId.isBlank())
                ? jobId
                : "local-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        workerExecutor.submit(() -> executeWithLocalRetry(conversationId, localId));
        return localId;
    }

    private void executeWithLocalRetry(String conversationId, String jobId) {
        try {
            worker.executeAuditJob(conversationId, jobId);
        } catch (TransientAuditException ex) {
            log.info("Re-queuing conversation_id={} after transient failure", conversationId);
            dispatchJob(conversationId);
        }
    }
}
