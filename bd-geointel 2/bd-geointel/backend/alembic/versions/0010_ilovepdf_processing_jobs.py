"""Persist iLovePDF OCR and summarize processing jobs."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010_ilovepdf_processing_jobs"
down_revision: Union[str, None] = "0009_upload_cancellation"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "document_processing_jobs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("requested_by_id", sa.Uuid(), nullable=True),
        sa.Column("operation", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False),
        sa.Column("estimated_credits", sa.Integer(), nullable=False),
        sa.Column("remaining_credits_at_start", sa.Integer(), nullable=True),
        sa.Column("output_storage_key", sa.String(length=512), nullable=True),
        sa.Column("output_filename", sa.String(length=512), nullable=True),
        sa.Column("output_media_type", sa.String(length=128), nullable=True),
        sa.Column("result_text", sa.Text(), nullable=True),
        sa.Column("result_json", sa.JSON(), nullable=False),
        sa.Column("cleanup_warning", sa.Text(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "operation IN ('ocr', 'summarize')",
            name="ck_document_processing_jobs_operation",
        ),
        sa.CheckConstraint(
            "status IN ('queued', 'processing', 'completed', 'failed')",
            name="ck_document_processing_jobs_status",
        ),
        sa.CheckConstraint("page_count > 0", name="ck_document_processing_jobs_page_count"),
        sa.CheckConstraint(
            "estimated_credits > 0",
            name="ck_document_processing_jobs_estimated_credits",
        ),
        sa.ForeignKeyConstraint(
            ["file_id"],
            ["uploaded_files.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by_id"],
            ["users.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_document_processing_jobs_file_created",
        "document_processing_jobs",
        ["file_id", "created_at"],
    )
    op.create_index(
        "ix_document_processing_jobs_status_created",
        "document_processing_jobs",
        ["status", "created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_document_processing_jobs_status_created",
        table_name="document_processing_jobs",
    )
    op.drop_index(
        "ix_document_processing_jobs_file_created",
        table_name="document_processing_jobs",
    )
    op.drop_table("document_processing_jobs")
