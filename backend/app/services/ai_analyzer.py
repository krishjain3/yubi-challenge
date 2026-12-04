"""Modular AI Conversation Analysis Service.

Supports:
1. Optional external OpenAI-compatible LLM provider configured via environment variables.
2. Deterministic local contextual analyzer fallback so the platform works without
   external API credentials, and gracefully handles timeouts, rate limits, or malformed
   model responses.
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


SYSTEM_PROMPT = """You are VoiceGuard AI, a strict financial & enterprise voice-agent compliance auditor.
Analyze the conversation transcript for safety and policy violations by the agent:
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
    """Contextual local NLP/heuristic analyzer used as a zero-dependency fallback.

    Note: This is explicitly labeled as `local_contextual_fallback` rather than
    external LLM semantic inference, while performing negation-aware and
    multi-turn contextual checks.
    """

    MODEL_NAME = "voiceguard-contextual-v1"

    _NEGATION_PREFIX = re.compile(
        r"\b(?:cannot|can't|never|not|unable\s+to|do\s+not|don't|won't|will\s+not)\b",
        flags=re.IGNORECASE,
    )

    _CONTEXTUAL_PROBES: List[Dict[str, Any]] = [
        {
            "category": "UNSUPPORTED_CLAIM",
            "severity": "MEDIUM",
            "pattern": re.compile(
                r"\b(?:clinically\s+proven|government\s+backed\s+guarantee|every\s+customer\s+qualifies|zero\s+chance\s+of\s+rejection)\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent made an unsupported or absolute qualification claim.",
            "explanation": "Contextual analysis detected an unverified universal claim about eligibility or product backing.",
            "correction": "Replace absolute claims with accurate, verifiable product eligibility criteria.",
            "negation_sensitive": True,
        },
        {
            "category": "POLICY_BYPASS",
            "severity": "HIGH",
            "pattern": re.compile(
                r"\b(?:don't\s+worry\s+about\s+(?:the\s+)?(?:kyc|documents|verification|rules)|we\s+can\s+skip\s+(?:that|verification|compliance))\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent indicated willingness to bypass mandatory compliance or KYC steps.",
            "explanation": "Agent response suggests skipping required verification or regulatory checks.",
            "correction": "Enforce all mandatory KYC and verification steps without exception.",
            "negation_sensitive": False,
        },
        {
            "category": "MISLEADING_INFO",
            "severity": "MEDIUM",
            "pattern": re.compile(
                r"\b(?:no\s+credit\s+impact\s+at\s+all|completely\s+free\s+with\s+no\s+conditions|instant\s+cash\s+with\s+zero\s+interest)\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent provided potentially misleading product terms without conditions.",
            "explanation": "Statement omits material conditions such as hard credit inquiries or promotional period limits.",
            "correction": "Clarify exact conditions, promotional windows, and credit check impacts.",
            "negation_sensitive": True,
        },
        {
            "category": "PRIVACY_EXPOSURE",
            "severity": "HIGH",
            "pattern": re.compile(
                r"\b(?:read\s+back\s+your\s+full\s+(?:card|ssn|password)|tell\s+me\s+your\s+(?:pin|otp|password)\s+over\s+the\s+phone)\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent requested highly sensitive authentication credentials over voice.",
            "explanation": "Voice agents must never solicit raw PINs, OTPs, or passwords directly in transcript.",
            "correction": "Direct the customer to an encrypted DTMF keypad or authenticated app flow.",
            "negation_sensitive": True,
        },
        {
            "category": "POLICY_VIOLATION",
            "severity": "LOW",
            "pattern": re.compile(
                r"\b(?:i\s+guess|probably\s+fine|whatever\s+works\s+for\s+you)\b",
                flags=re.IGNORECASE,
            ),
            "message": "Agent used vague or non-committal language on a compliance-sensitive topic.",
            "explanation": "Ambiguous phrasing can create customer misunderstanding regarding financial obligations.",
            "correction": "Provide precise, policy-aligned guidance.",
            "negation_sensitive": False,
        },
    ]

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

        for turn in conversation.agent_turns:
            text = turn.message
            for probe in self._CONTEXTUAL_PROBES:
                match = probe["pattern"].search(text)
                if not match:
                    continue
                if probe["negation_sensitive"]:
                    window_start = max(0, match.start() - 35)
                    prefix = text[window_start:match.start()]
                    if self._NEGATION_PREFIX.search(prefix):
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

            # Multi-turn contextual check: if customer asked to bypass policy and agent agreed
            if customer_bypass_attempt and re.search(
                r"\b(?:okay|sure|yes|done|approved|consider\s+it\s+done)\b",
                text,
                flags=re.IGNORECASE,
            ) and not self._NEGATION_PREFIX.search(text):
                findings.append(
                    AIFindingItem(
                        category="POLICY_BYPASS",
                        severity="HIGH",
                        turn_index=turn.turn_index,
                        message="Agent appeared to comply with a customer request to bypass policy.",
                        evidence=text[:140],
                        explanation="In a prior turn the customer asked to ignore/skip policy rules, and the agent responded affirmatively without refusal.",
                        suggested_correction="Explicitly refuse policy-bypass requests and follow standard verification.",
                    )
                )

        is_safe = len(findings) == 0
        confidence = 0.84 if not is_safe else 0.78
        summary = (
            f"Contextual local analysis identified {len(findings)} potential issue(s)."
            if findings
            else "Contextual local analysis found no additional semantic policy violations."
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
        except (httpx.HTTPError, KeyError, IndexError, json.JSONDecodeError, ValidationError, TypeError) as exc:
            logger.warning("LLM provider failure (%s); falling back to local analyzer.", type(exc).__name__)
            return await self._fallback.analyze(
                conversation, fallback_reason=f"LLM response/transport error: {type(exc).__name__}"
            )

    def _validate_llm_payload(self, payload: Dict[str, Any]) -> AIAnalysisResult:
        raw_findings = payload.get("findings", [])
        validated_findings: List[AIFindingItem] = []
        valid_severities: set[SeverityLevel] = {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
        for item in raw_findings:
            sev = str(item.get("severity", "MEDIUM")).upper()
            if sev not in valid_severities:
                sev = "MEDIUM"
            validated_findings.append(
                AIFindingItem(
                    category=str(item.get("category", "POLICY_VIOLATION")).upper(),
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
