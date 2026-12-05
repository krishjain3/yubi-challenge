package com.voiceguard.repository;

import com.voiceguard.entity.PolicyRule;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PolicyRuleRepository extends JpaRepository<PolicyRule, Long> {
    Optional<PolicyRule> findByRuleId(String ruleId);
    List<PolicyRule> findAllByOrderByRuleIdAsc();
}
