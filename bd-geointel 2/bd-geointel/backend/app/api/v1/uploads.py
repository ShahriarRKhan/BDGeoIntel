import hashlib
import logging
import shutil
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Annotated, BinaryIO
from urllib.parse import quote
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, Response, UploadFile, status
from fastapi.responses import StreamingResponse
from kombu.exceptions import OperationalError
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import selectinload

from app.api.dependencies import (
    CurrentUser,
    DbSession,
    get_user_roles,
    require_roles,
)
from app.core.config import get_settings
from app.models.intelligence import (
    AuditLog,
    CandidateClaim,
    ClaimEvidence,
    DocumentProcessingJob,
    DistrictContentCitation,
    ExtractedContent,
    ExtractionJob,
    ObservationEvidence,
    ReviewAction,
    SourceEvidence,
    UploadedFile,
    UploadBatch,
)
from app.models.user import User, utc_now
from app.schemas.intelligence import (
    DocumentProcessingJobRead,
    ExtractedContentRead,
    UploadBatchRead,
)
from app.services.storage import ObjectStorage, StorageError, get_storage
from app.services.ilovepdf import CREDITS_PER_PAGE, ILovePDFError, count_pdf_pages
from app.services.upload_validation import safe_display_name, validate_upload_file
from app.services.upload_lifecycle import update_upload_batch_status
from app.tasks import process_extraction_job, process_ilovepdf_job

router = APIRouter(prefix="/uploads", tags=["document uploads"])
logger = logging.getLogger(__name__)
MAX_BATCH_FILES = 10
MAX_EXTRACTION_ATTEMPTS = 3
COPY_CHUNK_BYTES = 1024 * 1024
DOWNLOAD_CHUNK_BYTES = 64 * 1024


def _can_read_all_documents(db: DbSession, user: User) -> bool:
    roles = set(get_user_roles(db, user))
    return bool(
        roles.intersection(
            {"Super Admin", "Data Manager", "Reviewer"}
        )
    )


def _dispatch_jobs(db: DbSession, batch: UploadBatch, jobs: list[ExtractionJob]) -> None:
    for job in jobs:
        try:
            process_extraction_job.delay(str(job.id))
        except OperationalError:
            logger.exception("Could not dispatch extraction job %s.", job.id)
            job.status = "failed"
            job.error_message = "Could not queue this extraction job. Try again later."
            job.completed_at = utc_now()
            job.file.status = "failed"
            db.add(AuditLog(
                actor_id=None,
                action="extraction.dispatch_failed",
                target_type="extraction_job",
                target_id=job.id,
                details={
                    "file_id": str(job.file_id),
                    "batch_id": str(batch.id),
                    "error": job.error_message,
                },
            ))

    all_jobs = [job for uploaded_file in batch.files for job in uploaded_file.jobs]
    if all_jobs and not any(job.status in {"queued", "processing"} for job in all_jobs):
        if any(job.status == "failed" for job in all_jobs):
            batch.status = "failed"
            batch.completed_at = utc_now()
        elif all(job.status == "cancelled" for job in all_jobs):
            batch.status = "cancelled"
            batch.completed_at = utc_now()
        else:
            batch.status = "review"
            batch.completed_at = utc_now()
    db.commit()


def _owned_batch(db: DbSession, batch_id: UUID, user: User) -> UploadBatch:
    can_read_all = _can_read_all_documents(db, user)
    query = (
        select(UploadBatch)
        .options(selectinload(UploadBatch.files).selectinload(UploadedFile.jobs))
    )
    if can_read_all:
        query = query.where(UploadBatch.id == batch_id)
    else:
        query = query.where(
            UploadBatch.id == batch_id,
            UploadBatch.uploaded_by_id == user.id,
        )
    batch = db.scalar(query)
    if batch is None:
        raise HTTPException(status_code=404, detail="Upload batch is unavailable.")
    return batch


def _manageable_file(db: DbSession, file_id: UUID) -> UploadedFile:
    uploaded_file = db.scalar(
        select(UploadedFile)
        .where(UploadedFile.id == file_id)
        .options(
            selectinload(UploadedFile.batch),
            selectinload(UploadedFile.provider_jobs),
        )
        .with_for_update()
    )
    if uploaded_file is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    return uploaded_file


def _download_chunks(file_obj) -> Iterator[bytes]:
    try:
        while chunk := file_obj.read(DOWNLOAD_CHUNK_BYTES):
            yield chunk
    finally:
        file_obj.close()


def _visible_uploaded_file(
    db: DbSession,
    file_id: UUID,
    user: User,
) -> UploadedFile:
    query = select(UploadedFile).join(UploadBatch).where(
        UploadedFile.id == file_id
    )
    if not _can_read_all_documents(db, user):
        query = query.where(UploadBatch.uploaded_by_id == user.id)
    uploaded_file = db.scalar(query)
    if uploaded_file is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    return uploaded_file


def _queue_provider_job(
    *,
    file_id: UUID,
    operation: str,
    db: DbSession,
    user: User,
) -> DocumentProcessingJob:
    settings = get_settings()
    enabled = (
        settings.ilovepdf_ocr_enabled
        if operation == "ocr"
        else settings.ilovepdf_ai_enabled
    )
    if not enabled:
        if operation == "summarize":
            raise HTTPException(
                status_code=503,
                detail=(
                    "iLovePDF AI Summarize is disabled. It is not included in the "
                    "free plan; enable it only after confirming paid AI credits."
                ),
            )
        raise HTTPException(
            status_code=503,
            detail="iLovePDF OCR is disabled. Enable it in the server configuration first.",
        )
    if not settings.ilovepdf_secret_key:
        raise HTTPException(status_code=503, detail="iLoveAPI is not configured.")

    uploaded_file = _manageable_file(db, file_id)
    if (
        uploaded_file.media_type != "application/pdf"
        or not uploaded_file.original_name.lower().endswith(".pdf")
    ):
        raise HTTPException(
            status_code=415,
            detail="iLovePDF processing accepts one PDF file per task.",
        )
    existing_job = db.scalar(
        select(DocumentProcessingJob.id)
        .where(
            DocumentProcessingJob.file_id == file_id,
            DocumentProcessingJob.operation == operation,
            DocumentProcessingJob.status.in_(("queued", "processing")),
        )
        .with_for_update()
    )
    if existing_job is not None:
        raise HTTPException(
            status_code=409,
            detail=f"This file already has an active iLovePDF {operation} task.",
        )
    try:
        storage = get_storage(settings)
        with storage.open_file(uploaded_file.storage_key) as file_obj:
            page_count = count_pdf_pages(
                file_obj.read(),
                enforce_ocr_page_limit=operation == "ocr",
            )
    except StorageError as error:
        raise HTTPException(
            status_code=404,
            detail="Stored PDF is unavailable.",
        ) from error
    except ILovePDFError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    estimated_credits = page_count * CREDITS_PER_PAGE[operation]
    month_start = utc_now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    reserved_credits = db.scalar(
        select(func.coalesce(func.sum(DocumentProcessingJob.estimated_credits), 0))
        .where(DocumentProcessingJob.created_at >= month_start)
    )
    if reserved_credits + estimated_credits > settings.ilovepdf_monthly_credit_limit:
        raise HTTPException(
            status_code=429,
            detail=(
                "This request would exceed the configured monthly iLoveAPI credit "
                f"limit of {settings.ilovepdf_monthly_credit_limit} credits."
            ),
        )

    job = DocumentProcessingJob(
        file_id=file_id,
        requested_by_id=user.id,
        operation=operation,
        status="queued",
        page_count=page_count,
        estimated_credits=estimated_credits,
    )
    db.add(job)
    db.flush()
    db.add(AuditLog(
        actor_id=user.id,
        action=f"document_processing.{operation}_queued",
        target_type="document_processing_job",
        target_id=job.id,
        details={
            "file_id": str(file_id),
            "page_count": page_count,
            "estimated_credits": estimated_credits,
        },
    ))
    db.commit()
    db.refresh(job)

    try:
        process_ilovepdf_job.delay(str(job.id))
    except OperationalError as error:
        job.status = "failed"
        job.error_message = "Could not queue this provider task. Try again later."
        job.completed_at = utc_now()
        db.add(AuditLog(
            actor_id=None,
            action="document_processing.dispatch_failed",
            target_type="document_processing_job",
            target_id=job.id,
            details={"error": job.error_message},
        ))
        db.commit()
        raise HTTPException(status_code=503, detail=job.error_message) from error

    return job


@router.get("/provider-capabilities")
def read_provider_capabilities(
    _user: CurrentUser,
) -> dict[str, int | bool]:
    settings = get_settings()
    configured = bool(
        settings.ilovepdf_secret_key
        and settings.ilovepdf_secret_key.get_secret_value().strip()
    )
    return {
        "ocr_enabled": settings.ilovepdf_ocr_enabled and configured,
        "summarize_enabled": settings.ilovepdf_ai_enabled and configured,
        "ocr_credits_per_page": CREDITS_PER_PAGE["ocr"],
        "summarize_credits_per_page": CREDITS_PER_PAGE["summarize"],
        "monthly_credit_limit": settings.ilovepdf_monthly_credit_limit,
    }


@router.post(
    "/files/{file_id}/ilovepdf-ocr",
    response_model=DocumentProcessingJobRead,
    status_code=status.HTTP_202_ACCEPTED,
)
def request_ilovepdf_ocr(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
    _manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> DocumentProcessingJob:
    return _queue_provider_job(
        file_id=file_id,
        operation="ocr",
        db=db,
        user=user,
    )


@router.post(
    "/files/{file_id}/ilovepdf-summarize",
    response_model=DocumentProcessingJobRead,
    status_code=status.HTTP_202_ACCEPTED,
)
def request_ilovepdf_summary(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
    _manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> DocumentProcessingJob:
    return _queue_provider_job(
        file_id=file_id,
        operation="summarize",
        db=db,
        user=user,
    )


@router.get(
    "/files/{file_id}/provider-jobs",
    response_model=list[DocumentProcessingJobRead],
)
def list_provider_jobs(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
) -> list[DocumentProcessingJob]:
    _visible_uploaded_file(db, file_id, user)
    return list(
        db.scalars(
            select(DocumentProcessingJob)
            .where(DocumentProcessingJob.file_id == file_id)
            .order_by(DocumentProcessingJob.created_at.desc())
        )
    )


@router.get("/provider-jobs/{job_id}/download")
def download_provider_output(
    job_id: UUID,
    db: DbSession,
    user: CurrentUser,
) -> StreamingResponse:
    query = (
        select(DocumentProcessingJob)
        .join(UploadedFile)
        .join(UploadBatch)
        .where(DocumentProcessingJob.id == job_id)
    )
    if not _can_read_all_documents(db, user):
        query = query.where(UploadBatch.uploaded_by_id == user.id)
    job = db.scalar(query)
    if job is None or not job.output_storage_key:
        raise HTTPException(status_code=404, detail="Processed output is unavailable.")
    try:
        file_obj = get_storage().open_file(job.output_storage_key)
    except StorageError as error:
        raise HTTPException(
            status_code=404,
            detail="Processed output is unavailable.",
        ) from error
    display_name = safe_display_name(job.output_filename or "processed-output")
    return StreamingResponse(
        _download_chunks(file_obj),
        media_type=job.output_media_type or "application/octet-stream",
        headers={
            "Content-Disposition": (
                "attachment; filename*=UTF-8''"
                + quote(display_name, safe="")
            ),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "/batches",
    response_model=UploadBatchRead,
    status_code=status.HTTP_201_CREATED,
)
def create_upload_batch(
    db: DbSession,
    user: CurrentUser,
    _uploader: Annotated[User, require_roles("Super Admin", "Data Manager")] ,
    files: list[UploadFile] = File(...),
) -> UploadBatch:
    if not 1 <= len(files) <= MAX_BATCH_FILES:
        raise HTTPException(
            status_code=422,
            detail=f"Upload between 1 and {MAX_BATCH_FILES} files per batch.",
        )

    settings = get_settings()
    staged: list[dict] = []
    staging_paths: list[Path] = []
    stored_keys: list[str] = []
    seen_hashes: set[str] = set()
    storage: ObjectStorage | None = None
    database_committed = False
    try:
        for upload in files:
            display_name = safe_display_name(upload.filename)
            staging_file = tempfile.NamedTemporaryFile(prefix="geointel-upload-", delete=False)
            staging_path = Path(staging_file.name)
            staging_paths.append(staging_path)
            digest = hashlib.sha256()
            size_bytes = 0
            try:
                while chunk := upload.file.read(COPY_CHUNK_BYTES):
                    size_bytes += len(chunk)
                    if size_bytes > settings.max_upload_file_bytes:
                        raise HTTPException(
                            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                            detail=(
                                f"Each file must be at most "
                                f"{settings.max_upload_file_bytes} bytes."
                            ),
                        )
                    digest.update(chunk)
                    staging_file.write(chunk)
                staging_file.flush()
            finally:
                staging_file.close()

            with staging_path.open("rb") as staged_file:
                checked_name, media_type = validate_upload_file(
                    filename=display_name,
                    content_type=upload.content_type,
                    file_obj=staged_file,
                    size_bytes=size_bytes,
                    max_file_size_bytes=settings.max_upload_file_bytes,
                )
            sha256 = digest.hexdigest()
            if sha256 in seen_hashes:
                raise HTTPException(
                    status_code=409,
                    detail="A file with the same contents appears more than once in this batch.",
                )
            seen_hashes.add(sha256)
            staged.append({
                "path": staging_path,
                "name": checked_name,
                "media_type": media_type,
                "size_bytes": size_bytes,
                "sha256": sha256,
            })

        duplicates = db.scalars(
            select(UploadedFile.sha256).where(
                UploadedFile.sha256.in_(seen_hashes)
            )
        ).all()
        if duplicates:
            raise HTTPException(
                status_code=409,
                detail="One or more files have already been uploaded.",
            )

        storage = get_storage(settings)
        batch = UploadBatch(uploaded_by_id=user.id, status="uploaded")
        db.add(batch)
        db.flush()
        for item in staged:
            storage_key = f"uploads/{uuid4().hex}"
            stored_keys.append(storage_key)
            try:
                with item["path"].open("rb") as staged_file:
                    storage.put_file(storage_key, staged_file, item["media_type"])
            except StorageError as error:
                raise HTTPException(
                    status_code=503,
                    detail="A file could not be stored. No batch was created.",
                ) from error
            uploaded_file = UploadedFile(
                batch_id=batch.id,
                original_name=item["name"],
                storage_key=storage_key,
                media_type=item["media_type"],
                size_bytes=item["size_bytes"],
                sha256=item["sha256"],
                status="uploaded",
            )
            db.add(uploaded_file)
            db.flush()
            db.add(ExtractionJob(file_id=uploaded_file.id, status="queued"))
        db.add(AuditLog(
            actor_id=user.id,
            action="upload.batch_created",
            target_type="upload_batch",
            target_id=batch.id,
            details={
                "file_count": len(staged),
                "total_bytes": sum(item["size_bytes"] for item in staged),
            },
        ))
        try:
            db.commit()
        except IntegrityError as error:
            db.rollback()
            raced_duplicates = db.scalars(
                select(UploadedFile.sha256).where(
                    UploadedFile.sha256.in_(seen_hashes)
                )
            ).all()
            if raced_duplicates:
                raise HTTPException(
                    status_code=409,
                    detail="One or more files have already been uploaded.",
                ) from error
            logger.exception("Could not save uploaded-file metadata.")
            raise
        database_committed = True
        db.refresh(batch)
        db.expire(batch, ["files"])
        batch = _owned_batch(db, batch.id, user)
        jobs = [job for uploaded_file in batch.files for job in uploaded_file.jobs]
        _dispatch_jobs(db, batch, jobs)
        return _owned_batch(db, batch.id, user)
    finally:
        if not database_committed:
            db.rollback()
            if storage is not None:
                for key in stored_keys:
                    try:
                        storage.delete_file(key)
                    except StorageError:
                        logger.exception("Could not remove an orphaned upload object.")
        for path in staging_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                logger.exception("Could not remove a staged upload file.")
        for upload in files:
            upload.file.close()


@router.get("/batches", response_model=list[UploadBatchRead])
def list_upload_batches(db: DbSession, user: CurrentUser) -> list[UploadBatch]:
    if _can_read_all_documents(db, user):
        query = (
            select(UploadBatch)
            .options(selectinload(UploadBatch.files).selectinload(UploadedFile.jobs))
            .order_by(UploadBatch.created_at.desc())
            .limit(100)
        )
        return list(db.scalars(query))
    return list(
        db.scalars(
            select(UploadBatch)
            .where(UploadBatch.uploaded_by_id == user.id)
            .options(selectinload(UploadBatch.files).selectinload(UploadedFile.jobs))
            .order_by(UploadBatch.created_at.desc())
            .limit(100)
        )
    )


@router.get("/batches/{batch_id}", response_model=UploadBatchRead)
def read_upload_batch(batch_id: UUID, db: DbSession, user: CurrentUser) -> UploadBatch:
    return _owned_batch(db, batch_id, user)


@router.post("/batches/{batch_id}/retry", response_model=UploadBatchRead)
def retry_failed_jobs(
    batch_id: UUID,
    db: DbSession,
    user: CurrentUser,
    _reviewer: Annotated[
        User,
        require_roles("Super Admin", "Data Manager", "Reviewer"),
    ],
) -> UploadBatch:
    batch = _owned_batch(db, batch_id, user)
    failed_jobs = [
        job
        for uploaded_file in batch.files
        for job in uploaded_file.jobs
        if job.status == "failed"
    ]
    if not failed_jobs:
        raise HTTPException(status_code=409, detail="This batch has no failed jobs to retry.")
    if any(job.attempts >= MAX_EXTRACTION_ATTEMPTS for job in failed_jobs):
        raise HTTPException(
            status_code=409,
            detail=(
                f"Extraction jobs can be attempted at most "
                f"{MAX_EXTRACTION_ATTEMPTS} times."
            ),
        )
    for job in failed_jobs:
        job.status = "queued"
        job.error_message = None
        job.started_at = None
        job.completed_at = None
    for uploaded_file in batch.files:
        if any(job in failed_jobs for job in uploaded_file.jobs):
            uploaded_file.status = "queued"
    batch.status = "uploaded"
    batch.completed_at = None
    db.commit()
    batch = _owned_batch(db, batch.id, user)
    retry_jobs = [job for file_obj in batch.files for job in file_obj.jobs if job.status == "queued"]
    _dispatch_jobs(db, batch, retry_jobs)
    return _owned_batch(db, batch.id, user)


@router.post(
    "/files/{file_id}/cancel",
    response_model=UploadBatchRead,
)
def cancel_file_extraction(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
    _manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> UploadBatch:
    if db.scalar(select(UploadedFile.id).where(UploadedFile.id == file_id)) is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    jobs = db.scalars(
        select(ExtractionJob)
        .where(
            ExtractionJob.file_id == file_id,
            ExtractionJob.status.in_(("queued", "processing")),
        )
        .with_for_update()
    ).all()
    uploaded_file = _manageable_file(db, file_id)
    if not jobs:
        raise HTTPException(
            status_code=409,
            detail="This file has no queued or processing extraction to cancel.",
        )

    for job in jobs:
        job.status = "cancelled"
        job.completed_at = utc_now()
        job.error_message = None
        db.add(AuditLog(
            actor_id=user.id,
            action="extraction.cancelled",
            target_type="extraction_job",
            target_id=job.id,
            details={
                "file_id": str(file_id),
                "batch_id": str(uploaded_file.batch_id),
            },
        ))
    uploaded_file.status = "cancelled"
    uploaded_file.error_message = None
    update_upload_batch_status(db, uploaded_file.batch_id)
    db.commit()
    return _owned_batch(db, uploaded_file.batch_id, user)


@router.delete("/files/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_uploaded_file(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
    _manager: Annotated[User, require_roles("Super Admin", "Data Manager")],
) -> Response:
    if db.scalar(select(UploadedFile.id).where(UploadedFile.id == file_id)) is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    db.scalars(
        select(ExtractionJob.id)
        .where(ExtractionJob.file_id == file_id)
        .with_for_update()
    ).all()
    db.scalars(
        select(DocumentProcessingJob.id)
        .where(DocumentProcessingJob.file_id == file_id)
        .with_for_update()
    ).all()
    uploaded_file = _manageable_file(db, file_id)
    source_evidence_ids = db.scalars(
        select(SourceEvidence.id)
        .where(SourceEvidence.file_id == file_id)
    ).all()
    claim_ids = db.scalars(
        select(CandidateClaim.id)
        .where(CandidateClaim.file_id == file_id)
    ).all()
    has_cited_source_evidence = bool(source_evidence_ids) and db.scalar(
        select(DistrictContentCitation.evidence_id)
        .where(DistrictContentCitation.evidence_id.in_(source_evidence_ids))
        .limit(1)
    )
    has_published_claim = bool(claim_ids) and db.scalar(
        select(CandidateClaim.id)
        .where(
            CandidateClaim.id.in_(claim_ids),
            CandidateClaim.status == "published",
        )
        .limit(1)
    )
    has_published_observation_evidence = bool(claim_ids) and db.scalar(
        select(ObservationEvidence.evidence_id)
        .join(ClaimEvidence, ClaimEvidence.id == ObservationEvidence.evidence_id)
        .where(ClaimEvidence.claim_id.in_(claim_ids))
        .limit(1)
    )
    if (
        has_cited_source_evidence
        or has_published_claim
        or has_published_observation_evidence
    ):
        raise HTTPException(
            status_code=409,
            detail=(
                "This file supports district citations or published observation evidence. "
                "Its provenance must be removed through the relevant review workflow first."
            ),
        )
    db.scalar(
        select(UploadBatch.id)
        .where(UploadBatch.id == uploaded_file.batch_id)
        .with_for_update()
    )

    storage = get_storage()
    storage_objects = [
        (uploaded_file.storage_key, uploaded_file.media_type),
        *[
            (job.output_storage_key, job.output_media_type or "application/octet-stream")
            for job in uploaded_file.provider_jobs
            if job.output_storage_key
        ],
    ]
    backups: dict[str, tuple[str, BinaryIO]] = {}
    deleted_keys: list[str] = []
    try:
        for storage_key, content_type in storage_objects:
            backup = tempfile.SpooledTemporaryFile(
                max_size=COPY_CHUNK_BYTES,
                mode="w+b",
            )
            try:
                stored_object = storage.open_file(storage_key)
                try:
                    shutil.copyfileobj(stored_object, backup, COPY_CHUNK_BYTES)
                finally:
                    stored_object.close()
                backup.seek(0)
                backups[storage_key] = (content_type, backup)
            except (OSError, StorageError) as error:
                backup.close()
                raise HTTPException(
                    status_code=503,
                    detail="A stored file could not be verified for deletion.",
                ) from error

        try:
            for storage_key, _content_type in storage_objects:
                storage.delete_file(storage_key)
                deleted_keys.append(storage_key)
        except StorageError as error:
            restore_failed = False
            for storage_key in reversed(deleted_keys):
                content_type, backup = backups[storage_key]
                backup.seek(0)
                try:
                    storage.put_file(storage_key, backup, content_type)
                except StorageError:
                    restore_failed = True
                    logger.exception("Could not restore a processed upload object.")
            raise HTTPException(
                status_code=503,
                detail=(
                    "A stored file could not be deleted and some deleted objects could "
                    "not be restored. Contact an administrator."
                    if restore_failed
                    else "A stored file could not be deleted; deleted objects were restored."
                ),
            ) from error

        batch_id = uploaded_file.batch_id
        try:
            if source_evidence_ids:
                db.execute(
                    delete(SourceEvidence).where(
                        SourceEvidence.id.in_(source_evidence_ids)
                    )
                )
            if claim_ids:
                db.execute(
                    delete(ReviewAction).where(ReviewAction.claim_id.in_(claim_ids))
                )
                db.execute(
                    delete(ClaimEvidence).where(ClaimEvidence.claim_id.in_(claim_ids))
                )
                db.execute(
                    delete(CandidateClaim).where(CandidateClaim.id.in_(claim_ids))
                )
            db.execute(delete(ExtractedContent).where(ExtractedContent.file_id == file_id))
            db.execute(delete(ExtractionJob).where(ExtractionJob.file_id == file_id))
            db.add(AuditLog(
                actor_id=user.id,
                action="upload.file_deleted",
                target_type="uploaded_file",
                target_id=file_id,
                details={
                    "batch_id": str(batch_id),
                    "original_name": uploaded_file.original_name,
                    "size_bytes": uploaded_file.size_bytes,
                    "source_evidence_count": len(source_evidence_ids),
                    "candidate_claim_count": len(claim_ids),
                    "provider_output_count": len(storage_objects) - 1,
                },
            ))
            db.delete(uploaded_file)
            db.flush()
            remaining_file_id = db.scalar(
                select(UploadedFile.id)
                .where(UploadedFile.batch_id == batch_id)
                .limit(1)
            )
            if remaining_file_id is None:
                db.delete(uploaded_file.batch)
            else:
                update_upload_batch_status(db, batch_id)
            db.commit()
        except SQLAlchemyError as error:
            db.rollback()
            restore_failed = False
            for storage_key in reversed(deleted_keys):
                content_type, backup = backups[storage_key]
                backup.seek(0)
                try:
                    storage.put_file(storage_key, backup, content_type)
                except StorageError:
                    restore_failed = True
                    logger.exception(
                        "Could not restore a file after database deletion failed."
                    )
            if restore_failed:
                raise HTTPException(
                    status_code=503,
                    detail=(
                        "Database deletion failed and a stored file could not be restored. "
                        "Contact an administrator."
                    ),
                ) from error
            raise HTTPException(
                status_code=503,
                detail="File deletion could not be completed; stored files were restored.",
            ) from error
    finally:
        for _content_type, backup in backups.values():
            backup.close()

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/files/{file_id}/content",
    response_model=list[ExtractedContentRead],
)
def read_extracted_content(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
) -> list[ExtractedContent]:
    query = select(UploadedFile).join(UploadBatch).where(UploadedFile.id == file_id)
    if not _can_read_all_documents(db, user):
        query = query.where(UploadBatch.uploaded_by_id == user.id)
    uploaded_file = db.scalar(query)
    if uploaded_file is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    return list(
        db.scalars(
            select(ExtractedContent)
            .where(ExtractedContent.file_id == file_id)
            .order_by(ExtractedContent.sequence_number, ExtractedContent.id)
        )
    )


@router.get("/files/{file_id}/download")
def download_uploaded_file(
    file_id: UUID,
    db: DbSession,
    user: CurrentUser,
) -> StreamingResponse:
    query = select(UploadedFile).join(UploadBatch).where(UploadedFile.id == file_id)
    if not _can_read_all_documents(db, user):
        query = query.where(UploadBatch.uploaded_by_id == user.id)
    uploaded_file = db.scalar(query)
    if uploaded_file is None:
        raise HTTPException(status_code=404, detail="Uploaded file is unavailable.")
    try:
        file_obj = get_storage().open_file(uploaded_file.storage_key)
    except StorageError as error:
        raise HTTPException(status_code=404, detail="Stored file is unavailable.") from error

    display_name = safe_display_name(uploaded_file.original_name)
    headers = {
        "Content-Disposition": (
            "attachment; filename*=UTF-8''"
            + quote(display_name, safe="")
        ),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    }
    return StreamingResponse(
        _download_chunks(file_obj),
        media_type=uploaded_file.media_type,
        headers=headers,
    )
