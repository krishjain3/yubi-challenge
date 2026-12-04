"""Policy and invariant management endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.repositories.audit_repository import AuditRepository
from app.schemas.audit import PolicyRuleResponse, PolicyRuleUpdate
from app.services.policy_engine import ensure_default_policies

router = APIRouter(prefix="/api/policies", tags=["Policies"])


def _to_policy_response(p) -> PolicyRuleResponse:
    return PolicyRuleResponse(
        rule_id=p.rule_id,
        name=p.name,
        description=p.description,
        category=p.category,
        severity=p.severity,
        is_critical=p.is_critical,
        enabled=p.enabled,
        patterns=p.patterns_json,
        suggested_correction=p.suggested_correction,
        updated_at=p.updated_at,
    )


@router.get("", response_model=list[PolicyRuleResponse])
def list_policies(db: Session = Depends(get_db)):
    rules = ensure_default_policies(db)
    return [_to_policy_response(r) for r in rules]


@router.patch("/{rule_id}", response_model=PolicyRuleResponse)
def update_policy(
    rule_id: str,
    payload: PolicyRuleUpdate,
    db: Session = Depends(get_db),
):
    ensure_default_policies(db)
    repo = AuditRepository(db)
    policy = repo.get_policy(rule_id)
    if policy is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Policy '{rule_id}' not found.",
        )

    if policy.is_critical and payload.enabled is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Critical safety invariant '{rule_id}' cannot be disabled.",
        )

    if payload.enabled is not None and not policy.is_critical:
        policy.enabled = payload.enabled
    if payload.description is not None:
        policy.description = payload.description
    if payload.suggested_correction is not None:
        policy.suggested_correction = payload.suggested_correction

    saved = repo.save_policy(policy)
    return _to_policy_response(saved)
