from datetime import date, datetime, time, timezone
import csv
import json
from io import StringIO
from typing import Any
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import (
    CurrentUser,
    DbSession,
    get_user_roles,
    require_roles,
)
from app.core.config import get_settings
from app.models.intelligence import (
    AttributeCategory,
    AttributeDefinition,
    AuditLog,
    CandidateClaim,
    ClaimEvidence,
    DistrictContentCitation,
    DistrictContentDraft,
    DistrictContentReviewAction,
    District,
    ExtractedContent,
    ObservationEvidence,
    PublishedObservation,
    ExtractionJob,
    ReviewAction,
    Source,
    SourceEvidence,
    Unit,
    UploadBatch,
    UploadedFile,
    UploadedFile,
)
from app.models.user import User, utc_now
from app.services.district_content import (
    AiGenerationError,
    SourceIngestionError,
    fetch_source_document,
    generate_content_draft,
)
from app.services.rag import answer_grounded_question, retrieve_context
from app.schemas.intelligence import (
    AttributeDefinitionCreate,
    AttributeDefinitionRead,
    AuditLogRead,
    ClaimEvidenceRead,
    DistrictContentCitationRead,
    DistrictContentDraftCreate,
    DistrictContentRevisionCreate,
    DistrictContentDraftRead,
    DistrictContentReviewCreate,
    DistrictClaimCreate,
    BulkDistrictClaimsCreate,
    BulkDistrictClaimsRead,
    ClaimRead,
    ClaimReviewCreate,
    DistrictRead,
    ObservationRead,
    ObservationCitationRead,
    ObservationWithdrawCreate,
    DistrictContentWithdrawCreate,
    RagChatCreate,
    RagChatRead,
    SourceFileCreate,
    SourceRead,
    SourceUrlCreate,
    SourceVerificationCreate,
)

router = APIRouter(prefix="/intelligence", tags=["intelligence"])


def _attribute_value(attribute: AttributeDefinition, value: Any) -> Any:
    if attribute.value_type == "integer":
        if isinstance(value, bool) or not isinstance(value, int):
            raise HTTPException(status_code=422, detail=f"{attribute.name} must be an integer.")
        return value
    if attribute.value_type == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise HTTPException(status_code=422, detail=f"{attribute.name} must be a number.")
        return float(value)
    if attribute.value_type == "boolean":
        if not isinstance(value, bool):
            raise HTTPException(status_code=422, detail=f"{attribute.name} must be true or false.")
        return value
    if attribute.value_type == "date":
        if not isinstance(value, str):
            raise HTTPException(status_code=422, detail=f"{attribute.name} must be an ISO date.")
        try:
            date.fromisoformat(value)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=f"{attribute.name} must be an ISO date.") from error
        return value
    if not isinstance(value, str):
        raise HTTPException(status_code=422, detail=f"{attribute.name} must be text.")
    return value


def _add_audit(
    db: Session,
    *,
    actor: User,
    action: str,
    target_type: str,
    target_id,
    details: dict[str, Any],
) -> None:
    db.add(AuditLog(
        actor_id=actor.id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=details,
    ))


def _read_content_draft(db: Session, draft: DistrictContentDraft) -> DistrictContentDraftRead:
    district = db.get(District, draft.district_id)
    if district is None:
        raise HTTPException(status_code=409, detail="Draft district is unavailable.")
    rows = db.execute(
        select(DistrictContentCitation, SourceEvidence, Source)
        .join(SourceEvidence, SourceEvidence.id == DistrictContentCitation.evidence_id)
        .join(Source, Source.id == SourceEvidence.source_id)
        .where(DistrictContentCitation.content_id == draft.id)
        .order_by(SourceEvidence.sequence_number)
    ).all()
    return DistrictContentDraftRead(
        id=draft.id,
        district_id=draft.district_id,
        district_code=district.code,
        content_type=draft.content_type,
        language=draft.language,
        title=draft.title,
        body=draft.body,
        event_date=draft.event_date,
        date_precision=draft.date_precision,
        status=draft.status,
        ai_model=draft.ai_model,
        version=draft.version,
        previous_version_id=draft.previous_version_id,
        supersedes_content_id=draft.supersedes_content_id,
        created_by_id=draft.created_by_id,
        created_at=draft.created_at,
        reviewed_at=draft.reviewed_at,
        withdrawn_at=draft.withdrawn_at,
        withdrawal_reason=draft.withdrawal_reason,
        citations=[
            DistrictContentCitationRead(
                evidence_id=evidence.id,
                quote=evidence.quotation,
                source=SourceRead.model_validate(source),
                page_number=evidence.page_number,
                sheet_name=evidence.sheet_name,
            )
            for _citation, evidence, source in rows
        ],
    )


def _read_claim(db: Session, claim: CandidateClaim) -> ClaimRead:
    district = db.get(District, claim.district_id) if claim.district_id else None
    attribute = db.get(AttributeDefinition, claim.attribute_id) if claim.attribute_id else None
    unit = db.get(Unit, claim.unit_id) if claim.unit_id else None
    source_id = claim.source_id
    if source_id is None and claim.file_id:
        uploaded_file = db.get(UploadedFile, claim.file_id)
        source_id = uploaded_file.source_id if uploaded_file else None
    source = db.get(Source, source_id) if source_id else None
    evidence = db.scalars(
        select(ClaimEvidence).where(ClaimEvidence.claim_id == claim.id)
    ).all()
    observation = db.scalar(
        select(PublishedObservation)
        .join(ObservationEvidence, ObservationEvidence.observation_id == PublishedObservation.id)
        .join(ClaimEvidence, ClaimEvidence.id == ObservationEvidence.evidence_id)
        .where(ClaimEvidence.claim_id == claim.id)
        .order_by(PublishedObservation.published_at.desc())
        .limit(1)
    )
    return ClaimRead(
        id=claim.id,
        district_id=claim.district_id,
        attribute_id=claim.attribute_id,
        source_id=source_id,
        unit_id=claim.unit_id,
        value=claim.value,
        period_start=claim.period_start,
        period_end=claim.period_end,
        confidence=claim.confidence,
        ambiguity_flags=claim.ambiguity_flags,
        status=claim.status,
        created_at=claim.created_at,
        submitted_by_id=claim.submitted_by_id,
        district_name=district.name if district else None,
        attribute_name=attribute.name if attribute else None,
        unit_symbol=unit.symbol if unit else None,
        source_title=source.title if source else None,
        source_url=source.url if source else None,
        published_observation_id=observation.id if observation else None,
        published_observation_status=observation.status if observation else None,
        evidence=[
            ClaimEvidenceRead(
                quotation=item.quotation,
                page_number=item.page_number,
                sheet_name=item.sheet_name,
                cell_coordinate=item.cell_coordinate,
            )
            for item in evidence
        ],
    )


@router.post("/chat", response_model=RagChatRead)
def chat_with_grounded_intelligence(
    payload: RagChatCreate,
    db: DbSession,
) -> RagChatRead:
    districts, contexts = retrieve_context(
        db,
        query=payload.question,
        district_code=payload.district_code,
        limit=6,
    )
    answer = answer_grounded_question(
        query=payload.question,
        districts=districts,
        contexts=contexts,
    )
    return RagChatRead(
        answer=answer["answer"],
        citations=answer["citations"],
        district_ids=answer["district_ids"],
        confidence=answer["confidence"],
        refused=answer["refused"],
    )


@router.get("/sources", response_model=list[SourceRead])
def list_sources(
    db: DbSession,
    _manager: Annotated[
        User,
        require_roles("Super Admin", "Data Manager", "Reviewer"),
    ],
) -> list[Source]:
    return list(db.scalars(select(Source).order_by(Source.created_at.desc()).limit(500)))


@router.post("/sources/urls", response_model=SourceRead, status_code=status.HTTP_201_CREATED)
def create_source_from_url(
    payload: SourceUrlCreate,
    db: DbSession,
    manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> Source:
    try:
        extracted_title, final_url, evidence_rows = fetch_source_document(str(payload.url))
    except SourceIngestionError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    source = db.scalar(select(Source).where(Source.url == final_url))
    if source is not None:
        existing_evidence = db.scalar(
            select(SourceEvidence.id).where(SourceEvidence.source_id == source.id).limit(1)
        )
        if existing_evidence:
            raise HTTPException(
                status_code=409,
                detail="This source URL has already been ingested.",
            )
    else:
        source = Source(
            title=(payload.title or extracted_title or final_url)[:512],
            organization=payload.organization,
            url=final_url,
            source_tier=payload.source_tier,
            verification_status="unverified",
            accessed_at=utc_now(),
        )
        db.add(source)
        db.flush()

    db.add_all(
        SourceEvidence(
            source_id=source.id,
            sequence_number=item["sequence_number"],
            page_number=item.get("page_number"),
            sheet_name=item.get("sheet_name"),
            quotation=item["quotation"],
        )
        for item in evidence_rows
    )
    _add_audit(
        db,
        actor=manager,
        action="source.ingested",
        target_type="source",
        target_id=source.id,
        details={
            "url": final_url,
            "source_tier": source.source_tier,
            "evidence_count": len(evidence_rows),
        },
    )
    db.commit()
    db.refresh(source)
    return source


@router.post(
    "/sources/{source_id}/verification",
    response_model=SourceRead,
)
def verify_source(
    source_id: UUID,
    payload: SourceVerificationCreate,
    db: DbSession,
    reviewer: Annotated[User, require_roles("Super Admin", "Reviewer")],
) -> Source:
    source = db.scalar(
        select(Source)
        .where(Source.id == source_id)
        .with_for_update()
    )
    if source is None:
        raise HTTPException(status_code=404, detail="Source is unavailable.")
    if source.verification_status != "unverified":
        raise HTTPException(status_code=409, detail="This source has already been verified or rejected.")

    source.verification_status = payload.action
    source.verified_by_id = reviewer.id
    source.verified_at = utc_now()
    source.verification_notes = payload.notes.strip() if payload.notes else None
    if payload.license_name:
        source.license_name = payload.license_name.strip()[:256]
    _add_audit(
        db,
        actor=reviewer,
        action=f"source.{payload.action}",
        target_type="source",
        target_id=source.id,
        details={
            "notes": source.verification_notes,
            "license_name": source.license_name,
        },
    )
    db.commit()
    db.refresh(source)
    return source


@router.post(
    "/sources/files/{file_id}",
    response_model=SourceRead,
    status_code=status.HTTP_201_CREATED,
)
def create_source_from_file(
    file_id: UUID,
    payload: SourceFileCreate,
    db: DbSession,
    manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> Source:
    uploaded_file = db.get(UploadedFile, file_id)
    if uploaded_file is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    batch = db.get(UploadBatch, uploaded_file.batch_id)
    if batch is None:
        raise HTTPException(status_code=409, detail="Uploaded file batch is unavailable.")
    manager_roles = set(get_user_roles(db, manager))
    if "Super Admin" not in manager_roles and batch.uploaded_by_id != manager.id:
        raise HTTPException(
            status_code=403,
            detail="This uploaded file belongs to another account.",
        )
    if uploaded_file.source_id:
        source = db.get(Source, uploaded_file.source_id)
        if source is not None:
            raise HTTPException(status_code=409, detail="This file is already registered as a source.")
    completed_job = db.scalar(
        select(ExtractionJob.id)
        .where(
            ExtractionJob.file_id == uploaded_file.id,
            ExtractionJob.status == "completed",
        )
        .limit(1)
    )
    if uploaded_file.status != "review" or completed_job is None:
        raise HTTPException(
            status_code=409,
            detail="Wait until document extraction is complete before adding it as a source.",
        )
    extracted = db.scalars(
        select(ExtractedContent)
        .where(ExtractedContent.file_id == uploaded_file.id)
        .order_by(ExtractedContent.sequence_number, ExtractedContent.id)
        .limit(100)
    ).all()
    if not extracted:
        raise HTTPException(
            status_code=409,
            detail="Wait until document extraction is complete before adding it as a source.",
        )

    source = Source(
        title=(payload.title or uploaded_file.original_name)[:512],
        organization=payload.organization,
        source_tier=payload.source_tier,
        verification_status="unverified",
        accessed_at=utc_now(),
        notes=f"Uploaded file SHA-256: {uploaded_file.sha256}",
    )
    db.add(source)
    db.flush()
    uploaded_file.source_id = source.id
    for index, content in enumerate(extracted, start=1):
        quotation = content.content_text.strip()[:2000]
        if not quotation:
            continue
        db.add(SourceEvidence(
            source_id=source.id,
            file_id=uploaded_file.id,
            extracted_content_id=content.id,
            sequence_number=index,
            page_number=content.page_number,
            sheet_name=content.sheet_name,
            quotation=quotation,
        ))
    _add_audit(
        db,
        actor=manager,
        action="source.file_registered",
        target_type="source",
        target_id=source.id,
        details={
            "file_id": str(uploaded_file.id),
            "source_tier": source.source_tier,
            "evidence_count": len(extracted),
        },
    )
    db.commit()
    db.refresh(source)
    return source


@router.get("/districts", response_model=list[DistrictRead])
def list_districts(db: DbSession) -> list[District]:
    return list(db.scalars(select(District).order_by(District.name)))


@router.get("/attributes", response_model=list[AttributeDefinitionRead])
def list_attributes(db: DbSession) -> list[AttributeDefinition]:
    return list(db.scalars(select(AttributeDefinition).order_by(AttributeDefinition.name)))


@router.post(
    "/attributes",
    response_model=AttributeDefinitionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_attribute(
    payload: AttributeDefinitionCreate,
    db: DbSession,
    _manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> AttributeDefinition:
    key = payload.key.strip().lower().replace("-", "_")
    if db.scalar(select(AttributeDefinition).where(AttributeDefinition.key == key)):
        raise HTTPException(status_code=409, detail="An attribute with this key already exists.")

    category = None
    if payload.category:
        category = db.scalar(select(AttributeCategory).where(AttributeCategory.name == payload.category.strip()))
        if category is None:
            category = AttributeCategory(name=payload.category.strip(), description=None)
            db.add(category)
            db.flush()

    unit = None
    if payload.unit_code:
        code = payload.unit_code.strip().lower()
        unit = db.scalar(select(Unit).where(Unit.code == code))
        if unit is None:
            unit = Unit(
                code=code,
                name=(payload.unit_name or payload.unit_code).strip(),
                symbol=payload.unit_symbol,
            )
            db.add(unit)
            db.flush()

    attribute = AttributeDefinition(
        key=key,
        name=payload.name.strip(),
        value_type=payload.value_type,
        category_id=category.id if category else None,
        default_unit_id=unit.id if unit else None,
        description=payload.description,
    )
    db.add(attribute)
    db.flush()
    _add_audit(
        db,
        actor=_manager,
        action="attribute.created",
        target_type="attribute",
        target_id=attribute.id,
        details={"key": key, "name": attribute.name, "value_type": attribute.value_type},
    )
    db.commit()
    db.refresh(attribute)
    return attribute


@router.post(
    "/claims",
    response_model=ClaimRead,
    status_code=status.HTTP_201_CREATED,
)
def create_claim_endpoint(
    payload: DistrictClaimCreate,
    db: DbSession,
    manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> ClaimRead:
    return _create_claim(db, payload, manager, commit=True)


def _create_claim(
    db: Session,
    payload: DistrictClaimCreate,
    manager: User,
    *,
    commit: bool,
) -> ClaimRead:
    district = db.get(District, payload.district_id)
    if district is None:
        raise HTTPException(status_code=404, detail="District is unavailable.")
    attribute = db.get(AttributeDefinition, payload.attribute_id)
    if attribute is None:
        raise HTTPException(status_code=404, detail="Attribute is unavailable.")
    if attribute.value_type not in {"number", "integer"}:
        raise HTTPException(status_code=422, detail="District statistics must use a numeric attribute.")

    value = _attribute_value(attribute, payload.value)
    source = None
    if payload.source_id:
        source = db.get(Source, payload.source_id)
        if source is None:
            raise HTTPException(status_code=404, detail="Source is unavailable.")
        if not source.url and not db.scalar(
            select(SourceEvidence.id).where(SourceEvidence.source_id == source.id).limit(1)
        ):
            raise HTTPException(
                status_code=422,
                detail="The selected source has no URL or indexed document evidence.",
            )
    else:
        source_payload = payload.source
        title = (
            source_payload.title.strip()
            if source_payload and source_payload.title
            else payload.source_title.strip() if payload.source_title else ""
        )
        url = (
            str(source_payload.url)
            if source_payload and source_payload.url
            else str(payload.source_url) if payload.source_url else None
        )
        if not title and not url:
            raise HTTPException(status_code=422, detail="Provide a source title or URL.")
        if not url:
            raise HTTPException(
                status_code=422,
                detail="Provide a source URL or select an indexed uploaded document.",
            )
        if not title:
            title = url
        if url:
            source = db.scalar(select(Source).where(Source.url == url))
        if source is None:
            source = Source(
                title=title,
                organization=source_payload.organization if source_payload else None,
                url=url,
                license_name=source_payload.license_name if source_payload else None,
                source_tier="unspecified",
                verification_status="unverified",
                accessed_at=utc_now(),
            )
            db.add(source)
            db.flush()

    unit = db.get(Unit, payload.unit_id) if payload.unit_id else None
    if payload.unit_id and unit is None:
        raise HTTPException(status_code=404, detail="Unit is unavailable.")
    if unit is None and attribute.default_unit_id:
        unit = db.get(Unit, attribute.default_unit_id)
    if unit is None:
        raise HTTPException(
            status_code=422,
            detail="Assign a measurement unit to this numeric attribute before submitting it.",
        )

    claim = CandidateClaim(
        file_id=None,
        district_id=district.id,
        attribute_id=attribute.id,
        source_id=source.id,
        unit_id=unit.id if unit else None,
        raw_geography=district.name,
        value=value,
        period_start=date(payload.period_year, 1, 1),
        period_end=date(payload.period_year, 12, 31),
        confidence=payload.confidence,
        ambiguity_flags={},
        status="pending",
        submitted_by_id=manager.id,
    )
    db.add(claim)
    db.flush()
    for evidence in payload.evidence:
        db.add(ClaimEvidence(
            claim_id=claim.id,
            page_number=evidence.page_number,
            sheet_name=evidence.sheet_name,
            cell_coordinate=evidence.cell_coordinate,
            quotation=evidence.quotation.strip(),
        ))
    _add_audit(
        db,
        actor=manager,
        action="claim.created",
        target_type="candidate_claim",
        target_id=claim.id,
        details={
            "district_id": str(district.id),
            "attribute_id": str(attribute.id),
            "value": value,
            "period_year": payload.period_year,
            "source_id": str(source.id),
        },
    )
    if commit:
        db.commit()
        db.refresh(claim)
    return _read_claim(db, claim)


@router.post("/claims/bulk", response_model=BulkDistrictClaimsRead)
def create_bulk_claims(
    payload: BulkDistrictClaimsCreate,
    db: DbSession,
    manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> BulkDistrictClaimsRead:
    created: list[ClaimRead] = []
    conflicts: list[dict[str, Any]] = []
    seen_rows: set[tuple[UUID, UUID, int, str]] = set()

    for claim_payload in payload.claims:
        district = db.get(District, claim_payload.district_id)
        if district is None:
            raise HTTPException(status_code=404, detail="One or more bulk districts are unavailable.")
        attribute = db.get(AttributeDefinition, claim_payload.attribute_id)
        if attribute is None:
            raise HTTPException(status_code=404, detail="One or more bulk attributes are unavailable.")

        value = _attribute_value(attribute, claim_payload.value)
        period_start = date(claim_payload.period_year, 1, 1)
        period_end = date(claim_payload.period_year, 12, 31)
        dedupe_key = (
            district.id,
            attribute.id,
            claim_payload.period_year,
            json.dumps(value, sort_keys=True, ensure_ascii=False),
        )
        if dedupe_key in seen_rows:
            raise HTTPException(
                status_code=409,
                detail="Duplicate district, attribute, year, and value in bulk submission.",
            )
        seen_rows.add(dedupe_key)

        existing = db.scalars(
            select(CandidateClaim)
            .where(
                CandidateClaim.district_id == district.id,
                CandidateClaim.attribute_id == attribute.id,
                CandidateClaim.period_start == period_start,
                CandidateClaim.status.in_(["pending", "published"]),
            )
            .order_by(CandidateClaim.created_at.desc())
        ).all()
        for candidate in existing:
            if candidate.value != value:
                conflicts.append({
                    "existing_claim_id": str(candidate.id),
                    "existing_value": candidate.value,
                    "incoming_value": value,
                    "period_year": claim_payload.period_year,
                })

        if existing:
            for candidate in existing:
                candidate.ambiguity_flags = {
                    **candidate.ambiguity_flags,
                    "bulk_conflict": True,
                    "incoming_value": value,
                }

        claim = _create_claim(db, claim_payload, manager, commit=False)
        created.append(claim)

    db.commit()
    return BulkDistrictClaimsRead(
        created=created,
        conflicts=conflicts,
    )


@router.get("/claims", response_model=list[ClaimRead])
def list_claims(
    db: DbSession,
    _reviewer: Annotated[User, require_roles("Super Admin", "Data Manager", "Reviewer")],
    status_filter: str | None = None,
) -> list[ClaimRead]:
    query = select(CandidateClaim).order_by(CandidateClaim.created_at.desc())
    if status_filter:
        if status_filter not in {"pending", "verified", "rejected", "published"}:
            raise HTTPException(status_code=422, detail="Invalid claim status.")
        query = query.where(CandidateClaim.status == status_filter)
    return [_read_claim(db, claim) for claim in db.scalars(query.limit(500)).all()]


@router.post("/claims/{claim_id}/review", response_model=ClaimRead)
def review_claim(
    claim_id: UUID,
    payload: ClaimReviewCreate,
    db: DbSession,
    reviewer: Annotated[User, require_roles("Super Admin", "Reviewer")],
) -> ClaimRead:
    claim = db.scalar(
        select(CandidateClaim)
        .where(CandidateClaim.id == claim_id)
        .with_for_update()
    )
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim is unavailable.")
    if claim.status in {"published", "rejected"}:
        raise HTTPException(status_code=409, detail="This claim has already been finalized.")
    if claim.submitted_by_id == reviewer.id:
        raise HTTPException(status_code=403, detail="You cannot review your own statistic submission.")
    if claim.district_id is None:
        raise HTTPException(status_code=409, detail="Resolve the candidate district before review.")
    if claim.source_id:
        claim_source = db.get(Source, claim.source_id)
        if claim_source is None or claim_source.verification_status != "verified":
            raise HTTPException(
                status_code=409,
                detail="The claim source must be verified before publication.",
            )

    if payload.action == "rejected":
        if not (payload.notes or "").strip():
            raise HTTPException(status_code=422, detail="A rejection reason is required.")
        claim.status = "rejected"
        db.add(ReviewAction(
            claim_id=claim.id,
            reviewer_id=reviewer.id,
            action="rejected",
            notes=payload.notes,
        ))
        details = {"action": "rejected", "notes": payload.notes}
    else:
        db.scalar(
            select(District.id)
            .where(District.id == claim.district_id)
            .with_for_update()
        )
        attribute = db.get(AttributeDefinition, claim.attribute_id)
        if attribute is None:
            raise HTTPException(status_code=409, detail="Claim attribute is unavailable.")
        final_value = (
            _attribute_value(attribute, payload.corrected_value)
            if payload.action == "corrected"
            else claim.value
        )
        observation = PublishedObservation(
            district_id=claim.district_id,
            attribute_id=claim.attribute_id,
            source_id=claim.source_id,
            unit_id=claim.unit_id,
            value=final_value,
            period_start=claim.period_start,
            period_end=claim.period_end,
            published_by_id=reviewer.id,
        )
        db.add(observation)
        db.flush()
        evidence = db.scalars(select(ClaimEvidence).where(ClaimEvidence.claim_id == claim.id)).all()
        if not evidence:
            raise HTTPException(
                status_code=409,
                detail="A statistic cannot be published without supporting evidence.",
            )
        prior_observation = db.scalar(
            select(PublishedObservation)
            .where(
                PublishedObservation.district_id == claim.district_id,
                PublishedObservation.attribute_id == claim.attribute_id,
                PublishedObservation.period_start == claim.period_start,
                PublishedObservation.period_end == claim.period_end,
                PublishedObservation.status == "published",
                PublishedObservation.id != observation.id,
            )
            .order_by(PublishedObservation.published_at.desc())
            .with_for_update()
        )
        if prior_observation:
            prior_observation.status = "superseded"
            observation.supersedes_id = prior_observation.id
        for item in evidence:
            db.add(ObservationEvidence(observation_id=observation.id, evidence_id=item.id))
        claim.value = final_value
        claim.status = "published"
        db.add(ReviewAction(
            claim_id=claim.id,
            reviewer_id=reviewer.id,
            action=payload.action,
            notes=payload.notes,
        ))
        details = {
            "action": payload.action,
            "notes": payload.notes,
            "observation_id": str(observation.id),
            "value": final_value,
        }

    _add_audit(
        db,
        actor=reviewer,
        action=f"claim.{payload.action}",
        target_type="candidate_claim",
        target_id=claim.id,
        details=details,
    )
    db.commit()
    db.refresh(claim)
    return _read_claim(db, claim)


@router.post(
    "/district-content/drafts",
    response_model=DistrictContentDraftRead,
    status_code=status.HTTP_201_CREATED,
)
def create_district_content_draft(
    payload: DistrictContentDraftCreate,
    db: DbSession,
    manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> DistrictContentDraftRead:
    district = db.scalar(select(District).where(District.code == payload.district_code))
    if district is None:
        raise HTTPException(status_code=404, detail="District code is unavailable.")

    source_ids = list(dict.fromkeys(payload.source_ids))
    source_rows = db.scalars(select(Source).where(Source.id.in_(source_ids))).all()
    if len(source_rows) != len(source_ids):
        raise HTTPException(status_code=404, detail="One or more selected sources are unavailable.")
    rejected_source_ids = {
        item.id for item in source_rows
        if item.verification_status != "verified"
    }
    if rejected_source_ids:
        raise HTTPException(
            status_code=409,
            detail="Only verified sources can be used to generate or cite district content.",
        )
    evidence_rows = db.execute(
        select(SourceEvidence, Source)
        .join(Source, Source.id == SourceEvidence.source_id)
        .where(SourceEvidence.source_id.in_(source_ids))
        .order_by(SourceEvidence.source_id, SourceEvidence.sequence_number)
        .limit(200)
    ).all()
    if not evidence_rows:
        raise HTTPException(status_code=409, detail="The selected sources have no extracted evidence.")

    evidence = [
        {
            "id": item.id,
            "quotation": item.quotation,
            "source_title": source.title,
        }
        for item, source in evidence_rows
    ]
    try:
        generated = generate_content_draft(
            content_type=payload.content_type,
            language=payload.language,
            district_name=district.name,
            evidence=evidence,
        )
    except AiGenerationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    db.scalar(
        select(District.id)
        .where(District.id == district.id)
        .with_for_update()
    )
    evidence_by_id = {item.id: item for item, _source in evidence_rows}
    previous_version = db.scalar(
        select(DistrictContentDraft)
        .where(
            DistrictContentDraft.district_id == district.id,
            DistrictContentDraft.content_type == payload.content_type,
            DistrictContentDraft.language == payload.language,
        )
        .order_by(DistrictContentDraft.version.desc(), DistrictContentDraft.created_at.desc())
        .limit(1)
    )
    draft = DistrictContentDraft(
        district_id=district.id,
        content_type=payload.content_type,
        language=payload.language,
        title=generated["title"],
        body=generated["body"],
        event_date=generated["event_date"],
        date_precision=generated["date_precision"],
        status="pending",
        ai_model=get_settings().ai_model or "unconfigured",
        version=(previous_version.version + 1) if previous_version else 1,
        previous_version_id=previous_version.id if previous_version else None,
        created_by_id=manager.id,
    )
    db.add(draft)
    db.flush()
    for evidence_id in generated["evidence_ids"]:
        evidence_row = evidence_by_id[UUID(evidence_id)]
        db.add(DistrictContentCitation(content_id=draft.id, evidence_id=evidence_row.id))
    _add_audit(
        db,
        actor=manager,
        action="district_content.submitted",
        target_type="district_content_draft",
        target_id=draft.id,
        details={
            "district_code": district.code,
            "content_type": draft.content_type,
            "language": draft.language,
            "citation_count": len(generated["evidence_ids"]),
        },
    )
    db.commit()
    db.refresh(draft)
    return _read_content_draft(db, draft)


@router.get(
    "/district-content/drafts",
    response_model=list[DistrictContentDraftRead],
)
def list_district_content_drafts(
    db: DbSession,
    _reviewer: Annotated[
        User,
        require_roles("Super Admin", "Data Manager", "Reviewer"),
    ],
    status_filter: str = "pending",
) -> list[DistrictContentDraftRead]:
    if status_filter not in {
        "pending",
        "changes_requested",
        "published",
        "rejected",
        "superseded",
        "withdrawn",
        "all",
    }:
        raise HTTPException(status_code=422, detail="Invalid district content status.")
    query = select(DistrictContentDraft).order_by(DistrictContentDraft.created_at.desc())
    if status_filter != "all":
        query = query.where(DistrictContentDraft.status == status_filter)
    drafts = db.scalars(query.limit(500)).all()
    return [_read_content_draft(db, draft) for draft in drafts]


@router.post(
    "/district-content/drafts/{draft_id}/review",
    response_model=DistrictContentDraftRead,
)
def review_district_content_draft(
    draft_id: UUID,
    payload: DistrictContentReviewCreate,
    db: DbSession,
    reviewer: Annotated[User, require_roles("Super Admin", "Reviewer")],
) -> DistrictContentDraftRead:
    draft = db.scalar(
        select(DistrictContentDraft)
        .where(DistrictContentDraft.id == draft_id)
        .with_for_update()
    )
    if draft is None:
        raise HTTPException(status_code=404, detail="District content draft is unavailable.")
    if draft.status != "pending":
        raise HTTPException(status_code=409, detail="This draft has already been reviewed.")
    if draft.created_by_id == reviewer.id:
        raise HTTPException(status_code=403, detail="You cannot review your own content submission.")
    if payload.action == "changes_requested":
        draft.status = "changes_requested"
    elif payload.action == "rejected":
        draft.status = "rejected"
    else:
        citation_count = db.scalar(
            select(DistrictContentCitation.evidence_id)
            .where(DistrictContentCitation.content_id == draft.id)
            .limit(1)
        )
        if citation_count is None:
            raise HTTPException(
                status_code=409,
                detail="Content cannot be published without supporting citations.",
            )
        prior_content = db.scalar(
            select(DistrictContentDraft)
            .where(
                DistrictContentDraft.district_id == draft.district_id,
                DistrictContentDraft.content_type == draft.content_type,
                DistrictContentDraft.language == draft.language,
                DistrictContentDraft.status == "published",
            )
            .order_by(DistrictContentDraft.reviewed_at.desc())
            .with_for_update()
        )
        if prior_content:
            prior_content.status = "superseded"
            draft.supersedes_content_id = prior_content.id
        draft.status = "published"
    draft.reviewed_by_id = reviewer.id
    draft.reviewed_at = utc_now()
    db.add(DistrictContentReviewAction(
        content_id=draft.id,
        reviewer_id=reviewer.id,
        action=payload.action,
        notes=payload.notes,
    ))
    _add_audit(
        db,
        actor=reviewer,
        action=f"district_content.{payload.action}",
        target_type="district_content_draft",
        target_id=draft.id,
        details={
            "district_id": str(draft.district_id),
            "content_type": draft.content_type,
            "notes": payload.notes,
        },
    )
    db.commit()
    db.refresh(draft)
    return _read_content_draft(db, draft)


@router.post(
    "/district-content/drafts/{draft_id}/revisions",
    response_model=DistrictContentDraftRead,
    status_code=status.HTTP_201_CREATED,
)
def revise_district_content_draft(
    draft_id: UUID,
    payload: DistrictContentRevisionCreate,
    db: DbSession,
    manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> DistrictContentDraftRead:
    original = db.scalar(
        select(DistrictContentDraft)
        .where(DistrictContentDraft.id == draft_id)
        .with_for_update()
    )
    if original is None:
        raise HTTPException(status_code=404, detail="District content draft is unavailable.")
    if original.status != "changes_requested":
        raise HTTPException(status_code=409, detail="Only drafts returned for changes can be revised.")

    db.scalar(
        select(District.id)
        .where(District.id == original.district_id)
        .with_for_update()
    )
    evidence_rows = db.scalars(
        select(SourceEvidence)
        .join(DistrictContentCitation, DistrictContentCitation.evidence_id == SourceEvidence.id)
        .where(
            DistrictContentCitation.content_id == original.id,
            SourceEvidence.id.in_(payload.evidence_ids),
        )
    ).all()
    evidence_by_id = {item.id: item for item in evidence_rows}
    if len(evidence_by_id) != len(set(payload.evidence_ids)):
        raise HTTPException(status_code=404, detail="One or more evidence citations are unavailable.")
    if original.content_type == "event":
        if payload.event_date is None or payload.date_precision is None:
            raise HTTPException(status_code=422, detail="Events require a date and date precision.")
    elif payload.event_date is not None or payload.date_precision is not None:
        raise HTTPException(status_code=422, detail="Only event content can include an event date.")

    latest = db.scalar(
        select(DistrictContentDraft)
        .where(
            DistrictContentDraft.district_id == original.district_id,
            DistrictContentDraft.content_type == original.content_type,
            DistrictContentDraft.language == original.language,
        )
        .order_by(DistrictContentDraft.version.desc(), DistrictContentDraft.created_at.desc())
        .limit(1)
    )
    revision = DistrictContentDraft(
        district_id=original.district_id,
        content_type=original.content_type,
        language=original.language,
        title=payload.title.strip(),
        body=payload.body.strip(),
        event_date=payload.event_date,
        date_precision=payload.date_precision,
        status="pending",
        ai_model=original.ai_model,
        version=(latest.version + 1) if latest else 1,
        previous_version_id=original.id,
        created_by_id=manager.id,
    )
    db.add(revision)
    db.flush()
    for evidence in evidence_rows:
        db.add(DistrictContentCitation(content_id=revision.id, evidence_id=evidence.id))
    _add_audit(
        db,
        actor=manager,
        action="district_content.revised",
        target_type="district_content_draft",
        target_id=revision.id,
        details={
            "previous_version_id": str(original.id),
            "version": revision.version,
            "citation_count": len(evidence_rows),
        },
    )
    db.commit()
    db.refresh(revision)
    return _read_content_draft(db, revision)


@router.post(
    "/district-content/drafts/{draft_id}/withdraw",
    response_model=DistrictContentDraftRead,
)
def withdraw_district_content(
    draft_id: UUID,
    payload: DistrictContentWithdrawCreate,
    db: DbSession,
    reviewer: Annotated[User, require_roles("Super Admin", "Reviewer")],
) -> DistrictContentDraftRead:
    draft = db.scalar(
        select(DistrictContentDraft)
        .where(DistrictContentDraft.id == draft_id)
        .with_for_update()
    )
    if draft is None:
        raise HTTPException(status_code=404, detail="District content draft is unavailable.")
    if draft.status != "published":
        raise HTTPException(status_code=409, detail="Only published content can be withdrawn.")
    draft.status = "withdrawn"
    draft.withdrawn_at = utc_now()
    draft.withdrawal_reason = payload.reason.strip()
    db.add(DistrictContentReviewAction(
        content_id=draft.id,
        reviewer_id=reviewer.id,
        action="withdrawn",
        notes=draft.withdrawal_reason,
    ))
    _add_audit(
        db,
        actor=reviewer,
        action="district_content.withdrawn",
        target_type="district_content_draft",
        target_id=draft.id,
        details={"reason": draft.withdrawal_reason},
    )
    db.commit()
    db.refresh(draft)
    return _read_content_draft(db, draft)


@router.get("/observations", response_model=list[ObservationRead])
def list_observations(db: DbSession) -> list[ObservationRead]:
    rows = db.execute(
        select(
            PublishedObservation,
            District,
            AttributeDefinition,
            Unit,
            Source,
        )
        .join(District, District.id == PublishedObservation.district_id)
        .join(AttributeDefinition, AttributeDefinition.id == PublishedObservation.attribute_id)
        .outerjoin(Unit, Unit.id == PublishedObservation.unit_id)
        .outerjoin(Source, Source.id == PublishedObservation.source_id)
        .where(PublishedObservation.status == "published")
        .order_by(PublishedObservation.published_at.desc())
    ).all()
    return [
        ObservationRead(
            id=observation.id,
            district_id=district.id,
            district_name=district.name,
            district_code=district.code,
            attribute_id=attribute.id,
            attribute_key=attribute.key,
            attribute_name=attribute.name,
            value_type=attribute.value_type,
            unit_code=unit.code if unit else None,
            unit_symbol=unit.symbol if unit else None,
            source_id=source.id if source else None,
            source_title=source.title if source else None,
            source_url=source.url if source else None,
            value=observation.value,
            period_start=observation.period_start,
            period_end=observation.period_end,
            published_at=observation.published_at,
            citations=[
                ObservationCitationRead(
                    quotation=evidence.quotation,
                    page_number=evidence.page_number,
                    sheet_name=evidence.sheet_name,
                    cell_coordinate=evidence.cell_coordinate,
                )
                for evidence in db.scalars(
                    select(ClaimEvidence)
                    .join(ObservationEvidence, ObservationEvidence.evidence_id == ClaimEvidence.id)
                    .where(ObservationEvidence.observation_id == observation.id)
                ).all()
            ],
        )
        for observation, district, attribute, unit, source in rows
    ]


@router.post("/observations/{observation_id}/withdraw")
def withdraw_observation(
    observation_id: UUID,
    payload: ObservationWithdrawCreate,
    db: DbSession,
    reviewer: Annotated[User, require_roles("Super Admin", "Reviewer")],
) -> dict[str, str]:
    observation = db.scalar(
        select(PublishedObservation)
        .where(PublishedObservation.id == observation_id)
        .with_for_update()
    )
    if observation is None:
        raise HTTPException(status_code=404, detail="Published observation is unavailable.")
    if observation.status != "published":
        raise HTTPException(status_code=409, detail="Only current published observations can be withdrawn.")
    observation.status = "withdrawn"
    observation.withdrawn_by_id = reviewer.id
    observation.withdrawn_at = utc_now()
    observation.withdrawal_reason = payload.reason.strip()
    _add_audit(
        db,
        actor=reviewer,
        action="observation.withdrawn",
        target_type="published_observation",
        target_id=observation.id,
        details={"reason": observation.withdrawal_reason},
    )
    db.commit()
    return {"id": str(observation.id), "status": observation.status}


@router.get("/map-data")
def read_public_map_data(db: DbSession) -> dict[str, list[dict[str, Any]]]:
    content_rows = db.execute(
        select(DistrictContentDraft, District)
        .join(District, District.id == DistrictContentDraft.district_id)
        .where(DistrictContentDraft.status == "published")
        .order_by(DistrictContentDraft.reviewed_at.desc())
        .limit(5000)
    ).all()
    content = []
    sources: dict[str, dict[str, Any]] = {}
    for draft, district in content_rows:
        citation_rows = db.execute(
            select(DistrictContentCitation, SourceEvidence, Source)
            .join(SourceEvidence, SourceEvidence.id == DistrictContentCitation.evidence_id)
            .join(Source, Source.id == SourceEvidence.source_id)
            .where(DistrictContentCitation.content_id == draft.id)
            .order_by(SourceEvidence.sequence_number)
        ).all()
        citations = []
        for _citation, evidence, source in citation_rows:
            serialized_source = {
                "id": str(source.id),
                "title": source.title,
                "organization": source.organization,
                "url": source.url,
                "source_tier": source.source_tier,
                "license_name": source.license_name,
                "verification_status": source.verification_status,
            }
            sources[str(source.id)] = serialized_source
            citations.append({
                "evidence_id": str(evidence.id),
                "quote": evidence.quotation,
                "page_number": evidence.page_number,
                "sheet_name": evidence.sheet_name,
                "source": serialized_source,
            })
        content.append({
            "id": str(draft.id),
            "district_code": district.code,
            "content_type": draft.content_type,
            "language": draft.language,
            "title": draft.title,
            "body": draft.body,
            "event_date": draft.event_date.isoformat() if draft.event_date else None,
            "date_precision": draft.date_precision,
            "reviewed_at": draft.reviewed_at.isoformat() if draft.reviewed_at else None,
            "citations": citations,
        })

    observation_rows = db.execute(
        select(
            PublishedObservation,
            District,
            AttributeDefinition,
            Unit,
            Source,
        )
        .join(District, District.id == PublishedObservation.district_id)
        .join(AttributeDefinition, AttributeDefinition.id == PublishedObservation.attribute_id)
        .outerjoin(Unit, Unit.id == PublishedObservation.unit_id)
        .outerjoin(Source, Source.id == PublishedObservation.source_id)
        .where(PublishedObservation.status == "published")
        .order_by(PublishedObservation.published_at.desc())
        .limit(10000)
    ).all()
    observations = []
    for observation, district, attribute, unit, source in observation_rows:
        if source:
            sources[str(source.id)] = {
                "id": str(source.id),
                "title": source.title,
                "organization": source.organization,
                "url": source.url,
                "source_tier": source.source_tier,
                "license_name": source.license_name,
                "verification_status": source.verification_status,
            }
        observations.append({
            "id": str(observation.id),
            "district_code": district.code,
            "attribute_key": attribute.key,
            "attribute_name": attribute.name,
            "value_type": attribute.value_type,
            "value": observation.value,
            "unit_code": unit.code if unit else None,
            "unit_symbol": unit.symbol if unit else None,
            "source_id": str(source.id) if source else None,
            "source_url": source.url if source else None,
            "period_start": observation.period_start.isoformat() if observation.period_start else None,
            "period_end": observation.period_end.isoformat() if observation.period_end else None,
            "published_at": observation.published_at.isoformat(),
            "citations": [
                {
                    "quote": evidence.quotation,
                    "page_number": evidence.page_number,
                    "sheet_name": evidence.sheet_name,
                    "cell_coordinate": evidence.cell_coordinate,
                }
                for evidence in db.scalars(
                    select(ClaimEvidence)
                    .join(ObservationEvidence, ObservationEvidence.evidence_id == ClaimEvidence.id)
                    .where(ObservationEvidence.observation_id == observation.id)
                ).all()
            ],
            "status": "verified",
        })
    return {"content": content, "observations": observations, "sources": list(sources.values())}


def _workflow_report(
    db: Session,
    since: date | None,
    until: date | None,
    district: District | None,
    submitter_id: UUID | None,
    file_type: str | None,
    state: str | None,
) -> dict[str, Any]:
    date_start = datetime.combine(since, time.min, tzinfo=timezone.utc) if since else None
    date_end = datetime.combine(until, time.max, tzinfo=timezone.utc) if until else None

    def apply_common_filters(query, created_column, status_column=None):
        if date_start:
            query = query.where(created_column >= date_start)
        if date_end:
            query = query.where(created_column <= date_end)
        if state and status_column is not None:
            query = query.where(status_column == state)
        return query

    upload_query = select(UploadBatch.id, UploadBatch.status).select_from(UploadBatch)
    if submitter_id:
        upload_query = upload_query.where(UploadBatch.uploaded_by_id == submitter_id)
    if file_type:
        upload_query = upload_query.where(
            UploadBatch.id.in_(
                select(UploadedFile.batch_id).where(UploadedFile.media_type == file_type)
            )
        )
    upload_query = apply_common_filters(
        upload_query, UploadBatch.created_at, UploadBatch.status
    )
    upload_rows = db.execute(upload_query).all()
    matching_batches = [row.id for row in upload_rows]

    file_query = (
        select(UploadedFile.id, UploadedFile.status)
        .join(UploadBatch, UploadBatch.id == UploadedFile.batch_id)
    )
    if submitter_id:
        file_query = file_query.where(UploadBatch.uploaded_by_id == submitter_id)
    if file_type:
        file_query = file_query.where(UploadedFile.media_type == file_type)
    file_query = apply_common_filters(file_query, UploadedFile.created_at, UploadedFile.status)
    file_rows = db.execute(file_query).all()
    matching_files = [row.id for row in file_rows]

    job_query = (
        select(ExtractionJob.id, ExtractionJob.status)
        .join(UploadedFile, UploadedFile.id == ExtractionJob.file_id)
        .join(UploadBatch, UploadBatch.id == UploadedFile.batch_id)
    )
    if submitter_id:
        job_query = job_query.where(UploadBatch.uploaded_by_id == submitter_id)
    if file_type:
        job_query = job_query.where(UploadedFile.media_type == file_type)
    job_query = apply_common_filters(job_query, ExtractionJob.created_at, ExtractionJob.status)
    job_rows = db.execute(job_query).all()
    matching_jobs = [row.id for row in job_rows]

    claim_query = select(CandidateClaim).order_by(CandidateClaim.created_at.desc())
    if district:
        claim_query = claim_query.where(CandidateClaim.district_id == district.id)
    if submitter_id:
        claim_query = claim_query.where(CandidateClaim.submitted_by_id == submitter_id)
    claim_query = apply_common_filters(
        claim_query, CandidateClaim.created_at, CandidateClaim.status
    )
    matching_claims = db.scalars(claim_query.limit(5000)).all()

    content_query = select(DistrictContentDraft).order_by(DistrictContentDraft.created_at.desc())
    if district:
        content_query = content_query.where(DistrictContentDraft.district_id == district.id)
    if submitter_id:
        content_query = content_query.where(DistrictContentDraft.created_by_id == submitter_id)
    content_query = apply_common_filters(
        content_query, DistrictContentDraft.created_at, DistrictContentDraft.status
    )
    matching_content = db.scalars(content_query.limit(5000)).all()

    related_source_ids = set()
    if district or submitter_id:
        for claim in matching_claims:
            if claim.source_id:
                related_source_ids.add(claim.source_id)
        content_ids = [item.id for item in matching_content]
        if content_ids:
            related_source_ids.update(db.scalars(
                select(SourceEvidence.source_id)
                .join(DistrictContentCitation, DistrictContentCitation.evidence_id == SourceEvidence.id)
                .where(DistrictContentCitation.content_id.in_(content_ids))
                .distinct()
            ).all())
        if district:
            related_source_ids.update(db.scalars(
                select(PublishedObservation.source_id)
                .where(
                    PublishedObservation.district_id == district.id,
                    PublishedObservation.source_id.is_not(None),
                )
                .distinct()
            ).all())
    if file_type:
        related_source_ids.update(db.scalars(
            select(SourceEvidence.source_id)
            .join(UploadedFile, UploadedFile.id == SourceEvidence.file_id)
            .where(UploadedFile.media_type == file_type)
            .distinct()
        ).all())
    source_query = select(Source.source_tier, func.count())
    source_query = source_query.select_from(Source)
    if district or submitter_id or file_type:
        source_query = source_query.where(Source.id.in_(related_source_ids))
    source_query = apply_common_filters(source_query, Source.created_at)
    if state in {"unverified", "verified", "rejected"}:
        source_query = source_query.where(Source.verification_status == state)
    sources_by_tier = {
        str(key): int(total)
        for key, total in db.execute(source_query.group_by(Source.source_tier)).all()
    }

    def group_status_tuples(rows):
        result: dict[str, int] = {}
        for _row_id, key in rows:
            result[key] = result.get(key, 0) + 1
        return result

    def group_record_statuses(rows):
        return group_status_tuples((row.id, row.status) for row in rows)

    audits_query = select(AuditLog).order_by(AuditLog.created_at.desc())
    if date_start:
        audits_query = audits_query.where(AuditLog.created_at >= date_start)
    if date_end:
        audits_query = audits_query.where(AuditLog.created_at <= date_end)
    if district or submitter_id or file_type or state:
        target_ids = set(matching_batches + matching_files + matching_jobs)
        target_ids.update(item.id for item in matching_claims)
        target_ids.update(item.id for item in matching_content)
        target_ids.update(related_source_ids)
        if target_ids:
            audits_query = audits_query.where(AuditLog.target_id.in_(target_ids))
        else:
            audits_query = audits_query.where(AuditLog.target_id.is_(None))
    audits = db.scalars(audits_query.limit(5000)).all()

    user_ids = {
        item for item in db.scalars(select(CandidateClaim.submitted_by_id).where(
            CandidateClaim.submitted_by_id.is_not(None)
        )).all()
    }
    user_ids.update(db.scalars(select(DistrictContentDraft.created_by_id).distinct()).all())
    user_ids.update(db.scalars(select(UploadBatch.uploaded_by_id).distinct()).all())
    submitters = db.scalars(
        select(User).where(User.id.in_(user_ids)).order_by(User.display_name).limit(200)
    ).all() if user_ids else []
    content_actions = db.scalars(
        select(DistrictContentReviewAction)
        .where(DistrictContentReviewAction.content_id.in_([item.id for item in matching_content]))
        .order_by(DistrictContentReviewAction.created_at)
    ).all() if matching_content else []
    content_actions_by_id: dict[UUID, list[DistrictContentReviewAction]] = {}
    for action in content_actions:
        content_actions_by_id.setdefault(action.content_id, []).append(action)
    claim_actions = db.scalars(
        select(ReviewAction)
        .where(ReviewAction.claim_id.in_([item.id for item in matching_claims]))
        .order_by(ReviewAction.created_at)
    ).all() if matching_claims else []
    claim_actions_by_id: dict[UUID, list[ReviewAction]] = {}
    for action in claim_actions:
        if action.claim_id:
            claim_actions_by_id.setdefault(action.claim_id, []).append(action)

    content_submissions = []
    for item in matching_content:
        serialized = _read_content_draft(db, item).model_dump(mode="json")
        serialized["review_actions"] = [
            {
                "action": action.action,
                "reviewer_id": str(action.reviewer_id),
                "notes": action.notes,
                "created_at": action.created_at.isoformat(),
            }
            for action in content_actions_by_id.get(item.id, [])
        ]
        content_submissions.append(serialized)
    numeric_claims = []
    for item in matching_claims:
        serialized = _read_claim(db, item).model_dump(mode="json")
        serialized["review_actions"] = [
            {
                "action": action.action,
                "reviewer_id": str(action.reviewer_id),
                "notes": action.notes,
                "created_at": action.created_at.isoformat(),
            }
            for action in claim_actions_by_id.get(item.id, [])
        ]
        numeric_claims.append(serialized)

    return {
        "generated_at": utc_now().isoformat(),
        "filters": {
            "since": since.isoformat() if since else None,
            "until": until.isoformat() if until else None,
            "district_code": district.code if district else None,
            "submitter_id": str(submitter_id) if submitter_id else None,
            "file_type": file_type,
            "state": state,
        },
        "available_submitters": [
            {"id": str(item.id), "display_name": item.display_name} for item in submitters
        ],
        "uploads_by_status": group_status_tuples(upload_rows),
        "files_by_status": group_status_tuples(file_rows),
        "extraction_jobs_by_status": group_status_tuples(job_rows),
        "claims_by_status": group_record_statuses(matching_claims),
        "district_content_by_status": group_record_statuses(matching_content),
        "sources_by_tier": sources_by_tier,
        "content_submissions": content_submissions,
        "numeric_claims": numeric_claims,
        "events": [
            {
                "action": item.action,
                "target_type": item.target_type,
                "target_id": str(item.target_id) if item.target_id else None,
                "actor_id": str(item.actor_id) if item.actor_id else None,
                "created_at": item.created_at.isoformat(),
                "details": item.details,
            }
            for item in audits
        ],
    }


@router.get("/reports/workflow")
def read_workflow_report(
    db: DbSession,
    _admin: Annotated[User, require_roles("Super Admin", "Reviewer")],
    since: date | None = None,
    until: date | None = None,
    district_code: str | None = None,
    submitter_id: UUID | None = None,
    file_type: str | None = None,
    state: str | None = None,
) -> dict[str, Any]:
    if since and until and until < since:
        raise HTTPException(status_code=422, detail="'until' cannot be before 'since'.")
    if file_type and len(file_type) > 128:
        raise HTTPException(status_code=422, detail="File type is too long.")
    valid_states = {
        "uploaded",
        "queued",
        "processing",
        "review",
        "approved",
        "pending",
        "changes_requested",
        "published",
        "rejected",
        "superseded",
        "withdrawn",
        "failed",
        "completed",
        "unverified",
        "verified",
    }
    if state and state not in valid_states:
        raise HTTPException(status_code=422, detail="Invalid workflow state.")
    district = None
    if district_code:
        district = db.scalar(select(District).where(District.code == district_code))
        if district is None:
            raise HTTPException(status_code=404, detail="District code is unavailable.")
    if submitter_id and db.get(User, submitter_id) is None:
        raise HTTPException(status_code=404, detail="Submitter is unavailable.")
    return _workflow_report(db, since, until, district, submitter_id, file_type, state)


@router.get("/reports/workflow.csv")
def download_workflow_report(
    db: DbSession,
    _admin: Annotated[User, require_roles("Super Admin", "Reviewer")],
    since: date | None = None,
    until: date | None = None,
    district_code: str | None = None,
    submitter_id: UUID | None = None,
    file_type: str | None = None,
    state: str | None = None,
) -> StreamingResponse:
    report = read_workflow_report(
        db,
        _admin,
        since,
        until,
        district_code,
        submitter_id,
        file_type,
        state,
    )
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow(["record_type", "key", "value", "action", "target_type", "target_id", "actor_id", "created_at", "details"])
    for record_type in (
        "uploads_by_status",
        "extraction_jobs_by_status",
        "claims_by_status",
        "district_content_by_status",
        "sources_by_tier",
    ):
        for key, value in report[record_type].items():
            writer.writerow(["summary", record_type, key, value, "", "", "", "", ""])
    for item in report["content_submissions"]:
        writer.writerow([
            "content",
            item["district_code"],
            item["status"],
            item["content_type"],
            "district_content_draft",
            item["id"],
            item["created_by_id"],
            item["created_at"],
            json.dumps(item, ensure_ascii=False, sort_keys=True),
        ])
    for item in report["numeric_claims"]:
        writer.writerow([
            "numeric_claim",
            item.get("district_name") or "",
            item["status"],
            item.get("attribute_name") or "",
            "candidate_claim",
            item["id"],
            item.get("submitted_by_id") or "",
            item["created_at"],
            json.dumps(item, ensure_ascii=False, sort_keys=True),
        ])
    for event in report["events"]:
        writer.writerow([
            "event",
            "",
            "",
            event["action"],
            event["target_type"],
            event["target_id"],
            event["actor_id"],
            event["created_at"],
            json.dumps(event["details"], ensure_ascii=False, sort_keys=True),
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="district-content-workflow.csv"'},
    )


@router.get("/reports/district-coverage")
def read_district_coverage_report(
    db: DbSession,
    _admin: Annotated[User, require_roles("Super Admin", "Reviewer")],
) -> list[dict[str, Any]]:
    districts = db.scalars(select(District).order_by(District.code)).all()
    rows = []
    for district in districts:
        published_content = db.scalars(
            select(DistrictContentDraft).where(
                DistrictContentDraft.district_id == district.id,
                DistrictContentDraft.status == "published",
            )
        ).all()
        observations = db.scalars(
            select(PublishedObservation).where(
                PublishedObservation.district_id == district.id,
                PublishedObservation.status == "published",
            )
        ).all()
        rows.append({
            "district_code": district.code,
            "district_name": district.name,
            "published_overviews": sum(item.content_type == "overview" for item in published_content),
            "published_statistics_narratives": sum(item.content_type == "statistics" for item in published_content),
            "published_events": sum(item.content_type == "event" for item in published_content),
            "published_numeric_observations": len(observations),
            "languages": sorted({item.language for item in published_content}),
        })
    return rows


@router.get("/audit", response_model=list[AuditLogRead])
def list_audit_logs(
    db: DbSession,
    _admin: Annotated[User, require_roles("Super Admin")],
) -> list[AuditLog]:
    return list(
        db.scalars(
            select(AuditLog).order_by(AuditLog.created_at.desc()).limit(500)
        )
    )
