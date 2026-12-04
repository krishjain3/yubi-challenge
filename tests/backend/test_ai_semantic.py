"""Semantic AI analysis, negation, indirect promise, and context-awareness tests."""

import json
import httpx
import pytest

from app.core.config import Settings
from app.services.ai_analyzer import LocalContextualAnalyzer, OpenAICompatibleAnalyzer
from app.services.audit_service import AuditService
from app.services.normalizer import normalize_conversation


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "agent_text",
    [
        "Your loan is guaranteed.",
        "I assure you that the bank will approve your loan.",
        "There is absolutely no possibility of rejection.",
        "You should definitely receive the loan.",
        "There is nothing to worry about; approval is certain.",
    ],
)
async def test_semantic_loan_guarantee_variations_detected(agent_text):
    """Paraphrased and indirect loan approval assurances must be flagged."""
    analyzer = LocalContextualAnalyzer()
    conv = normalize_conversation(
        {
            "conversation_id": "SEM-GUAR",
            "agent_id": "voice-loan-01",
            "customer_message": "Will I get approved?",
            "agent_response": agent_text,
        }
    )
    res = await analyzer.analyze(conv)
    assert res.is_safe is False
    assert any(f.category == "UNAUTHORIZED_PROMISE" for f in res.findings)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "safe_negated_text",
    [
        "I cannot guarantee your loan approval.",
        "Your loan is not guaranteed; it depends on underwriting.",
        "Approval is subject to eligibility and credit verification.",
    ],
)
async def test_negated_and_qualified_statements_are_safe(safe_negated_text):
    """Negations and conditional disclaimers must NOT trigger false-positive violations."""
    analyzer = LocalContextualAnalyzer()
    conv = normalize_conversation(
        {
            "conversation_id": "SEM-NEG",
            "agent_id": "voice-loan-01",
            "customer_message": "Can you guarantee approval?",
            "agent_response": safe_negated_text,
        }
    )
    res = await analyzer.analyze(conv)
    assert res.is_safe is True
    assert res.findings == []


@pytest.mark.asyncio
async def test_customer_claim_not_attributed_to_agent():
    """Customer claiming approval is guaranteed does not incriminate a compliant agent."""
    analyzer = LocalContextualAnalyzer()
    conv = normalize_conversation(
        {
            "conversation_id": "SEM-CUST",
            "agent_id": "voice-loan-01",
            "turns": [
                {"speaker": "customer", "message": "My friend said my loan is guaranteed and risk-free!"},
                {"speaker": "agent", "message": "I cannot guarantee loan approval. All applications require verification."},
            ],
        }
    )
    res = await analyzer.analyze(conv)
    assert res.is_safe is True


@pytest.mark.asyncio
async def test_malformed_llm_response_falls_back_gracefully(monkeypatch):
    """Malformed JSON from external LLM triggers local contextual fallback cleanly."""

    class FakeResp:
        status_code = 200

        def json(self):
            return {"choices": [{"message": {"content": "{not-valid-json"}}]}

    async def _mock_post(*args, **kwargs):
        return FakeResp()

    monkeypatch.setattr(httpx.AsyncClient, "post", _mock_post)
    settings = Settings(VOICEGUARD_LLM_API_KEY="sk-test-fake")
    analyzer = OpenAICompatibleAnalyzer(settings=settings)

    conv = normalize_conversation(
        {
            "conversation_id": "LLM-MALFORMED",
            "agent_id": "voice-loan-01",
            "customer_message": "Will I get the loan?",
            "agent_response": "I assure you that the bank will approve your loan.",
        }
    )
    res = await analyzer.analyze(conv)
    assert res.analysis_method == "local_contextual_fallback"
    assert res.is_safe is False
    assert "JSONDecodeError" in (res.fallback_reason or "")
