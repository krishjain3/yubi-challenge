package com.voiceguard.controller;

import com.voiceguard.config.VoiceGuardProperties;
import com.voiceguard.dto.AuditDtos.HealthResponse;
import javax.sql.DataSource;
import java.sql.Connection;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {

    private final DataSource dataSource;
    private final StringRedisTemplate redisTemplate;
    private final VoiceGuardProperties properties;

    public HealthController(
            DataSource dataSource,
            StringRedisTemplate redisTemplate,
            VoiceGuardProperties properties
    ) {
        this.dataSource = dataSource;
        this.redisTemplate = redisTemplate;
        this.properties = properties;
    }

    @GetMapping("/api/health")
    public HealthResponse healthCheck() {
        boolean dbOk = false;
        try (Connection conn = dataSource.getConnection()) {
            dbOk = conn.isValid(2);
        } catch (Exception ignored) {}

        String redisStatus = "disabled";
        if (properties.getQueue().isRedisEnabled()) {
            try {
                String pong = redisTemplate.getConnectionFactory() != null
                        ? redisTemplate.getConnectionFactory().getConnection().ping()
                        : null;
                redisStatus = "PONG".equalsIgnoreCase(pong) ? "connected" : "unavailable";
            } catch (Exception ex) {
                redisStatus = "fallback_in_process";
            }
        }

        return new HealthResponse(
                dbOk ? "healthy" : "degraded",
                properties.getAppName(),
                properties.getAppVersion(),
                dbOk ? "connected" : "error",
                properties.getLlm().isEnabled() ? "external_llm" : "local_contextual_fallback",
                properties.getLlm().isEnabled() ? properties.getLlm().getModel() : "voiceguard-contextual-java-v2",
                redisStatus
        );
    }
}
