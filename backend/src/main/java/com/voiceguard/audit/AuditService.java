package com.voiceguard.audit;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.ai.ConversationAnalyzer;
import com.voiceguard.dto.AuditDtos.*;
import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.entity.AuditRecord;
import com.voiceguard.entity.PolicyRule;
import com.voiceguard.exception.ResourceNotFoundException;
import com.voiceguard.ingestion.ConversationNormalizer;
import com.voiceguard.repository.AuditRecordRepository;
import com.voiceguard.risk.RiskScoringEngine;
import com.voiceguard.risk.RiskScoringEngine.ScoringOutcome;
import com.voiceguard.rules.DeterministicPolicyEngine;
import jakarta.persistence.criteria.Predicate;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class AuditService {

    private static final Logger log = LoggerFactory.getLogger(AuditService.class);

    private final AuditRecordRepository auditRepo;
    private final ConversationNormalizer normalizer;
    private final DeterministicPolicyEngine policyEngine;
    private final ConversationAnalyzer analyzer;
    private final RiskScoringEngine scoringEngine;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate txTemplate;

    public AuditService(
            AuditRecordRepository auditRepo,
            ConversationNormalizer normalizer,
            DeterministicPolicyEngine policyEngine,
            ConversationAnalyzer analyzer,
            RiskScoringEngine scoringEngine,
            ObjectMapper objectMapper,
            PlatformTransactionManager txManager
    ) {
        this.auditRepo = auditRepo;
        this.normalizer = normalizer;
        this.policyEngine = policyEngine;
        this.analyzer = analyzer;
        this.scoringEngine = scoringEngine;
        this.objectMapper = objectMapper;
        this.txTemplate = new TransactionTemplate(txManager);
    }

    public AuditReportResponse processConversation(Map<String, Object> rawPayload) {
        return processConversation(rawPayload, this.analyzer);
    }

    public AuditReportResponse processConversation(
            Map<String, Object> rawPayload,
            ConversationAnalyzer customAnalyzer
    ) {
        long startNs = System.nanoTime();

        // 1. Normalize & validate (INVARIANT 5) - pure CPU
        NormalizedConversation normalized = normalizer.normalize(rawPayload);

        // 2. Short read transaction: check duplicate + load active policies
        Optional<AuditRecord> existingOpt = txTemplate.execute(status ->
                auditRepo.findByConversationId(normalized.conversationId())
        );
        if (existingOpt != null && existingOpt.isPresent()) {
            return toResponse(existingOpt.get(), true);
        }

        List<PolicyRule> rules = txTemplate.execute(status -> policyEngine.ensureDefaultPolicies());
        if (rules == null) rules = List.of();

        // 3. Evaluate deterministic rules + AI outside any DB transaction/lock
        List<RuleFinding> ruleFindings = policyEngine.evaluate(normalized, rules);
        AIAnalysisResult aiResult = customAnalyzer.analyze(normalized);
        ScoringOutcome outcome = scoringEngine.score(ruleFindings, aiResult);

        double durationMs = Math.round(((System.nanoTime() - startNs) / 1_000_000.0) * 1000.0) / 1000.0;

        AuditRecord record = new AuditRecord();
        record.setConversationId(normalized.conversationId());
        record.setAgentId(normalized.agentId());
        record.setSessionId(normalized.sessionId());
        record.setConversationTimestamp(normalized.timestamp());
        record.setProcessingStatus("COMPLETED");
        record.setStatus(outcome.status());
        record.setRiskLevel(outcome.riskLevel());
        record.setRiskScore(outcome.riskScore());
        record.setViolationCount(outcome.violations().size());
        record.setAnalysisMethod(outcome.analysisMethod());
        record.setModelName(aiResult.modelName());
        record.setAiConfidence(aiResult.confidence());
        record.setProcessingDurationMs(durationMs);
        record.setTranscriptJson(serializeTranscript(normalized.turns()));
        record.setViolationsJson(toJson(outcome.violations()));
        record.setRuleFindingsJson(toJson(ruleFindings));
        record.setAiFindingsJson(toJson(aiResult));
        record.setMetadataJson(toJson(normalized.metadata()));

        // 4. Short atomic persist with race-condition dedup
        try {
            AuditRecord saved = txTemplate.execute(status -> auditRepo.saveAndFlush(record));
            if (saved != null) {
                log.info("Audited conversation_id={} risk={} score={} violations={} duration_ms={}",
                        saved.getConversationId(), saved.getRiskLevel(), saved.getRiskScore(),
                        saved.getViolationCount(), saved.getProcessingDurationMs());
                return toResponse(saved, false);
            }
        } catch (DataIntegrityViolationException ex) {
            Optional<AuditRecord> raceExisting = txTemplate.execute(status ->
                    auditRepo.findByConversationId(normalized.conversationId())
            );
            if (raceExisting != null && raceExisting.isPresent()) {
                return toResponse(raceExisting.get(), true);
            }
            throw ex;
        }
        throw new IllegalStateException("Failed to persist audit record");
    }

    public PaginatedAuditsResponse listAudits(
            int page,
            int pageSize,
            String search,
            String riskLevel,
            String status,
            String processingStatus,
            String agentId,
            String category
    ) {
        Specification<AuditRecord> spec = buildSpec(search, riskLevel, status, processingStatus, agentId);
        Sort sort = Sort.by(Sort.Direction.DESC, "createdAt");

        if (category != null && !category.isBlank()) {
            String catUpper = category.trim().toUpperCase(Locale.ROOT);
            List<AuditRecord> all = auditRepo.findAll(spec, sort);
            List<AuditRecord> filtered = all.stream()
                    .filter(r -> parseViolations(r.getViolationsJson()).stream()
                            .anyMatch(v -> catUpper.equalsIgnoreCase(v.category())))
                    .toList();
            int offset = Math.min((page - 1) * pageSize, filtered.size());
            int end = Math.min(offset + pageSize, filtered.size());
            List<AuditReportResponse> items = filtered.subList(offset, end).stream()
                    .map(r -> toResponse(r, false))
                    .toList();
            return new PaginatedAuditsResponse(items, filtered.size(), page, pageSize);
        }

        Page<AuditRecord> paged = auditRepo.findAll(spec, PageRequest.of(page - 1, pageSize, sort));
        List<AuditReportResponse> items = paged.getContent().stream()
                .map(r -> toResponse(r, false))
                .toList();
        return new PaginatedAuditsResponse(items, paged.getTotalElements(), page, pageSize);
    }

    public List<AuditRecord> listAllForExport(String riskLevel, String category, String search) {
        Specification<AuditRecord> spec = buildSpec(search, riskLevel, null, null, null);
        List<AuditRecord> items = auditRepo.findAll(spec, PageRequest.of(0, 5000, Sort.by(Sort.Direction.DESC, "createdAt"))).getContent();
        if (category != null && !category.isBlank()) {
            String catUpper = category.trim().toUpperCase(Locale.ROOT);
            return items.stream()
                    .filter(r -> parseViolations(r.getViolationsJson()).stream()
                            .anyMatch(v -> catUpper.equalsIgnoreCase(v.category())))
                    .toList();
        }
        return items;
    }

    public AuditReportResponse getAuditDetail(String conversationId) {
        AuditRecord rec = auditRepo.findByConversationId(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Audit report for conversation '" + conversationId + "' not found."
                ));
        return toResponse(rec, false);
    }

    public Map<String, Object> listViolations(String severity, String category, String search) {
        List<AuditRecord> records = listAllForExport(null, null, search);
        String sevUpper = severity != null && !severity.isBlank() ? severity.trim().toUpperCase(Locale.ROOT) : null;
        String catUpper = category != null && !category.isBlank() ? category.trim().toUpperCase(Locale.ROOT) : null;

        List<Map<String, Object>> flattened = new ArrayList<>();
        for (AuditRecord r : records) {
            for (ViolationDetail v : parseViolations(r.getViolationsJson())) {
                if (sevUpper != null && !sevUpper.equalsIgnoreCase(v.severity())) continue;
                if (catUpper != null && !catUpper.equalsIgnoreCase(v.category())) continue;
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("conversation_id", r.getConversationId());
                item.put("agent_id", r.getAgentId());
                item.put("risk_level", r.getRiskLevel());
                item.put("risk_score", r.getRiskScore());
                item.put("timestamp", r.getConversationTimestamp().toString());
                item.put("category", v.category());
                item.put("severity", v.severity());
                item.put("source", v.source());
                item.put("rule_id", v.ruleId());
                item.put("turn_index", v.turnIndex());
                item.put("message", v.message());
                item.put("evidence", v.evidence());
                item.put("explanation", v.explanation());
                item.put("suggested_correction", v.suggestedCorrection());
                flattened.add(item);
            }
        }
        return Map.of("items", flattened, "total", flattened.size());
    }

    public AuditReportResponse toResponse(AuditRecord r, boolean duplicate) {
        return new AuditReportResponse(
                r.getConversationId(),
                r.getAgentId(),
                r.getSessionId(),
                r.getConversationTimestamp(),
                r.getProcessingStatus(),
                r.getJobId(),
                r.getClaimedAt(),
                r.getLeaseExpiresAt(),
                r.getRetryCount(),
                r.getManualRetryCount(),
                r.getErrorMessage(),
                r.getStatus(),
                r.getRiskLevel(),
                r.getRiskScore(),
                r.getViolationCount(),
                parseViolations(r.getViolationsJson()),
                parseRuleFindings(r.getRuleFindingsJson()),
                parseAiResult(r.getAiFindingsJson()),
                parseTranscript(r.getTranscriptJson()),
                r.getAnalysisMethod(),
                r.getModelName(),
                r.getAiConfidence(),
                r.getProcessingDurationMs(),
                parseMetadata(r.getMetadataJson()),
                duplicate,
                r.getCreatedAt(),
                r.getUpdatedAt()
        );
    }

    public List<ViolationDetail> parseViolations(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private List<RuleFinding> parseRuleFindings(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private AIAnalysisResult parseAiResult(String json) {
        if (json == null || json.isBlank() || "{}".equals(json.trim())) {
            return new AIAnalysisResult("pending", "pending", true, 0.0, List.of(), "Analysis pending.", null);
        }
        try {
            return objectMapper.readValue(json, AIAnalysisResult.class);
        } catch (Exception e) {
            return new AIAnalysisResult("pending", "pending", true, 0.0, List.of(), "Unavailable", null);
        }
    }

    private List<Map<String, Object>> parseTranscript(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private Map<String, Object> parseMetadata(String json) {
        if (json == null || json.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    public String serializeTranscript(List<ConversationTurn> turns) {
        List<Map<String, Object>> list = turns.stream().map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("turn_index", t.turnIndex());
            m.put("speaker", t.speaker());
            m.put("message", t.message());
            m.put("timestamp", t.timestamp() != null ? t.timestamp().toString() : null);
            return m;
        }).toList();
        return toJson(list);
    }

    public String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "[]";
        }
    }

    private Specification<AuditRecord> buildSpec(
            String search, String riskLevel, String status, String processingStatus, String agentId) {
        return (root, query, cb) -> {
            List<Predicate> preds = new ArrayList<>();
            if (search != null && !search.isBlank()) {
                String pattern = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
                preds.add(cb.or(
                        cb.like(cb.lower(root.get("conversationId")), pattern),
                        cb.like(cb.lower(root.get("agentId")), pattern),
                        cb.like(cb.lower(root.get("sessionId")), pattern)
                ));
            }
            if (riskLevel != null && !riskLevel.isBlank()) {
                preds.add(cb.equal(root.get("riskLevel"), riskLevel.trim().toUpperCase(Locale.ROOT)));
            }
            if (status != null && !status.isBlank()) {
                preds.add(cb.equal(root.get("status"), status.trim().toLowerCase(Locale.ROOT)));
            }
            if (processingStatus != null && !processingStatus.isBlank()) {
                preds.add(cb.equal(root.get("processingStatus"), processingStatus.trim().toUpperCase(Locale.ROOT)));
            }
            if (agentId != null && !agentId.isBlank()) {
                preds.add(cb.equal(root.get("agentId"), agentId.trim()));
            }
            return cb.and(preds.toArray(Predicate[]::new));
        };
    }
}
