from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, model_validator


class DivisionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str


class DistrictRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    division_id: UUID
    name: str
    center_latitude: float | None
    center_longitude: float | None
    geometry_source_id: UUID | None
    geometry_status: Literal["unverified", "verified", "rejected"]


class GeographicAliasCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    normalized_name: str = Field(min_length=1, max_length=128)
    language: str | None = Field(default=None, max_length=16)
    division_id: UUID | None = None
    district_id: UUID | None = None
    source_id: UUID | None = None

    @model_validator(mode="after")
    def require_one_geographic_target(self):
        if (self.division_id is None) == (self.district_id is None):
            raise ValueError("Provide exactly one of division_id or district_id.")
        return self


class AttributeDefinitionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    key: str
    name: str
    value_type: Literal["number", "integer", "text", "boolean", "date"]
    category_id: UUID | None
    default_unit_id: UUID | None
    description: str | None


class ExtractedContentCreate(BaseModel):
    file_id: UUID
    content_type: Literal["text", "table", "row", "paragraph", "heading"]
    sequence_number: int | None = Field(default=None, gt=0)
    page_number: int | None = Field(default=None, gt=0)
    sheet_name: str | None = Field(default=None, max_length=256)
    cell_coordinate: str | None = Field(default=None, max_length=32)
    content_text: str
    metadata_json: dict[str, Any] = Field(default_factory=dict)


class ExtractedContentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    content_type: Literal["text", "table", "row", "paragraph", "heading"]
    sequence_number: int | None
    page_number: int | None
    sheet_name: str | None
    cell_coordinate: str | None
    content_text: str
    metadata_json: dict[str, Any]
    created_at: datetime


class ExtractionJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: Literal["queued", "processing", "completed", "failed", "cancelled"]
    attempts: int
    started_at: datetime | None
    completed_at: datetime | None
    error_message: str | None
    created_at: datetime


class DocumentProcessingJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    operation: Literal["ocr", "summarize"]
    status: Literal["queued", "processing", "completed", "failed"]
    page_count: int
    estimated_credits: int
    remaining_credits_at_start: int | None
    output_filename: str | None
    result_text: str | None
    result_json: dict[str, Any]
    cleanup_warning: str | None
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None


class UploadedFileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    original_name: str
    media_type: str
    size_bytes: int
    sha256: str
    status: Literal["uploaded", "queued", "processing", "review", "failed", "cancelled"]
    created_at: datetime
    jobs: list[ExtractionJobRead] = Field(default_factory=list)


class UploadBatchRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: Literal[
        "uploaded", "processing", "review", "approved", "rejected", "failed", "cancelled"
    ]
    created_at: datetime
    completed_at: datetime | None
    files: list[UploadedFileRead] = Field(default_factory=list)


class CandidateClaimCreate(BaseModel):
    file_id: UUID
    district_id: UUID | None = None
    attribute_id: UUID | None = None
    source_id: UUID | None = None
    unit_id: UUID | None = None
    raw_geography: str | None = Field(default=None, max_length=256)
    value: Any
    period_start: date | None = None
    period_end: date | None = None
    confidence: Decimal | None = Field(default=None, ge=0, le=1)
    ambiguity_flags: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_period(self):
        if (
            self.period_start is not None
            and self.period_end is not None
            and self.period_end < self.period_start
        ):
            raise ValueError("period_end cannot be before period_start.")
        return self


class DistrictClaimCreate(BaseModel):
    district_id: UUID
    attribute_id: UUID
    value: Any
    period_year: int = Field(ge=1900, le=2100)
    source_title: str | None = Field(default=None, max_length=512)
    source_url: AnyHttpUrl | None = None
    source_id: UUID | None = None
    unit_id: UUID | None = None
    confidence: Decimal | None = Field(default=None, ge=0, le=1)
    evidence: list["ClaimEvidenceCreate"] = Field(min_length=1, max_length=20)
    source: "ClaimSourceCreate | None" = None

    @model_validator(mode="after")
    def require_source(self):
        if self.source_id is None:
            if self.source is not None:
                if not self.source.url:
                    raise ValueError("Provide a source URL or select an indexed uploaded document.")
            elif not self.source_url:
                raise ValueError("Provide a source URL or select an indexed uploaded document.")
        return self


class BulkDistrictClaimsCreate(BaseModel):
    claims: list[DistrictClaimCreate] = Field(min_length=1, max_length=500)


class BulkDistrictClaimConflict(BaseModel):
    existing_claim_id: str
    existing_value: Any
    incoming_value: Any
    period_year: int


class BulkDistrictClaimsRead(BaseModel):
    created: list[ClaimRead] = Field(default_factory=list)
    conflicts: list[BulkDistrictClaimConflict] = Field(default_factory=list)


class ClaimEvidenceCreate(BaseModel):
    quotation: str = Field(min_length=1, max_length=4000)
    page_number: int | None = Field(default=None, gt=0)
    sheet_name: str | None = Field(default=None, max_length=256)
    cell_coordinate: str | None = Field(default=None, max_length=32)

    @model_validator(mode="after")
    def require_quotation_text(self):
        if not self.quotation.strip():
            raise ValueError("Evidence quotation cannot be blank.")
        return self


class ClaimSourceCreate(BaseModel):
    title: str | None = Field(default=None, max_length=512)
    organization: str | None = Field(default=None, max_length=256)
    url: AnyHttpUrl | None = None
    license_name: str | None = Field(default=None, max_length=256)


class AttributeDefinitionCreate(BaseModel):
    key: str = Field(min_length=2, max_length=128)
    name: str = Field(min_length=2, max_length=256)
    value_type: Literal["number", "integer", "text", "boolean", "date"]
    category: str | None = Field(default=None, max_length=128)
    unit_code: str | None = Field(default=None, max_length=32)
    unit_name: str | None = Field(default=None, max_length=128)
    unit_symbol: str | None = Field(default=None, max_length=32)
    description: str | None = None


class ClaimReviewCreate(BaseModel):
    action: Literal["approved", "rejected", "corrected"]
    notes: str | None = Field(default=None, max_length=4000)
    corrected_value: Any = None

    @model_validator(mode="after")
    def validate_corrected_value(self):
        if self.action == "corrected" and self.corrected_value is None:
            raise ValueError("A corrected value is required.")
        if self.action == "rejected" and not (self.notes or "").strip():
            raise ValueError("A rejection reason is required.")
        return self


class ClaimEvidenceRead(BaseModel):
    quotation: str
    page_number: int | None
    sheet_name: str | None
    cell_coordinate: str | None


class ClaimRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    district_id: UUID | None
    attribute_id: UUID | None
    source_id: UUID | None
    unit_id: UUID | None
    value: Any
    period_start: date | None
    period_end: date | None
    confidence: Decimal | None
    ambiguity_flags: dict[str, Any]
    status: str
    created_at: datetime
    submitted_by_id: UUID | None = None
    district_name: str | None = None
    attribute_name: str | None = None
    unit_symbol: str | None = None
    source_title: str | None = None
    source_url: str | None = None
    published_observation_id: UUID | None = None
    published_observation_status: Literal["published", "superseded", "withdrawn"] | None = None
    evidence: list[ClaimEvidenceRead] = Field(default_factory=list)


class ObservationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    district_id: UUID
    district_name: str
    district_code: str
    attribute_id: UUID
    attribute_key: str
    attribute_name: str
    value_type: str
    unit_code: str | None
    unit_symbol: str | None
    source_id: UUID | None
    source_title: str | None
    source_url: str | None
    value: Any
    period_start: date | None
    period_end: date | None
    published_at: datetime
    citations: list["ObservationCitationRead"] = Field(default_factory=list)


class ObservationCitationRead(BaseModel):
    quotation: str
    page_number: int | None
    sheet_name: str | None
    cell_coordinate: str | None


class RagCitationRead(BaseModel):
    citation_id: str
    record_type: Literal["observation", "district_content"]
    district_code: str
    district_name: str
    text: str
    quote: str
    source_id: str
    source_title: str
    source_url: str | None
    page_number: int | None
    sheet_name: str | None
    cell_coordinate: str | None


class RagChatCreate(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    district_code: str | None = Field(default=None, max_length=8)

    @model_validator(mode="after")
    def require_question_text(self):
        if not self.question.strip():
            raise ValueError("Question cannot be blank.")
        return self


class RagChatRead(BaseModel):
    answer: str
    citations: list[RagCitationRead]
    district_ids: list[str]
    confidence: Literal["none", "grounded"]
    refused: bool


class AuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    actor_id: UUID | None
    action: str
    target_type: str
    target_id: UUID | None
    details: dict[str, Any]
    created_at: datetime


class SourceUrlCreate(BaseModel):
    url: AnyHttpUrl
    title: str | None = Field(default=None, max_length=512)
    organization: str | None = Field(default=None, max_length=256)
    source_tier: Literal["primary", "secondary", "unspecified"] = "unspecified"


class SourceFileCreate(BaseModel):
    title: str | None = Field(default=None, max_length=512)
    organization: str | None = Field(default=None, max_length=256)
    source_tier: Literal["primary", "secondary", "unspecified"] = "unspecified"


class SourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    organization: str | None
    url: str | None
    source_tier: Literal["primary", "secondary", "unspecified"]
    verification_status: Literal["unverified", "verified", "rejected"]
    license_name: str | None
    health_status: Literal["unknown", "healthy", "degraded", "broken"]
    http_status: int | None
    last_checked_at: datetime | None
    verified_by_id: UUID | None
    verified_at: datetime | None
    verification_notes: str | None
    accessed_at: datetime | None
    created_at: datetime


class SourceVerificationCreate(BaseModel):
    action: Literal["verified", "rejected"]
    notes: str | None = Field(default=None, max_length=4000)
    license_name: str | None = Field(default=None, max_length=256)

    @model_validator(mode="after")
    def require_rejection_notes(self):
        if self.action == "rejected" and not (self.notes or "").strip():
            raise ValueError("A rejection reason is required.")
        return self


class DistrictContentDraftCreate(BaseModel):
    district_code: str = Field(min_length=1, max_length=8)
    content_type: Literal["overview", "statistics", "event"]
    language: Literal["en", "bn"] = "en"
    source_ids: list[UUID] = Field(min_length=1, max_length=10)


class DistrictContentReviewCreate(BaseModel):
    action: Literal["approved", "rejected", "changes_requested"]
    notes: str | None = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def require_review_notes(self):
        if self.action in {"rejected", "changes_requested"} and not (self.notes or "").strip():
            raise ValueError("A review reason is required for this action.")
        return self


class DistrictContentRevisionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=512)
    body: str = Field(min_length=1, max_length=10000)
    event_date: date | None = None
    date_precision: Literal["year", "month", "day"] | None = None
    evidence_ids: list[UUID] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def validate_event_date(self):
        if not self.title.strip() or not self.body.strip():
            raise ValueError("Revised content must include a title and body.")
        if (self.event_date is None) != (self.date_precision is None):
            raise ValueError("Provide both event_date and date_precision, or neither.")
        return self


class DistrictContentWithdrawCreate(BaseModel):
    reason: str = Field(min_length=1, max_length=4000)

    @model_validator(mode="after")
    def require_reason(self):
        if not self.reason.strip():
            raise ValueError("A withdrawal reason is required.")
        return self


class ObservationWithdrawCreate(BaseModel):
    reason: str = Field(min_length=1, max_length=4000)

    @model_validator(mode="after")
    def require_reason(self):
        if not self.reason.strip():
            raise ValueError("A withdrawal reason is required.")
        return self


class DistrictContentCitationRead(BaseModel):
    evidence_id: UUID
    quote: str
    source: SourceRead
    page_number: int | None
    sheet_name: str | None


class DistrictContentDraftRead(BaseModel):
    id: UUID
    district_id: UUID
    district_code: str
    content_type: Literal["overview", "statistics", "event"]
    language: Literal["en", "bn"]
    title: str
    body: str
    event_date: date | None
    date_precision: Literal["year", "month", "day"] | None
    status: Literal[
        "pending",
        "changes_requested",
        "published",
        "rejected",
        "superseded",
        "withdrawn",
    ]
    ai_model: str
    version: int
    previous_version_id: UUID | None
    supersedes_content_id: UUID | None
    created_by_id: UUID
    created_at: datetime
    reviewed_at: datetime | None
    withdrawn_at: datetime | None
    withdrawal_reason: str | None
    citations: list[DistrictContentCitationRead]
