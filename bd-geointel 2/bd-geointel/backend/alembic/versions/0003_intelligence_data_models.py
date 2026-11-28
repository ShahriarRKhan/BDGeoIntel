"""Add geographic catalogs and intelligence workflow models."""

from typing import Sequence, Union

from alembic import op
import geoalchemy2
import sqlalchemy as sa

revision: str = "0003_intelligence_data_models"
down_revision: Union[str, None] = "0002_location_group_revision"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "attribute_categories",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("description", sa.Text()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "roles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("description", sa.Text()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "sources",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(512), nullable=False),
        sa.Column("organization", sa.String(256)),
        sa.Column("url", sa.String(2048)),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.Column("accessed_at", sa.DateTime(timezone=True)),
        sa.Column("license_name", sa.String(256)),
        sa.Column("verification_status", sa.String(32), nullable=False),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "verification_status IN ('unverified', 'verified', 'rejected')",
            name="ck_sources_verification_status",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_sources_title", "sources", ["title"])
    op.create_table(
        "units",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("symbol", sa.String(32)),
        sa.Column("description", sa.Text()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_table(
        "attribute_definitions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.String(128), nullable=False),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("value_type", sa.String(16), nullable=False),
        sa.Column("category_id", sa.Uuid()),
        sa.Column("default_unit_id", sa.Uuid()),
        sa.Column("description", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "value_type IN ('number', 'integer', 'text', 'boolean', 'date')",
            name="ck_attribute_definitions_value_type",
        ),
        sa.ForeignKeyConstraint(
            ["category_id"], ["attribute_categories.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["default_unit_id"], ["units.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("key"),
    )
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid()),
        sa.Column("action", sa.String(128), nullable=False),
        sa.Column("target_type", sa.String(64), nullable=False),
        sa.Column("target_id", sa.Uuid()),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_audit_logs_target", "audit_logs", ["target_type", "target_id"])
    op.create_table(
        "divisions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(8), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("source_id", sa.Uuid()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["source_id"], ["sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
        sa.UniqueConstraint("name", name="uq_divisions_name"),
    )
    op.create_table(
        "upload_batches",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("uploaded_by_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "status IN ('uploaded', 'processing', 'review', 'approved', 'rejected', 'failed')",
            name="ck_upload_batches_status",
        ),
        sa.ForeignKeyConstraint(["uploaded_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_upload_batches_created_at", "upload_batches", ["created_at"])
    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("assigned_by_id", sa.Uuid()),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["assigned_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "role_id"),
    )
    op.create_table(
        "districts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(8), nullable=False),
        sa.Column("division_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("center_latitude", sa.Float()),
        sa.Column("center_longitude", sa.Float()),
        sa.Column(
            "geometry",
            geoalchemy2.Geometry(
                geometry_type="MULTIPOLYGON", srid=4326, spatial_index=False
            ),
            nullable=True,
        ),
        sa.Column("geometry_source_id", sa.Uuid()),
        sa.Column("geometry_status", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "geometry_status IN ('unverified', 'verified', 'rejected')",
            name="ck_districts_geometry_status",
        ),
        sa.CheckConstraint(
            "center_latitude IS NULL OR center_latitude BETWEEN -90 AND 90",
            name="ck_districts_center_latitude",
        ),
        sa.CheckConstraint(
            "center_longitude IS NULL OR center_longitude BETWEEN -180 AND 180",
            name="ck_districts_center_longitude",
        ),
        sa.ForeignKeyConstraint(["division_id"], ["divisions.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["geometry_source_id"], ["sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
        sa.UniqueConstraint("division_id", "name", name="uq_districts_division_name"),
    )
    op.create_index("ix_districts_division_id", "districts", ["division_id"])
    op.create_index(
        "ix_districts_geometry",
        "districts",
        ["geometry"],
        postgresql_using="gist",
    )
    op.create_table(
        "uploaded_files",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("batch_id", sa.Uuid(), nullable=False),
        sa.Column("original_name", sa.String(512), nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("media_type", sa.String(128), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("error_message", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('uploaded', 'queued', 'processing', 'review', 'failed')",
            name="ck_uploaded_files_status",
        ),
        sa.CheckConstraint("size_bytes > 0", name="ck_uploaded_files_size"),
        sa.ForeignKeyConstraint(["batch_id"], ["upload_batches.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("sha256"),
        sa.UniqueConstraint("storage_key"),
    )
    op.create_index("ix_uploaded_files_batch_id", "uploaded_files", ["batch_id"])
    op.create_table(
        "candidate_claims",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("district_id", sa.Uuid()),
        sa.Column("attribute_id", sa.Uuid()),
        sa.Column("source_id", sa.Uuid()),
        sa.Column("unit_id", sa.Uuid()),
        sa.Column("raw_geography", sa.String(256)),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("period_start", sa.Date()),
        sa.Column("period_end", sa.Date()),
        sa.Column("confidence", sa.Numeric(precision=5, scale=4)),
        sa.Column("ambiguity_flags", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'verified', 'rejected', 'published')",
            name="ck_candidate_claims_status",
        ),
        sa.CheckConstraint(
            "confidence IS NULL OR confidence BETWEEN 0 AND 1",
            name="ck_candidate_claims_confidence",
        ),
        sa.CheckConstraint(
            "period_end IS NULL OR period_start IS NULL OR period_end >= period_start",
            name="ck_candidate_claims_period",
        ),
        sa.ForeignKeyConstraint(
            ["attribute_id"], ["attribute_definitions.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["file_id"], ["uploaded_files.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["sources.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["unit_id"], ["units.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_candidate_claims_status_created", "candidate_claims", ["status", "created_at"]
    )
    op.create_table(
        "extraction_jobs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.Column("error_message", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'processing', 'completed', 'failed')",
            name="ck_extraction_jobs_status",
        ),
        sa.CheckConstraint("attempts >= 0", name="ck_extraction_jobs_attempts"),
        sa.ForeignKeyConstraint(["file_id"], ["uploaded_files.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_extraction_jobs_status_created", "extraction_jobs", ["status", "created_at"]
    )
    op.create_table(
        "geographic_aliases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("normalized_name", sa.String(128), nullable=False),
        sa.Column("language", sa.String(16)),
        sa.Column("division_id", sa.Uuid()),
        sa.Column("district_id", sa.Uuid()),
        sa.Column("source_id", sa.Uuid()),
        sa.CheckConstraint(
            "(division_id IS NOT NULL AND district_id IS NULL) OR "
            "(division_id IS NULL AND district_id IS NOT NULL)",
            name="ck_geographic_aliases_one_target",
        ),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["division_id"], ["divisions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_geographic_aliases_district_name",
        "geographic_aliases",
        ["district_id", "normalized_name"],
        unique=True,
        postgresql_where=sa.text("district_id IS NOT NULL"),
    )
    op.create_index(
        "uq_geographic_aliases_division_name",
        "geographic_aliases",
        ["division_id", "normalized_name"],
        unique=True,
        postgresql_where=sa.text("division_id IS NOT NULL"),
    )
    op.create_table(
        "published_observations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("district_id", sa.Uuid(), nullable=False),
        sa.Column("attribute_id", sa.Uuid(), nullable=False),
        sa.Column("source_id", sa.Uuid()),
        sa.Column("unit_id", sa.Uuid()),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("period_start", sa.Date()),
        sa.Column("period_end", sa.Date()),
        sa.Column("published_by_id", sa.Uuid(), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "period_end IS NULL OR period_start IS NULL OR period_end >= period_start",
            name="ck_published_observations_period",
        ),
        sa.ForeignKeyConstraint(
            ["attribute_id"], ["attribute_definitions.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["district_id"], ["districts.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["published_by_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["source_id"], ["sources.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["unit_id"], ["units.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_published_observations_district_attribute",
        "published_observations",
        ["district_id", "attribute_id"],
    )
    op.create_table(
        "claim_evidence",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("claim_id", sa.Uuid(), nullable=False),
        sa.Column("page_number", sa.Integer()),
        sa.Column("sheet_name", sa.String(256)),
        sa.Column("cell_coordinate", sa.String(32)),
        sa.Column("quotation", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "page_number IS NULL OR page_number > 0", name="ck_claim_evidence_page"
        ),
        sa.ForeignKeyConstraint(["claim_id"], ["candidate_claims.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_claim_evidence_claim_id", "claim_evidence", ["claim_id"])
    op.create_table(
        "review_actions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("batch_id", sa.Uuid()),
        sa.Column("claim_id", sa.Uuid()),
        sa.Column("reviewer_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(32), nullable=False),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "(batch_id IS NOT NULL AND claim_id IS NULL) OR "
            "(batch_id IS NULL AND claim_id IS NOT NULL)",
            name="ck_review_actions_one_target",
        ),
        sa.CheckConstraint(
            "action IN ('approved', 'rejected', 'corrected', 'commented')",
            name="ck_review_actions_action",
        ),
        sa.ForeignKeyConstraint(["batch_id"], ["upload_batches.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["claim_id"], ["candidate_claims.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewer_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_review_actions_created_at", "review_actions", ["created_at"])
    op.create_table(
        "observation_evidence",
        sa.Column("observation_id", sa.Uuid(), nullable=False),
        sa.Column("evidence_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["evidence_id"], ["claim_evidence.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["observation_id"], ["published_observations.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("observation_id", "evidence_id"),
    )


def downgrade() -> None:
    op.drop_table("observation_evidence")
    op.drop_index("ix_review_actions_created_at", table_name="review_actions")
    op.drop_table("review_actions")
    op.drop_index("ix_claim_evidence_claim_id", table_name="claim_evidence")
    op.drop_table("claim_evidence")
    op.drop_index(
        "ix_published_observations_district_attribute",
        table_name="published_observations",
    )
    op.drop_table("published_observations")
    op.drop_index(
        "uq_geographic_aliases_division_name", table_name="geographic_aliases"
    )
    op.drop_index(
        "uq_geographic_aliases_district_name", table_name="geographic_aliases"
    )
    op.drop_table("geographic_aliases")
    op.drop_index("ix_extraction_jobs_status_created", table_name="extraction_jobs")
    op.drop_table("extraction_jobs")
    op.drop_index("ix_candidate_claims_status_created", table_name="candidate_claims")
    op.drop_table("candidate_claims")
    op.drop_index("ix_uploaded_files_batch_id", table_name="uploaded_files")
    op.drop_table("uploaded_files")
    op.drop_index("ix_districts_geometry", table_name="districts")
    op.drop_index("ix_districts_division_id", table_name="districts")
    op.drop_table("districts")
    op.drop_table("user_roles")
    op.drop_index("ix_upload_batches_created_at", table_name="upload_batches")
    op.drop_table("upload_batches")
    op.drop_table("divisions")
    op.drop_index("ix_audit_logs_target", table_name="audit_logs")
    op.drop_table("audit_logs")
    op.drop_table("attribute_definitions")
    op.drop_table("units")
    op.drop_table("roles")
    op.drop_index("ix_sources_title", table_name="sources")
    op.drop_table("sources")
    op.drop_table("attribute_categories")
