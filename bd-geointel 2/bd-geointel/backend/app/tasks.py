from datetime import datetime
import logging
from typing import Any
from uuid import UUID

from celery.app.task import Task
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.config import get_settings
from app.models.intelligence import (
    AuditLog,
    ExtractedContent,
    ExtractionJob,
    UploadBatch,
    UploadedFile,
)
from app.models.location import LocationGroup
from app.models.user import utc_now
from app.services.parsers import ParserError, parse_document
from app.services.storage import StorageError, get_storage
from app.worker import celery_app

logger = logging.getLogger(__name__)
MAX_EXTRACTION_ATTEMPTS = 3


def _audit_extraction_job(
    db: Session,
    job: ExtractionJob,
    *,
    action: str,
    details: dict[str, Any],
) -> None:
    db.add(AuditLog(
        actor_id=None,
        action=action,
        target_type="extraction_job",
        target_id=job.id,
        details={
            "file_id": str(job.file_id),
            "batch_id": str(job.file.batch_id),
            "attempt": job.attempts,
            **details,
        },
    ))


def purge_expired_groups(db: Session, now: datetime | None = None) -> int:
    expired_groups = db.scalars(
        select(LocationGroup).where(LocationGroup.expires_at <= (now or utc_now()))
    ).all()
    for group in expired_groups:
        db.delete(group)
    db.commit()
    return len(expired_groups)


@celery_app.task(name="app.tasks.purge_expired_location_groups")
def purge_expired_location_groups() -> int:
    with SessionLocal() as db:
        return purge_expired_groups(db)


def _update_batch_status(db: Session, batch_id: UUID) -> None:
    db.flush()
    batch = db.get(UploadBatch, batch_id)
    if batch is None:
        return
    statuses = db.scalars(
        select(ExtractionJob.status)
        .join(UploadedFile, UploadedFile.id == ExtractionJob.file_id)
        .where(UploadedFile.batch_id == batch_id)
    ).all()
    if not statuses:
        batch.status = "uploaded"
        batch.completed_at = None
    elif any(status in {"queued", "processing"} for status in statuses):
        batch.status = "processing"
        batch.completed_at = None
    elif any(status == "failed" for status in statuses):
        batch.status = "failed"
        batch.completed_at = utc_now()
    else:
        batch.status = "review"
        batch.completed_at = utc_now()


@celery_app.task(bind=True, name="app.tasks.process_extraction_job")
def process_extraction_job(task: Task, job_id: str) -> str:
    try:
        parsed_job_id = UUID(job_id)
    except ValueError:
        logger.error("Received invalid extraction job id: %s", job_id)
        return "invalid"

    with SessionLocal() as db:
        job = db.scalar(
            select(ExtractionJob)
            .where(ExtractionJob.id == parsed_job_id)
            .with_for_update()
        )
        if job is None:
            logger.warning("Extraction job %s no longer exists.", parsed_job_id)
            return "missing"
        redelivered = bool((task.request.delivery_info or {}).get("redelivered"))
        if job.status == "processing" and not redelivered:
            return job.status
        if job.status not in {"queued", "processing"}:
            return job.status
        if job.attempts >= MAX_EXTRACTION_ATTEMPTS:
            job.status = "failed"
            job.error_message = (
                f"Extraction stopped after {MAX_EXTRACTION_ATTEMPTS} attempts."
            )
            job.completed_at = utc_now()
            job.file.status = "failed"
            _update_batch_status(db, job.file.batch_id)
            _audit_extraction_job(
                db,
                job,
                action="extraction.failed",
                details={"error": job.error_message},
            )
            db.commit()
            return job.status

        job.status = "processing"
        job.attempts += 1
        job.started_at = utc_now()
        job.completed_at = None
        job.error_message = None
        job.file.status = "processing"
        job.file.batch.status = "processing"
        job.file.batch.completed_at = None
        _audit_extraction_job(
            db,
            job,
            action="extraction.started",
            details={"redelivered": redelivered},
        )
        file_id = job.file.id
        batch_id = job.file.batch_id
        storage_key = job.file.storage_key
        original_name = job.file.original_name
        db.commit()

        try:
            settings = get_settings()
            storage = get_storage(settings)
            with storage.open_file(storage_key) as file_obj:
                extracted = parse_document(
                    filename=original_name,
                    file_obj=file_obj,
                    document_id=file_id,
                    ocr_enabled=settings.ocr_enabled,
                    ocr_languages=settings.ocr_languages,
                )
        except (ParserError, StorageError) as error:
            logger.exception("Extraction job %s failed.", parsed_job_id)
            job = db.get(ExtractionJob, parsed_job_id)
            if job is not None:
                job.status = "failed"
                job.error_message = str(error)[:2000]
                job.completed_at = utc_now()
                job.file.status = "failed"
                _update_batch_status(db, batch_id)
                _audit_extraction_job(
                    db,
                    job,
                    action="extraction.failed",
                    details={"error": job.error_message},
                )
                db.commit()
            return "failed"

        job = db.get(ExtractionJob, parsed_job_id)
        if job is None:
            logger.error("Extraction job %s was removed during processing.", parsed_job_id)
            return "missing"
        db.execute(
            delete(ExtractedContent).where(ExtractedContent.file_id == file_id)
        )
        db.add_all(
            ExtractedContent(
                file_id=file_id,
                content_type=segment.content_type,
                sequence_number=segment.sequence_number,
                page_number=segment.page_number,
                sheet_name=segment.sheet_name,
                cell_coordinate=segment.cell_coordinate,
                content_text=segment.content_text,
                metadata_json={
                    "document_id": segment.document_id,
                    **segment.metadata_json,
                },
            )
            for segment in extracted
        )
        job.status = "completed"
        job.completed_at = utc_now()
        job.error_message = None
        job.file.status = "review"
        _update_batch_status(db, batch_id)
        _audit_extraction_job(
            db,
            job,
            action="extraction.completed",
            details={"segment_count": len(extracted)},
        )
        db.commit()
        return "completed"
