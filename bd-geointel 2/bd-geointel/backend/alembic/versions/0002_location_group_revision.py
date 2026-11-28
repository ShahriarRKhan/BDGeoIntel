"""Add monotonic revisions to location groups.

Revision ID: 0002_location_group_revision
Revises: 0001_auth_location_groups
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_location_group_revision"
down_revision: Union[str, None] = "0001_auth_location_groups"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "location_groups",
        sa.Column("revision", sa.Integer(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("location_groups", "revision")
