import io
from collections.abc import Generator
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.intelligence import (
    AuditLog,
    ExtractedContent,
    ExtractionJob,
    UploadBatch,
    UploadedFile,
)
from app.models.user import User
from app.services.storage import LocalFileStorage
from app import tasks
from app.models.user import utc_now


@pytest.fixture
def extraction_environment(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[sessionmaker, LocalFileStorage], None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    storage = LocalFileStorage(tmp_path / "extraction-storage")
    monkeypatch.setattr(tasks, "SessionLocal", test_session)
    monkeypatch.setattr(tasks, "get_storage", lambda _settings=None: storage)
    yield test_session, storage
    Base.metadata.drop_all(engine)
    engine.dispose()


def _create_job(
    test_session: sessionmaker,
    storage: LocalFileStorage,
    content: bytes,
) -> tuple[UUID, UUID, UUID]:
    session = test_session()
    try:
        user = User(
            email=f"{uuid4()}@example.com",
            display_name="Extraction Test",
            password_hash="unused",
        )
        session.add(user)
        session.flush()
        batch = UploadBatch(uploaded_by_id=user.id)
        session.add(batch)
        session.flush()
        file_id = uuid4()
        storage_key = f"uploads/{uuid4().hex}"
        storage.put_file(storage_key, io.BytesIO(content), "text/csv")
        uploaded_file = UploadedFile(
            id=file_id,
            batch_id=batch.id,
            original_name="districts.csv",
            storage_key=storage_key,
            media_type="text/csv",
            size_bytes=len(content),
            sha256=uuid4().hex + uuid4().hex,
            status="uploaded",
        )
        session.add(uploaded_file)
        session.flush()
        job = ExtractionJob(file_id=uploaded_file.id, status="queued")
        session.add(job)
        session.commit()
        return job.id, uploaded_file.id, batch.id
    finally:
        session.close()


def test_extraction_task_persists_content_and_terminal_status(
    extraction_environment: tuple[sessionmaker, LocalFileStorage],
):
    test_session, storage = extraction_environment
    job_id, file_id, batch_id = _create_job(
        test_session,
        storage,
        "district,value\nDhaka,42\n".encode(),
    )

    assert tasks.process_extraction_job.run(str(job_id)) == "completed"
    assert tasks.process_extraction_job.run(str(job_id)) == "completed"
    with test_session() as session:
        job = session.get(ExtractionJob, job_id)
        uploaded_file = session.get(UploadedFile, file_id)
        batch = session.get(UploadBatch, batch_id)
        content = session.scalars(
            select(ExtractedContent)
            .where(ExtractedContent.file_id == file_id)
            .order_by(ExtractedContent.sequence_number)
        ).all()
        assert job.status == "completed"
        assert job.attempts == 1
        assert uploaded_file.status == "review"
        assert batch.status == "review"
        assert [item.content_text for item in content if item.content_type == "row"] == [
            "district | value",
            "Dhaka | 42",
        ]
        assert content[0].metadata_json["document_id"] == str(file_id)
        audit_actions = set(session.scalars(
            select(AuditLog.action).where(AuditLog.target_id == job_id)
        ).all())
        assert audit_actions == {"extraction.started", "extraction.completed"}


def test_extraction_task_reports_malformed_content_and_enforces_attempt_limit(
    extraction_environment: tuple[sessionmaker, LocalFileStorage],
):
    test_session, storage = extraction_environment
    job_id, file_id, batch_id = _create_job(test_session, storage, b"\xff")

    assert tasks.process_extraction_job.run(str(job_id)) == "failed"
    with test_session() as session:
        job = session.get(ExtractionJob, job_id)
        assert job.status == "failed"
        assert job.attempts == 1
        assert "UTF-8 or UTF-16" in job.error_message
        assert session.get(UploadedFile, file_id).status == "failed"
        assert session.get(UploadBatch, batch_id).status == "failed"
        failed_audits = session.scalars(
            select(AuditLog).where(
                AuditLog.target_id == job_id,
                AuditLog.action == "extraction.failed",
            )
        ).all()
        assert len(failed_audits) == 1
        assert "UTF-8 or UTF-16" in failed_audits[0].details["error"]

        job.status = "queued"
        job.attempts = tasks.MAX_EXTRACTION_ATTEMPTS
        session.commit()

    assert tasks.process_extraction_job.run(str(job_id)) == "failed"
    with test_session() as session:
        job = session.get(ExtractionJob, job_id)
        assert job.attempts == tasks.MAX_EXTRACTION_ATTEMPTS
        assert "stopped after" in job.error_message
        assert len(session.scalars(
            select(AuditLog).where(
                AuditLog.target_id == job_id,
                AuditLog.action == "extraction.failed",
            )
        ).all()) == 2


def test_worker_redelivery_reclaims_a_processing_job(
    extraction_environment: tuple[sessionmaker, LocalFileStorage],
):
    test_session, storage = extraction_environment
    job_id, file_id, _batch_id = _create_job(
        test_session,
        storage,
        "district,value\nDhaka,42\n".encode(),
    )
    with test_session() as session:
        job = session.get(ExtractionJob, job_id)
        job.status = "processing"
        job.attempts = 1
        job.started_at = utc_now()
        session.get(UploadedFile, file_id).status = "processing"
        session.commit()

    tasks.process_extraction_job.push_request(
        delivery_info={"redelivered": True}
    )
    try:
        assert tasks.process_extraction_job.run(str(job_id)) == "completed"
    finally:
        tasks.process_extraction_job.pop_request()

    with test_session() as session:
        job = session.get(ExtractionJob, job_id)
        assert job.status == "completed"
        assert job.attempts == 2
