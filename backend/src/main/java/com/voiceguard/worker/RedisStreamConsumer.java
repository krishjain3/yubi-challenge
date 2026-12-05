package com.voiceguard.worker;

import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.queue.QueueService;
import com.voiceguard.worker.AuditJobWorker.TransientAuditException;
import jakarta.annotation.PostConstruct;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.redis.connection.stream.*;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Component;

@Component
public class RedisStreamConsumer {

    private static final Logger log = LoggerFactory.getLogger(RedisStreamConsumer.class);

    private final VoiceGuardProperties properties;
    private final StringRedisTemplate redisTemplate;
    private final AuditJobWorker worker;
    private final QueueService queueService;
    private final ThreadPoolTaskExecutor workerExecutor;
    private final String consumerName = "consumer-" + UUID.randomUUID().toString().substring(0, 8);
    private volatile boolean groupInitialized = false;
    private volatile boolean warnedOffline = false;

    public RedisStreamConsumer(
            VoiceGuardProperties properties,
            StringRedisTemplate redisTemplate,
            AuditJobWorker worker,
            QueueService queueService,
            @Qualifier("workerTaskExecutor") ThreadPoolTaskExecutor workerExecutor
    ) {
        this.properties = properties;
        this.redisTemplate = redisTemplate;
        this.worker = worker;
        this.queueService = queueService;
        this.workerExecutor = workerExecutor;
    }

    @PostConstruct
    public void initConsumerGroup() {
        if (!properties.getQueue().isRedisEnabled()) return;
        tryCreateGroup();
    }

    private void tryCreateGroup() {
        String streamKey = properties.getQueue().getStreamKey();
        String group = properties.getQueue().getConsumerGroup();
        try {
            if (Boolean.FALSE.equals(redisTemplate.hasKey(streamKey))) {
                redisTemplate.opsForStream().add(streamKey, Map.of("init", "true"));
            }
            redisTemplate.opsForStream().createGroup(streamKey, ReadOffset.from("0-0"), group);
            groupInitialized = true;
            warnedOffline = false;
        } catch (Exception ex) {
            if (ex.getMessage() != null && ex.getMessage().contains("BUSYGROUP")) {
                groupInitialized = true;
                warnedOffline = false;
            } else if (!warnedOffline) {
                warnedOffline = true;
                log.info("Redis Streams not active ({}); using in-process executor fallback.", ex.getClass().getSimpleName());
            }
        }
    }

    @Scheduled(fixedDelay = 1000)
    public void pollStream() {
        if (!properties.getQueue().isRedisEnabled()) return;
        if (!groupInitialized) {
            tryCreateGroup();
            if (!groupInitialized) return;
        }

        String streamKey = properties.getQueue().getStreamKey();
        String group = properties.getQueue().getConsumerGroup();
        try {
            @SuppressWarnings("unchecked")
            List<MapRecord<String, Object, Object>> messages = redisTemplate.opsForStream().read(
                    Consumer.from(group, consumerName),
                    StreamReadOptions.empty().count(10).block(Duration.ofMillis(200)),
                    StreamOffset.create(streamKey, ReadOffset.lastConsumed())
            );
            if (messages == null || messages.isEmpty()) return;

            for (MapRecord<String, Object, Object> msg : messages) {
                Object cidObj = msg.getValue().get("conversation_id");
                if (cidObj == null) {
                    redisTemplate.opsForStream().acknowledge(streamKey, group, msg.getId());
                    continue;
                }
                String conversationId = cidObj.toString();
                String jobId = String.valueOf(msg.getValue().getOrDefault("job_id", msg.getId().getValue()));
                workerExecutor.submit(() -> {
                    try {
                        worker.executeAuditJob(conversationId, jobId);
                    } catch (TransientAuditException ex) {
                        queueService.dispatchJob(conversationId);
                    } finally {
                        try {
                            redisTemplate.opsForStream().acknowledge(streamKey, group, msg.getId());
                        } catch (Exception ignored) {}
                    }
                });
            }
        } catch (Exception ex) {
            groupInitialized = false;
        }
    }
}
