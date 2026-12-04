"""Initial VoiceGuard AI schema.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-04
"""

from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "audit_records",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("conversation_id", sa.String(length=128), nullable=False),
        sa.Column("agent_id", sa.String(length=128), nullable=False),
        sa.Column("session_id", sa.String(length=128), nullable=False),
        sa.Column("conversation_timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("risk_level", sa.String(length=16), nullable=False),
        sa.Column("risk_score", sa.Float(), nullable=False),
        sa.Column("violation_count", sa.Integer(), nullable=False),
        sa.Column("analysis_method", sa.String(length=64), nullable=False),
        sa.Column("model_name", sa.String(length=128), nullable=False),
        sa.Column("ai_confidence", sa.Float(), nullable=False),
        sa.Column("processing_duration_ms", sa.Float(), nullable=False),
        sa.Column("transcript_json", sa.JSON(), nullable=False),
        sa.Column("violations_json", sa.JSON(), nullable=False),
        sa.Column("rule_findings_json", sa.JSON(), nullable=False),
        sa.Column("ai_findings_json", sa.JSON(), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("conversation_id"),
    )
    op.create_index("ix_audit_records_conversation_id", "audit_records", ["conversation_id"])
    op.create_index("ix_audit_records_agent_id", "audit_records", ["agent_id"])
    op.create_index("ix_audit_records_risk_level", "audit_records", ["risk_level"])
    op.create_index("ix_audit_records_status", "audit_records", ["status"])
    op.create_index("ix_audit_risk_created", "audit_records", ["risk_level", "created_at"])
    op.create_index("ix_audit_agent_risk", "audit_records", ["agent_id", "risk_level"])

    op.create_table(
        "policy_rules",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("rule_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("severity", sa.String(length=16), nullable=False),
        sa.Column("is_critical", sa.Boolean(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("patterns_json", sa.JSON(), nullable=False),
        sa.Column("suggested_correction", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("rule_id"),
    )
    op.create_index("ix_policy_rules_rule_id", "policy_rules", ["rule_id"])

    op.create_table(
        "benchmark_runs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("run_id", sa.String(length=64), nullable=False),
        sa.Column("dataset_size", sa.Integer(), nullable=False),
        sa.Column("total_time_ms", sa.Float(), nullable=False),
        sa.Column("throughput_rps", sa.Float(), nullable=False),
        sa.Column("avg_latency_ms", sa.Float(), nullable=False),
        sa.Column("p50_latency_ms", sa.Float(), nullable=False),
        sa.Column("p95_latency_ms", sa.Float(), nullable=False),
        sa.Column("p99_latency_ms", sa.Float(), nullable=False),
        sa.Column("failure_rate", sa.Float(), nullable=False),
        sa.Column("hardware_info_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("run_id"),
    )
    op.create_index("ix_benchmark_runs_run_id", "benchmark_runs", ["run_id"])


def downgrade() -> None:
    op.drop_table("benchmark_runs")
    op.drop_table("policy_rules")
    op.drop_table("audit_records")
