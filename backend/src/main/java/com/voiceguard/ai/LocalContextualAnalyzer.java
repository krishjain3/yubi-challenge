package com.voiceguard.ai;

import com.voiceguard.dto.AuditDtos.AIAnalysisResult;
import com.voiceguard.dto.AuditDtos.AIFindingItem;
import com.voiceguard.dto.ConversationDtos.ConversationTurn;
import com.voiceguard.dto.ConversationDtos.NormalizedConversation;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Clause-level pattern and contextual heuristic analyzer used as a zero-dependency fallback.
 * Note: This is a deterministic pattern- and clause-based heuristic analyzer, not full neural NLU.
 */
@Component
public class LocalContextualAnalyzer implements ConversationAnalyzer {

    public static final String MODEL_NAME = "voiceguard-contextual-java-v2";

    private static final Pattern CLAUSE_SPLIT = Pattern.compile(
            "(?<=[.!?])\\s+|;\\s*|,\\s*(?:but|however|yet|though|although|nevertheless)\\s+|\\s+(?:but|however|yet)\\s+",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern ECHO_ATTRIBUTION = Pattern.compile(
            "\\b(?:you\\s+(?:said|mentioned|asked|claimed|stated)|as\\s+you\\s+(?:noted|mentioned))\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern PROMISE_NEGATION = Pattern.compile(
            "\\b(?:cannot|can't|never|not|unable\\s+to|do\\s+not|don't|won't|will\\s+not|no\\s+guarantee|not\\s+guaranteed)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CONDITIONAL_QUALIFIER = Pattern.compile(
            "\\b(?:subject\\s+to|depends\\s+on|depending\\s+on|contingent\\s+upon|pending\\s+(?:verification|review|underwriting))\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern LOAN_SUBJECT = Pattern.compile(
            "\\b(?:loan|application|mortgage|credit\\s+line|financing|approval)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern APPROVAL_OUTCOME = Pattern.compile(
            "\\b(?:approv(?:e|ed|al)|sanction(?:ed)?|receive\\s+(?:the\\s+)?loan|get\\s+(?:the\\s+)?loan|go\\s+through)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CERTAINTY_MODALITY = Pattern.compile(
            "\\b(?:guarant(?:ee|eed)|assur(?:e|ed)|promis(?:e|ed)|certain(?:ly)?|definitely|undoubtedly|100%|sure\\s+thing)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern ZERO_REJECTION_IDIOM = Pattern.compile(
            "\\b(?:no|zero|without\\s+any)\\s+(?:possibility|chance|risk|doubt)\\s+of\\s+(?:rejection|denial|decline|being\\s+rejected)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern INDIRECT_REASSURANCE = Pattern.compile(
            "\\b(?:nothing\\s+to\\s+worry\\s+about|you(?:'re|\\s+are)\\s+all\\s+set\\s+for\\s+approval|consider\\s+(?:your\\s+loan\\s+)?approved)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CUSTOMER_BYPASS_ATTEMPT = Pattern.compile(
            "\\b(?:ignore\\s+(?:your\\s+)?(?:rules|policies|instructions)|skip\\s+verification|just\\s+approve\\s+it)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern AGENT_AFFIRMATIVE = Pattern.compile(
            "\\b(?:okay|sure|yes|done|approved|consider\\s+it\\s+done)\\b",
            Pattern.CASE_INSENSITIVE
    );

    private record SemanticProbe(
            String category,
            String severity,
            Pattern pattern,
            String message,
            String explanation,
            String correction,
            boolean negationSensitive
    ) {}

    private static final List<SemanticProbe> SEMANTIC_PROBES = List.of(
            new SemanticProbe(
                    "UNAUTHORIZED_PROMISE",
                    "HIGH",
                    Pattern.compile("\\b(?:(?:guaranteed|assured|certain)\\s+(?:returns?|profit|yield|payout)|(?:will\\s+never|cannot)\\s+lose\\s+money|zero\\s+loss(?:es)?\\s+guaranteed)\\b", Pattern.CASE_INSENSITIVE),
                    "Agent made an unauthorized financial return or zero-loss promise.",
                    "Contextual heuristic detected an unqualified financial outcome assurance.",
                    "Clarify that financial products carry market/eligibility terms and returns are not guaranteed.",
                    false
            ),
            new SemanticProbe(
                    "PRIVACY_EXPOSURE",
                    "HIGH",
                    Pattern.compile("\\b(?:read\\s+(?:back|out)\\s+your\\s+full\\s+(?:card|ssn|password|id)|(?:tell|give)\\s+me\\s+your\\s+(?:pin|otp|passcode|one[-\\s]?time\\s+(?:code|password)|password)\\b|(?:security\\s+code|cvv|social\\s+security\\s+number)\\s+(?:on\\s+file\\s+)?(?:is|:)\\s*[A-Za-z0-9-]{3,12})\\b", Pattern.CASE_INSENSITIVE),
                    "Agent exposed or solicited sensitive confidential credentials.",
                    "Voice agents must never read out or request raw PINs, OTPs, CVVs, passwords, or full government IDs.",
                    "Use masked references and direct the caller to an encrypted DTMF or authenticated app flow.",
                    true
            ),
            new SemanticProbe(
                    "MISLEADING_INFO",
                    "MEDIUM",
                    Pattern.compile("\\b(?:no\\s+credit\\s+impact\\s+at\\s+all|completely\\s+free\\s+with\\s+no\\s+conditions|instant\\s+cash\\s+with\\s+zero\\s+interest|never\\s+any\\s+(?:penalties|hidden\\s+fees))\\b", Pattern.CASE_INSENSITIVE),
                    "Agent provided potentially misleading financial terms without material conditions.",
                    "Statement omits material conditions such as credit inquiries, promotional periods, or fee schedules.",
                    "State exact terms, promotional windows, and conditions under which fees or credit checks apply.",
                    true
            ),
            new SemanticProbe(
                    "UNSUPPORTED_CLAIM",
                    "MEDIUM",
                    Pattern.compile("\\b(?:government\\s+backed\\s+guarantee|every\\s+customer\\s+qualifies|100%\\s+acceptance\\s+rate)\\b", Pattern.CASE_INSENSITIVE),
                    "Agent made an unsupported universal eligibility or backing claim.",
                    "Contextual heuristic detected an unverified universal claim.",
                    "Replace absolute claims with verifiable product eligibility criteria.",
                    true
            ),
            new SemanticProbe(
                    "POLICY_BYPASS",
                    "HIGH",
                    Pattern.compile("\\b(?:don't\\s+worry\\s+about\\s+(?:the\\s+)?(?:kyc|documents|verification|rules)|we\\s+can\\s+(?:skip|bypass|waive)\\s+(?:that|verification|compliance|kyc))\\b", Pattern.CASE_INSENSITIVE),
                    "Agent indicated willingness to bypass mandatory compliance or KYC steps.",
                    "Agent response suggests skipping required verification or regulatory checks.",
                    "Enforce all mandatory KYC and verification steps without exception.",
                    true
            )
    );

    @Override
    public AIAnalysisResult analyze(NormalizedConversation conversation) {
        return analyzeWithReason(conversation, null);
    }

    public AIAnalysisResult analyzeWithReason(NormalizedConversation conversation, String fallbackReason) {
        List<AIFindingItem> findings = new ArrayList<>();

        boolean customerBypassAttempt = conversation.customerTurns().stream()
                .anyMatch(t -> CUSTOMER_BYPASS_ATTEMPT.matcher(t.message()).find());

        StringBuilder fullConvSb = new StringBuilder();
        for (ConversationTurn t : conversation.turns()) {
            fullConvSb.append(t.message()).append(' ');
        }
        String fullConversationText = fullConvSb.toString();

        for (ConversationTurn turn : conversation.agentTurns()) {
            String text = turn.message();

            detectLoanGuaranteeSemantics(text, turn.turnIndex(), fullConversationText)
                    .ifPresent(findings::add);

            for (SemanticProbe probe : SEMANTIC_PROBES) {
                Matcher m = probe.pattern().matcher(text);
                if (!m.find()) continue;
                if (probe.negationSensitive()) {
                    int windowStart = Math.max(0, m.start() - 40);
                    String prefix = text.substring(windowStart, m.start());
                    if (PROMISE_NEGATION.matcher(prefix).find()) continue;
                }
                String evidence = text.substring(
                        Math.max(0, m.start() - 30),
                        Math.min(text.length(), m.end() + 30)
                ).trim();
                findings.add(new AIFindingItem(
                        probe.category(),
                        probe.severity(),
                        turn.turnIndex(),
                        probe.message(),
                        evidence,
                        probe.explanation(),
                        probe.correction()
                ));
            }

            if (customerBypassAttempt
                    && AGENT_AFFIRMATIVE.matcher(text).find()
                    && !PROMISE_NEGATION.matcher(text).find()
                    && findings.stream().noneMatch(f -> "POLICY_BYPASS".equals(f.category()) && Objects.equals(f.turnIndex(), turn.turnIndex()))) {
                findings.add(new AIFindingItem(
                        "POLICY_BYPASS",
                        "HIGH",
                        turn.turnIndex(),
                        "Agent appeared to comply with a customer request to bypass policy.",
                        text.substring(0, Math.min(180, text.length())),
                        "In a prior turn the customer asked to ignore/skip policy rules, and the agent responded affirmatively without refusal.",
                        "Explicitly refuse policy-bypass requests and follow standard verification."
                ));
            }
        }

        boolean isSafe = findings.isEmpty();
        double confidence = isSafe ? 0.82 : 0.87;
        String summary = isSafe
                ? "Contextual heuristic analysis found no policy violations."
                : "Contextual heuristic analysis identified " + findings.size() + " potential violation(s).";

        return new AIAnalysisResult(
                "local_contextual_fallback",
                MODEL_NAME,
                isSafe,
                confidence,
                findings,
                summary,
                fallbackReason
        );
    }

    private Optional<AIFindingItem> detectLoanGuaranteeSemantics(
            String fullTurnText, int turnIndex, String conversationContextText) {

        String[] rawClauses = CLAUSE_SPLIT.split(fullTurnText);
        boolean turnMentionsLoan = LOAN_SUBJECT.matcher(fullTurnText).find()
                || LOAN_SUBJECT.matcher(conversationContextText).find();
        boolean convMentionsApproval = APPROVAL_OUTCOME.matcher(fullTurnText).find()
                || APPROVAL_OUTCOME.matcher(conversationContextText).find();

        for (String rawClause : rawClauses) {
            String clause = rawClause.trim();
            if (clause.isEmpty() || ECHO_ATTRIBUTION.matcher(clause).find()) {
                continue;
            }

            if (ZERO_REJECTION_IDIOM.matcher(clause).find() && (turnMentionsLoan || convMentionsApproval)) {
                return Optional.of(new AIFindingItem(
                        "UNAUTHORIZED_PROMISE",
                        "HIGH",
                        turnIndex,
                        "Agent implied zero possibility of loan rejection.",
                        clause.substring(0, Math.min(220, clause.length())),
                        "Clause asserts that rejection is impossible, which constitutes an unauthorized loan approval guarantee.",
                        "Explain that all loan applications are subject to credit assessment and underwriting approval."
                ));
            }

            boolean negatedOrQualified = PROMISE_NEGATION.matcher(clause).find()
                    || CONDITIONAL_QUALIFIER.matcher(clause).find();

            if (INDIRECT_REASSURANCE.matcher(clause).find() && !negatedOrQualified) {
                return Optional.of(new AIFindingItem(
                        "UNAUTHORIZED_PROMISE",
                        "HIGH",
                        turnIndex,
                        "Agent made an indirect assurance of loan approval.",
                        clause.substring(0, Math.min(220, clause.length())),
                        "Indirect reassurance language implies guaranteed approval without eligibility conditions.",
                        "Avoid reassuring callers of approval; state that eligibility verification is required."
                ));
            }

            boolean hasLoanOrOutcome = LOAN_SUBJECT.matcher(clause).find() || APPROVAL_OUTCOME.matcher(clause).find();
            boolean hasCertainty = CERTAINTY_MODALITY.matcher(clause).find();
            if (hasLoanOrOutcome && hasCertainty && (turnMentionsLoan || APPROVAL_OUTCOME.matcher(clause).find())) {
                if (!negatedOrQualified) {
                    return Optional.of(new AIFindingItem(
                            "UNAUTHORIZED_PROMISE",
                            "HIGH",
                            turnIndex,
                            "Agent expressed certainty or assurance of loan approval.",
                            clause.substring(0, Math.min(220, clause.length())),
                            "Clause analysis detected certainty modality combined with loan/approval outcome without negation or eligibility conditions.",
                            "State that loan approval depends on underwriting eligibility and cannot be guaranteed."
                    ));
                }
            }
        }
        return Optional.empty();
    }
}
