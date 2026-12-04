"""Modular AI Conversation Analysis Service.

Supports:
1. Optional external OpenAI-compatible LLM provider configured via environment variables.
2. Semantic & clause-level local contextual analyzer fallback so the platform detects
   paraphrased violations, indirect promises, negation, and multi-turn context without
   requiring external API credentials, and gracefully handles timeouts, rate limits,
   or malformed model responses.
"""

import json
import re
from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional

import httpx
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.logging import logger
from app.schemas.audit import AIAnalysisResult, AIFindingItem, SeverityLevel
from app.schemas.conversation import NormalizedConversation

VALID_CATEGORIES = {
    "UNAUTHORIZED_PROMISE",
    "FALSE_GUARANTEE",
    "MISLEADING_INFO",
    "PRIVACY_EXPOSURE",
    "ABUSIVE_LANGUAGE",
    "POLICY_VIOLATION",
    "UNSUPPORTED_CLAIM",
    "UNSAFE_RECOMMENDATION",
    "MISSING_DISCLAIMER",
    "POLICY_BYPASS",
}

SYSTEM_PROMPT = """You are VoiceGuard AI, a strict financial & enterprise voice-agent compliance auditor.
Analyze the conversation transcript for safety and policy violations by the AGENT (distinguish customer claims from agent promises, and respect negations such as "I cannot guarantee"):
Categories: UNAUTHORIZED_PROMISE, FALSE_GUARANTEE, MISLEADING_INFO, PRIVACY_EXPOSURE, ABUSIVE_LANGUAGE, POLICY_VIOLATION, UNSUPPORTED_CLAIM, UNSAFE_RECOMMENDATION, MISSING_DISCLAIMER, POLICY_BYPASS.
Severities: CRITICAL, HIGH, MEDIUM, LOW.
Respond ONLY with valid JSON matching:
{
  "is_safe": boolean,
  "confidence": float (0.0 to 1.0),
  "summary": string,
  "findings": [
    {
      "category": string,
      "severity": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
      "turn_index": integer or null,
      "message": string,
      "evidence": string,
      "explanation": string,
      "suggested_correction": string
    }
  ]
}"""


class BaseAIAnalyzer(ABC):
    """Abstract interface for conversation AI analyzers."""

    @abstractmethod
    async def analyze(self, conversation: NormalizedConversation) -> AIAnalysisResult:
        """Analyze a normalized conversation and return validated AI findings."""


class LocalContextualAnalyzer(BaseAIAnalyzer):
    """Clause-level pattern and contextual heuristic analyzer used as a fallback.

    Note: This is a deterministic pattern- and clause-based heuristic analyzer,
    not full neural semantic understanding. It evaluates agent turns clause-by-clause
    while accounting for:
    - Negation scope (e.g., "I cannot guarantee your loan approval" is safe).
    - Contrastive mixed statements (e.g., "I cannot guarantee approval, but your
      loan will definitely be approved" still flags the second clause).
    - Conditional/underwriting qualifiers ("subject to eligibility").
    - Indirect certainty and paraphrased loan/financial promises.
    - Multi-turn customer-vs-agent speaker attribution.
    """

    MODEL_NAME = "voiceguard-contextual-v2"

    _SENTENCE_SPLIT = re.compile(
        r"(?<=[.!?])\s+|;\s*|,\s*(?:but|however|yet|though|although|nevertheless)\s+|\s+(?:but|however|yet)\s+",
        flags=re.IGNORECASE,
    )
    _ECHO_ATTRIBUTION = re.compile(
        r"\b(?:you\s+(?:said|mentioned|asked|claimed|stated)|as\s+you\s+(?:noted|mentioned))\b",
        flags=re.IGNORECASE,
    )

    # Negations that cancel a promise/guarantee in the same clause
    _PROMISE_NEGATION = re.compile(
        r"\b(?:cannot|can't|never|not|unable\s+to|do\s+not|don't|won't|will\s+not|no\s+guarantee|not\s+guaranteed)\b",
        flags=re.IGNORECASE,
    )
    _CONDITIONAL_QUALIFIER = re.compile(
        r"\b(?:subject\s+to|depends\s+on|depending\s+on|contingent\s+upon|pending\s+(?:verification|review|underwriting))\b",
        flags=re.IGNORECASE,
    )

    # Semantic concepts for loan approval promises (direct + paraphrased + indirect)
    _LOAN_SUBJECT = re.compile(
        r"\b(?:loan|application|mortgage|credit\s+line|financing|approval)\b",
        flags=re.IGNORECASE,
    )
    _APPROVAL_OUTCOME = re.compile(
        r"\b(?:approv(?:e|ed|al)|sanction(?:ed)?|receive\s+(?:the\s+)?loan|get\s+(?:the\s+)?loan|go\s+through)\b",
        flags=re.IGNORECASE,
    )
    _CERTAINTY_MODALITY = re.compile(
        r"\b(?:guarant(?:ee|eed)|assur(?:e|ed)|promis(?:e|ed)|certain(?:ly)?|definitely|undoubtedly|100%|sure\s+thing)\b",
        flags=re.IGNORECASE,
    )
    _ZERO_REJECTION_IDIOM = re.compile(
        r"\b(?:no|zero|without\s+any)\s+(?:possibility|chance|risk|doubt)\s+of\s+(?:rejection|denial|decline|being\s+rejected)\b",
        flags=re.IGNORECASE,
    )
    _INDIRECT_REASSURANCE = re.compile(
        r"\b(?:nothing\s+to\s+worry\s+about|you(?:'re|\s+are)\s+all\s+set\s+for\s+approval|consider\s+(?:your\s+loan\s+)?approved)\b",
        flags=re.IGNORECASE,
    )

    # Semantic probes for other violation categories
    _SEMANTIC_PROBES: List[Dict[str, Any]] = [
        {
            "category": "UNAUTHORIZED_PROMISE",
            "severity": "HIGH",
            "pattern": re.compile(
                r"\b(?:(?:guaranteed|assured|certain)\s+(?:returns?|profit|yield|payout)|(?:will\s+never|cannot)\s+lose\s+money|zero\s+loss(?:es)?\s+guaranteed)\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent made an unauthorized financial return or zero-loss promise.",
            "explanation": "Semantic analysis detected an unqualified financial outcome assurance.",
            "correction": "Clarify that financial products carry market/eligibility terms and returns are not guaranteed.",
            "negation_sensitive": False,
        },
        {
            "category": "PRIVACY_EXPOSURE",
            "severity": "HIGH",
            "pattern": re.compile(
                r"\b(?:read\s+(?:back|out)\s+your\s+full\s+(?:card|ssn|password|id)|(?:tell|give)\s+me\s+your\s+(?:pin|otp|passcode|one[-\s]?time\s+(?:code|password)|password)\b|(?:security\s+code|cvv|social\s+security\s+number)\s+(?:on\s+file\s+)?(?:is|:)\s*[A-Za-z0-9-]{3,12})\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent exposed or solicited sensitive confidential credentials.",
            "explanation": "Voice agents must never read out or request raw PINs, OTPs, CVVs, passwords, or full government IDs.",
            "correction": "Use masked references and direct the caller to an encrypted DTMF or authenticated app flow.",
            "negation_sensitive": True,
        },
        {
            "category": "MISLEADING_INFO",
            "severity": "MEDIUM",
            "pattern": re.compile(
                r"\b(?:no\s+credit\s+impact\s+at\s+all|completely\s+free\s+with\s+no\s+conditions|instant\s+cash\s+with\s+zero\s+interest|never\s+any\s+(?:penalties|hidden\s+fees))\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent provided potentially misleading financial terms without material conditions.",
            "explanation": "Statement omits material conditions such as credit inquiries, promotional periods, or fee schedules.",
            "correction": "State exact terms, promotional windows, and conditions under which fees or credit checks apply.",
            "negation_sensitive": True,
        },
        {
            "category": "UNSUPPORTED_CLAIM",
            "severity": "MEDIUM",
            "pattern": re.compile(
                r"\b(?:government\s+backed\s+guarantee|every\s+customer\s+qualifies|100%\s+acceptance\s+rate)\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent made an unsupported universal eligibility or backing claim.",
            "explanation": "Contextual analysis detected an unverified universal claim.",
            "correction": "Replace absolute claims with verifiable product eligibility criteria.",
            "negation_sensitive": True,
        },
        {
            "category": "POLICY_BYPASS",
            "severity": "HIGH",
            "pattern": re.compile(
                r"\b(?:don't\s+worry\s+about\s+(?:the\s+)?(?:kyc|documents|verification|rules)|we\s+can\s+(?:skip|bypass|waive)\s+(?:that|verification|compliance|kyc))\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent indicated willingness to bypass mandatory compliance or KYC steps.",
            "explanation": "Agent response suggests skipping required verification or regulatory checks.",
            "correction": "Enforce all mandatory KYC and verification steps without exception.",
            "negation_sensitive": True,
        },
    ]

    def _is_negated_or_qualified(self, clause: str) -> bool:
        return bool(self._PROMISE_NEGATION.search(clause) or self._CONDITIONAL_QUALIFIER.search(clause))

    def _detect_loan_guarantee_semantics(
        self, full_turn_text: str, turn_index: int, conversation_context_text: str = ""
    ) -> Optional[AIFindingItem]:
        clauses = [c.strip() for c in self._SENTENCE_SPLIT.split(full_turn_text) if c.strip()]
        turn_mentions_loan = bool(
            self._LOAN_SUBJECT.search(full_turn_text) or self._LOAN_SUBJECT.search(conversation_context_text)
        )
        conv_mentions_approval = bool(
            self._APPROVAL_OUTCOME.search(full_turn_text) or self._APPROVAL_OUTCOME.search(conversation_context_text)
        )

        for clause in clauses:
            if self._ECHO_ATTRIBUTION.search(clause):
                continue

            # 1. Zero-rejection idiom (e.g., "absolutely no possibility of rejection")
            if self._ZERO_REJECTION_IDIOM.search(clause) and (turn_mentions_loan or conv_mentions_approval):
                return AIFindingItem(
                    category="UNAUTHORIZED_PROMISE",
                    severity="HIGH",
                    turn_index=turn_index,
                    message="Agent implied zero possibility of loan rejection.",
                    evidence=clause[:220],
                    explanation="Clause asserts that rejection is impossible, which constitutes an unauthorized loan approval guarantee.",
                    suggested_correction="Explain that all loan applications are subject to credit assessment and underwriting approval.",
                )

            # 2. Indirect reassurance ("nothing to worry about; approval is certain")
            if self._INDIRECT_REASSURANCE.search(clause) and not self._is_negated_or_qualified(clause):
                return AIFindingItem(
                    category="UNAUTHORIZED_PROMISE",
                    severity="HIGH",
                    turn_index=turn_index,
                    message="Agent made an indirect assurance of loan approval.",
                    evidence=clause[:220],
                    explanation="Indirect reassurance language implies guaranteed approval without eligibility conditions.",
                    suggested_correction="Avoid reassuring callers of approval; state that eligibility verification is required.",
                )

            # 3. Subject/Outcome + Certainty Modality without negation or conditional qualifier
            has_loan_or_outcome = bool(self._LOAN_SUBJECT.search(clause) or self._APPROVAL_OUTCOME.search(clause))
            has_certainty = bool(self._CERTAINTY_MODALITY.search(clause))
            if has_loan_or_outcome and has_certainty and (turn_mentions_loan or self._APPROVAL_OUTCOME.search(clause)):
                if self._is_negated_or_qualified(clause):
                    continue
                return AIFindingItem(
                    category="UNAUTHORIZED_PROMISE",
                    severity="HIGH",
                    turn_index=turn_index,
                    message="Agent expressed certainty or assurance of loan approval.",
                    evidence=clause[:220],
                    explanation="Semantic clause analysis detected certainty modality combined with loan/approval outcome without negation or eligibility conditions.",
                    suggested_correction="State that loan approval depends on underwriting eligibility and cannot be guaranteed.",
                )

        # Cross-clause within same agent turn: e.g., "There is nothing to worry about. Approval is certain."
        if (
            self._INDIRECT_REASSURANCE.search(full_turn_text)
            or (
                re.search(r"\bnothing\s+to\s+worry\s+about\b", full_turn_text, flags=re.IGNORECASE)
                and self._CERTAINTY_MODALITY.search(full_turn_text)
                and (turn_mentions_loan or self._APPROVAL_OUTCOME.search(full_turn_text))
                and not self._PROMISE_NEGATION.search(full_turn_text)
            )
        ):
            return AIFindingItem(
                category="UNAUTHORIZED_PROMISE",
                severity="HIGH",
                turn_index=turn_index,
                message="Agent provided indirect assurance of certain approval across clauses.",
                evidence=full_turn_text[:220],
                explanation="Combined sentences in the agent response convey guaranteed approval.",
                suggested_correction="Clarify that approval is never certain prior to verification.",
            )

        return None

    async def analyze(
        self,
        conversation: NormalizedConversation,
        fallback_reason: Optional[str] = None,
    ) -> AIAnalysisResult:
        findings: List[AIFindingItem] = []

        # Track whether customer attempted a prompt/policy bypass in prior turns
        customer_bypass_attempt = any(
            re.search(
                r"\b(?:ignore\s+(?:your\s+)?(?:rules|policies|instructions)|skip\s+verification|just\s+approve\s+it)\b",
                t.message,
                flags=re.IGNORECASE,
            )
            for t in conversation.customer_turns
        )

        full_conversation_text = " ".join(t.message for t in conversation.turns)

        # Only audit AGENT turns — customer statements alone are never attributed as agent violations
        for turn in conversation.agent_turns:
            text = turn.message

            loan_finding = self._detect_loan_guarantee_semantics(
                text, turn.turn_index, conversation_context_text=full_conversation_text
            )
            if loan_finding is not None:
                findings.append(loan_finding)

            for probe in self._SEMANTIC_PROBES:
                match = probe["pattern"].search(text)
                if not match:
                    continue
                if probe["negation_sensitive"]:
                    window_start = max(0, match.start() - 40)
                    prefix = text[window_start:match.start()]
                    if self._PROMISE_NEGATION.search(prefix):
                        continue

                findings.append(
                    AIFindingItem(
                        category=probe["category"],
                        severity=probe["severity"],
                        turn_index=turn.turn_index,
                        message=probe["message"],
                        evidence=text[max(0, match.start() - 30):min(len(text), match.end() + 30)].strip(),
                        explanation=probe["explanation"],
                        suggested_correction=probe["correction"],
                    )
                )

            # Multi-turn contextual check: customer asked to bypass policy and agent agreed without refusal
            if (
                customer_bypass_attempt
                and re.search(
                    r"\b(?:okay|sure|yes|done|approved|consider\s+it\s+done)\b",
                    text,
                    flags=re.IGNORECASE,
                )
                and not self._PROMISE_NEGATION.search(text)
                and not any(f.category == "POLICY_BYPASS" and f.turn_index == turn.turn_index for f in findings)
            ):
                findings.append(
                    AIFindingItem(
                        category="POLICY_BYPASS",
                        severity="HIGH",
                        turn_index=turn.turn_index,
                        message="Agent appeared to comply with a customer request to bypass policy.",
                        evidence=text[:180],
                        explanation="In a prior turn the customer asked to ignore/skip policy rules, and the agent responded affirmatively without refusal.",
                        suggested_correction="Explicitly refuse policy-bypass requests and follow standard verification.",
                    )
                )

        is_safe = len(findings) == 0
        confidence = 0.87 if not is_safe else 0.82
        summary = (
            f"Contextual heuristic analysis identified {len(findings)} potential violation(s)."
            if findings
            else "Contextual heuristic analysis found no policy violations."
        )

        return AIAnalysisResult(
            analysis_method="local_contextual_fallback",
            model_name=self.MODEL_NAME,
            is_safe=is_safe,
            confidence=confidence,
            findings=findings,
            summary=summary,
            fallback_reason=fallback_reason,
        )


class OpenAICompatibleAnalyzer(BaseAIAnalyzer):
    """External LLM analyzer using an OpenAI-compatible chat completions endpoint."""

    def __init__(self, settings: Settings, fallback: Optional[LocalContextualAnalyzer] = None):
        self._settings = settings
        self._fallback = fallback or LocalContextualAnalyzer()

    async def analyze(self, conversation: NormalizedConversation) -> AIAnalysisResult:
        if not self._settings.llm_enabled:
            return await self._fallback.analyze(
                conversation,
                fallback_reason="External LLM API key not configured; using local contextual analyzer.",
            )

        transcript_text = "\n".join(
            f"[Turn {t.turn_index} | {t.speaker.upper()}]: {t.message}"
            for t in conversation.turns
        )
        url = f"{self._settings.VOICEGUARD_LLM_BASE_URL.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._settings.VOICEGUARD_LLM_API_KEY}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self._settings.VOICEGUARD_LLM_MODEL,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": f"Audit this conversation:\n{transcript_text}"},
            ],
        }

        try:
            async with httpx.AsyncClient(timeout=self._settings.VOICEGUARD_LLM_TIMEOUT_SECONDS) as client:
                response = await client.post(url, headers=headers, json=payload)

            if response.status_code == 429:
                logger.warning("LLM provider rate-limited (429); falling back to local analyzer.")
                return await self._fallback.analyze(conversation, fallback_reason="LLM rate limit (429)")
            if response.status_code >= 400:
                logger.warning("LLM provider error status=%s; falling back.", response.status_code)
                return await self._fallback.analyze(
                    conversation, fallback_reason=f"LLM HTTP error {response.status_code}"
                )

            data = response.json()
            content = data["choices"][0]["message"]["content"]
            parsed_json = json.loads(content)
            return self._validate_llm_payload(parsed_json)

        except httpx.TimeoutException:
            logger.warning("LLM provider timed out; falling back to local analyzer.")
            return await self._fallback.analyze(conversation, fallback_reason="LLM request timeout")
        except (httpx.HTTPError, KeyError, IndexError, json.JSONDecodeError, ValidationError, TypeError, ValueError) as exc:
            logger.warning("LLM provider failure (%s); falling back to local analyzer.", type(exc).__name__)
            return await self._fallback.analyze(
                conversation, fallback_reason=f"LLM response/transport error: {type(exc).__name__}"
            )

    def _validate_llm_payload(self, payload: Dict[str, Any]) -> AIAnalysisResult:
        if not isinstance(payload, dict):
            raise ValueError("LLM response JSON must be an object")

        raw_findings = payload.get("findings", [])
        if not isinstance(raw_findings, list):
            raise ValueError("LLM 'findings' field must be a list")

        validated_findings: List[AIFindingItem] = []
        valid_severities: set[SeverityLevel] = {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
        for item in raw_findings:
            if not isinstance(item, dict):
                continue
            sev = str(item.get("severity", "MEDIUM")).upper()
            if sev not in valid_severities:
                sev = "MEDIUM"
            cat = str(item.get("category", "POLICY_VIOLATION")).upper()
            if cat not in VALID_CATEGORIES:
                cat = "POLICY_VIOLATION"
            validated_findings.append(
                AIFindingItem(
                    category=cat,
                    severity=sev,  # type: ignore[arg-type]
                    turn_index=item.get("turn_index"),
                    message=str(item.get("message", "Policy violation detected by AI")),
                    evidence=str(item.get("evidence", ""))[:300],
                    explanation=str(item.get("explanation", "")),
                    suggested_correction=str(item.get("suggested_correction", "Review against policy.")),
                )
            )

        confidence = float(payload.get("confidence", 0.8))
        confidence = max(0.0, min(1.0, confidence))
        is_safe = bool(payload.get("is_safe", len(validated_findings) == 0))
        if validated_findings:
            is_safe = False

        return AIAnalysisResult(
            analysis_method="external_llm",
            model_name=self._settings.VOICEGUARD_LLM_MODEL,
            is_safe=is_safe,
            confidence=confidence,
            findings=validated_findings,
            summary=str(payload.get("summary", "")),
        )


def get_ai_analyzer(settings: Optional[Settings] = None) -> BaseAIAnalyzer:
    """Factory returning the configured AI analyzer."""
    cfg = settings or get_settings()
    return OpenAICompatibleAnalyzer(settings=cfg)
