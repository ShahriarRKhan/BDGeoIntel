"""Add persistent extracted file content."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_extracted_content"
down_revision: Union[str, None] = "0003_intelligence_data_models"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "extracted_content",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("content_type", sa.String(16), nullable=False),
        sa.Column("sequence_number", sa.Integer()),
        sa.Column("page_number", sa.Integer()),
        sa.Column("sheet_name", sa.String(256)),
        sa.Column("cell_coordinate", sa.String(32)),
        sa.Column("content_text", sa.Text(), nullable=False),
        sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "content_type IN ('text', 'table', 'row', 'paragraph', 'heading')",
            name="ck_extracted_content_type",
        ),
        sa.CheckConstraint(
            "sequence_number IS NULL OR sequence_number > 0",
            name="ck_extracted_content_sequence",
        ),
        sa.CheckConstraint(
            "page_number IS NULL OR page_number > 0",
            name="ck_extracted_content_page",
        ),
        sa.ForeignKeyConstraint(["file_id"], ["uploaded_files.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_extracted_content_file_sequence",
        "extracted_content",
        ["file_id", "sequence_number"],
    )


def downgrade() -> None:
    op.drop_index("ix_extracted_content_file_sequence", table_name="extracted_content")
    op.drop_table("extracted_content")
