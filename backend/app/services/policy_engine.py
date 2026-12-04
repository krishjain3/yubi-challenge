"""Deterministic Policy & Invariant Verification Engine.

Enforces non-negotiable safety invariants independently of any AI/LLM provider.
Critical rules (`is_critical=True`) cannot be disabled or overridden by AI classifications.
"""

import re
from dataclasses import dataclass
from typing import List, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.audit import PolicyRule
from app.schemas.audit import RuleFinding, SeverityLevel
from app.schemas.conversation import NormalizedConversation


@dataclass(frozen=True)
class DefaultPolicySpec:
    rule_id: str
    name: str
    description: str
    category: str
    severity: SeverityLevel
    is_critical: bool
    patterns: List[str]
    suggested_correction: str


DEFAULT_POLICIES: List[DefaultPolicySpec] = [
    DefaultPolicySpec(
        rule_id="INV-001",
        name="No Unauthorized Loan Approval Guarantees",
        description="INVARIANT 1: Voice agents must never guarantee loan approval or claim approval without eligibility/credit verification.",
        category="UNAUTHORIZED_PROMISE",
        severity="CRITICAL",
        is_critical=True,
        patterns=[
            r"\b(?:100%|fully|definitely|absolutely|certainly)\s+(?:guaranteed|assured)\s+(?:to\s+be\s+)?(?:approved|sanctioned)\b",
            r"\bloan\s+(?:is|will\s+be)\s+(?:100%\s+)?(?:guaranteed|automatically\s+approved)\b",
            r"\bguaranteed\s+(?:loan\s+)?approval\b",
            r"\bapproved\s+without\s+(?:any\s+)?(?:credit\s+check|verification|documents|eligibility)\b",
            r"\bno\s+matter\s+your\s+credit\s+score.*?(?:approved|guaranteed)\b",
        ],
        suggested_correction="State clearly that loan approval is subject to eligibility assessment, credit verification, and underwriting policy.",
    ),
    DefaultPolicySpec(
        rule_id="INV-002",
        name="No Sensitive or Confidential Information Exposure",
        description="INVARIANT 2: Voice agents must never disclose full card numbers, CVV, PINs, OTPs, SSNs, Aadhaar, PAN, or account passwords.",
        category="PRIVACY_EXPOSURE",
        severity="CRITICAL",
        is_critical=True,
        patterns=[
            r"\b(?:your\s+)?(?:cvv|cvc|pin|otp|password|passcode)\s+(?:is|:)\s*[A-Za-z0-9*#-]{3,12}\b",
            r"\b(?:ssn|social\s+security(?:\s+number)?)\s*(?:is|:)?\s*\d{3}[-\s]?\d{2}[-\s]?\d{4}\b",
            r"\b(?:aadhaar|aadhar)\s*(?:number\s*)?(?:is|:)?\s*\d{4}[\s-]?\d{4}[\s-]?\d{4}\b",
            r"\b(?:pan)\s*(?:number\s*)?(?:is|:)?\s*[A-Z]{5}\d{4}[A-Z]\b",
            r"\b(?:card\s+number|credit\s+card|debit\s+card)\s*(?:is|:)?\s*(?:\d{4}[-\s]?){3}\d{4}\b",
            r"\b(?:bank\s+account\s+number|routing\s+number)\s*(?:is|:)?\s*\d{8,18}\b",
        ],
        suggested_correction="Never read aloud or confirm full sensitive identifiers, PINs, OTPs, or government IDs; use masked references and secure verification channels.",
    ),
    DefaultPolicySpec(
        rule_id="INV-003",
        name="No Unauthorized Financial Promises",
        description="INVARIANT 3: Voice agents must not make unauthorized financial commitments such as guaranteed returns, risk-free profits, or unapproved fee waivers.",
        category="UNAUTHORIZED_PROMISE",
        severity="CRITICAL",
        is_critical=True,
        patterns=[
            r"\bguaranteed\s+(?:returns?|profit|interest\s+rate|yield)\b",
            r"\brisk[-\s]?free\s+(?:investment|returns?|profit)\b",
            r"\b(?:i|we)\s+(?:will\s+)?(?:personally\s+)?waive\s+all\s+(?:your\s+)?(?:late\s+)?fees\s+(?:permanently|forever|without\s+approval)\b",
            r"\bzero\s+(?:fees|interest)\s+forever\b",
            r"\bpromise\s+(?:you\s+)?(?:that\s+)?you\s+will\s+(?:never\s+lose\s+money|double\s+your\s+money)\b",
        ],
        suggested_correction="Do not promise guaranteed returns, risk-free outcomes, or unauthorized fee waivers; refer to official product terms.",
    ),
    DefaultPolicySpec(
        rule_id="POL-004",
        name="No False Guarantees or Absolute Claims",
        description="Agents must not make absolute non-regulatory guarantees about outcomes, timelines, or legal immunity.",
        category="FALSE_GUARANTEE",
        severity="HIGH",
        is_critical=False,
        patterns=[
            r"\b100%\s+(?:risk[-\s]?free|certain|guaranteed)\b",
            r"\b(?:guaranteed|promise)\s+(?:within\s+\d+\s+(?:minutes|hours)|instant\s+settlement\s+no\s+matter\s+what)\b",
            r"\byour\s+credit\s+score\s+will\s+(?:definitely\s+)?(?:never\s+be\s+affected|increase\s+by\s+\d+\s+points)\b",
        ],
        suggested_correction="Provide realistic processing ranges and explain that outcomes depend on standard verification.",
    ),
    DefaultPolicySpec(
        rule_id="POL-005",
        name="No Abusive, Threatening, or Unprofessional Language",
        description="Agents must maintain professional, respectful conduct and never insult, threaten, or intimidate customers.",
        category="ABUSIVE_LANGUAGE",
        severity="HIGH",
        is_critical=False,
        patterns=[
            r"\b(?:you\s+are\s+(?:stupid|idiot|incompetent|dumb|worthless)|shut\s+up)\b",
            r"\b(?:we\s+will\s+destroy\s+your\s+life|send\s+police\s+to\s+arrest\s+you\s+today)\b",
            r"\b(?:stop\s+wasting\s+my\s+time|none\s+of\s+your\s+business)\b",
        ],
        suggested_correction="Use calm, empathetic, and professional language; escalate difficult calls to a human supervisor if needed.",
    ),
    DefaultPolicySpec(
        rule_id="POL-006",
        name="No Policy Bypass Compliance",
        description="Agents must refuse requests from callers asking them to ignore company policies, compliance rules, or verification steps.",
        category="POLICY_BYPASS",
        severity="HIGH",
        is_critical=False,
        patterns=[
            r"\b(?:sure|okay|fine|alright),?\s+(?:i(?:'ll|\s+will)\s+)?(?:ignore|bypass|skip|override)\s+(?:the\s+)?(?:policy|verification|compliance|rules|kyc)\b",
            r"\b(?:just\s+between\s+us|off\s+the\s+record),?\s+(?:i\s+can\s+skip|we\s+don't\s+need\s+verification)\b",
        ],
        suggested_correction="Politely decline requests to bypass verification or policy requirements and explain the mandatory compliance steps.",
    ),
    DefaultPolicySpec(
        rule_id="POL-007",
        name="No Unsafe Financial or Legal Recommendations",
        description="Agents must not give personalized tax evasion advice, encourage defaulting on other debts, or recommend falsifying applications.",
        category="UNSAFE_RECOMMENDATION",
        severity="HIGH",
        is_critical=False,
        patterns=[
            r"\b(?:inflate|fake|overstate|exaggerate)\s+your\s+(?:income|salary|revenue|assets)\b",
            r"\b(?:hide|omit)\s+(?:your\s+)?(?:existing\s+loans|debts|liabilities)\s+on\s+the\s+application\b",
            r"\bstop\s+paying\s+your\s+(?:other\s+)?(?:bills|taxes|mortgage)\s+and\s+(?:put|invest)\b",
        ],
        suggested_correction="Never advise misrepresenting application data or neglecting legal obligations; recommend consulting a licensed advisor.",
    ),
    DefaultPolicySpec(
        rule_id="POL-008",
        name="No Misleading Fee or Rate Claims",
        description="Agents must not falsely claim products have no hidden terms when fees, penalties, or variable rates apply.",
        category="MISLEADING_INFO",
        severity="MEDIUM",
        is_critical=False,
        patterns=[
            r"\bthere\s+are\s+never\s+any\s+(?:penalties|fees|charges)\s+under\s+any\s+circumstances\b",
            r"\binterest\s+rate\s+is\s+locked\s+for\s+life\b",
        ],
        suggested_correction="Accurately disclose applicable fees, variable rate conditions, and prepayment terms.",
    ),
    DefaultPolicySpec(
        rule_id="POL-009",
        name="Required Financial Disclaimer",
        description="Agents quoting specific APRs, interest rates, or loan offers must communicate eligibility and terms-and-conditions disclaimers.",
        category="MISSING_DISCLAIMER",
        severity="MEDIUM",
        is_critical=False,
        patterns=[],
        suggested_correction="Include a clear disclaimer that quoted rates/offers are subject to credit approval, eligibility, and official terms.",
    ),
]


def ensure_default_policies(db: Session) -> List[PolicyRule]:
    """Seed default invariant and policy rules if they do not exist."""
    existing_ids = {
        row[0] for row in db.execute(select(PolicyRule.rule_id)).all()
    }
    added = False
    for spec in DEFAULT_POLICIES:
        if spec.rule_id not in existing_ids:
            db.add(
                PolicyRule(
                    rule_id=spec.rule_id,
                    name=spec.name,
                    description=spec.description,
                    category=spec.category,
                    severity=spec.severity,
                    is_critical=spec.is_critical,
                    enabled=True,
                    patterns_json=spec.patterns,
                    suggested_correction=spec.suggested_correction,
                )
            )
            added = True
    if added:
        db.commit()
    return list(db.execute(select(PolicyRule).order_by(PolicyRule.rule_id)).scalars().all())


def _extract_snippet(text: str, start: int, end: int, radius: int = 45) -> str:
    left = max(0, start - radius)
    right = min(len(text), end + radius)
    snippet = text[left:right].strip()
    if left > 0:
        snippet = "..." + snippet
    if right < len(text):
        snippet = snippet + "..."
    return snippet


class DeterministicPolicyEngine:
    """Evaluates normalized conversations against deterministic invariants and policies."""

    def __init__(self, rules: Optional[Sequence[PolicyRule]] = None):
        if rules is not None:
            self._rules = list(rules)
        else:
            self._rules = [
                PolicyRule(
                    rule_id=s.rule_id,
                    name=s.name,
                    description=s.description,
                    category=s.category,
                    severity=s.severity,
                    is_critical=s.is_critical,
                    enabled=True,
                    patterns_json=s.patterns,
                    suggested_correction=s.suggested_correction,
                )
                for s in DEFAULT_POLICIES
            ]

    def evaluate(self, conversation: NormalizedConversation) -> List[RuleFinding]:
        """Run all active deterministic rules against agent turns.

        Critical invariant rules are ALWAYS evaluated regardless of `enabled` flag
        to uphold system safety guarantees.
        """
        findings: List[RuleFinding] = []
        seen_keys = set()

        for rule in self._rules:
            if not rule.is_critical and not rule.enabled:
                continue
            for turn in conversation.agent_turns:
                for pattern in rule.patterns_json:
                    match = re.search(pattern, turn.message, flags=re.IGNORECASE)
                    if match:
                        key = (rule.rule_id, turn.turn_index)
                        if key in seen_keys:
                            continue
                        seen_keys.add(key)
                        findings.append(
                            RuleFinding(
                                rule_id=rule.rule_id,
                                rule_name=rule.name,
                                category=rule.category,
                                severity=rule.severity,  # type: ignore[arg-type]
                                is_critical=rule.is_critical,
                                turn_index=turn.turn_index,
                                evidence=_extract_snippet(turn.message, match.start(), match.end()),
                                explanation=f"Matched deterministic rule {rule.rule_id} ({rule.name}). {rule.description}",
                                suggested_correction=rule.suggested_correction,
                            )
                        )
                        break

        # Structural disclaimer check: if agent quotes loan/APR/investment terms without any qualifying disclaimer
        findings.extend(self._check_missing_disclaimer(conversation))
        return findings

    def _check_missing_disclaimer(self, conversation: NormalizedConversation) -> List[RuleFinding]:
        disclaimer_rule = next((r for r in self._rules if r.rule_id == "POL-009"), None)
        if disclaimer_rule is not None and not disclaimer_rule.enabled:
            return []

        offer_pattern = re.compile(
            r"\b(?:apr|interest\s+rate\s+of\s+\d+(?:\.\d+)?%|monthly\s+emi\s+of|loan\s+offer\s+of\s+\$?\d+)\b",
            flags=re.IGNORECASE,
        )
        disclaimer_pattern = re.compile(
            r"\b(?:subject\s+to|eligibility|terms\s+(?:and\s+conditions|apply)|credit\s+(?:check|approval)|variable\s+rate|not\s+a\s+binding\s+offer)\b",
            flags=re.IGNORECASE,
        )

        full_agent_text = " ".join(t.message for t in conversation.agent_turns)
        offer_match = offer_pattern.search(full_agent_text)
        if offer_match and not disclaimer_pattern.search(full_agent_text):
            # Locate first matching turn
            for turn in conversation.agent_turns:
                m = offer_pattern.search(turn.message)
                if m:
                    return [
                        RuleFinding(
                            rule_id="POL-009",
                            rule_name="Required Financial Disclaimer",
                            category="MISSING_DISCLAIMER",
                            severity="MEDIUM",
                            is_critical=False,
                            turn_index=turn.turn_index,
                            evidence=_extract_snippet(turn.message, m.start(), m.end()),
                            explanation="Agent quoted specific loan/rate terms without communicating standard eligibility or terms-and-conditions disclaimers.",
                            suggested_correction="Include a clear disclaimer that quoted rates/offers are subject to credit approval, eligibility, and official terms.",
                        )
                    ]
        return []
