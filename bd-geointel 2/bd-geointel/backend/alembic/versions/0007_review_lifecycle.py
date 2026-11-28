"""Add independent review, versioning, and publication withdrawal."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_review_lifecycle"
down_revision: Union[str, None] = "0006_district_source_content"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("candidate_claims") as batch_op:
        batch_op.add_column(sa.Column("submitted_by_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            "fk_candidate_claims_submitted_by_id_users",
            "users",
            ["submitted_by_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("published_observations") as batch_op:
        batch_op.add_column(
            sa.Column("status", sa.String(length=16), nullable=False, server_default="published")
        )
        batch_op.add_column(sa.Column("supersedes_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("withdrawn_by_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("withdrawal_reason", sa.Text(), nullable=True))
        batch_op.create_check_constraint(
            "ck_published_observations_status",
            "status IN ('published', 'superseded', 'withdrawn')",
        )
        batch_op.create_foreign_key(
            "fk_published_observations_supersedes_id",
            "published_observations",
            ["supersedes_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_published_observations_withdrawn_by_id_users",
            "users",
            ["withdrawn_by_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("district_content_drafts") as batch_op:
        batch_op.add_column(
            sa.Column("version", sa.Integer(), nullable=False, server_default="1")
        )
        batch_op.add_column(sa.Column("previous_version_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("supersedes_content_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("withdrawal_reason", sa.Text(), nullable=True))
        batch_op.drop_constraint("ck_district_content_status", type_="check")
        batch_op.create_check_constraint(
            "ck_district_content_status",
            "status IN ('pending', 'changes_requested', 'published', 'rejected', 'superseded', 'withdrawn')",
        )
        batch_op.create_check_constraint("ck_district_content_version", "version > 0")
        batch_op.create_foreign_key(
            "fk_district_content_previous_version_id",
            "district_content_drafts",
            ["previous_version_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_district_content_supersedes_content_id",
            "district_content_drafts",
            ["supersedes_content_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "district_content_review_actions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("content_id", sa.Uuid(), nullable=False),
        sa.Column("reviewer_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "action IN ('approved', 'rejected', 'changes_requested', 'withdrawn')",
            name="ck_district_content_review_action",
        ),
        sa.ForeignKeyConstraint(
            ["content_id"],
            ["district_content_drafts.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["reviewer_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_district_content_review_content",
        "district_content_review_actions",
        ["content_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_district_content_review_content",
        table_name="district_content_review_actions",
    )
    op.drop_table("district_content_review_actions")
    with op.batch_alter_table("district_content_drafts") as batch_op:
        batch_op.drop_constraint(
            "fk_district_content_previous_version_id",
            type_="foreignkey",
        )
        batch_op.drop_constraint(
            "fk_district_content_supersedes_content_id",
            type_="foreignkey",
        )
        batch_op.drop_constraint("ck_district_content_version", type_="check")
        batch_op.drop_constraint("ck_district_content_status", type_="check")
        batch_op.create_check_constraint(
            "ck_district_content_status",
            "status IN ('pending', 'published', 'rejected')",
        )
        batch_op.drop_column("withdrawal_reason")
        batch_op.drop_column("withdrawn_at")
        batch_op.drop_column("previous_version_id")
        batch_op.drop_column("supersedes_content_id")
        batch_op.drop_column("version")
    with op.batch_alter_table("published_observations") as batch_op:
        batch_op.drop_constraint(
            "fk_published_observations_withdrawn_by_id_users",
            type_="foreignkey",
        )
        batch_op.drop_constraint(
            "fk_published_observations_supersedes_id",
            type_="foreignkey",
        )
        batch_op.drop_constraint("ck_published_observations_status", type_="check")
        batch_op.drop_column("withdrawal_reason")
        batch_op.drop_column("withdrawn_at")
        batch_op.drop_column("withdrawn_by_id")
        batch_op.drop_column("supersedes_id")
        batch_op.drop_column("status")
    with op.batch_alter_table("candidate_claims") as batch_op:
        batch_op.drop_constraint(
            "fk_candidate_claims_submitted_by_id_users",
            type_="foreignkey",
        )
        batch_op.drop_column("submitted_by_id")
