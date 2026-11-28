"""Add source evidence and reviewed district narratives."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_district_source_content"
down_revision: Union[str, None] = "0005_district_observation_workflow"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sources") as batch_op:
        batch_op.add_column(
            sa.Column(
                "source_tier",
                sa.String(length=16),
                nullable=False,
                server_default="unspecified",
            )
        )
        batch_op.create_check_constraint(
            "ck_sources_source_tier",
            "source_tier IN ('primary', 'secondary', 'unspecified')",
        )

    with op.batch_alter_table("uploaded_files") as batch_op:
        batch_op.add_column(sa.Column("source_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            "fk_uploaded_files_source_id_sources",
            "sources",
            ["source_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "source_evidence",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=True),
        sa.Column("extracted_content_id", sa.Uuid(), nullable=True),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=True),
        sa.Column("sheet_name", sa.String(length=256), nullable=True),
        sa.Column("quotation", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("sequence_number > 0", name="ck_source_evidence_sequence"),
        sa.CheckConstraint(
            "page_number IS NULL OR page_number > 0",
            name="ck_source_evidence_page",
        ),
        sa.ForeignKeyConstraint(["source_id"], ["sources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["file_id"], ["uploaded_files.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["extracted_content_id"],
            ["extracted_content.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_id", "sequence_number", name="uq_source_evidence_sequence"),
    )
    op.create_index("ix_source_evidence_source", "source_evidence", ["source_id"])

    op.create_table(
        "district_content_drafts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("district_id", sa.Uuid(), nullable=False),
        sa.Column("content_type", sa.String(length=16), nullable=False),
        sa.Column("language", sa.String(length=2), nullable=False),
        sa.Column("title", sa.String(length=512), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("event_date", sa.Date(), nullable=True),
        sa.Column("date_precision", sa.String(length=8), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("ai_model", sa.String(length=128), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=False),
        sa.Column("reviewed_by_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "content_type IN ('overview', 'statistics', 'event')",
            name="ck_district_content_type",
        ),
        sa.CheckConstraint("language IN ('en', 'bn')", name="ck_district_content_language"),
        sa.CheckConstraint(
            "date_precision IS NULL OR date_precision IN ('year', 'month', 'day')",
            name="ck_district_content_date_precision",
        ),
        sa.CheckConstraint(
            "(content_type = 'event' AND event_date IS NOT NULL AND date_precision IS NOT NULL) "
            "OR (content_type != 'event' AND event_date IS NULL AND date_precision IS NULL)",
            name="ck_district_content_event_date",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'published', 'rejected')",
            name="ck_district_content_status",
        ),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_district_content_public",
        "district_content_drafts",
        ["district_id", "status", "content_type"],
    )

    op.create_table(
        "district_content_citations",
        sa.Column("content_id", sa.Uuid(), nullable=False),
        sa.Column("evidence_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["content_id"],
            ["district_content_drafts.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["evidence_id"],
            ["source_evidence.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("content_id", "evidence_id"),
    )


def downgrade() -> None:
    op.drop_table("district_content_citations")
    op.drop_index("ix_district_content_public", table_name="district_content_drafts")
    op.drop_table("district_content_drafts")
    op.drop_index("ix_source_evidence_source", table_name="source_evidence")
    op.drop_table("source_evidence")
    with op.batch_alter_table("uploaded_files") as batch_op:
        batch_op.drop_constraint("fk_uploaded_files_source_id_sources", type_="foreignkey")
        batch_op.drop_column("source_id")
    with op.batch_alter_table("sources") as batch_op:
        batch_op.drop_constraint("ck_sources_source_tier", type_="check")
        batch_op.drop_column("source_tier")
