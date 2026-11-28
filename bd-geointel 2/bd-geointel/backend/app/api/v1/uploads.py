import hashlib
import logging
import tempfile
from collections.abc import Iterator
from pathlib import Path
from typing import Annotated
from urllib.parse import quote
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from kombu.exceptions import OperationalError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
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
    ExtractedContent,
    ExtractionJob,
    UploadedFile,
    UploadBatch,
)
from app.models.user import User, utc_now
from app.schemas.intelligence import ExtractedContentRead, UploadBatchRead
from app.services.storage import ObjectStorage, StorageError, get_storage
from app.services.upload_validation import safe_display_name, validate_upload_file
from app.tasks import process_extraction_job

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
    if all_jobs and all(job.status == "failed" for job in all_jobs):
        batch.status = "failed"
        batch.completed_at = utc_now()
    elif all_jobs and all(job.status == "completed" for job in all_jobs):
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


def _download_chunks(file_obj) -> Iterator[bytes]:
    try:
        while chunk := file_obj.read(DOWNLOAD_CHUNK_BYTES):
            yield chunk
    finally:
        file_obj.close()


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
