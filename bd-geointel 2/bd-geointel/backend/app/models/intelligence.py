from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from geoalchemy2 import Geometry
from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.engine.interfaces import Dialect
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator, TypeEngine, Uuid

from app.core.database import Base
from app.models.user import utc_now


class SpatialGeometry(TypeDecorator):
    impl = Text
    cache_ok = True

    def load_dialect_impl(self, dialect: Dialect) -> TypeEngine[Any]:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(
                Geometry(geometry_type="MULTIPOLYGON", srid=4326, spatial_index=False)
            )
        return dialect.type_descriptor(Text())


class Source(Base):
    __tablename__ = "sources"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    title: Mapped[str] = mapped_column(String(512))
    organization: Mapped[str | None] = mapped_column(String(256))
    url: Mapped[str | None] = mapped_column(String(2048))
    source_tier: Mapped[str] = mapped_column(String(16), default="unspecified")
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accessed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    license_name: Mapped[str | None] = mapped_column(String(256))
    verification_status: Mapped[str] = mapped_column(String(32), default="unverified")
    health_status: Mapped[str] = mapped_column(String(16), default="unknown")
    http_status: Mapped[int | None] = mapped_column(Integer)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verified_by_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    verification_notes: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('unverified', 'verified', 'rejected')",
            name="ck_sources_verification_status",
        ),
        CheckConstraint(
            "source_tier IN ('primary', 'secondary', 'unspecified')",
            name="ck_sources_source_tier",
        ),
        CheckConstraint(
            "health_status IN ('unknown', 'healthy', 'degraded', 'broken')",
            name="ck_sources_health_status",
        ),
        Index("ix_sources_title", "title"),
    )


class Division(Base):
    __tablename__ = "divisions"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String(8), unique=True)
    name: Mapped[str] = mapped_column(String(128))
    source_id: Mapped[UUID | None] = mapped_column(ForeignKey("sources.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (UniqueConstraint("name", name="uq_divisions_name"),)


class District(Base):
    __tablename__ = "districts"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String(8), unique=True)
    division_id: Mapped[UUID] = mapped_column(ForeignKey("divisions.id", ondelete="RESTRICT"))
    name: Mapped[str] = mapped_column(String(128))
    center_latitude: Mapped[float | None] = mapped_column(Float)
    center_longitude: Mapped[float | None] = mapped_column(Float)
    geometry: Mapped[Any | None] = mapped_column(SpatialGeometry(), nullable=True)
    geometry_source_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL")
    )
    geometry_status: Mapped[str] = mapped_column(String(32), default="unverified")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        UniqueConstraint("division_id", "name", name="uq_districts_division_name"),
        CheckConstraint(
            "center_latitude IS NULL OR center_latitude BETWEEN -90 AND 90",
            name="ck_districts_center_latitude",
        ),
        CheckConstraint(
            "center_longitude IS NULL OR center_longitude BETWEEN -180 AND 180",
            name="ck_districts_center_longitude",
        ),
        CheckConstraint(
            "geometry_status IN ('unverified', 'verified', 'rejected')",
            name="ck_districts_geometry_status",
        ),
        Index("ix_districts_division_id", "division_id"),
        Index("ix_districts_geometry", "geometry", postgresql_using="gist"),
    )


class GeographicAlias(Base):
    __tablename__ = "geographic_aliases"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(128))
    normalized_name: Mapped[str] = mapped_column(String(128))
    language: Mapped[str | None] = mapped_column(String(16))
    division_id: Mapped[UUID | None] = mapped_column(ForeignKey("divisions.id", ondelete="CASCADE"))
    district_id: Mapped[UUID | None] = mapped_column(ForeignKey("districts.id", ondelete="CASCADE"))
    source_id: Mapped[UUID | None] = mapped_column(ForeignKey("sources.id", ondelete="SET NULL"))

    __table_args__ = (
        CheckConstraint(
            "(division_id IS NOT NULL AND district_id IS NULL) OR "
            "(division_id IS NULL AND district_id IS NOT NULL)",
            name="ck_geographic_aliases_one_target",
        ),
        Index(
            "uq_geographic_aliases_division_name",
            "division_id",
            "normalized_name",
            unique=True,
            postgresql_where=text("division_id IS NOT NULL"),
            sqlite_where=text("division_id IS NOT NULL"),
        ),
        Index(
            "uq_geographic_aliases_district_name",
            "district_id",
            "normalized_name",
            unique=True,
            postgresql_where=text("district_id IS NOT NULL"),
            sqlite_where=text("district_id IS NOT NULL"),
        ),
    )


class AttributeCategory(Base):
    __tablename__ = "attribute_categories"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(128), unique=True)
    description: Mapped[str | None] = mapped_column(Text)


class Unit(Base):
    __tablename__ = "units"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(128))
    symbol: Mapped[str | None] = mapped_column(String(32))
    description: Mapped[str | None] = mapped_column(Text)


class AttributeDefinition(Base):
    __tablename__ = "attribute_definitions"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    key: Mapped[str] = mapped_column(String(128), unique=True)
    name: Mapped[str] = mapped_column(String(256))
    value_type: Mapped[str] = mapped_column(String(16))
    category_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("attribute_categories.id", ondelete="SET NULL")
    )
    default_unit_id: Mapped[UUID | None] = mapped_column(ForeignKey("units.id", ondelete="SET NULL"))
    description: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "value_type IN ('number', 'integer', 'text', 'boolean', 'date')",
            name="ck_attribute_definitions_value_type",
        ),
    )


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(64), unique=True)
    description: Mapped[str | None] = mapped_column(Text)


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[UUID] = mapped_column(
        ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True
    )
    assigned_by_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)


class UploadBatch(Base):
    __tablename__ = "upload_batches"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    uploaded_by_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    status: Mapped[str] = mapped_column(String(32), default="uploaded")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    files: Mapped[list["UploadedFile"]] = relationship(
        back_populates="batch",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('uploaded', 'processing', 'review', 'approved', 'rejected', 'failed', 'cancelled')",
            name="ck_upload_batches_status",
        ),
        Index("ix_upload_batches_created_at", "created_at"),
    )


class UploadedFile(Base):
    __tablename__ = "uploaded_files"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    batch_id: Mapped[UUID] = mapped_column(ForeignKey("upload_batches.id", ondelete="CASCADE"))
    original_name: Mapped[str] = mapped_column(String(512))
    storage_key: Mapped[str] = mapped_column(String(512), unique=True)
    media_type: Mapped[str] = mapped_column(String(128))
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64), unique=True)
    source_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(String(32), default="uploaded")
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    batch: Mapped[UploadBatch] = relationship(back_populates="files")
    jobs: Mapped[list["ExtractionJob"]] = relationship(
        back_populates="file",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ExtractionJob.created_at",
    )
    provider_jobs: Mapped[list["DocumentProcessingJob"]] = relationship(
        back_populates="file",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="DocumentProcessingJob.created_at",
    )

    __table_args__ = (
        CheckConstraint("size_bytes > 0", name="ck_uploaded_files_size"),
        CheckConstraint(
            "status IN ('uploaded', 'queued', 'processing', 'review', 'failed', 'cancelled')",
            name="ck_uploaded_files_status",
        ),
        Index("ix_uploaded_files_batch_id", "batch_id"),
    )


class ExtractedContent(Base):
    __tablename__ = "extracted_content"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    file_id: Mapped[UUID] = mapped_column(ForeignKey("uploaded_files.id", ondelete="CASCADE"))
    content_type: Mapped[str] = mapped_column(String(16))
    sequence_number: Mapped[int | None] = mapped_column(Integer)
    page_number: Mapped[int | None] = mapped_column(Integer)
    sheet_name: Mapped[str | None] = mapped_column(String(256))
    cell_coordinate: Mapped[str | None] = mapped_column(String(32))
    content_text: Mapped[str] = mapped_column(Text)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "content_type IN ('text', 'table', 'row', 'paragraph', 'heading')",
            name="ck_extracted_content_type",
        ),
        CheckConstraint(
            "sequence_number IS NULL OR sequence_number > 0",
            name="ck_extracted_content_sequence",
        ),
        CheckConstraint(
            "page_number IS NULL OR page_number > 0",
            name="ck_extracted_content_page",
        ),
        Index("ix_extracted_content_file_sequence", "file_id", "sequence_number"),
    )


class ExtractionJob(Base):
    __tablename__ = "extraction_jobs"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    file_id: Mapped[UUID] = mapped_column(ForeignKey("uploaded_files.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(32), default="queued")
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    file: Mapped[UploadedFile] = relationship(back_populates="jobs")

    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'processing', 'completed', 'failed', 'cancelled')",
            name="ck_extraction_jobs_status",
        ),
        CheckConstraint("attempts >= 0", name="ck_extraction_jobs_attempts"),
        Index("ix_extraction_jobs_status_created", "status", "created_at"),
    )


class DocumentProcessingJob(Base):
    __tablename__ = "document_processing_jobs"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    file_id: Mapped[UUID] = mapped_column(
        ForeignKey("uploaded_files.id", ondelete="CASCADE")
    )
    requested_by_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    operation: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="queued")
    page_count: Mapped[int] = mapped_column(Integer)
    estimated_credits: Mapped[int] = mapped_column(Integer)
    remaining_credits_at_start: Mapped[int | None] = mapped_column(Integer)
    output_storage_key: Mapped[str | None] = mapped_column(String(512))
    output_filename: Mapped[str | None] = mapped_column(String(512))
    output_media_type: Mapped[str | None] = mapped_column(String(128))
    result_text: Mapped[str | None] = mapped_column(Text)
    result_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    cleanup_warning: Mapped[str | None] = mapped_column(Text)
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    file: Mapped[UploadedFile] = relationship(back_populates="provider_jobs")

    __table_args__ = (
        CheckConstraint(
            "operation IN ('ocr', 'summarize')",
            name="ck_document_processing_jobs_operation",
        ),
        CheckConstraint(
            "status IN ('queued', 'processing', 'completed', 'failed')",
            name="ck_document_processing_jobs_status",
        ),
        CheckConstraint("page_count > 0", name="ck_document_processing_jobs_page_count"),
        CheckConstraint(
            "estimated_credits > 0",
            name="ck_document_processing_jobs_estimated_credits",
        ),
        Index(
            "ix_document_processing_jobs_file_created",
            "file_id",
            "created_at",
        ),
        Index(
            "ix_document_processing_jobs_status_created",
            "status",
            "created_at",
        ),
    )


class CandidateClaim(Base):
    __tablename__ = "candidate_claims"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    file_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("uploaded_files.id", ondelete="CASCADE"),
        nullable=True,
    )
    district_id: Mapped[UUID | None] = mapped_column(ForeignKey("districts.id", ondelete="RESTRICT"))
    attribute_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("attribute_definitions.id", ondelete="RESTRICT")
    )
    source_id: Mapped[UUID | None] = mapped_column(ForeignKey("sources.id", ondelete="SET NULL"))
    unit_id: Mapped[UUID | None] = mapped_column(ForeignKey("units.id", ondelete="SET NULL"))
    submitted_by_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    raw_geography: Mapped[str | None] = mapped_column(String(256))
    value: Mapped[Any] = mapped_column(JSON)
    period_start: Mapped[date | None] = mapped_column(Date())
    period_end: Mapped[date | None] = mapped_column(Date())
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 4))
    ambiguity_flags: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(32), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "confidence IS NULL OR confidence BETWEEN 0 AND 1",
            name="ck_candidate_claims_confidence",
        ),
        CheckConstraint(
            "period_end IS NULL OR period_start IS NULL OR period_end >= period_start",
            name="ck_candidate_claims_period",
        ),
        CheckConstraint(
            "status IN ('pending', 'verified', 'rejected', 'published')",
            name="ck_candidate_claims_status",
        ),
        Index("ix_candidate_claims_status_created", "status", "created_at"),
    )


class ClaimEvidence(Base):
    __tablename__ = "claim_evidence"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    claim_id: Mapped[UUID] = mapped_column(ForeignKey("candidate_claims.id", ondelete="CASCADE"))
    page_number: Mapped[int | None] = mapped_column(Integer)
    sheet_name: Mapped[str | None] = mapped_column(String(256))
    cell_coordinate: Mapped[str | None] = mapped_column(String(32))
    quotation: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint("page_number IS NULL OR page_number > 0", name="ck_claim_evidence_page"),
        Index("ix_claim_evidence_claim_id", "claim_id"),
    )


class PublishedObservation(Base):
    __tablename__ = "published_observations"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    district_id: Mapped[UUID] = mapped_column(ForeignKey("districts.id", ondelete="RESTRICT"))
    attribute_id: Mapped[UUID] = mapped_column(
        ForeignKey("attribute_definitions.id", ondelete="RESTRICT")
    )
    source_id: Mapped[UUID | None] = mapped_column(ForeignKey("sources.id", ondelete="SET NULL"))
    unit_id: Mapped[UUID | None] = mapped_column(ForeignKey("units.id", ondelete="SET NULL"))
    value: Mapped[Any] = mapped_column(JSON)
    period_start: Mapped[date | None] = mapped_column(Date())
    period_end: Mapped[date | None] = mapped_column(Date())
    published_by_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    status: Mapped[str] = mapped_column(String(16), default="published")
    supersedes_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("published_observations.id", ondelete="SET NULL"),
        nullable=True,
    )
    withdrawn_by_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    withdrawal_reason: Mapped[str | None] = mapped_column(Text)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "period_end IS NULL OR period_start IS NULL OR period_end >= period_start",
            name="ck_published_observations_period",
        ),
        CheckConstraint(
            "status IN ('published', 'superseded', 'withdrawn')",
            name="ck_published_observations_status",
        ),
        Index(
            "ix_published_observations_district_attribute",
            "district_id",
            "attribute_id",
        ),
    )


class ObservationEvidence(Base):
    __tablename__ = "observation_evidence"

    observation_id: Mapped[UUID] = mapped_column(
        ForeignKey("published_observations.id", ondelete="CASCADE"), primary_key=True
    )
    evidence_id: Mapped[UUID] = mapped_column(
        ForeignKey("claim_evidence.id", ondelete="RESTRICT"), primary_key=True
    )


class ReviewAction(Base):
    __tablename__ = "review_actions"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    batch_id: Mapped[UUID | None] = mapped_column(ForeignKey("upload_batches.id", ondelete="CASCADE"))
    claim_id: Mapped[UUID | None] = mapped_column(ForeignKey("candidate_claims.id", ondelete="CASCADE"))
    reviewer_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    action: Mapped[str] = mapped_column(String(32))
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "(batch_id IS NOT NULL AND claim_id IS NULL) OR "
            "(batch_id IS NULL AND claim_id IS NOT NULL)",
            name="ck_review_actions_one_target",
        ),
        CheckConstraint(
            "action IN ('approved', 'rejected', 'corrected', 'commented')",
            name="ck_review_actions_action",
        ),
        Index("ix_review_actions_created_at", "created_at"),
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    actor_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(128))
    target_type: Mapped[str] = mapped_column(String(64))
    target_id: Mapped[UUID | None] = mapped_column(Uuid)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (Index("ix_audit_logs_target", "target_type", "target_id"),)


class SourceEvidence(Base):
    __tablename__ = "source_evidence"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    source_id: Mapped[UUID] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"))
    file_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("uploaded_files.id", ondelete="CASCADE"),
        nullable=True,
    )
    extracted_content_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("extracted_content.id", ondelete="SET NULL"),
        nullable=True,
    )
    sequence_number: Mapped[int] = mapped_column(Integer)
    page_number: Mapped[int | None] = mapped_column(Integer)
    sheet_name: Mapped[str | None] = mapped_column(String(256))
    quotation: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint("sequence_number > 0", name="ck_source_evidence_sequence"),
        CheckConstraint(
            "page_number IS NULL OR page_number > 0",
            name="ck_source_evidence_page",
        ),
        UniqueConstraint("source_id", "sequence_number", name="uq_source_evidence_sequence"),
        Index("ix_source_evidence_source", "source_id"),
    )


class DistrictContentDraft(Base):
    __tablename__ = "district_content_drafts"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    district_id: Mapped[UUID] = mapped_column(ForeignKey("districts.id", ondelete="RESTRICT"))
    content_type: Mapped[str] = mapped_column(String(16))
    language: Mapped[str] = mapped_column(String(2))
    title: Mapped[str] = mapped_column(String(512))
    body: Mapped[str] = mapped_column(Text)
    event_date: Mapped[date | None] = mapped_column(Date())
    date_precision: Mapped[str | None] = mapped_column(String(8))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    ai_model: Mapped[str] = mapped_column(String(128))
    version: Mapped[int] = mapped_column(Integer, default=1)
    previous_version_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("district_content_drafts.id", ondelete="SET NULL"),
        nullable=True,
    )
    supersedes_content_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("district_content_drafts.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    reviewed_by_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    withdrawal_reason: Mapped[str | None] = mapped_column(Text)

    __table_args__ = (
        CheckConstraint(
            "content_type IN ('overview', 'statistics', 'event')",
            name="ck_district_content_type",
        ),
        CheckConstraint("language IN ('en', 'bn')", name="ck_district_content_language"),
        CheckConstraint(
            "date_precision IS NULL OR date_precision IN ('year', 'month', 'day')",
            name="ck_district_content_date_precision",
        ),
        CheckConstraint(
            "(content_type = 'event' AND event_date IS NOT NULL AND date_precision IS NOT NULL) "
            "OR (content_type != 'event' AND event_date IS NULL AND date_precision IS NULL)",
            name="ck_district_content_event_date",
        ),
        CheckConstraint(
            "status IN ('pending', 'changes_requested', 'published', 'rejected', 'superseded', 'withdrawn')",
            name="ck_district_content_status",
        ),
        CheckConstraint("version > 0", name="ck_district_content_version"),
        Index("ix_district_content_public", "district_id", "status", "content_type"),
    )


class DistrictContentCitation(Base):
    __tablename__ = "district_content_citations"

    content_id: Mapped[UUID] = mapped_column(
        ForeignKey("district_content_drafts.id", ondelete="CASCADE"),
        primary_key=True,
    )
    evidence_id: Mapped[UUID] = mapped_column(
        ForeignKey("source_evidence.id", ondelete="RESTRICT"),
        primary_key=True,
    )


class DistrictContentReviewAction(Base):
    __tablename__ = "district_content_review_actions"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    content_id: Mapped[UUID] = mapped_column(
        ForeignKey("district_content_drafts.id", ondelete="CASCADE")
    )
    reviewer_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    action: Mapped[str] = mapped_column(String(32))
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    __table_args__ = (
        CheckConstraint(
            "action IN ('approved', 'rejected', 'changes_requested', 'withdrawn')",
            name="ck_district_content_review_action",
        ),
        Index("ix_district_content_review_content", "content_id", "created_at"),
    )
