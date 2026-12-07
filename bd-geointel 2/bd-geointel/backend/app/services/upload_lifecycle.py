from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.intelligence import ExtractionJob, UploadBatch, UploadedFile
from app.models.user import utc_now


def update_upload_batch_status(db: Session, batch_id: UUID) -> None:
    db.flush()
    batch = db.get(UploadBatch, batch_id)
    if batch is None:
        return

    job_statuses = db.scalars(
        select(ExtractionJob.status)
        .join(UploadedFile, UploadedFile.id == ExtractionJob.file_id)
        .where(UploadedFile.batch_id == batch_id)
    ).all()
    if not job_statuses:
        batch.status = "uploaded"
        batch.completed_at = None
    elif any(status in {"queued", "processing"} for status in job_statuses):
        batch.status = "processing"
        batch.completed_at = None
    elif any(status == "failed" for status in job_statuses):
        batch.status = "failed"
        batch.completed_at = utc_now()
    elif all(status == "cancelled" for status in job_statuses):
        batch.status = "cancelled"
        batch.completed_at = utc_now()
    else:
        batch.status = "review"
        batch.completed_at = utc_now()
