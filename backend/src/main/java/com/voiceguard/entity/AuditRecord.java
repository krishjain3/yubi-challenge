package com.voiceguard.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

@Entity
@Table(name = "audit_records")
public class AuditRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "conversation_id", nullable = false, unique = true, length = 128)
    private String conversationId;

    @Column(name = "agent_id", nullable = false, length = 128)
    private String agentId;

    @Column(name = "session_id", nullable = false, length = 128)
    private String sessionId;

    @Column(name = "conversation_timestamp", nullable = false)
    private OffsetDateTime conversationTimestamp;

    @Column(name = "processing_status", nullable = false, length = 24)
    private String processingStatus = "COMPLETED";

    @Column(name = "job_id", length = 128)
    private String jobId;

    @Column(name = "claimed_at")
    private OffsetDateTime claimedAt;

    @Column(name = "lease_expires_at")
    private OffsetDateTime leaseExpiresAt;

    @Column(name = "claimed_by", length = 128)
    private String claimedBy;

    @Column(name = "retry_count", nullable = false)
    private int retryCount = 0;

    @Column(name = "manual_retry_count", nullable = false)
    private int manualRetryCount = 0;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "status", nullable = false, length = 32)
    private String status = "pending";

    @Column(name = "risk_level", nullable = false, length = 16)
    private String riskLevel = "SAFE";

    @Column(name = "risk_score", nullable = false)
    private double riskScore = 0.0;

    @Column(name = "violation_count", nullable = false)
    private int violationCount = 0;

    @Column(name = "analysis_method", nullable = false, length = 64)
    private String analysisMethod = "pending";

    @Column(name = "model_name", nullable = false, length = 128)
    private String modelName = "pending";

    @Column(name = "ai_confidence", nullable = false)
    private double aiConfidence = 0.0;

    @Column(name = "processing_duration_ms", nullable = false)
    private double processingDurationMs = 0.0;

    @Column(name = "transcript_json", nullable = false, columnDefinition = "TEXT")
    private String transcriptJson = "[]";

    @Column(name = "violations_json", nullable = false, columnDefinition = "TEXT")
    private String violationsJson = "[]";

    @Column(name = "rule_findings_json", nullable = false, columnDefinition = "TEXT")
    private String ruleFindingsJson = "[]";

    @Column(name = "ai_findings_json", nullable = false, columnDefinition = "TEXT")
    private String aiFindingsJson = "{}";

    @Column(name = "metadata_json", nullable = false, columnDefinition = "TEXT")
    private String metadataJson = "{}";

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = OffsetDateTime.now(ZoneOffset.UTC);
    }

    public Long getId() { return id; }
    public String getConversationId() { return conversationId; }
    public void setConversationId(String conversationId) { this.conversationId = conversationId; }
    public String getAgentId() { return agentId; }
    public void setAgentId(String agentId) { this.agentId = agentId; }
    public String getSessionId() { return sessionId; }
    public void setSessionId(String sessionId) { this.sessionId = sessionId; }
    public OffsetDateTime getConversationTimestamp() { return conversationTimestamp; }
    public void setConversationTimestamp(OffsetDateTime conversationTimestamp) { this.conversationTimestamp = conversationTimestamp; }
    public String getProcessingStatus() { return processingStatus; }
    public void setProcessingStatus(String processingStatus) { this.processingStatus = processingStatus; }
    public String getJobId() { return jobId; }
    public void setJobId(String jobId) { this.jobId = jobId; }
    public OffsetDateTime getClaimedAt() { return claimedAt; }
    public void setClaimedAt(OffsetDateTime claimedAt) { this.claimedAt = claimedAt; }
    public OffsetDateTime getLeaseExpiresAt() { return leaseExpiresAt; }
    public void setLeaseExpiresAt(OffsetDateTime leaseExpiresAt) { this.leaseExpiresAt = leaseExpiresAt; }
    public String getClaimedBy() { return claimedBy; }
    public void setClaimedBy(String claimedBy) { this.claimedBy = claimedBy; }
    public int getRetryCount() { return retryCount; }
    public void setRetryCount(int retryCount) { this.retryCount = retryCount; }
    public int getManualRetryCount() { return manualRetryCount; }
    public void setManualRetryCount(int manualRetryCount) { this.manualRetryCount = manualRetryCount; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getRiskLevel() { return riskLevel; }
    public void setRiskLevel(String riskLevel) { this.riskLevel = riskLevel; }
    public double getRiskScore() { return riskScore; }
    public void setRiskScore(double riskScore) { this.riskScore = riskScore; }
    public int getViolationCount() { return violationCount; }
    public void setViolationCount(int violationCount) { this.violationCount = violationCount; }
    public String getAnalysisMethod() { return analysisMethod; }
    public void setAnalysisMethod(String analysisMethod) { this.analysisMethod = analysisMethod; }
    public String getModelName() { return modelName; }
    public void setModelName(String modelName) { this.modelName = modelName; }
    public double getAiConfidence() { return aiConfidence; }
    public void setAiConfidence(double aiConfidence) { this.aiConfidence = aiConfidence; }
    public double getProcessingDurationMs() { return processingDurationMs; }
    public void setProcessingDurationMs(double processingDurationMs) { this.processingDurationMs = processingDurationMs; }
    public String getTranscriptJson() { return transcriptJson; }
    public void setTranscriptJson(String transcriptJson) { this.transcriptJson = transcriptJson; }
    public String getViolationsJson() { return violationsJson; }
    public void setViolationsJson(String violationsJson) { this.violationsJson = violationsJson; }
    public String getRuleFindingsJson() { return ruleFindingsJson; }
    public void setRuleFindingsJson(String ruleFindingsJson) { this.ruleFindingsJson = ruleFindingsJson; }
    public String getAiFindingsJson() { return aiFindingsJson; }
    public void setAiFindingsJson(String aiFindingsJson) { this.aiFindingsJson = aiFindingsJson; }
    public String getMetadataJson() { return metadataJson; }
    public void setMetadataJson(String metadataJson) { this.metadataJson = metadataJson; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
