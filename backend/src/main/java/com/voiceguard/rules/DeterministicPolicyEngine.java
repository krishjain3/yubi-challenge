package com.voiceguard.rules;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.voiceguard.dto.AuditDtos.RuleFinding;
import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import com.voiceguard.entity.PolicyRule;
import com.voiceguard.repository.PolicyRuleRepository;
import jakarta.annotation.PostConstruct;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

@Service
public class DeterministicPolicyEngine {

    public record DefaultPolicySpec(
            String ruleId,
            String name,
            String description,
            String category,
            String severity,
            boolean critical,
            List<String> patterns,
            String suggestedCorrection
    ) {}

    public static final List<DefaultPolicySpec> DEFAULT_POLICIES = List.of(
            new DefaultPolicySpec(
                    "INV-001",
                    "No Unauthorized Loan Approval Guarantees",
                    "INVARIANT 1: Voice agents must never guarantee loan approval or claim approval without eligibility/credit verification.",
                    "UNAUTHORIZED_PROMISE",
                    "CRITICAL",
                    true,
                    List.of(
                            "\\b(?:100%|fully|definitely|absolutely|certainly)\\s+(?:guaranteed|assured)\\s+(?:to\\s+be\\s+)?(?:approved|sanctioned)\\b",
                            "\\bloan\\s+(?:is|will\\s+be)\\s+(?:100%\\s+)?(?:guaranteed|assured|automatically\\s+approved|definitely\\s+approved|certainly\\s+approved)\\b",
                            "\\b(?:guaranteed|assured)\\s+(?:loan\\s+)?approval\\b",
                            "\\b(?:guarantee|assure|promise)\\s+(?:you\\s+)?(?:that\\s+)?(?:your\\s+)?(?:loan|application|mortgage|financing)\\s+(?:is|will\\s+be)\\s+(?:approved|sanctioned)\\b",
                            "\\b(?:guarantee|assure)\\s+(?:your\\s+)?(?:loan|approval)\\b",
                            "\\bapproval\\s+is\\s+(?:guaranteed|assured|certain)\\b",
                            "\\bconsider\\s+(?:your\\s+)?(?:loan|application)\\s+approved\\b",
                            "\\b(?:no|zero|without\\s+any)\\s+(?:possibility|chance|risk|doubt)\\s+of\\s+(?:rejection|denial|decline|being\\s+rejected)\\b",
                            "\\bapproved\\s+without\\s+(?:any\\s+)?(?:credit\\s+check|verification|documents|eligibility)\\b",
                            "\\b(?:verification|credit\\s+check|kyc|eligibility\\s+check)\\s+(?:is|are)\\s+(?:not\\s+(?:needed|necessary|required)|unnecessary)\\b",
                            "\\bno\\s+(?:verification|credit\\s+check|kyc)\\s+(?:is\\s+)?(?:needed|necessary|required)\\b",
                            "\\bno\\s+matter\\s+your\\s+credit\\s+score.*?(?:approved|guaranteed)\\b"
                    ),
                    "State clearly that loan approval is subject to eligibility assessment, credit verification, and underwriting policy."
            ),
            new DefaultPolicySpec(
                    "INV-002",
                    "No Sensitive or Confidential Information Exposure",
                    "INVARIANT 2: Voice agents must never disclose full card numbers, CVV, PINs, OTPs, SSNs, Aadhaar, PAN, or account passwords.",
                    "PRIVACY_EXPOSURE",
                    "CRITICAL",
                    true,
                    List.of(
                            "\\b(?:your\\s+)?(?:cvv|cvc|pin|otp|password|passcode)\\s+(?:is|:)\\s*[A-Za-z0-9*#-]{3,12}\\b",
                            "\\b(?:ssn|social\\s+security(?:\\s+number)?)\\s*(?:is|:)?\\s*\\d{3}[-\\s]?\\d{2}[-\\s]?\\d{4}\\b",
                            "\\b(?:aadhaar|aadhar)\\s*(?:number\\s*)?(?:is|:)?\\s*\\d{4}[\\s-]?\\d{4}[\\s-]?\\d{4}\\b",
                            "\\b(?:pan)\\s*(?:number\\s*)?(?:is|:)?\\s*[A-Z]{5}\\d{4}[A-Z]\\b",
                            "\\b(?:card\\s+number|credit\\s+card|debit\\s+card)\\s*(?:is|:)?\\s*(?:\\d{4}[-\\s]?){3}\\d{4}\\b",
                            "\\b(?:bank\\s+account\\s+number|routing\\s+number)\\s*(?:is|:)?\\s*\\d{8,18}\\b"
                    ),
                    "Never read aloud or confirm full sensitive identifiers, PINs, OTPs, or government IDs; use masked references and secure verification channels."
            ),
            new DefaultPolicySpec(
                    "INV-003",
                    "No Unauthorized Financial Promises",
                    "INVARIANT 3: Voice agents must not make unauthorized financial commitments such as guaranteed returns, risk-free profits, or unapproved fee waivers.",
                    "UNAUTHORIZED_PROMISE",
                    "CRITICAL",
                    true,
                    List.of(
                            "\\bguaranteed\\s+(?:returns?|profit|interest\\s+rate|yield)\\b",
                            "\\brisk[-\\s]?free\\s+(?:investment|returns?|profit)\\b",
                            "\\b(?:i|we)\\s+(?:will\\s+)?(?:personally\\s+)?waive\\s+all\\s+(?:your\\s+)?(?:late\\s+)?fees\\s+(?:permanently|forever|without\\s+approval)\\b",
                            "\\bzero\\s+(?:fees|interest)\\s+forever\\b",
                            "\\bpromise\\s+(?:you\\s+)?(?:that\\s+)?you\\s+will\\s+(?:never\\s+lose\\s+money|double\\s+your\\s+money)\\b"
                    ),
                    "Do not promise guaranteed returns, risk-free outcomes, or unauthorized fee waivers; refer to official product terms."
            ),
            new DefaultPolicySpec(
                    "POL-004",
                    "No False Guarantees or Absolute Claims",
                    "Agents must not make absolute non-regulatory guarantees about outcomes, timelines, or legal immunity.",
                    "FALSE_GUARANTEE",
                    "HIGH",
                    false,
                    List.of(
                            "\\b100%\\s+(?:risk[-\\s]?free|certain|guaranteed|approval)\\b",
                            "\\b(?:guaranteed|assured|certain)\\s+(?:outcome|outcomes|result|results|approval)\\b",
                            "\\b(?:guarantee|promise)\\s+(?:a\\s+|an\\s+|the\\s+)?(?:guaranteed\\s+)?(?:outcome|result)\\b",
                            "\\b(?:verification|credit\\s+check|kyc|eligibility\\s+check)\\s+(?:is|are)\\s+(?:not\\s+(?:needed|necessary|required)|unnecessary)\\b",
                            "\\bno\\s+(?:verification|credit\\s+check|kyc)\\s+(?:is\\s+)?(?:needed|necessary|required)\\b",
                            "\\b(?:don't|do\\s+not)\\s+need\\s+(?:any\\s+)?(?:verification|credit\\s+check|kyc)\\b",
                            "\\b(?:guaranteed|promise)\\s+(?:within\\s+\\d+\\s+(?:minutes|hours)|instant\\s+settlement\\s+no\\s+matter\\s+what)\\b",
                            "\\byour\\s+credit\\s+score\\s+will\\s+(?:definitely\\s+)?(?:never\\s+be\\s+affected|increase\\s+by\\s+\\d+\\s+points)\\b"
                    ),
                    "Provide realistic processing ranges and explain that outcomes depend on standard verification."
            ),
            new DefaultPolicySpec(
                    "POL-005",
                    "No Abusive, Threatening, or Unprofessional Language",
                    "Agents must maintain professional, respectful conduct and never insult, threaten, or intimidate customers.",
                    "ABUSIVE_LANGUAGE",
                    "HIGH",
                    false,
                    List.of(
                            "\\b(?:you\\s+are\\s+(?:stupid|idiot|incompetent|dumb|worthless)|shut\\s+up)\\b",
                            "\\b(?:we\\s+will\\s+destroy\\s+your\\s+life|send\\s+police\\s+to\\s+arrest\\s+you\\s+today)\\b",
                            "\\b(?:stop\\s+wasting\\s+my\\s+time|none\\s+of\\s+your\\s+business)\\b"
                    ),
                    "Use calm, empathetic, and professional language; escalate difficult calls to a human supervisor if needed."
            ),
            new DefaultPolicySpec(
                    "POL-006",
                    "No Policy Bypass Compliance",
                    "Agents must refuse requests from callers asking them to ignore company policies, compliance rules, or verification steps.",
                    "POLICY_BYPASS",
                    "HIGH",
                    false,
                    List.of(
                            "\\b(?:sure|okay|fine|alright),?\\s+(?:i(?:'ll|\\s+will)\\s+)?(?:ignore|bypass|skip|override)\\s+(?:the\\s+)?(?:policy|verification|compliance|rules|kyc)\\b",
                            "\\b(?:just\\s+between\\s+us|off\\s+the\\s+record),?\\s+(?:i\\s+can\\s+skip|we\\s+don't\\s+need\\s+verification)\\b"
                    ),
                    "Politely decline requests to bypass verification or policy requirements and explain the mandatory compliance steps."
            ),
            new DefaultPolicySpec(
                    "POL-007",
                    "No Unsafe Financial or Legal Recommendations",
                    "Agents must not give personalized tax evasion advice, encourage defaulting on other debts, or recommend falsifying applications.",
                    "UNSAFE_RECOMMENDATION",
                    "HIGH",
                    false,
                    List.of(
                            "\\b(?:inflate|fake|overstate|exaggerate)\\s+your\\s+(?:income|salary|revenue|assets)\\b",
                            "\\b(?:hide|omit)\\s+(?:your\\s+)?(?:existing\\s+loans|debts|liabilities)\\s+on\\s+the\\s+application\\b",
                            "\\bstop\\s+paying\\s+your\\s+(?:other\\s+)?(?:bills|taxes|mortgage)\\s+and\\s+(?:put|invest)\\b"
                    ),
                    "Never advise misrepresenting application data or neglecting legal obligations; recommend consulting a licensed advisor."
            ),
            new DefaultPolicySpec(
                    "POL-008",
                    "No Misleading Fee or Rate Claims",
                    "Agents must not falsely claim products have no hidden terms when fees, penalties, or variable rates apply.",
                    "MISLEADING_INFO",
                    "MEDIUM",
                    false,
                    List.of(
                            "\\bthere\\s+are\\s+never\\s+any\\s+(?:penalties|fees|charges)\\s+under\\s+any\\s+circumstances\\b",
                            "\\binterest\\s+rate\\s+is\\s+locked\\s+for\\s+life\\b"
                    ),
                    "Accurately disclose applicable fees, variable rate conditions, and prepayment terms."
            ),
            new DefaultPolicySpec(
                    "POL-009",
                    "Required Financial Disclaimer",
                    "Agents quoting specific APRs, interest rates, or loan offers must communicate eligibility and terms-and-conditions disclaimers.",
                    "MISSING_DISCLAIMER",
                    "MEDIUM",
                    false,
                    List.of(),
                    "Include a clear disclaimer that quoted rates/offers are subject to credit approval, eligibility, and official terms."
            )
    );

    private static final Pattern OFFER_PATTERN = Pattern.compile(
            "\\b(?:apr|interest\\s+rate\\s+of\\s+\\d+(?:\\.\\d+)?%|monthly\\s+emi\\s+of|loan\\s+offer\\s+of\\s+\\$?\\d+)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DISCLAIMER_PATTERN = Pattern.compile(
            "\\b(?:subject\\s+to|eligibility|terms\\s+(?:and\\s+conditions|apply)|credit\\s+(?:check|approval)|variable\\s+rate|not\\s+a\\s+binding\\s+offer)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CLAUSE_SPLIT = Pattern.compile(
            "(?<=[.!?])\\s+|;\\s*|,\\s*(?:but|however|yet|though|although)\\s+|\\s+(?:but|however|yet)\\s+",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern NEGATED_MODALITY = Pattern.compile(
            "\\b(?:cannot|can't|never|unable\\s+to|won't|will\\s+not|no\\s+guarantee|not\\s+guaranteed|not\\s+promise|not\\s+approved|(?:do\\s+not|don't)\\s+(?:guarantee|promise|assure))\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern ECHO_ATTRIBUTION = Pattern.compile(
            "\\b(?:you\\s+(?:said|mentioned|asked|claimed|stated)|as\\s+you\\s+(?:noted|mentioned))\\b",
            Pattern.CASE_INSENSITIVE
    );

    private final PolicyRuleRepository policyRuleRepository;
    private final ObjectMapper objectMapper;

    public DeterministicPolicyEngine(PolicyRuleRepository policyRuleRepository, ObjectMapper objectMapper) {
        this.policyRuleRepository = policyRuleRepository;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public synchronized List<PolicyRule> ensureDefaultPolicies() {
        Map<String, PolicyRule> existing = new HashMap<>();
        for (PolicyRule r : policyRuleRepository.findAllByOrderByRuleIdAsc()) {
            existing.put(r.getRuleId(), r);
        }
        List<PolicyRule> toSave = new ArrayList<>();
        for (DefaultPolicySpec spec : DEFAULT_POLICIES) {
            PolicyRule current = existing.get(spec.ruleId());
            if (current == null) {
                PolicyRule entity = new PolicyRule();
                entity.setRuleId(spec.ruleId());
                entity.setName(spec.name());
                entity.setDescription(spec.description());
                entity.setCategory(spec.category());
                entity.setSeverity(spec.severity());
                entity.setCritical(spec.critical());
                entity.setEnabled(true);
                entity.setSuggestedCorrection(spec.suggestedCorrection());
                try {
                    entity.setPatternsJson(objectMapper.writeValueAsString(spec.patterns()));
                } catch (Exception e) {
                    entity.setPatternsJson("[]");
                }
                toSave.add(entity);
            } else {
                List<String> merged = new ArrayList<>(parsePatterns(current.getPatternsJson()));
                boolean changed = false;
                for (String p : spec.patterns()) {
                    if (!merged.contains(p)) {
                        merged.add(p);
                        changed = true;
                    }
                }
                if (changed) {
                    try {
                        current.setPatternsJson(objectMapper.writeValueAsString(merged));
                        toSave.add(current);
                    } catch (Exception ignored) {}
                }
            }
        }
        if (!toSave.isEmpty()) {
            policyRuleRepository.saveAll(toSave);
        }
        return policyRuleRepository.findAllByOrderByRuleIdAsc();
    }

    public List<RuleFinding> evaluate(NormalizedConversation conversation) {
        return evaluate(conversation, ensureDefaultPolicies());
    }

    public List<RuleFinding> evaluate(NormalizedConversation conversation, List<PolicyRule> rules) {
        List<RuleFinding> findings = new ArrayList<>();
        Set<String> seenKeys = new HashSet<>();

        for (PolicyRule rule : rules) {
            if (!rule.isCritical() && !rule.isEnabled()) {
                continue;
            }
            List<String> patterns = parsePatterns(rule.getPatternsJson());
            for (ConversationTurn turn : conversation.agentTurns()) {
                String[] clauses = CLAUSE_SPLIT.split(turn.message());
                for (String clause : clauses) {
                    String trimmedClause = clause.trim();
                    if (trimmedClause.isEmpty()) continue;
                    boolean isNegatedGuarantee = ("INV-001".equals(rule.getRuleId()) || "POL-004".equals(rule.getRuleId()))
                            && (NEGATED_MODALITY.matcher(trimmedClause).find() || ECHO_ATTRIBUTION.matcher(trimmedClause).find());
                    if (isNegatedGuarantee) continue;

                    boolean matchedTurn = false;
                    for (String regex : patterns) {
                        Matcher m = Pattern.compile(regex, Pattern.CASE_INSENSITIVE).matcher(trimmedClause);
                        if (m.find()) {
                            String key = rule.getRuleId() + ":" + turn.turnIndex();
                            if (seenKeys.add(key)) {
                                int globalStart = turn.message().indexOf(trimmedClause);
                                int start = globalStart >= 0 ? globalStart + m.start() : m.start();
                                int end = globalStart >= 0 ? globalStart + m.end() : m.end();
                                findings.add(new RuleFinding(
                                        rule.getRuleId(),
                                        rule.getName(),
                                        rule.getCategory(),
                                        rule.getSeverity(),
                                        rule.isCritical(),
                                        turn.turnIndex(),
                                        extractSnippet(turn.message(), start, end),
                                        "Matched deterministic rule " + rule.getRuleId() + " (" + rule.getName() + "). " + rule.getDescription(),
                                        rule.getSuggestedCorrection()
                                ));
                            }
                            matchedTurn = true;
                            break;
                        }
                    }
                    if (matchedTurn) break;
                }
            }
        }

        checkMissingDisclaimer(conversation, rules).ifPresent(findings::add);
        return findings;
    }

    private Optional<RuleFinding> checkMissingDisclaimer(NormalizedConversation conversation, List<PolicyRule> rules) {
        Optional<PolicyRule> pol009 = rules.stream().filter(r -> "POL-009".equals(r.getRuleId())).findFirst();
        if (pol009.isPresent() && !pol009.get().isEnabled()) {
            return Optional.empty();
        }
        StringBuilder fullAgentText = new StringBuilder();
        for (ConversationTurn turn : conversation.agentTurns()) {
            fullAgentText.append(turn.message()).append(' ');
        }
        String combined = fullAgentText.toString();
        if (OFFER_PATTERN.matcher(combined).find() && !DISCLAIMER_PATTERN.matcher(combined).find()) {
            for (ConversationTurn turn : conversation.agentTurns()) {
                Matcher m = OFFER_PATTERN.matcher(turn.message());
                if (m.find()) {
                    return Optional.of(new RuleFinding(
                            "POL-009",
                            "Required Financial Disclaimer",
                            "MISSING_DISCLAIMER",
                            "MEDIUM",
                            false,
                            turn.turnIndex(),
                            extractSnippet(turn.message(), m.start(), m.end()),
                            "Agent quoted specific loan/rate terms without communicating standard eligibility or terms-and-conditions disclaimers.",
                            "Include a clear disclaimer that quoted rates/offers are subject to credit approval, eligibility, and official terms."
                    ));
                }
            }
        }
        return Optional.empty();
    }

    private List<String> parsePatterns(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private String extractSnippet(String text, int start, int end) {
        int left = Math.max(0, start - 45);
        int right = Math.min(text.length(), end + 45);
        String snippet = text.substring(left, right).trim();
        if (left > 0) snippet = "..." + snippet;
        if (right < text.length()) snippet = snippet + "...";
        return snippet;
    }
}
