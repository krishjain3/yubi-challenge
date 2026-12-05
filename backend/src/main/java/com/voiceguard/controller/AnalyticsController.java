package com.voiceguard.controller;

import com.voiceguard.analytics.AnalyticsService;
import com.voiceguard.dto.AuditDtos.PerformanceMetricsResponse;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    public AnalyticsController(AnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
    }

    @GetMapping("/api/analytics/overview")
    public Map<String, Object> getOverview() {
        return analyticsService.getOverview();
    }

    @GetMapping("/api/agents")
    public Map<String, Object> getAgentStats() {
        List<Map<String, Object>> items = analyticsService.getAgentStats();
        return Map.of("items", items, "total", items.size());
    }

    @GetMapping("/api/analytics/performance")
    public PerformanceMetricsResponse getPerformance() {
        return analyticsService.getPerformanceMetrics();
    }
}
