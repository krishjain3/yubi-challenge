package com.voiceguard.scheduler;

import com.voiceguard.queue.QueueService;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class LeaseRecoveryScheduler {

    private static final Logger log = LoggerFactory.getLogger(LeaseRecoveryScheduler.class);
    private final QueueService queueService;

    public LeaseRecoveryScheduler(QueueService queueService) {
        this.queueService = queueService;
    }

    @Scheduled(fixedDelayString = "${voiceguard.queue.lease-recovery-interval-ms:15000}")
    public void recoverExpiredLeases() {
        List<String> recovered = queueService.recoverExpiredJobs();
        if (!recovered.isEmpty()) {
            log.warn("Recovered {} expired worker lease(s): {}", recovered.size(), recovered);
        }
    }
}
