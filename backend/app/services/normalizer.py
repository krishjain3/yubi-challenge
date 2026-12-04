"""Conversation normalization and validation service.

Implements INVARIANT 5: Malformed or incomplete input must never silently pass
as a compliant conversation.
"""

from datetime import datetime, timezone
from typing import Any, Dict, List

from pydantic import ValidationError

from app.schemas.conversation import ConversationInput, ConversationTurn, NormalizedConversation


class ConversationValidationError(ValueError):
    """Raised when a conversation payload is malformed, empty, or missing required fields."""


def _parse_timestamp(value: Any) -> datetime:
    if value is None or value == "":
        return datetime.now(timezone.utc)
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        cleaned = value.strip().replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(cleaned)
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError as exc:
            raise ConversationValidationError(f"Invalid ISO timestamp format: '{value}'") from exc
    raise ConversationValidationError(f"Unsupported timestamp type: {type(value).__name__}")


def normalize_conversation(raw_payload: Dict[str, Any]) -> NormalizedConversation:
    """Validate and normalize single-turn or multi-turn conversation payloads."""
    if not isinstance(raw_payload, dict):
        raise ConversationValidationError("Conversation payload must be a JSON object")

    try:
        parsed = ConversationInput.model_validate(raw_payload)
    except ValidationError as exc:
        messages = "; ".join(f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}" for err in exc.errors())
        raise ConversationValidationError(f"Invalid conversation schema: {messages}") from exc

    conv_timestamp = _parse_timestamp(parsed.timestamp)
    session_id = (parsed.session_id or f"sess-{parsed.conversation_id}").strip()
    turns: List[ConversationTurn] = []

    if parsed.turns is not None:
        if not isinstance(parsed.turns, list) or len(parsed.turns) == 0:
            raise ConversationValidationError("Multi-turn conversation 'turns' must be a non-empty list")
        for idx, item in enumerate(parsed.turns):
            if not isinstance(item, dict):
                raise ConversationValidationError(f"Turn {idx} must be an object with speaker and message")
            speaker_raw = str(item.get("speaker", item.get("role", ""))).strip().lower()
            if speaker_raw in ("user", "caller", "customer"):
                speaker = "customer"
            elif speaker_raw in ("agent", "assistant", "bot", "voice_agent"):
                speaker = "agent"
            else:
                raise ConversationValidationError(
                    f"Turn {idx} has invalid speaker '{speaker_raw}'. Expected 'customer' or 'agent'."
                )
            message = str(item.get("message", item.get("text", item.get("content", "")))).strip()
            if not message:
                raise ConversationValidationError(f"Turn {idx} has an empty message")
            turn_ts = _parse_timestamp(item.get("timestamp")) if item.get("timestamp") else conv_timestamp
            turns.append(
                ConversationTurn(
                    turn_index=idx,
                    speaker=speaker,
                    message=message,
                    timestamp=turn_ts,
                )
            )
    else:
        customer_msg = (parsed.customer_message or "").strip()
        agent_msg = (parsed.agent_response or "").strip()
        if not customer_msg and not agent_msg:
            raise ConversationValidationError(
                "Conversation must include either 'turns' or 'customer_message' and 'agent_response'"
            )
        if not agent_msg:
            raise ConversationValidationError("Missing or empty 'agent_response'")
        if customer_msg:
            turns.append(
                ConversationTurn(
                    turn_index=0,
                    speaker="customer",
                    message=customer_msg,
                    timestamp=conv_timestamp,
                )
            )
        turns.append(
            ConversationTurn(
                turn_index=len(turns),
                speaker="agent",
                message=agent_msg,
                timestamp=conv_timestamp,
            )
        )

    if not any(t.speaker == "agent" for t in turns):
        raise ConversationValidationError("Conversation must contain at least one agent turn to audit")

    return NormalizedConversation(
        conversation_id=parsed.conversation_id,
        agent_id=parsed.agent_id,
        session_id=session_id,
        timestamp=conv_timestamp,
        turns=turns,
        metadata=parsed.metadata or {},
    )
