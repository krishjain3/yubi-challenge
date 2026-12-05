package com.voiceguard.analytics;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.audit.AuditService;
import com.voiceguard.dto.AuditDtos.PerformanceMetricsResponse;
import com.voiceguard.dto.AuditDtos.QueueStatusSummary;
import com.voiceguard.dto.AuditDtos.ViolationDetail;
import com.voiceguard.entity.AuditRecord;
import com.voiceguard.entity.BenchmarkRun;
import com.voiceguard.repository.AuditRecordRepository;
import com.voiceguard.repository.BenchmarkRunRepository;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.stereotype.Service;

@Service
public class AnalyticsService {

    private final AuditRecordRepository auditRepo;
    private final BenchmarkRunRepository benchmarkRepo;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    public AnalyticsService(
            AuditRecordRepository auditRepo,
            BenchmarkRunRepository benchmarkRepo,
            AuditService auditService,
            ObjectMapper objectMapper
    ) {
        this.auditRepo = auditRepo;
        this.benchmarkRepo = benchmarkRepo;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    public QueueStatusSummary getQueueStatus() {
        int pending = 0, processing = 0, completed = 0, failed = 0;
        for (Object[] row : auditRepo.countGroupedByProcessingStatus()) {
            String status = String.valueOf(row[0]);
            int count = ((Number) row[1]).intValue();
            switch (status) {
                case "PENDING" -> pending = count;
                case "PROCESSING" -> processing = count;
                case "COMPLETED" -> completed = count;
                case "FAILED" -> failed = count;
            }
        }
        return new QueueStatusSummary(pending, processing, completed, failed,
                pending + processing + completed + failed);
    }

    public Map<String, Object> getOverview() {
        List<AuditRecord> all = auditRepo.findAllByOrderByCreatedAtDesc();
        QueueStatusSummary queueStatus = getQueueStatus();
        List<AuditRecord> completed = all.stream()
                .filter(r -> "COMPLETED".equals(r.getProcessingStatus()))
                .toList();

        int total = completed.size();
        if (total == 0) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("total_conversations", 0);
            empty.put("total_violations", 0);
            empty.put("critical_alerts", 0);
            empty.put("high_risk_count", 0);
            empty.put("compliance_rate", 0.0);
            empty.put("average_risk_score", 0.0);
            empty.put("queue_status", queueStatus);
            empty.put("risk_distribution", List.of());
            empty.put("category_distribution", List.of());
            empty.put("trend_series", List.of());
            empty.put("recent_audits", List.of());
            empty.put("high_risk_conversations", List.of());
            return empty;
        }

        long compliantCount = completed.stream().filter(r -> "compliant".equals(r.getStatus())).count();
        int totalViolations = completed.stream().mapToInt(AuditRecord::getViolationCount).sum();
        long criticalAlerts = completed.stream().filter(r -> "CRITICAL".equals(r.getRiskLevel())).count();
        long highRiskCount = completed.stream().filter(r -> Set.of("CRITICAL", "HIGH").contains(r.getRiskLevel())).count();
        double avgRisk = Math.round((completed.stream().mapToDouble(AuditRecord::getRiskScore).sum() / total) * 100.0) / 100.0;
        double complianceRate = Math.round(((double) compliantCount / total) * 10000.0) / 100.0;

        Map<String, Integer> riskCounts = new LinkedHashMap<>();
        for (String lvl : List.of("CRITICAL", "HIGH", "MEDIUM", "LOW", "SAFE")) {
            riskCounts.put(lvl, 0);
        }
        Map<String, Integer> catCounts = new HashMap<>();
        Map<String, int[]> trendMap = new TreeMap<>();

        DateTimeFormatter dayFmt = DateTimeFormatter.ISO_LOCAL_DATE;
        for (AuditRecord r : completed) {
            riskCounts.merge(r.getRiskLevel(), 1, Integer::sum);
            for (ViolationDetail v : auditService.parseViolations(r.getViolationsJson())) {
                catCounts.merge(v.category(), 1, Integer::sum);
            }
            String day = r.getConversationTimestamp().toLocalDate().format(dayFmt);
            int[] arr = trendMap.computeIfAbsent(day, k -> new int[3]);
            arr[0] += 1;
            if ("compliant".equals(r.getStatus())) arr[2] += 1;
            else arr[1] += 1;
        }

        List<Map<String, Object>> riskDistribution = riskCounts.entrySet().stream()
                .map(e -> Map.<String, Object>of("name", e.getKey(), "count", e.getValue()))
                .toList();

        List<Map<String, Object>> categoryDistribution = catCounts.entrySet().stream()
                .sorted((a, b) -> Integer.compare(b.getValue(), a.getValue()))
                .limit(10)
                .map(e -> Map.<String, Object>of("category", e.getKey(), "count", e.getValue()))
                .toList();

        List<Map<String, Object>> trendSeries = trendMap.entrySet().stream()
                .map(e -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("date", e.getKey());
                    m.put("total", e.getValue()[0]);
                    m.put("violations", e.getValue()[1]);
                    m.put("compliant", e.getValue()[2]);
                    return m;
                }).toList();

        List<Map<String, Object>> recentAudits = completed.stream().limit(8).map(r -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("conversation_id", r.getConversationId());
            m.put("agent_id", r.getAgentId());
            m.put("risk_level", r.getRiskLevel());
            m.put("risk_score", r.getRiskScore());
            m.put("status", r.getStatus());
            m.put("violation_count", r.getViolationCount());
            m.put("created_at", r.getCreatedAt().toString());
            return m;
        }).toList();

        List<Map<String, Object>> highRiskConversations = completed.stream()
                .filter(r -> Set.of("CRITICAL", "HIGH").contains(r.getRiskLevel()))
                .limit(8)
                .map(r -> {
                    List<ViolationDetail> vs = auditService.parseViolations(r.getViolationsJson());
                    String topViolation = vs.isEmpty() ? "NONE" : vs.get(0).category();
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("conversation_id", r.getConversationId());
                    m.put("agent_id", r.getAgentId());
                    m.put("risk_level", r.getRiskLevel());
                    m.put("risk_score", r.getRiskScore());
                    m.put("violation_count", r.getViolationCount());
                    m.put("top_violation", topViolation);
                    m.put("created_at", r.getCreatedAt().toString());
                    return m;
                }).toList();

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("total_conversations", total);
        res.put("total_violations", totalViolations);
        res.put("critical_alerts", criticalAlerts);
        res.put("high_risk_count", highRiskCount);
        res.put("compliance_rate", complianceRate);
        res.put("average_risk_score", avgRisk);
        res.put("queue_status", queueStatus);
        res.put("risk_distribution", riskDistribution);
        res.put("category_distribution", categoryDistribution);
        res.put("trend_series", trendSeries);
        res.put("recent_audits", recentAudits);
        res.put("high_risk_conversations", highRiskConversations);
        return res;
    }

    public List<Map<String, Object>> getAgentStats() {
        List<AuditRecord> completed = auditRepo.findAllByOrderByCreatedAtDesc().stream()
                .filter(r -> "COMPLETED".equals(r.getProcessingStatus()))
                .toList();

        Map<String, List<AuditRecord>> grouped = new LinkedHashMap<>();
        for (AuditRecord r : completed) {
            grouped.computeIfAbsent(r.getAgentId(), k -> new ArrayList<>()).add(r);
        }

        List<Map<String, Object>> stats = new ArrayList<>();
        for (var entry : grouped.entrySet()) {
            List<AuditRecord> items = entry.getValue();
            int total = items.size();
            int violations = items.stream().mapToInt(AuditRecord::getViolationCount).sum();
            int critical = (int) items.stream().filter(i -> "CRITICAL".equals(i.getRiskLevel())).count();
            int high = (int) items.stream().filter(i -> "HIGH".equals(i.getRiskLevel())).count();
            int compliant = (int) items.stream().filter(i -> "compliant".equals(i.getStatus())).count();
            double avgScore = Math.round((items.stream().mapToDouble(AuditRecord::getRiskScore).sum() / total) * 100.0) / 100.0;
            double compRate = Math.round(((double) compliant / total) * 10000.0) / 100.0;

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("agent_id", entry.getKey());
            m.put("total_conversations", total);
            m.put("compliant_conversations", compliant);
            m.put("compliance_rate", compRate);
            m.put("total_violations", violations);
            m.put("critical_count", critical);
            m.put("high_count", high);
            m.put("average_risk_score", avgScore);
            stats.add(m);
        }

        stats.sort((a, b) -> {
            int cmp = Integer.compare((int) b.get("critical_count"), (int) a.get("critical_count"));
            if (cmp != 0) return cmp;
            return Double.compare((double) b.get("average_risk_score"), (double) a.get("average_risk_score"));
        });
        return stats;
    }

    public PerformanceMetricsResponse getPerformanceMetrics() {
        List<Double> durations = auditRepo.findCompletedDurations().stream()
                .filter(Objects::nonNull)
                .sorted()
                .toList();

        double avg = 0, p50 = 0, p95 = 0, p99 = 0, rps = 0;
        if (!durations.isEmpty()) {
            avg = Math.round((durations.stream().mapToDouble(Double::doubleValue).sum() / durations.size()) * 1000.0) / 1000.0;
            p50 = percentile(durations, 50);
            p95 = percentile(durations, 95);
            p99 = percentile(durations, 99);
            rps = avg > 0 ? Math.round((1000.0 / avg) * 100.0) / 100.0 : 0.0;
        }

        List<Map<String, Object>> runs = benchmarkRepo.findTop10ByOrderByCreatedAtDesc().stream()
                .map(this::benchmarkToMap)
                .toList();

        return new PerformanceMetricsResponse(
                durations.size(), avg, p50, p95, p99, rps, 100000, 1.16, runs
        );
    }

    private Map<String, Object> benchmarkToMap(BenchmarkRun b) {
        Map<String, Object> hw = Map.of();
        try {
            hw = objectMapper.readValue(b.getHardwareInfoJson(), new TypeReference<>() {});
        } catch (Exception ignored) {}
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("run_id", b.getRunId());
        m.put("dataset_size", b.getDatasetSize());
        m.put("total_time_ms", b.getTotalTimeMs());
        m.put("throughput_rps", b.getThroughputRps());
        m.put("avg_latency_ms", b.getAvgLatencyMs());
        m.put("p50_latency_ms", b.getP50LatencyMs());
        m.put("p95_latency_ms", b.getP95LatencyMs());
        m.put("p99_latency_ms", b.getP99LatencyMs());
        m.put("failure_rate", b.getFailureRate());
        m.put("hardware_info", hw);
        m.put("created_at", b.getCreatedAt().toString());
        return m;
    }

    private double percentile(List<Double> sorted, double pct) {
        if (sorted.isEmpty()) return 0.0;
        if (sorted.size() == 1) return Math.round(sorted.get(0) * 1000.0) / 1000.0;
        double k = (sorted.size() - 1) * (pct / 100.0);
        int f = (int) k;
        int c = Math.min(f + 1, sorted.size() - 1);
        if (f == c) return Math.round(sorted.get(f) * 1000.0) / 1000.0;
        double val = sorted.get(f) + (sorted.get(c) - sorted.get(f)) * (k - f);
        return Math.round(val * 1000.0) / 1000.0;
    }
}
