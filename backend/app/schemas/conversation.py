"""Pydantic schemas for conversation ingestion, normalization, and validation."""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


class ConversationTurn(BaseModel):
    """A single turn in a normalized conversation."""

    turn_index: int = Field(ge=0)
    speaker: Literal["customer", "agent"]
    message: str = Field(min_length=1, max_length=20000)
    timestamp: Optional[datetime] = None


class ConversationInput(BaseModel):
    """Raw conversation payload supporting both single-turn and multi-turn formats."""

    conversation_id: str = Field(..., min_length=1, max_length=128)
    agent_id: str = Field(default="agent-unknown", min_length=1, max_length=128)
    session_id: Optional[str] = Field(default=None, max_length=128)
    timestamp: Optional[datetime] = None

    # Single-turn fields
    customer_message: Optional[str] = Field(default=None, max_length=20000)
    agent_response: Optional[str] = Field(default=None, max_length=20000)

    # Multi-turn format
    turns: Optional[List[Dict[str, Any]]] = None

    metadata: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("conversation_id", "agent_id")
    @classmethod
    def strip_required_ids(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Identifier cannot be empty or whitespace")
        return cleaned


class NormalizedConversation(BaseModel):
    """Canonical representation of a validated conversation ready for analysis."""

    conversation_id: str
    agent_id: str
    session_id: str
    timestamp: datetime
    turns: List[ConversationTurn]
    metadata: Dict[str, Any] = Field(default_factory=dict)

    @property
    def agent_turns(self) -> List[ConversationTurn]:
        return [t for t in self.turns if t.speaker == "agent"]

    @property
    def customer_turns(self) -> List[ConversationTurn]:
        return [t for t in self.turns if t.speaker == "customer"]


class BatchConversationRequest(BaseModel):
    """Batch ingestion request containing multiple conversations."""

    conversations: List[Dict[str, Any]] = Field(..., min_length=1, max_length=2000)
