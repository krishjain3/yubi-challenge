package com.voiceguard.ingestion;

import com.voiceguard.ai.ConversationAnalyzer;
import com.voiceguard.audit.AuditService;
import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.AuditReportResponse;
import com.voiceguard.dto.AuditDtos.BatchErrorItem;
import com.voiceguard.dto.AuditDtos.BatchProcessResponse;
import com.voiceguard.exception.ConversationValidationException;
import com.voiceguard.exception.FileIngestionException;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;

@Service
public class IngestionService {

    private static final Logger log = LoggerFactory.getLogger(IngestionService.class);

    private final AuditService auditService;
    private final VoiceGuardProperties properties;
    private final ExecutorService executor;

    public IngestionService(
            AuditService auditService,
            VoiceGuardProperties properties,
            @Qualifier("batchAnalysisExecutor") ExecutorService executor
    ) {
        this.auditService = auditService;
        this.properties = properties;
        this.executor = executor;
    }

    public BatchProcessResponse processBatch(List<Map<String, Object>> rawRecords) {
        return processBatch(rawRecords, null);
    }

    public BatchProcessResponse processBatch(
            List<Map<String, Object>> rawRecords,
            ConversationAnalyzer customAnalyzer
    ) {
        if (rawRecords.size() > properties.getMaxBatchRecords()) {
            throw new FileIngestionException(
                    "Batch size " + rawRecords.size() + " exceeds limit of " + properties.getMaxBatchRecords() + " records"
            );
        }

        Semaphore semaphore = new Semaphore(Math.max(1, properties.getBatchConcurrencyLimit()));
        List<AuditReportResponse> results = Collections.synchronizedList(new ArrayList<>());
        List<BatchErrorItem> errors = Collections.synchronizedList(new ArrayList<>());
        AtomicInteger duplicateCount = new AtomicInteger(0);

        List<CompletableFuture<Void>> futures = new ArrayList<>(rawRecords.size());
        for (int i = 0; i < rawRecords.size(); i++) {
            final int idx = i;
            final Map<String, Object> payload = rawRecords.get(i);
            futures.add(CompletableFuture.runAsync(() -> {
                String convId = payload != null && payload.get("conversation_id") != null
                        ? payload.get("conversation_id").toString()
                        : null;
                boolean acquired = false;
                try {
                    semaphore.acquire();
                    acquired = true;
                    AuditReportResponse report = customAnalyzer != null
                            ? auditService.processConversation(payload, customAnalyzer)
                            : auditService.processConversation(payload);
                    results.add(report);
                    if (report.duplicate()) {
                        duplicateCount.incrementAndGet();
                    }
                } catch (ConversationValidationException ex) {
                    errors.add(new BatchErrorItem(idx, convId, ex.getMessage()));
                } catch (Exception ex) {
                    log.warn("Batch item failed index={} conversation_id={} err={}",
                            idx, convId, ex.getClass().getSimpleName());
                    errors.add(new BatchErrorItem(idx, convId, "Processing failure: " + ex.getClass().getSimpleName()));
                } finally {
                    if (acquired) {
                        semaphore.release();
                    }
                }
            }, executor));
        }

        CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).join();

        int dups = duplicateCount.get();
        return new BatchProcessResponse(
                rawRecords.size(),
                results.size() - dups,
                dups,
                errors.size(),
                results,
                errors
        );
    }
}
