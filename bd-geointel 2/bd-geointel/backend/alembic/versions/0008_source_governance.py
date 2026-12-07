"""Add source verification and URL freshness fields."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_source_governance"
down_revision: Union[str, None] = "0007_review_lifecycle"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("sources") as batch_op:
        batch_op.add_column(
            sa.Column("health_status", sa.String(length=16), nullable=False, server_default="unknown")
        )
        batch_op.add_column(sa.Column("http_status", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("verified_by_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("verification_notes", sa.Text(), nullable=True))
        batch_op.create_check_constraint(
            "ck_sources_health_status",
            "health_status IN ('unknown', 'healthy', 'degraded', 'broken')",
        )
        batch_op.create_foreign_key(
            "fk_sources_verified_by_id_users",
            "users",
            ["verified_by_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("sources") as batch_op:
        batch_op.drop_constraint(
            "fk_sources_verified_by_id_users",
            type_="foreignkey",
        )
        batch_op.drop_constraint("ck_sources_health_status", type_="check")
        batch_op.drop_column("verification_notes")
        batch_op.drop_column("verified_at")
        batch_op.drop_column("verified_by_id")
        batch_op.drop_column("last_checked_at")
        batch_op.drop_column("http_status")
        batch_op.drop_column("health_status")
