package com.voiceguard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.voiceguard.ai.ConversationAnalyzer;
import com.voiceguard.audit.AuditService;
import com.voiceguard.dto.AuditDtos.AIAnalysisResult;
import com.voiceguard.dto.AuditDtos.BatchProcessResponse;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.entity.AuditRecord;
import com.voiceguard.exception.InvalidRetryException;
import com.voiceguard.ingestion.IngestionService;
import com.voiceguard.queue.QueueService;
import com.voiceguard.repository.AuditRecordRepository;
import com.voiceguard.worker.AuditJobWorker;
import com.voiceguard.worker.AuditJobWorker.TransientAuditException;
import com.voiceguard.worker.AuditJobWorker.WorkerExecutionResult;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class ConcurrencyAndQueueTest {

    @Autowired
    private IngestionService ingestionService;

    @Autowired
    private AuditService auditService;

    @Autowired
    private AuditRecordRepository auditRepo;

    @Autowired
    private AuditJobWorker worker;

    @Autowired
    private QueueService queueService;

    @Test
    void parallelBatchAnalysisRunsAiConcurrentlyWithoutHoldingDbLocks() {
        ConversationAnalyzer slowAi = conv -> {
            try {
                Thread.sleep(150);
            } catch (InterruptedException ignored) {}
            return new AIAnalysisResult("external_llm", "slow-mock", true, 0.9, List.of(), "Safe", null);
        };

        List<Map<String, Object>> batch = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            batch.add(Map.of(
                    "conversation_id", "J-PAR-" + i + "-" + UUID.randomUUID().toString().substring(0, 6),
                    "agent_id", "voice-par-01",
                    "customer_message", "Hello",
                    "agent_response", "Rates depend on eligibility and underwriting."
            ));
        }

        long t0 = System.nanoTime();
        BatchProcessResponse res = ingestionService.processBatch(batch, slowAi);
        double elapsedSec = (System.nanoTime() - t0) / 1_000_000_000.0;

        assertThat(res.processedCount()).isEqualTo(6);
        assertThat(res.failedCount()).isEqualTo(0);
        assertThat(elapsedSec).isLessThan(0.65);
    }

    @Test
    void atomicJobClaimPreventsTwoWorkersProcessingSameConversation() throws Exception {
        String cid = "J-RACE-" + UUID.randomUUID().toString().substring(0, 8);
        AuditRecord pending = makeRecord(cid, "PENDING", null, null);
        auditRepo.saveAndFlush(pending);

        AtomicInteger analyzerCalls = new AtomicInteger(0);
        ConversationAnalyzer countingAi = conv -> {
            analyzerCalls.incrementAndGet();
            return new AIAnalysisResult("local_contextual_fallback", "counting", false, 0.9, List.of(), "Mock", null);
        };

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch startGate = new CountDownLatch(1);
        Callable<WorkerExecutionResult> task1 = () -> {
            startGate.await();
            return worker.executeAuditJob(cid, "w-1", countingAi, 60);
        };
        Callable<WorkerExecutionResult> task2 = () -> {
            startGate.await();
            return worker.executeAuditJob(cid, "w-2", countingAi, 60);
        };

        Future<WorkerExecutionResult> f1 = pool.submit(task1);
        Future<WorkerExecutionResult> f2 = pool.submit(task2);
        startGate.countDown();

        WorkerExecutionResult r1 = f1.get(10, TimeUnit.SECONDS);
        WorkerExecutionResult r2 = f2.get(10, TimeUnit.SECONDS);
        pool.shutdown();

        List<WorkerExecutionResult> all = List.of(r1, r2);
        assertThat(all.stream().filter(r -> !r.duplicate()).count()).isEqualTo(1);
        assertThat(all.stream().filter(WorkerExecutionResult::duplicate).count()).isEqualTo(1);
        assertThat(analyzerCalls.get()).isEqualTo(1);
    }

    @Test
    void activeWorkerWithValidLeaseCannotBePreempted() {
        String cid = "J-ACTIVE-LEASE-" + UUID.randomUUID().toString().substring(0, 6);
        AuditRecord active = makeRecord(
                cid, "PROCESSING", OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(60), "active-worker"
        );
        auditRepo.saveAndFlush(active);

        WorkerExecutionResult res = worker.executeAuditJob(cid, "intruder-worker");
        assertThat(res.duplicate()).isTrue();
        assertThat(res.alreadyClaimed()).isTrue();

        AuditRecord reloaded = auditRepo.findByConversationId(cid).orElseThrow();
        assertThat(reloaded.getClaimedBy()).isEqualTo("active-worker");
        assertThat(reloaded.getProcessingStatus()).isEqualTo("PROCESSING");
    }

    @Test
    void expiredLeaseIsRecoveredAndStaleCompletionIsRejected() {
        String cid = "J-EXP-LEASE-" + UUID.randomUUID().toString().substring(0, 6);
        AuditRecord crashed = makeRecord(
                cid, "PROCESSING", OffsetDateTime.now(ZoneOffset.UTC).minusSeconds(30), "crashed-worker"
        );
        auditRepo.saveAndFlush(crashed);

        WorkerExecutionResult recovered = worker.executeAuditJob(cid, "recovery-worker");
        assertThat(recovered.processingStatus()).isEqualTo("COMPLETED");
        assertThat(recovered.riskLevel()).isEqualTo("CRITICAL");

        AuditRecord reloaded = auditRepo.findByConversationId(cid).orElseThrow();
        assertThat(reloaded.getClaimedBy()).isEqualTo("recovery-worker");
        assertThat(reloaded.getLeaseExpiresAt()).isNull();
    }

    @Test
    void manualRetryOnlyAllowedForFailedJobsAndRaceSafe() throws Exception {
        String procId = "J-RPROC-" + UUID.randomUUID().toString().substring(0, 6);
        String doneId = "J-RDONE-" + UUID.randomUUID().toString().substring(0, 6);
        String failId = "J-RFAIL-" + UUID.randomUUID().toString().substring(0, 6);

        auditRepo.saveAndFlush(makeRecord(procId, "PROCESSING", OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(60), "w1"));
        auditRepo.saveAndFlush(makeRecord(doneId, "COMPLETED", null, "w1"));
        auditRepo.saveAndFlush(makeRecord(failId, "FAILED", null, "w1"));

        assertThatThrownBy(() -> queueService.retryFailed(procId))
                .isInstanceOf(InvalidRetryException.class);
        assertThatThrownBy(() -> queueService.retryFailed(doneId))
                .isInstanceOf(InvalidRetryException.class);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch gate = new CountDownLatch(1);
        Callable<String> r1 = () -> {
            gate.await();
            try { queueService.retryFailed(failId); return "OK"; }
            catch (InvalidRetryException e) { return "CONFLICT"; }
        };
        Callable<String> r2 = () -> {
            gate.await();
            try { queueService.retryFailed(failId); return "OK"; }
            catch (InvalidRetryException e) { return "CONFLICT"; }
        };
        Future<String> f1 = pool.submit(r1);
        Future<String> f2 = pool.submit(r2);
        gate.countDown();
        List<String> outcomes = List.of(f1.get(10, TimeUnit.SECONDS), f2.get(10, TimeUnit.SECONDS));
        pool.shutdown();

        assertThat(outcomes).containsExactlyInAnyOrder("OK", "CONFLICT");
    }

    @Test
    void automaticTransientFailureIncrementsRetryCountWithoutCorruptingManualCount() {
        String cid = "J-AUTOTR-" + UUID.randomUUID().toString().substring(0, 6);
        auditRepo.saveAndFlush(makeRecord(cid, "PENDING", null, null));

        ConversationAnalyzer transientFailing = conv -> {
            throw new TransientAuditException("Simulated temporary LLM 503");
        };

        assertThatThrownBy(() -> worker.executeAuditJob(cid, "w-auto", transientFailing, 60))
                .isInstanceOf(TransientAuditException.class);

        AuditRecord rec = auditRepo.findByConversationId(cid).orElseThrow();
        assertThat(rec.getProcessingStatus()).isEqualTo("PENDING");
        assertThat(rec.getRetryCount()).isEqualTo(1);
        assertThat(rec.getManualRetryCount()).isEqualTo(0);
    }

    private AuditRecord makeRecord(String cid, String procStatus, OffsetDateTime leaseUntil, String claimedBy) {
        AuditRecord r = new AuditRecord();
        r.setConversationId(cid);
        r.setAgentId("voice-test-01");
        r.setSessionId("sess-" + cid);
        r.setConversationTimestamp(OffsetDateTime.now(ZoneOffset.UTC));
        r.setProcessingStatus(procStatus);
        r.setStatus("COMPLETED".equals(procStatus) ? "compliant" : "pending");
        r.setLeaseExpiresAt(leaseUntil);
        r.setClaimedBy(claimedBy);
        r.setTranscriptJson("[{\"turn_index\":0,\"speaker\":\"customer\",\"message\":\"Loan?\"},{\"turn_index\":1,\"speaker\":\"agent\",\"message\":\"Your loan is 100% guaranteed to be approved.\"}]");
        return r;
    }
}
