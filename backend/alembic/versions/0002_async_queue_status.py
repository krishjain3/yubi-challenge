"""Add background processing status and job tracking columns.

Revision ID: 0002_async_queue_status
Revises: 0001_initial
Create Date: 2026-12-04
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_async_queue_status"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("audit_records") as batch_op:
        batch_op.add_column(
            sa.Column("processing_status", sa.String(length=24), nullable=False, server_default="COMPLETED")
        )
        batch_op.add_column(sa.Column("job_id", sa.String(length=128), nullable=True))
        batch_op.add_column(sa.Column("retry_count", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("error_message", sa.Text(), nullable=True))
        batch_op.add_column(
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())
        )

    op.create_index("ix_audit_records_processing_status", "audit_records", ["processing_status"])
    op.create_index("ix_audit_records_job_id", "audit_records", ["job_id"])
    op.create_index("ix_audit_proc_status_created", "audit_records", ["processing_status", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_audit_proc_status_created", table_name="audit_records")
    op.drop_index("ix_audit_records_job_id", table_name="audit_records")
    op.drop_index("ix_audit_records_processing_status", table_name="audit_records")
    with op.batch_alter_table("audit_records") as batch_op:
        batch_op.drop_column("updated_at")
        batch_op.drop_column("error_message")
        batch_op.drop_column("retry_count")
        batch_op.drop_column("job_id")
        batch_op.drop_column("processing_status")
