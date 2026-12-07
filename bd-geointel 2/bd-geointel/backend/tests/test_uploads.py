import io
from collections.abc import Generator
from pathlib import Path
from uuid import UUID, uuid4
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from fastapi.testclient import TestClient
from kombu.exceptions import OperationalError
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy import create_engine

from app.api import dependencies
from app.api.v1 import uploads as uploads_api
from app.core.config import Settings
from app.core.database import Base
from app.core.security import create_access_token
from app.main import app
from app.models.intelligence import (
    AuditLog,
    CandidateClaim,
    District,
    DistrictContentCitation,
    DistrictContentDraft,
    DocumentProcessingJob,
    Division,
    ExtractedContent,
    ExtractionJob,
    Role,
    Source,
    SourceEvidence,
    UploadBatch,
    UploadedFile,
    UserRole,
)
from app.models.user import User
from app.services.storage import LocalFileStorage, StorageError
from app.services.ilovepdf import ILovePDFResult
from app import tasks
from upload_test_support import (
    CONTENT_TYPES,
    make_blank_pdf,
    make_docx,
    make_pdf,
    make_upload_file,
    make_unsafe_docx,
    make_xlsx,
)


@pytest.fixture
def upload_environment(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[dict, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    storage = LocalFileStorage(tmp_path / "upload-storage")
    settings = Settings(
        max_upload_file_bytes=1024 * 1024,
        storage_root=tmp_path / "upload-storage",
        docling_enabled=False,
    )
    enqueued: list[str] = []

    def override_get_db():
        db = test_session()
        try:
            yield db
        finally:
            db.close()

    def enqueue(job_id: str) -> None:
        enqueued.append(job_id)

    monkeypatch.setattr(uploads_api, "get_settings", lambda: settings)
    monkeypatch.setattr(uploads_api, "get_storage", lambda _settings=None: storage)
    monkeypatch.setattr(uploads_api.process_extraction_job, "delay", enqueue)
    monkeypatch.setattr(tasks, "SessionLocal", test_session)
    monkeypatch.setattr(tasks, "get_storage", lambda _settings=None: storage)
    monkeypatch.setattr(tasks, "get_settings", lambda: settings)
    app.dependency_overrides[dependencies.get_db] = override_get_db

    def create_account(role_name: str) -> tuple[User, str]:
        with test_session() as db:
            role = db.scalar(select(Role).where(Role.name == role_name))
            if role is None:
                role = Role(name=role_name, description=f"Test {role_name}")
                db.add(role)
                db.flush()
            user = User(
                email=f"{uuid4()}@example.test",
                display_name=f"Test {role_name}",
                password_hash="unused",
            )
            db.add(user)
            db.flush()
            db.add(UserRole(
                user_id=user.id,
                role_id=role.id,
                assigned_by_id=None,
            ))
            db.commit()
            db.refresh(user)
            return user, create_access_token(user.id)

    with TestClient(app) as client:
        yield {
            "client": client,
            "session": test_session,
            "storage": storage,
            "settings": settings,
            "enqueued": enqueued,
            "create_account": create_account,
        }

    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _upload(
    client: TestClient,
    token: str,
    *files: tuple[str, bytes, str],
):
    multipart = [
        ("files", (name, content, media_type))
        for name, content, media_type in files
    ]
    return client.post(
        "/api/v1/uploads/batches",
        headers=_headers(token),
        files=multipart or None,
    )


def _count(session_factory: sessionmaker, model) -> int:
    with session_factory() as db:
        return db.scalar(select(func.count()).select_from(model))


def _upload_and_process(
    upload_environment: dict,
    token: str,
    file: tuple[str, bytes, str],
) -> tuple[dict, str]:
    response = _upload(upload_environment["client"], token, file)
    assert response.status_code == 201
    job_id = response.json()["files"][0]["jobs"][0]["id"]
    assert tasks.process_extraction_job.run(job_id) in {"completed", "failed"}
    return response.json(), job_id


def test_01_super_admin_can_upload(upload_environment):
    _user, token = upload_environment["create_account"]("Super Admin")

    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )

    assert response.status_code == 201
    assert response.json()["files"][0]["jobs"][0]["status"] == "queued"


def test_02_data_manager_can_upload(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )

    assert response.status_code == 201
    assert response.json()["files"][0]["original_name"] == "report-alpha.csv"


@pytest.mark.parametrize("role_name", ["Reviewer", "Viewer"])
def test_03_reviewer_and_viewer_cannot_upload(upload_environment, role_name):
    _user, token = upload_environment["create_account"](role_name)

    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )

    assert response.status_code == 403
    assert _count(upload_environment["session"], UploadBatch) == 0


def test_04_single_file_batch_creates_one_job(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )

    assert response.status_code == 201
    assert len(response.json()["files"]) == 1
    assert len(response.json()["files"][0]["jobs"]) == 1


def test_05_batch_accepts_ten_files(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    files = [
        make_upload_file(".csv", unique=f"file-{index}")
        for index in range(10)
    ]

    response = _upload(upload_environment["client"], token, *files)

    assert response.status_code == 201
    assert len(response.json()["files"]) == 10
    assert len(upload_environment["enqueued"]) == 10


def test_06_empty_batch_is_rejected(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(upload_environment["client"], token)

    assert response.status_code == 422
    assert _count(upload_environment["session"], UploadBatch) == 0


def test_07_batch_with_eleven_files_is_rejected(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    files = [
        make_upload_file(".csv", unique=f"file-{index}")
        for index in range(11)
    ]

    response = _upload(upload_environment["client"], token, *files)

    assert response.status_code == 422
    assert _count(upload_environment["session"], UploadBatch) == 0


@pytest.mark.parametrize("extension", [".pdf", ".docx", ".xlsx", ".csv"])
def test_08_supported_file_types_are_accepted(upload_environment, extension):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(extension),
    )

    assert response.status_code == 201
    assert response.json()["files"][0]["media_type"] == CONTENT_TYPES[extension]


@pytest.mark.parametrize(
    "file",
    [
        ("image.png", b"\x89PNG\r\n\x1a\n", "image/png"),
        ("report.pdf", make_pdf(), "text/plain"),
    ],
)
def test_09_unsupported_extension_or_mismatched_mime_is_rejected(
    upload_environment,
    file,
):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(upload_environment["client"], token, file)

    assert response.status_code == 415
    assert _count(upload_environment["session"], UploadBatch) == 0


def test_10_zero_byte_file_is_rejected(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(
        upload_environment["client"],
        token,
        ("empty.csv", b"", "text/csv"),
    )

    assert response.status_code == 422


def test_11_file_at_configured_size_limit_is_accepted(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    limit = upload_environment["settings"].max_upload_file_bytes
    content = b"value\nx" + b" " * (limit - len(b"value\nx"))

    response = _upload(
        upload_environment["client"],
        token,
        ("at-limit.csv", content, "text/csv"),
    )

    assert len(content) == limit
    assert response.status_code == 201


def test_12_file_over_configured_size_limit_is_rejected(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    limit = upload_environment["settings"].max_upload_file_bytes
    content = b"value\nx" + b" " * (limit + 1 - len(b"value\nx"))

    response = _upload(
        upload_environment["client"],
        token,
        ("over-limit.csv", content, "text/csv"),
    )

    assert len(content) == limit + 1
    assert response.status_code == 413


def test_13_duplicate_content_in_one_batch_is_rejected(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    content = b"district,value\nDhaka,42\n"

    response = _upload(
        upload_environment["client"],
        token,
        ("first.csv", content, "text/csv"),
        ("second.csv", content, "text/csv"),
    )

    assert response.status_code == 409
    assert _count(upload_environment["session"], UploadBatch) == 0


def test_14_duplicate_content_from_a_previous_batch_is_rejected(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    file = ("same.csv", b"district,value\nDhaka,42\n", "text/csv")
    first = _upload(upload_environment["client"], token, file)

    second = _upload(
        upload_environment["client"],
        token,
        ("renamed.csv", file[1], file[2]),
    )

    assert first.status_code == 201
    assert second.status_code == 409
    assert _count(upload_environment["session"], UploadBatch) == 1


def test_15_client_filename_path_is_sanitized(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    file = (r"C:\temp\..\secret.csv", b"district,value\nDhaka,42\n", "text/csv")

    response = _upload(upload_environment["client"], token, file)

    assert response.status_code == 201
    assert response.json()["files"][0]["original_name"] == "secret.csv"


@pytest.mark.parametrize(
    ("filename", "content", "media_type"),
    [
        ("corrupt.pdf", b"not a PDF", "application/pdf"),
        ("unsafe.docx", make_unsafe_docx(), CONTENT_TYPES[".docx"]),
    ],
)
def test_16_malformed_or_unsafe_files_are_rejected(
    upload_environment,
    filename,
    content,
    media_type,
):
    _user, token = upload_environment["create_account"]("Data Manager")

    response = _upload(
        upload_environment["client"],
        token,
        (filename, content, media_type),
    )

    assert response.status_code == 422
    assert _count(upload_environment["session"], UploadBatch) == 0


def test_17_storage_failure_rolls_back_batch_and_removes_objects(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    storage = upload_environment["storage"]

    class FailingStorage:
        put_count = 0

        def put_file(self, key, file_obj, content_type):
            self.put_count += 1
            if self.put_count == 2:
                raise StorageError("simulated storage outage")
            storage.put_file(key, file_obj, content_type)

        def open_file(self, key):
            return storage.open_file(key)

        def delete_file(self, key):
            storage.delete_file(key)

    monkeypatch.setattr(uploads_api, "get_storage", lambda _settings=None: FailingStorage())
    files = [
        make_upload_file(".csv", unique="first"),
        make_upload_file(".csv", unique="second"),
    ]

    response = _upload(upload_environment["client"], token, *files)

    assert response.status_code == 503
    assert _count(upload_environment["session"], UploadBatch) == 0
    assert list((storage.root / "uploads").glob("*")) == []


def test_18_queue_dispatch_failure_marks_job_failed_and_audits(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")

    def fail_dispatch(_job_id):
        raise OperationalError("broker unavailable")

    monkeypatch.setattr(uploads_api.process_extraction_job, "delay", fail_dispatch)
    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )

    assert response.status_code == 201
    assert response.json()["status"] == "failed"
    assert response.json()["files"][0]["jobs"][0]["status"] == "failed"
    with upload_environment["session"]() as db:
        audit = db.scalar(
            select(AuditLog).where(AuditLog.action == "extraction.dispatch_failed")
        )
        assert audit is not None


def test_19_text_pdf_extracts_text_with_page_number(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    batch, job_id = _upload_and_process(
        upload_environment,
        token,
        ("report.pdf", make_pdf("District report"), "application/pdf"),
    )

    with upload_environment["session"]() as db:
        file_id = UUID(batch["files"][0]["id"])
        segment = db.scalar(
            select(ExtractedContent).where(ExtractedContent.file_id == file_id)
        )
        assert segment.content_text == "District report"
        assert segment.page_number == 1


def test_20_pdf_page_limit_fails_extraction(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    content = make_blank_pdf(1001)

    batch, job_id = _upload_and_process(
        upload_environment,
        token,
        ("many-pages.pdf", content, "application/pdf"),
    )

    assert tasks.process_extraction_job.run(job_id) == "failed"
    with upload_environment["session"]() as db:
        job = db.get(ExtractionJob, UUID(job_id))
        assert "1000-page" in job.error_message
        assert batch["status"] == "uploaded"


def test_21_scanned_pdf_fails_when_ocr_is_disabled(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    _batch, job_id = _upload_and_process(
        upload_environment,
        token,
        ("scan.pdf", make_blank_pdf(), "application/pdf"),
    )

    with upload_environment["session"]() as db:
        job = db.get(ExtractionJob, UUID(job_id))
        assert job.status == "failed"
        assert "OCR is disabled" in job.error_message


def test_22_scanned_pdf_uses_ocr_when_enabled(upload_environment, monkeypatch):
    _user, token = upload_environment["create_account"]("Data Manager")
    ocr_settings = upload_environment["settings"].model_copy(
        update={"ocr_enabled": True}
    )
    monkeypatch.setattr(tasks, "get_settings", lambda: ocr_settings)
    monkeypatch.setattr(
        "app.services.parsers.pdf_parser._ocr_page",
        lambda *_args: "Dhaka District",
    )

    batch, job_id = _upload_and_process(
        upload_environment,
        token,
        ("scan.pdf", make_blank_pdf(), "application/pdf"),
    )

    with upload_environment["session"]() as db:
        segment = db.scalar(
            select(ExtractedContent).where(
                ExtractedContent.file_id == UUID(batch["files"][0]["id"])
            )
        )
        assert segment.content_text == "Dhaka District"
        assert segment.metadata_json["ocr"] is True


def test_23_docx_extracts_heading_paragraph_and_table(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    batch, _job_id = _upload_and_process(
        upload_environment,
        token,
        ("report.docx", make_docx(), CONTENT_TYPES[".docx"]),
    )

    with upload_environment["session"]() as db:
        segments = db.scalars(
            select(ExtractedContent)
            .where(ExtractedContent.file_id == UUID(batch["files"][0]["id"]))
            .order_by(ExtractedContent.sequence_number)
        ).all()
        assert segments[0].content_type == "heading"
        assert any(item.content_text == "Population data" for item in segments)
        assert any(item.content_text == "Dhaka | 42" for item in segments)


def test_24_xlsx_extracts_sheets_rows_and_cells(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")

    batch, _job_id = _upload_and_process(
        upload_environment,
        token,
        ("districts.xlsx", make_xlsx(), CONTENT_TYPES[".xlsx"]),
    )

    with upload_environment["session"]() as db:
        segments = db.scalars(
            select(ExtractedContent).where(
                ExtractedContent.file_id == UUID(batch["files"][0]["id"])
            )
        ).all()
        assert any(item.sheet_name == "Summary" for item in segments)
        assert any(item.cell_coordinate == "A2" and item.content_text == "Dhaka" for item in segments)


@pytest.mark.parametrize(
    ("encoding", "expected_value"),
    [("utf-8", "Dhaka"), ("utf-16", "Dhaka")],
)
def test_25_csv_supported_encodings_extract_rows_and_cells(
    upload_environment,
    encoding,
    expected_value,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    content = "district,value\nDhaka,42\n".encode(encoding)

    batch, _job_id = _upload_and_process(
        upload_environment,
        token,
        (f"districts-{encoding}.csv", content, "text/csv"),
    )

    with upload_environment["session"]() as db:
        segments = db.scalars(
            select(ExtractedContent).where(
                ExtractedContent.file_id == UUID(batch["files"][0]["id"])
            )
        ).all()
        assert any(item.content_text == "Dhaka | 42" for item in segments)
        assert any(item.content_text == expected_value and item.cell_coordinate == "A2" for item in segments)


def test_26_malformed_csv_fails_without_extracted_content(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    malformed = b'"unclosed field'

    response = _upload(
        upload_environment["client"],
        token,
        ("malformed.csv", malformed, "text/csv"),
    )
    assert response.status_code == 201
    job_id = response.json()["files"][0]["jobs"][0]["id"]

    assert tasks.process_extraction_job.run(job_id) == "failed"
    response = upload_environment["client"].get(
        f"/api/v1/uploads/files/{response.json()['files'][0]['id']}/content",
        headers=_headers(token),
    )

    assert response.status_code == 200
    assert response.json() == []


def test_27_pending_jobs_are_visible_in_batch_status(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    batch_id = response.json()["id"]

    refreshed = upload_environment["client"].get(
        f"/api/v1/uploads/batches/{batch_id}",
        headers=_headers(token),
    )

    assert refreshed.status_code == 200
    assert refreshed.json()["files"][0]["jobs"][0]["status"] == "queued"


def test_28_successful_jobs_set_batch_to_review(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv", unique="first"),
        make_upload_file(".csv", unique="second"),
    )

    for file in response.json()["files"]:
        assert tasks.process_extraction_job.run(file["jobs"][0]["id"]) == "completed"

    refreshed = upload_environment["client"].get(
        f"/api/v1/uploads/batches/{response.json()['id']}",
        headers=_headers(token),
    )

    assert refreshed.json()["status"] == "review"
    assert all(file["status"] == "review" for file in refreshed.json()["files"])


def test_29_mixed_success_batch_fails_after_all_jobs_finish(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv", unique="valid"),
        ("malformed.csv", b'"unclosed field', "text/csv"),
    )
    batch_id = response.json()["id"]
    valid_job_id = response.json()["files"][0]["jobs"][0]["id"]
    invalid_job_id = response.json()["files"][1]["jobs"][0]["id"]

    assert tasks.process_extraction_job.run(valid_job_id) == "completed"
    intermediate = upload_environment["client"].get(
        f"/api/v1/uploads/batches/{batch_id}",
        headers=_headers(token),
    )
    assert intermediate.json()["status"] == "processing"
    assert tasks.process_extraction_job.run(invalid_job_id) == "failed"

    final = upload_environment["client"].get(
        f"/api/v1/uploads/batches/{batch_id}",
        headers=_headers(token),
    )
    assert final.json()["status"] == "failed"


def test_30_retry_limit_and_authorized_result_access(upload_environment):
    uploader, token = upload_environment["create_account"]("Data Manager")
    reviewer, reviewer_token = upload_environment["create_account"]("Reviewer")
    other_user, other_token = upload_environment["create_account"]("Viewer")
    response = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    batch_id = UUID(response.json()["id"])
    file_id = UUID(response.json()["files"][0]["id"])
    job_id = UUID(response.json()["files"][0]["jobs"][0]["id"])

    with upload_environment["session"]() as db:
        job = db.get(ExtractionJob, job_id)
        job.status = "failed"
        job.attempts = 1
        job.file.status = "failed"
        job.file.batch.status = "failed"
        db.commit()

    retry = upload_environment["client"].post(
        f"/api/v1/uploads/batches/{batch_id}/retry",
        headers=_headers(reviewer_token),
    )
    assert retry.status_code == 200
    assert retry.json()["files"][0]["jobs"][0]["status"] == "queued"

    with upload_environment["session"]() as db:
        job = db.get(ExtractionJob, job_id)
        job.status = "failed"
        job.attempts = 3
        job.file.status = "failed"
        job.file.batch.status = "failed"
        db.add(ExtractedContent(
            file_id=file_id,
            content_type="text",
            sequence_number=1,
            page_number=None,
            sheet_name=None,
            cell_coordinate=None,
            content_text="District report",
            metadata_json={},
        ))
        db.commit()

    exhausted_retry = upload_environment["client"].post(
        f"/api/v1/uploads/batches/{batch_id}/retry",
        headers=_headers(reviewer_token),
    )
    own_content = upload_environment["client"].get(
        f"/api/v1/uploads/files/{file_id}/content",
        headers=_headers(token),
    )
    own_download = upload_environment["client"].get(
        f"/api/v1/uploads/files/{file_id}/download",
        headers=_headers(token),
    )
    other_content = upload_environment["client"].get(
        f"/api/v1/uploads/files/{file_id}/content",
        headers=_headers(other_token),
    )
    other_download = upload_environment["client"].get(
        f"/api/v1/uploads/files/{file_id}/download",
        headers=_headers(other_token),
    )

    assert exhausted_retry.status_code == 409
    assert own_content.status_code == 200
    assert own_content.json()[0]["content_text"] == "District report"
    assert own_download.status_code == 200
    assert own_download.content == b"district,value\nDhaka,alpha\n"
    assert own_download.headers["cache-control"] == "private, no-store"
    assert own_download.headers["x-content-type-options"] == "nosniff"
    assert other_content.status_code == 404
    assert other_download.status_code == 404
    assert reviewer.id != uploader.id != other_user.id


def test_31_manager_can_cancel_queued_extraction(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = uploaded.json()["files"][0]["id"]
    job_id = uploaded.json()["files"][0]["jobs"][0]["id"]

    cancelled = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/cancel",
        headers=_headers(token),
    )

    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert cancelled.json()["files"][0]["status"] == "cancelled"
    assert cancelled.json()["files"][0]["jobs"][0]["status"] == "cancelled"
    assert tasks.process_extraction_job.run(job_id) == "cancelled"
    with upload_environment["session"]() as db:
        assert db.scalar(select(ExtractedContent)) is None
        assert db.scalar(
            select(AuditLog).where(AuditLog.action == "extraction.cancelled")
        ) is not None


def test_32_cancellation_during_extraction_discards_results(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = uploaded.json()["files"][0]["id"]
    job_id = uploaded.json()["files"][0]["jobs"][0]["id"]
    from app.services.parsers import parse_document

    def cancel_during_parse(**kwargs):
        response = upload_environment["client"].post(
            f"/api/v1/uploads/files/{file_id}/cancel",
            headers=_headers(token),
        )
        assert response.status_code == 200
        return parse_document(**kwargs)

    monkeypatch.setattr(tasks, "parse_document", cancel_during_parse)

    assert tasks.process_extraction_job.run(job_id) == "cancelled"
    with upload_environment["session"]() as db:
        job = db.get(ExtractionJob, UUID(job_id))
        uploaded_file = db.get(UploadedFile, UUID(file_id))
        assert job.status == "cancelled"
        assert uploaded_file.status == "cancelled"
        assert db.scalar(
            select(ExtractedContent).where(ExtractedContent.file_id == UUID(file_id))
        ) is None


def test_33_viewer_cannot_cancel_or_delete_an_uploaded_file(upload_environment):
    _manager, manager_token = upload_environment["create_account"]("Data Manager")
    _viewer, viewer_token = upload_environment["create_account"]("Viewer")
    uploaded = _upload(
        upload_environment["client"],
        manager_token,
        make_upload_file(".csv"),
    )
    file_id = uploaded.json()["files"][0]["id"]

    cancel = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/cancel",
        headers=_headers(viewer_token),
    )
    delete_response = upload_environment["client"].delete(
        f"/api/v1/uploads/files/{file_id}",
        headers=_headers(viewer_token),
    )

    assert cancel.status_code == 403
    assert delete_response.status_code == 403
    with upload_environment["session"]() as db:
        assert db.get(UploadedFile, UUID(file_id)) is not None


def test_34_manager_can_delete_file_and_its_extracted_content(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded, _job_id = _upload_and_process(
        upload_environment,
        token,
        make_upload_file(".csv"),
    )
    file_id = UUID(uploaded["files"][0]["id"])
    with upload_environment["session"]() as db:
        file_obj = db.get(UploadedFile, file_id)
        storage_key = file_obj.storage_key

    deleted = upload_environment["client"].delete(
        f"/api/v1/uploads/files/{file_id}",
        headers=_headers(token),
    )

    assert deleted.status_code == 204
    assert upload_environment["client"].get(
        f"/api/v1/uploads/files/{file_id}/content",
        headers=_headers(token),
    ).status_code == 404
    with pytest.raises(StorageError):
        upload_environment["storage"].open_file(storage_key)
    with upload_environment["session"]() as db:
        assert db.get(UploadedFile, file_id) is None
        assert db.scalar(select(ExtractedContent)) is None
        assert db.scalar(select(ExtractionJob)) is None
        assert db.scalar(
            select(AuditLog).where(AuditLog.action == "upload.file_deleted")
        ) is not None


def test_35_delete_removes_unpublished_evidence_and_claims(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = UUID(uploaded.json()["files"][0]["id"])
    with upload_environment["session"]() as db:
        source = Source(title="Uploaded report")
        db.add(source)
        db.flush()
        file_obj = db.get(UploadedFile, file_id)
        file_obj.source_id = source.id
        db.add(SourceEvidence(
            source_id=source.id,
            file_id=file_id,
            sequence_number=1,
            quotation="A report excerpt",
        ))
        db.add(CandidateClaim(file_id=file_id, value={"value": 42}))
        db.commit()

    response = upload_environment["client"].delete(
        f"/api/v1/uploads/files/{file_id}",
        headers=_headers(token),
    )

    assert response.status_code == 204
    with upload_environment["session"]() as db:
        assert db.get(UploadedFile, file_id) is None
        assert db.scalar(select(SourceEvidence)) is None
        assert db.scalar(select(CandidateClaim)) is None


def test_36_published_claim_prevents_file_deletion(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = UUID(uploaded.json()["files"][0]["id"])
    with upload_environment["session"]() as db:
        db.add(CandidateClaim(
            file_id=file_id,
            value={"value": 42},
            status="published",
        ))
        db.commit()

    response = upload_environment["client"].delete(
        f"/api/v1/uploads/files/{file_id}",
        headers=_headers(token),
    )

    assert response.status_code == 409
    assert "published" in response.json()["detail"]
    with upload_environment["session"]() as db:
        assert db.get(UploadedFile, file_id) is not None


def test_37_district_citation_prevents_source_file_deletion(upload_environment):
    user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = UUID(uploaded.json()["files"][0]["id"])
    with upload_environment["session"]() as db:
        division = Division(code="KH", name="Khulna")
        db.add(division)
        db.flush()
        district = District(
            code="4041",
            division_id=division.id,
            name="Jashore",
            center_latitude=23.17,
            center_longitude=89.21,
        )
        source = Source(title="Uploaded report")
        db.add_all([district, source])
        db.flush()
        file_obj = db.get(UploadedFile, file_id)
        file_obj.source_id = source.id
        evidence = SourceEvidence(
            source_id=source.id,
            file_id=file_id,
            sequence_number=1,
            quotation="A cited report excerpt",
        )
        db.add(evidence)
        db.flush()
        draft = DistrictContentDraft(
            district_id=district.id,
            content_type="overview",
            language="en",
            title="Jashore overview",
            body="A sourced description.",
            ai_model="test-model",
            created_by_id=user.id,
        )
        db.add(draft)
        db.flush()
        db.add(DistrictContentCitation(
            content_id=draft.id,
            evidence_id=evidence.id,
        ))
        db.commit()

    response = upload_environment["client"].delete(
        f"/api/v1/uploads/files/{file_id}",
        headers=_headers(token),
    )

    assert response.status_code == 409
    assert "district citations" in response.json()["detail"]
    with upload_environment["session"]() as db:
        assert db.get(UploadedFile, file_id) is not None
        assert db.scalar(select(SourceEvidence)) is not None


def test_38_manager_can_queue_one_file_iLovePDF_ocr_with_credit_estimate(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".pdf"),
    )
    file_id = uploaded.json()["files"][0]["id"]
    settings = Settings(
        max_upload_file_bytes=1024 * 1024,
        storage_root=upload_environment["storage"].root,
        docling_enabled=False,
        ilovepdf_secret_key="test-secret",
        ilovepdf_ocr_enabled=True,
    )
    monkeypatch.setattr(uploads_api, "get_settings", lambda: settings)
    queued: list[str] = []
    monkeypatch.setattr(
        tasks.process_ilovepdf_job,
        "delay",
        lambda job_id: queued.append(job_id),
    )

    response = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/ilovepdf-ocr",
        headers=_headers(token),
    )

    assert response.status_code == 202
    assert response.json()["operation"] == "ocr"
    assert response.json()["page_count"] == 1
    assert response.json()["estimated_credits"] == 5
    assert queued == [response.json()["id"]]
    with upload_environment["session"]() as db:
        assert db.scalar(select(DocumentProcessingJob)).status == "queued"


def test_39_ilovepdf_monthly_credit_limit_blocks_before_queueing(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".pdf"),
    )
    file_id = uploaded.json()["files"][0]["id"]
    settings = Settings(
        max_upload_file_bytes=1024 * 1024,
        storage_root=upload_environment["storage"].root,
        docling_enabled=False,
        ilovepdf_secret_key="test-secret",
        ilovepdf_ocr_enabled=True,
        ilovepdf_monthly_credit_limit=4,
    )
    monkeypatch.setattr(uploads_api, "get_settings", lambda: settings)
    queued: list[str] = []
    monkeypatch.setattr(
        tasks.process_ilovepdf_job,
        "delay",
        lambda job_id: queued.append(job_id),
    )

    response = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/ilovepdf-ocr",
        headers=_headers(token),
    )

    assert response.status_code == 429
    assert "monthly iLoveAPI credit limit" in response.json()["detail"]
    assert queued == []
    assert _count(upload_environment["session"], DocumentProcessingJob) == 0


def test_40_ilovepdf_summary_is_disabled_by_default(upload_environment):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = uploaded.json()["files"][0]["id"]

    wrong_file = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/ilovepdf-summarize",
        headers=_headers(token),
    )

    assert wrong_file.status_code == 503
    assert "not included in the free plan" in wrong_file.json()["detail"]


def test_41_ilovepdf_rejects_non_pdf_when_provider_is_enabled(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".csv"),
    )
    file_id = uploaded.json()["files"][0]["id"]
    settings = Settings(
        max_upload_file_bytes=1024 * 1024,
        storage_root=upload_environment["storage"].root,
        docling_enabled=False,
        ilovepdf_secret_key="test-secret",
        ilovepdf_ai_enabled=True,
    )
    monkeypatch.setattr(uploads_api, "get_settings", lambda: settings)

    response = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/ilovepdf-summarize",
        headers=_headers(token),
    )

    assert response.status_code == 415
    assert "one PDF file per task" in response.json()["detail"]


def test_42_provider_output_is_private_downloadable_and_removed_with_source(
    upload_environment,
    monkeypatch,
):
    _user, token = upload_environment["create_account"]("Data Manager")
    uploaded = _upload(
        upload_environment["client"],
        token,
        make_upload_file(".pdf"),
    )
    file_id = uploaded.json()["files"][0]["id"]
    settings = Settings(
        max_upload_file_bytes=1024 * 1024,
        storage_root=upload_environment["storage"].root,
        docling_enabled=False,
        ilovepdf_secret_key="test-secret",
        ilovepdf_ocr_enabled=True,
    )
    monkeypatch.setattr(uploads_api, "get_settings", lambda: settings)
    monkeypatch.setattr(tasks, "get_settings", lambda: settings)
    monkeypatch.setattr(
        tasks,
        "process_pdf",
        lambda *_args, **_kwargs: ILovePDFResult(
            page_count=1,
            estimated_credits=5,
            remaining_credits=2495,
            output_bytes=make_pdf("OCR output"),
            output_filename="report_ocr.pdf",
            output_media_type="application/pdf",
            result_text=None,
            result_json={"pages": [{"page_number": 1, "text": "OCR output"}]},
            cleanup_warning=None,
        ),
    )
    monkeypatch.setattr(
        uploads_api.process_ilovepdf_job,
        "delay",
        lambda job_id: None,
    )
    queued = upload_environment["client"].post(
        f"/api/v1/uploads/files/{file_id}/ilovepdf-ocr",
        headers=_headers(token),
    )
    job_id = queued.json()["id"]

    assert tasks.process_ilovepdf_job.run(job_id) == "completed"
    job_response = upload_environment["client"].get(
        f"/api/v1/uploads/files/{file_id}/provider-jobs",
        headers=_headers(token),
    )
    job = job_response.json()[0]
    assert job["status"] == "completed"
    assert job["remaining_credits_at_start"] == 2495
    assert job["result_json"]["pages"][0]["text"] == "OCR output"
    with upload_environment["session"]() as db:
        output_storage_key = db.get(
            DocumentProcessingJob,
            UUID(job_id),
        ).output_storage_key

    downloaded = upload_environment["client"].get(
        f"/api/v1/uploads/provider-jobs/{job_id}/download",
        headers=_headers(token),
    )
    assert downloaded.status_code == 200
    assert downloaded.headers["cache-control"] == "private, no-store"
    assert downloaded.content == make_pdf("OCR output")

    deleted = upload_environment["client"].delete(
        f"/api/v1/uploads/files/{file_id}",
        headers=_headers(token),
    )
    assert deleted.status_code == 204
    with pytest.raises(StorageError):
        upload_environment["storage"].open_file(output_storage_key)
