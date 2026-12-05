package com.voiceguard.repository;

import com.voiceguard.entity.AuditRecord;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuditRecordRepository extends JpaRepository<AuditRecord, Long>, JpaSpecificationExecutor<AuditRecord> {

    Optional<AuditRecord> findByConversationId(String conversationId);

    List<AuditRecord> findAllByOrderByCreatedAtDesc();

    @Query("SELECT a.processingStatus, COUNT(a) FROM AuditRecord a GROUP BY a.processingStatus")
    List<Object[]> countGroupedByProcessingStatus();

    @Query("SELECT a.processingDurationMs FROM AuditRecord a WHERE a.processingStatus = 'COMPLETED'")
    List<Double> findCompletedDurations();

    @Query("SELECT a.conversationId FROM AuditRecord a WHERE a.processingStatus = 'PROCESSING' AND a.leaseExpiresAt IS NOT NULL AND a.leaseExpiresAt < :now")
    List<String> findExpiredProcessingConversationIds(@Param("now") OffsetDateTime now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE AuditRecord a
        SET a.processingStatus = 'PROCESSING',
            a.claimedAt = :now,
            a.leaseExpiresAt = :leaseUntil,
            a.claimedBy = :claimToken,
            a.jobId = :claimToken,
            a.errorMessage = null,
            a.updatedAt = :now
        WHERE a.conversationId = :conversationId
          AND (a.processingStatus = 'PENDING'
               OR (a.processingStatus = 'PROCESSING' AND a.leaseExpiresAt IS NOT NULL AND a.leaseExpiresAt < :now))
        """)
    int atomicClaimOrRecoverJob(
            @Param("conversationId") String conversationId,
            @Param("now") OffsetDateTime now,
            @Param("leaseUntil") OffsetDateTime leaseUntil,
            @Param("claimToken") String claimToken);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE AuditRecord a
        SET a.processingStatus = 'COMPLETED',
            a.leaseExpiresAt = null,
            a.status = :status,
            a.riskLevel = :riskLevel,
            a.riskScore = :riskScore,
            a.violationCount = :violationCount,
            a.analysisMethod = :analysisMethod,
            a.modelName = :modelName,
            a.aiConfidence = :aiConfidence,
            a.processingDurationMs = :durationMs,
            a.violationsJson = :violationsJson,
            a.ruleFindingsJson = :ruleFindingsJson,
            a.aiFindingsJson = :aiFindingsJson,
            a.errorMessage = null,
            a.updatedAt = :now
        WHERE a.conversationId = :conversationId
          AND a.processingStatus = 'PROCESSING'
          AND a.claimedBy = :claimToken
        """)
    int atomicCompleteJob(
            @Param("conversationId") String conversationId,
            @Param("claimToken") String claimToken,
            @Param("status") String status,
            @Param("riskLevel") String riskLevel,
            @Param("riskScore") double riskScore,
            @Param("violationCount") int violationCount,
            @Param("analysisMethod") String analysisMethod,
            @Param("modelName") String modelName,
            @Param("aiConfidence") double aiConfidence,
            @Param("durationMs") double durationMs,
            @Param("violationsJson") String violationsJson,
            @Param("ruleFindingsJson") String ruleFindingsJson,
            @Param("aiFindingsJson") String aiFindingsJson,
            @Param("now") OffsetDateTime now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE AuditRecord a
        SET a.processingStatus = 'PENDING',
            a.manualRetryCount = a.manualRetryCount + 1,
            a.claimedAt = null,
            a.leaseExpiresAt = null,
            a.claimedBy = null,
            a.errorMessage = null,
            a.updatedAt = :now
        WHERE a.conversationId = :conversationId
          AND a.processingStatus = 'FAILED'
          AND a.manualRetryCount < :maxManualRetries
        """)
    int atomicManualRetry(
            @Param("conversationId") String conversationId,
            @Param("maxManualRetries") int maxManualRetries,
            @Param("now") OffsetDateTime now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE AuditRecord a
        SET a.processingStatus = 'PENDING',
            a.leaseExpiresAt = null,
            a.claimedBy = null,
            a.errorMessage = 'Recovered from expired worker lease',
            a.updatedAt = :now
        WHERE a.conversationId = :conversationId
          AND a.processingStatus = 'PROCESSING'
          AND a.leaseExpiresAt IS NOT NULL
          AND a.leaseExpiresAt < :now
        """)
    int atomicResetExpiredLease(
            @Param("conversationId") String conversationId,
            @Param("now") OffsetDateTime now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE AuditRecord a
        SET a.processingStatus = :newStatus,
            a.status = CASE WHEN :newStatus = 'FAILED' THEN 'failed' ELSE a.status END,
            a.leaseExpiresAt = null,
            a.errorMessage = :errorMessage,
            a.retryCount = CASE WHEN :incrementRetry = true THEN a.retryCount + 1 ELSE a.retryCount END,
            a.updatedAt = :now
        WHERE a.conversationId = :conversationId
          AND a.processingStatus <> 'COMPLETED'
          AND (:claimToken IS NULL OR a.claimedBy = :claimToken OR a.claimedBy IS NULL)
        """)
    int atomicMarkFailedOrPending(
            @Param("conversationId") String conversationId,
            @Param("newStatus") String newStatus,
            @Param("errorMessage") String errorMessage,
            @Param("incrementRetry") boolean incrementRetry,
            @Param("claimToken") String claimToken,
            @Param("now") OffsetDateTime now);
}
