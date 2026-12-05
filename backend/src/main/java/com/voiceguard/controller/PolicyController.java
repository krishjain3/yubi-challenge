package com.voiceguard.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.dto.AuditDtos.PolicyRuleResponse;
import com.voiceguard.dto.AuditDtos.PolicyRuleUpdate;
import com.voiceguard.entity.PolicyRule;
import com.voiceguard.exception.CriticalPolicyImmutableException;
import com.voiceguard.exception.ResourceNotFoundException;
import com.voiceguard.repository.PolicyRuleRepository;
import com.voiceguard.rules.DeterministicPolicyEngine;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/policies")
public class PolicyController {

    private final DeterministicPolicyEngine policyEngine;
    private final PolicyRuleRepository policyRepo;
    private final ObjectMapper objectMapper;

    public PolicyController(
            DeterministicPolicyEngine policyEngine,
            PolicyRuleRepository policyRepo,
            ObjectMapper objectMapper
    ) {
        this.policyEngine = policyEngine;
        this.policyRepo = policyRepo;
        this.objectMapper = objectMapper;
    }

    @GetMapping
    public List<PolicyRuleResponse> listPolicies() {
        return policyEngine.ensureDefaultPolicies().stream()
                .map(this::toResponse)
                .toList();
    }

    @PatchMapping("/{ruleId}")
    public PolicyRuleResponse updatePolicy(
            @PathVariable String ruleId,
            @RequestBody PolicyRuleUpdate payload
    ) {
        policyEngine.ensureDefaultPolicies();
        PolicyRule policy = policyRepo.findByRuleId(ruleId)
                .orElseThrow(() -> new ResourceNotFoundException("Policy '" + ruleId + "' not found."));

        if (policy.isCritical() && Boolean.FALSE.equals(payload.enabled())) {
            throw new CriticalPolicyImmutableException(
                    "Critical safety invariant '" + ruleId + "' cannot be disabled."
            );
        }

        if (payload.enabled() != null && !policy.isCritical()) {
            policy.setEnabled(payload.enabled());
        }
        if (payload.description() != null && !payload.description().isBlank()) {
            policy.setDescription(payload.description());
        }
        if (payload.suggestedCorrection() != null && !payload.suggestedCorrection().isBlank()) {
            policy.setSuggestedCorrection(payload.suggestedCorrection());
        }

        PolicyRule saved = policyRepo.save(policy);
        return toResponse(saved);
    }

    private PolicyRuleResponse toResponse(PolicyRule p) {
        List<String> patterns = List.of();
        try {
            patterns = objectMapper.readValue(p.getPatternsJson(), new TypeReference<>() {});
        } catch (Exception ignored) {}
        return new PolicyRuleResponse(
                p.getRuleId(),
                p.getName(),
                p.getDescription(),
                p.getCategory(),
                p.getSeverity(),
                p.isCritical(),
                p.isEnabled(),
                patterns,
                p.getSuggestedCorrection(),
                p.getUpdatedAt()
        );
    }
}
