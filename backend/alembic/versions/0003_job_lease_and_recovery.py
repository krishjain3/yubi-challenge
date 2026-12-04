"""Add job lease and manual retry tracking columns.

Revision ID: 0003_job_lease_and_recovery
Revises: 0002_async_queue_status
Create Date: 2026-12-04
"""

from alembic import op
import sqlalchemy as sa

revision = "0003_job_lease_and_recovery"
down_revision = "0002_async_queue_status"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("audit_records") as batch_op:
        batch_op.add_column(sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("claimed_by", sa.String(length=128), nullable=True))
        batch_op.add_column(
            sa.Column("manual_retry_count", sa.Integer(), nullable=False, server_default="0")
        )

    op.create_index("ix_audit_records_lease_expires_at", "audit_records", ["lease_expires_at"])
    op.create_index("ix_audit_proc_lease", "audit_records", ["processing_status", "lease_expires_at"])


def downgrade() -> None:
    op.drop_index("ix_audit_proc_lease", table_name="audit_records")
    op.drop_index("ix_audit_records_lease_expires_at", table_name="audit_records")
    with op.batch_alter_table("audit_records") as batch_op:
        batch_op.drop_column("manual_retry_count")
        batch_op.drop_column("claimed_by")
        batch_op.drop_column("lease_expires_at")
        batch_op.drop_column("claimed_at")
