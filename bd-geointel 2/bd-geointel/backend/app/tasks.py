from datetime import datetime
import io
import logging
from typing import Any
from uuid import UUID, uuid4

from celery.app.task import Task
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
import httpx

from app.core.database import SessionLocal
from app.core.config import get_settings
from app.models.intelligence import (
    AuditLog,
    DocumentProcessingJob,
    ExtractedContent,
    ExtractionJob,
    Source,
)
from app.models.location import LocationGroup
from app.models.user import utc_now
from app.services.parsers import ParserError, parse_document
from app.services.storage import StorageError, get_storage
from app.services.ilovepdf import ILovePDFError, process_pdf
from app.services.upload_lifecycle import update_upload_batch_status as _update_batch_status
from app.services.district_content import SourceIngestionError, _validate_public_url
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


def _audit_document_processing_job(
    db: Session,
    job: DocumentProcessingJob,
    *,
    action: str,
    details: dict[str, Any],
) -> None:
    db.add(AuditLog(
        actor_id=None,
        action=action,
        target_type="document_processing_job",
        target_id=job.id,
        details={
            "file_id": str(job.file_id),
            "operation": job.operation,
            "page_count": job.page_count,
            "estimated_credits": job.estimated_credits,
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


def check_source_url(source: Source) -> tuple[str, int | None]:
    if not source.url:
        return "unknown", None
    try:
        _validate_public_url(source.url)
        with httpx.Client(
            timeout=httpx.Timeout(10, connect=5),
            follow_redirects=False,
            trust_env=False,
        ) as client:
            response = client.get(source.url)
            status_code = response.status_code
            if 200 <= status_code < 400:
                return "healthy", status_code
            if 400 <= status_code < 500:
                return "degraded", status_code
            return "broken", status_code
    except SourceIngestionError:
        return "broken", None
    except httpx.HTTPError:
        return "broken", None


def check_source_freshness(db: Session) -> int:
    sources = db.scalars(
        select(Source).where(
            Source.url.is_not(None),
            Source.verification_status != "rejected",
        )
    ).all()
    checked = 0
    for source in sources:
        health_status, http_status = check_source_url(source)
        source.health_status = health_status
        source.http_status = http_status
        source.last_checked_at = utc_now()
        db.add(AuditLog(
            actor_id=None,
            action="source.health_checked",
            target_type="source",
            target_id=source.id,
            details={
                "health_status": health_status,
                "http_status": http_status,
            },
        ))
        checked += 1
    db.commit()
    return checked


@celery_app.task(name="app.tasks.check_source_freshness")
def check_source_freshness_task() -> int:
    with SessionLocal() as db:
        return check_source_freshness(db)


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
                    docling_enabled=settings.docling_enabled,
                )
        except (ParserError, StorageError) as error:
            logger.exception("Extraction job %s failed.", parsed_job_id)
            job = db.scalar(
                select(ExtractionJob)
                .where(ExtractionJob.id == parsed_job_id)
                .with_for_update()
            )
            if job is not None and job.status == "processing":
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
            return job.status if job is not None else "missing"

        job = db.scalar(
            select(ExtractionJob)
            .where(ExtractionJob.id == parsed_job_id)
            .with_for_update()
        )
        if job is None:
            logger.error("Extraction job %s was removed during processing.", parsed_job_id)
            return "missing"
        if job.status != "processing":
            return job.status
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


@celery_app.task(name="app.tasks.process_ilovepdf_job")
def process_ilovepdf_job(job_id: str) -> str:
    try:
        parsed_job_id = UUID(job_id)
    except ValueError:
        logger.error("Received invalid iLovePDF job id: %s", job_id)
        return "invalid"

    with SessionLocal() as db:
        job = db.scalar(
            select(DocumentProcessingJob)
            .where(DocumentProcessingJob.id == parsed_job_id)
            .with_for_update()
        )
        if job is None:
            logger.warning("iLovePDF job %s no longer exists.", parsed_job_id)
            return "missing"
        if job.status != "queued":
            return job.status

        job.status = "processing"
        job.started_at = utc_now()
        job.error_message = None
        _audit_document_processing_job(
            db,
            job,
            action="document_processing.started",
            details={},
        )
        file_id = job.file_id
        operation = job.operation
        uploaded_file = job.file
        storage_key = uploaded_file.storage_key
        original_name = uploaded_file.original_name
        db.commit()

        output_key: str | None = None
        try:
            settings = get_settings()
            operation_enabled = (
                settings.ilovepdf_ocr_enabled
                if operation == "ocr"
                else settings.ilovepdf_ai_enabled
            )
            if not operation_enabled:
                raise ILovePDFError(
                    f"iLovePDF {operation} was disabled before the queued task started."
                )
            storage = get_storage(settings)
            with storage.open_file(storage_key) as original:
                file_bytes = original.read()
            result = process_pdf(
                settings,
                operation=operation,
                filename=original_name,
                file_bytes=file_bytes,
            )
            output_key = f"uploads/{uuid4().hex}"
            storage.put_file(
                output_key,
                io.BytesIO(result.output_bytes),
                result.output_media_type,
            )
        except (ILovePDFError, StorageError) as error:
            logger.exception("iLovePDF job %s failed.", parsed_job_id)
            job = db.scalar(
                select(DocumentProcessingJob)
                .where(DocumentProcessingJob.id == parsed_job_id)
                .with_for_update()
            )
            if job is not None and job.status == "processing":
                job.status = "failed"
                job.error_message = str(error)[:2000]
                job.completed_at = utc_now()
                _audit_document_processing_job(
                    db,
                    job,
                    action="document_processing.failed",
                    details={"error": job.error_message},
                )
                db.commit()
                return "failed"
            return job.status if job is not None else "missing"

        job = db.scalar(
            select(DocumentProcessingJob)
            .where(DocumentProcessingJob.id == parsed_job_id)
            .with_for_update()
        )
        if job is None or job.status != "processing":
            if output_key:
                try:
                    storage.delete_file(output_key)
                except StorageError:
                    logger.exception("Could not remove an orphaned iLovePDF output.")
            return job.status if job is not None else "missing"

        job.status = "completed"
        job.completed_at = utc_now()
        job.output_storage_key = output_key
        job.output_filename = result.output_filename
        job.output_media_type = result.output_media_type
        job.remaining_credits_at_start = result.remaining_credits
        job.result_text = result.result_text
        job.result_json = result.result_json
        job.cleanup_warning = result.cleanup_warning
        _audit_document_processing_job(
            db,
            job,
            action="document_processing.completed",
            details={
                "remaining_credits_at_start": result.remaining_credits,
                "output_filename": result.output_filename,
                "remote_cleanup_warning": bool(result.cleanup_warning),
            },
        )
        try:
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            if output_key:
                try:
                    storage.delete_file(output_key)
                except StorageError:
                    logger.exception("Could not remove an uncommitted iLovePDF output.")
            raise
        return "completed"
