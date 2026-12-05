package com.voiceguard.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class AuditDtos {

    private AuditDtos() {}

    public record ViolationDetail(
            String category,
            String severity,
            String source,
            String ruleId,
            Integer turnIndex,
            String message,
            String evidence,
            String explanation,
            String suggestedCorrection
    ) {}

    public record RuleFinding(
            String ruleId,
            String ruleName,
            String category,
            String severity,
            @JsonProperty("is_critical") boolean isCritical,
            int turnIndex,
            String evidence,
            String explanation,
            String suggestedCorrection
    ) {}

    public record AIFindingItem(
            String category,
            String severity,
            Integer turnIndex,
            String message,
            String evidence,
            String explanation,
            String suggestedCorrection
    ) {}

    public record AIAnalysisResult(
            String analysisMethod,
            String modelName,
            @JsonProperty("is_safe") boolean isSafe,
            double confidence,
            List<AIFindingItem> findings,
            String summary,
            String fallbackReason
    ) {}

    public record AuditReportResponse(
            String conversationId,
            String agentId,
            String sessionId,
            OffsetDateTime timestamp,
            String processingStatus,
            String jobId,
            OffsetDateTime claimedAt,
            OffsetDateTime leaseExpiresAt,
            int retryCount,
            int manualRetryCount,
            String errorMessage,
            String status,
            String riskLevel,
            double riskScore,
            int violationCount,
            List<ViolationDetail> violations,
            List<RuleFinding> ruleFindings,
            AIAnalysisResult aiFindings,
            List<Map<String, Object>> transcript,
            String analysisMethod,
            String modelName,
            double confidence,
            double processingDurationMs,
            Map<String, Object> metadata,
            boolean duplicate,
            OffsetDateTime createdAt,
            OffsetDateTime updatedAt
    ) {}

    public record BatchErrorItem(int index, String conversationId, String error) {}

    public record BatchProcessResponse(
            int totalReceived,
            int processedCount,
            int duplicateCount,
            int failedCount,
            List<AuditReportResponse> results,
            List<BatchErrorItem> errors
    ) {}

    public record JobSubmitResponse(
            String conversationId,
            String jobId,
            String processingStatus,
            boolean duplicate
    ) {}

    public record AsyncBatchResponse(
            int totalReceived,
            int queuedCount,
            int duplicateCount,
            int failedCount,
            List<JobSubmitResponse> jobs,
            List<BatchErrorItem> errors
    ) {}

    public record AuditStatusResponse(
            String conversationId,
            String jobId,
            String processingStatus,
            int retryCount,
            int manualRetryCount,
            OffsetDateTime claimedAt,
            OffsetDateTime leaseExpiresAt,
            String errorMessage,
            String riskLevel,
            OffsetDateTime updatedAt
    ) {}

    public record QueueStatusSummary(
            int pending,
            int processing,
            int completed,
            int failed,
            int total
    ) {}

    public record PaginatedAuditsResponse(
            List<AuditReportResponse> items,
            long total,
            int page,
            int pageSize
    ) {}

    public record PolicyRuleResponse(
            String ruleId,
            String name,
            String description,
            String category,
            String severity,
            @JsonProperty("is_critical") boolean isCritical,
            boolean enabled,
            List<String> patterns,
            String suggestedCorrection,
            OffsetDateTime updatedAt
    ) {}

    public record PolicyRuleUpdate(
            Boolean enabled,
            String description,
            String suggestedCorrection
    ) {}

    public record HealthResponse(
            String status,
            String service,
            String version,
            String database,
            String aiProvider,
            String llmModel,
            String redisStatus
    ) {}

    public record PerformanceMetricsResponse(
            int sampleCount,
            double avgLatencyMs,
            @JsonProperty("p50_latency_ms") double p50LatencyMs,
            @JsonProperty("p95_latency_ms") double p95LatencyMs,
            @JsonProperty("p99_latency_ms") double p99LatencyMs,
            double observedSingleWorkerRps,
            int dailyTargetCalls,
            double dailyTargetAvgRps,
            List<Map<String, Object>> benchmarkRuns
    ) {}
}
