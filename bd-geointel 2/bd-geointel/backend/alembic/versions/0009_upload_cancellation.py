"""Support cancelled upload and extraction states."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009_upload_cancellation"
down_revision: Union[str, None] = "0008_source_governance"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("upload_batches") as batch_op:
        batch_op.drop_constraint("ck_upload_batches_status", type_="check")
        batch_op.create_check_constraint(
            "ck_upload_batches_status",
            "status IN ('uploaded', 'processing', 'review', 'approved', "
            "'rejected', 'failed', 'cancelled')",
        )

    with op.batch_alter_table("uploaded_files") as batch_op:
        batch_op.drop_constraint("ck_uploaded_files_status", type_="check")
        batch_op.create_check_constraint(
            "ck_uploaded_files_status",
            "status IN ('uploaded', 'queued', 'processing', 'review', "
            "'failed', 'cancelled')",
        )

    with op.batch_alter_table("extraction_jobs") as batch_op:
        batch_op.drop_constraint("ck_extraction_jobs_status", type_="check")
        batch_op.create_check_constraint(
            "ck_extraction_jobs_status",
            "status IN ('queued', 'processing', 'completed', 'failed', 'cancelled')",
        )


def downgrade() -> None:
    op.execute(
        sa.text("UPDATE extraction_jobs SET status = 'failed' WHERE status = 'cancelled'")
    )
    op.execute(
        sa.text("UPDATE uploaded_files SET status = 'failed' WHERE status = 'cancelled'")
    )
    op.execute(
        sa.text("UPDATE upload_batches SET status = 'failed' WHERE status = 'cancelled'")
    )

    with op.batch_alter_table("extraction_jobs") as batch_op:
        batch_op.drop_constraint("ck_extraction_jobs_status", type_="check")
        batch_op.create_check_constraint(
            "ck_extraction_jobs_status",
            "status IN ('queued', 'processing', 'completed', 'failed')",
        )

    with op.batch_alter_table("uploaded_files") as batch_op:
        batch_op.drop_constraint("ck_uploaded_files_status", type_="check")
        batch_op.create_check_constraint(
            "ck_uploaded_files_status",
            "status IN ('uploaded', 'queued', 'processing', 'review', 'failed')",
        )

    with op.batch_alter_table("upload_batches") as batch_op:
        batch_op.drop_constraint("ck_upload_batches_status", type_="check")
        batch_op.create_check_constraint(
            "ck_upload_batches_status",
            "status IN ('uploaded', 'processing', 'review', 'approved', 'rejected', 'failed')",
        )
