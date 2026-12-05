package com.voiceguard.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.analytics.AnalyticsService;
import com.voiceguard.audit.AuditService;
import com.voiceguard.dto.AuditDtos.*;
import com.voiceguard.entity.AuditRecord;
import com.voiceguard.exception.ResourceNotFoundException;
import com.voiceguard.queue.QueueService;
import com.voiceguard.repository.AuditRecordRepository;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
public class AuditController {

    private final AuditService auditService;
    private final AuditRecordRepository auditRepo;
    private final QueueService queueService;
    private final AnalyticsService analyticsService;
    private final ObjectMapper objectMapper;

    public AuditController(
            AuditService auditService,
            AuditRecordRepository auditRepo,
            QueueService queueService,
            AnalyticsService analyticsService,
            ObjectMapper objectMapper
    ) {
        this.auditService = auditService;
        this.auditRepo = auditRepo;
        this.queueService = queueService;
        this.analyticsService = analyticsService;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/api/audits")
    public PaginatedAuditsResponse listAudits(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(name = "page_size", defaultValue = "20") int pageSize,
            @RequestParam(required = false) String search,
            @RequestParam(name = "risk_level", required = false) String riskLevel,
            @RequestParam(required = false) String status,
            @RequestParam(name = "processing_status", required = false) String processingStatus,
            @RequestParam(name = "agent_id", required = false) String agentId,
            @RequestParam(required = false) String category
    ) {
        int safePage = Math.max(1, page);
        int safeSize = Math.max(1, Math.min(100, pageSize));
        return auditService.listAudits(safePage, safeSize, search, riskLevel, status, processingStatus, agentId, category);
    }

    @GetMapping("/api/audits/export")
    public ResponseEntity<byte[]> exportAudits(
            @RequestParam(defaultValue = "json") String format,
            @RequestParam(name = "risk_level", required = false) String riskLevel,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String search
    ) throws Exception {
        List<AuditRecord> records = auditService.listAllForExport(riskLevel, category, search);

        if ("json".equalsIgnoreCase(format)) {
            List<AuditReportResponse> payload = records.stream()
                    .map(r -> auditService.toResponse(r, false))
                    .toList();
            byte[] bytes = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(payload);
            return ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=voiceguard_audits.json")
                    .body(bytes);
        }

        StringWriter sw = new StringWriter();
        try (CSVPrinter printer = new CSVPrinter(sw, CSVFormat.DEFAULT.builder()
                .setHeader(
                        "conversation_id", "agent_id", "session_id", "timestamp",
                        "processing_status", "status", "risk_level", "risk_score",
                        "violation_count", "categories", "analysis_method",
                        "model_name", "processing_duration_ms"
                ).build())) {
            for (AuditRecord r : records) {
                String cats = auditService.parseViolations(r.getViolationsJson()).stream()
                        .map(ViolationDetail::category)
                        .distinct()
                        .sorted()
                        .reduce((a, b) -> a + ";" + b)
                        .orElse("");
                printer.printRecord(
                        r.getConversationId(),
                        r.getAgentId(),
                        r.getSessionId(),
                        r.getConversationTimestamp().toString(),
                        r.getProcessingStatus(),
                        r.getStatus(),
                        r.getRiskLevel(),
                        r.getRiskScore(),
                        r.getViolationCount(),
                        cats,
                        r.getAnalysisMethod(),
                        r.getModelName(),
                        r.getProcessingDurationMs()
                );
            }
        }
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("text/csv"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=voiceguard_audits.csv")
                .body(sw.toString().getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping("/api/audits/{conversationId}")
    public AuditReportResponse getAuditDetail(@PathVariable String conversationId) {
        return auditService.getAuditDetail(conversationId);
    }

    @GetMapping("/api/audits/{conversationId}/status")
    public AuditStatusResponse getAuditStatus(@PathVariable String conversationId) {
        AuditRecord r = auditRepo.findByConversationId(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation '" + conversationId + "' not found."));
        return new AuditStatusResponse(
                r.getConversationId(),
                r.getJobId(),
                r.getProcessingStatus(),
                r.getRetryCount(),
                r.getManualRetryCount(),
                r.getClaimedAt(),
                r.getLeaseExpiresAt(),
                r.getErrorMessage(),
                "COMPLETED".equals(r.getProcessingStatus()) ? r.getRiskLevel() : null,
                r.getUpdatedAt()
        );
    }

    @PostMapping("/api/audits/{conversationId}/retry")
    public JobSubmitResponse retryAuditJob(@PathVariable String conversationId) {
        JobSubmitResponse res = queueService.retryFailed(conversationId);
        if (res == null) {
            throw new ResourceNotFoundException("Conversation '" + conversationId + "' not found.");
        }
        return res;
    }

    @GetMapping("/api/violations")
    public Map<String, Object> listViolations(
            @RequestParam(required = false) String severity,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String search
    ) {
        return auditService.listViolations(severity, category, search);
    }

    @GetMapping("/api/jobs/status")
    public QueueStatusSummary getQueueStatus() {
        return analyticsService.getQueueStatus();
    }

    @PostMapping("/api/jobs/recover-expired")
    public Map<String, Object> recoverExpired() {
        List<String> recovered = queueService.recoverExpiredJobs();
        return Map.of("recovered_count", recovered.size(), "conversation_ids", recovered);
    }
}
