from collections.abc import Generator
import asyncio
import io
import json
from datetime import timedelta
from pathlib import Path
from uuid import UUID
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from pydantic import ValidationError
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from kombu.exceptions import OperationalError

from app.api.dependencies import get_db
from app.api.v1 import location_groups as location_group_api
from app.api.v1 import uploads as uploads_api
from app.core.database import Base
from app.core.config import Settings
from app.core.security import decode_access_token
from app.models.intelligence import (
    AuditLog,
    AttributeDefinition,
    ExtractionJob,
    ExtractedContent,
    Role,
    UserRole,
    District,
    Division,
    GeographicAlias,
    PublishedObservation,
    Source,
    Unit,
    UploadBatch,
    UploadedFile,
)
from app.main import app
from app.models import LocationGroup, LocationMembership, User  # noqa: F401
from app.models.user import utc_now
from app.schemas.intelligence import GeographicAliasCreate
from app.seed_geography import seed_geography
from app.services.storage import LocalFileStorage, R2FileStorage, StorageError
from app.tasks import purge_expired_groups
from starlette.websockets import WebSocketDisconnect


@pytest.fixture
def client(monkeypatch) -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    monkeypatch.setattr(location_group_api, "SessionLocal", test_session)
    monkeypatch.setattr(
        uploads_api.process_extraction_job,
        "delay",
        lambda *_args, **_kwargs: None,
    )

    def override_get_db():
        db = test_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def register(client: TestClient, email: str, display_name: str) -> str:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "display_name": display_name,
            "password": "secure-test-password",
        },
    )
    assert response.status_code == 201
    token_response = client.post(
        "/api/v1/auth/token",
        data={"username": email, "password": "secure-test-password"},
    )
    assert token_response.status_code == 200
    return token_response.json()["access_token"]


def assign_test_role(
    client: TestClient,
    email: str,
    role_name: str,
) -> None:
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        user = db.scalar(select(User).where(User.email == email))
        role = db.scalar(select(Role).where(Role.name == role_name))
        if role is None:
            role = Role(name=role_name, description=f"Test {role_name}.")
            db.add(role)
            db.flush()
        existing = db.scalar(
            select(UserRole).where(
                UserRole.user_id == user.id,
                UserRole.role_id == role.id,
            )
        )
        if existing is None:
            db.add(
                UserRole(
                    user_id=user.id,
                    role_id=role.id,
                    assigned_by_id=None,
                )
            )
        db.commit()
    finally:
        db_generator.close()


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_district_observation_claim_review_and_publish(client: TestClient):
    manager_token = register(client, "district-manager@example.com", "District Manager")
    reviewer_token = register(client, "district-reviewer@example.com", "District Reviewer")
    assign_test_role(client, "district-manager@example.com", "Data Manager")
    assign_test_role(client, "district-reviewer@example.com", "Reviewer")

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        division = Division(code="D1", name="Test Division")
        db.add(division)
        db.flush()
        district = District(
            code="D1T",
            division_id=division.id,
            name="Test District",
            center_latitude=23.8,
            center_longitude=90.4,
            geometry_status="unverified",
        )
        unit = Unit(code="person", name="People", symbol="people")
        db.add(unit)
        db.flush()
        attribute = AttributeDefinition(
            key="population",
            name="Population",
            value_type="integer",
            default_unit_id=unit.id,
        )
        db.add_all([district, attribute])
        db.commit()
        district_id = district.id
        attribute_id = attribute.id
    finally:
        db_generator.close()

    created = client.post(
        "/api/v1/intelligence/claims",
        headers=auth(manager_token),
        json={
            "district_id": str(district_id),
            "attribute_id": str(attribute_id),
            "value": 125000,
            "period_year": 2024,
            "source_title": "Test Census Gazette",
            "source_url": "https://example.test/census.pdf",
            "evidence": [
                {
                    "quotation": "Test District population was reported as 125,000.",
                    "page_number": 4,
                }
            ],
        },
    )
    assert created.status_code == 201
    claim_id = created.json()["id"]
    source_id = created.json()["source_id"]

    source_verification = client.post(
        f"/api/v1/intelligence/sources/{source_id}/verification",
        headers=auth(reviewer_token),
        json={"action": "verified", "notes": "Publisher and census evidence checked."},
    )
    assert source_verification.status_code == 200

    rejected_publish = client.post(
        f"/api/v1/intelligence/claims/{claim_id}/review",
        headers=auth(manager_token),
        json={"action": "approved", "notes": "Not allowed for Data Manager."},
    )
    assert rejected_publish.status_code == 403

    approved = client.post(
        f"/api/v1/intelligence/claims/{claim_id}/review",
        headers=auth(reviewer_token),
        json={"action": "approved", "notes": "Source and value verified."},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "published"

    observations = client.get("/api/v1/intelligence/observations")
    assert observations.status_code == 200
    matching = [
        item for item in observations.json()
        if item["district_name"] == "Test District"
        and item["attribute_key"] == "population"
    ]
    assert len(matching) == 1
    assert matching[0]["value"] == 125000
    assert matching[0]["source_title"] == "Test Census Gazette"


def test_group_locations_require_membership_and_explicit_opt_in(client: TestClient):
    owner_token = register(client, "owner@example.com", "Owner")
    guest_token = register(client, "guest@example.com", "Guest")
    outsider_token = register(client, "outsider@example.com", "Outsider")

    created = client.post(
        "/api/v1/location-groups",
        headers=auth(owner_token),
        json={"name": "Dhaka trip"},
    )
    assert created.status_code == 201
    group = created.json()
    group_id = group["id"]
    invite_code = group["invitation_code"]
    assert group["revision"] == 1
    assert len(invite_code) >= 40
    assert group["members"][0]["sharing"] is False

    assert client.get(
        f"/api/v1/location-groups/{group_id}",
        headers=auth(outsider_token),
    ).status_code == 404
    assert client.put(
        f"/api/v1/location-groups/{group_id}/location",
        headers=auth(owner_token),
        json={"latitude": 23.7, "longitude": 90.4},
    ).status_code == 409

    joined = client.post(
        "/api/v1/location-groups/join",
        headers=auth(guest_token),
        json={"invitation_code": invite_code},
    )
    assert joined.status_code == 200
    assert joined.json()["revision"] == group["revision"] + 1

    sharing_enabled = client.put(
        f"/api/v1/location-groups/{group_id}/sharing",
        headers=auth(owner_token),
        json={"enabled": True},
    )
    assert sharing_enabled.status_code == 200
    assert sharing_enabled.json()["revision"] == joined.json()["revision"] + 1
    published = client.put(
        f"/api/v1/location-groups/{group_id}/location",
        headers=auth(owner_token),
        json={"latitude": 23.7, "longitude": 90.4, "accuracy": 8},
    )
    assert published.status_code == 200
    assert published.json()["revision"] == sharing_enabled.json()["revision"] + 1

    guest_view = client.get(
        f"/api/v1/location-groups/{group_id}",
        headers=auth(guest_token),
    )
    assert guest_view.status_code == 200
    owner_member = next(
        member for member in guest_view.json()["members"]
        if member["display_name"] == "Owner"
    )
    assert owner_member["location_status"] == "live"
    assert owner_member["latitude"] == 23.7
    assert owner_member["longitude"] == 90.4

    stopped = client.put(
        f"/api/v1/location-groups/{group_id}/sharing",
        headers=auth(owner_token),
        json={"enabled": False},
    )
    assert stopped.json()["revision"] == published.json()["revision"] + 1
    owner_member = next(
        member for member in stopped.json()["members"]
        if member["display_name"] == "Owner"
    )
    assert owner_member["sharing"] is False
    assert owner_member["latitude"] is None


def test_revoked_invitation_cannot_be_reused(client: TestClient):
    owner_token = register(client, "owner2@example.com", "Owner")
    guest_token = register(client, "guest2@example.com", "Guest")
    created = client.post(
        "/api/v1/location-groups",
        headers=auth(owner_token),
        json={"name": "Temporary"},
    )
    group_id = created.json()["id"]

    revoked = client.delete(
        f"/api/v1/location-groups/{group_id}/invitation",
        headers=auth(owner_token),
    )
    assert revoked.status_code == 200
    assert revoked.json()["invitation_revoked"] is True

    old_invite = client.post(
        "/api/v1/location-groups/join",
        headers=auth(guest_token),
        json={"invitation_code": created.json()["invitation_code"]},
    )
    assert old_invite.status_code == 410

    refreshed_invite = client.post(
        f"/api/v1/location-groups/{group_id}/invitation",
        headers=auth(owner_token),
    )
    assert refreshed_invite.status_code == 200
    assert refreshed_invite.json()["invitation_code"] != created.json()["invitation_code"]
    joined = client.post(
        "/api/v1/location-groups/join",
        headers=auth(guest_token),
        json={"invitation_code": refreshed_invite.json()["invitation_code"]},
    )
    assert joined.status_code == 200


def test_group_membership_limit_is_enforced_by_api(client: TestClient):
    owner_token = register(client, "limit-owner@example.com", "Owner")
    group = client.post(
        "/api/v1/location-groups",
        headers=auth(owner_token),
        json={"name": "Five people"},
    ).json()

    for index in range(1, 5):
        token = register(client, f"guest{index}@example.com", f"Guest {index}")
        joined = client.post(
            "/api/v1/location-groups/join",
            headers=auth(token),
            json={"invitation_code": group["invitation_code"]},
        )
        assert joined.status_code == 200
        assert len(joined.json()["members"]) == index + 1

    sixth_token = register(client, "guest6@example.com", "Guest 6")
    rejected = client.post(
        "/api/v1/location-groups/join",
        headers=auth(sixth_token),
        json={"invitation_code": group["invitation_code"]},
    )
    assert rejected.status_code == 409


def test_expired_groups_and_location_rows_are_deleted(client: TestClient):
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        user = User(
            email="expired-owner@example.com",
            display_name="Owner",
            password_hash="unused",
        )
        db.add(user)
        db.flush()
        group = LocationGroup(
            name="Expired",
            creator_id=user.id,
            expires_at=utc_now() - timedelta(seconds=1),
            invitation_digest="expired-invitation-digest",
            invitation_expires_at=utc_now() - timedelta(seconds=1),
            invitation_revoked=False,
            memberships=[
                LocationMembership(
                    user=user,
                    sharing=True,
                    latitude=23.7,
                    longitude=90.4,
                    location_updated_at=utc_now(),
                )
            ],
        )
        db.add(group)
        db.commit()

        assert purge_expired_groups(db) == 1
        assert db.query(LocationGroup).count() == 0
        assert db.query(LocationMembership).count() == 0
    finally:
        db_generator.close()


def test_websocket_authenticates_members_and_sends_a_revisioned_snapshot(
    client: TestClient,
    monkeypatch,
):
    authorized_user_id = None

    class FakePubSub:
        def __init__(self):
            self.sent_end_event = False

        async def subscribe(self, _channel):
            return None

        async def get_message(self, **_kwargs):
            await asyncio.sleep(0.01)
            if not self.sent_end_event:
                self.sent_end_event = True
                return {
                    "type": "message",
                    "data": json.dumps({
                        "type": "ended",
                        "revision": 99,
                        "member_ids": [str(authorized_user_id)],
                    }),
                }
            return None

        async def unsubscribe(self, _channel):
            return None

        async def aclose(self):
            return None

    class FakeRedisConnection:
        def pubsub(self):
            return FakePubSub()

        async def aclose(self):
            return None

    class FakeAsyncRedis:
        @staticmethod
        def from_url(*_args, **_kwargs):
            return FakeRedisConnection()

    monkeypatch.setattr(location_group_api, "AsyncRedis", FakeAsyncRedis)
    owner_token = register(client, "websocket-owner@example.com", "Owner")
    authorized_user_id = decode_access_token(owner_token)
    outsider_token = register(client, "websocket-outsider@example.com", "Outsider")
    created = client.post(
        "/api/v1/location-groups",
        headers=auth(owner_token),
        json={"name": "WebSocket group"},
    ).json()

    with client.websocket_connect(
        f"/api/v1/location-groups/{created['id']}/ws"
    ) as websocket:
        websocket.send_json({"type": "authenticate", "token": owner_token})
        snapshot = websocket.receive_json()
        assert snapshot["type"] == "snapshot"
        assert snapshot["revision"] == created["revision"]
        assert snapshot["group"]["members"][0]["display_name"] == "Owner"
        ended = websocket.receive_json()
        assert ended["type"] == "ended"
        assert str(authorized_user_id) in ended["member_ids"]

    with client.websocket_connect(
        f"/api/v1/location-groups/{created['id']}/ws"
    ) as websocket:
        websocket.send_json({"type": "authenticate", "token": outsider_token})
        with pytest.raises(WebSocketDisconnect) as disconnect:
            websocket.receive_json()
        assert disconnect.value.code == 4404

    with client.websocket_connect(
        f"/api/v1/location-groups/{created['id']}/ws"
    ) as websocket:
        websocket.send_json({"type": "authenticate", "token": "invalid"})
        with pytest.raises(WebSocketDisconnect) as disconnect:
            websocket.receive_json()
        assert disconnect.value.code == 4401


def test_geography_seed_is_idempotent_and_keeps_source_unverified(client: TestClient):
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    seed_path = (
        Path(__file__).resolve().parents[2]
        / "src"
        / "data"
        / "bangladeshDistrictBoundaries.json"
    )
    try:
        counts = seed_geography(db, seed_path)
        assert counts == {"divisions": 8, "districts": 64}
        assert db.query(Division).count() == 8
        assert db.query(District).count() == 64
        assert db.query(GeographicAlias).count() == 72
        assert db.query(Source).one().verification_status == "unverified"
        assert db.query(District).first().geometry_status == "unverified"
        assert db.query(PublishedObservation).count() == 0

        seed_geography(db, seed_path)
        assert db.query(Division).count() == 8
        assert db.query(District).count() == 64
        assert db.query(GeographicAlias).count() == 72
        assert db.query(Source).count() == 1
    finally:
        db_generator.close()


def test_geographic_alias_schema_requires_exactly_one_target():
    with pytest.raises(ValidationError):
        GeographicAliasCreate(name="Dhaka", normalized_name="dhaka")


def test_extracted_content_is_persisted_and_page_constraints_are_enforced(
    client: TestClient,
):
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        user = User(
            email="content-owner@example.com",
            display_name="Content Owner",
            password_hash="unused",
        )
        db.add(user)
        db.flush()
        batch = UploadBatch(uploaded_by_id=user.id)
        db.add(batch)
        db.flush()
        uploaded_file = UploadedFile(
            batch_id=batch.id,
            original_name="report.pdf",
            storage_key="private/random-object",
            media_type="application/pdf",
            size_bytes=128,
            sha256="a" * 64,
        )
        db.add(uploaded_file)
        db.flush()
        content = ExtractedContent(
            file_id=uploaded_file.id,
            content_type="paragraph",
            sequence_number=1,
            page_number=1,
            content_text="District report evidence.",
        )
        db.add(content)
        db.commit()
        assert db.query(ExtractedContent).one().content_text == "District report evidence."

        db.add(
            ExtractedContent(
                file_id=uploaded_file.id,
                content_type="text",
                page_number=0,
                content_text="Invalid page.",
            )
        )
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()
    finally:
        db_generator.close()


@pytest.fixture
def local_upload_storage(tmp_path: Path, monkeypatch):
    storage = LocalFileStorage(tmp_path / "private-storage")
    monkeypatch.setattr(uploads_api, "get_storage", lambda _settings=None: storage)
    return storage


def _pdf_file(name: str = "district report.pdf", contents: bytes | None = None):
    return (
        name,
        contents or b"%PDF-1.7\nminimal test PDF\n%%EOF\n",
        "application/pdf",
    )


def test_upload_batch_stores_private_objects_and_authorizes_download(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
):
    owner_token = register(client, "upload-owner@example.com", "Uploader")
    outsider_token = register(client, "upload-outsider@example.com", "Outsider")
    assign_test_role(client, "upload-owner@example.com", "Data Manager")
    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(owner_token),
        files=[("files", _pdf_file("report.pdf"))],
    )
    assert response.status_code == 201
    batch = response.json()
    assert batch["status"] == "uploaded"
    assert len(batch["files"]) == 1
    uploaded_file = batch["files"][0]
    assert uploaded_file["original_name"] == "report.pdf"
    assert uploaded_file["status"] == "uploaded"
    assert "storage_key" not in uploaded_file
    assert uploaded_file["jobs"][0]["status"] == "queued"
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        upload_audit = db.scalar(
            select(AuditLog).where(
                AuditLog.target_id == UUID(batch["id"]),
                AuditLog.action == "upload.batch_created",
            )
        )
        assert upload_audit is not None
        assert upload_audit.details["file_count"] == 1
    finally:
        db_generator.close()

    downloaded = client.get(
        f"/api/v1/uploads/files/{uploaded_file['id']}/download",
        headers=auth(owner_token),
    )
    assert downloaded.status_code == 200
    assert downloaded.content == _pdf_file("report.pdf")[1]
    assert downloaded.headers["cache-control"] == "private, no-store"
    assert "filename*=UTF-8''report.pdf" in downloaded.headers["content-disposition"]
    assert "nosniff" in downloaded.headers["x-content-type-options"]
    assert client.get(
        f"/api/v1/uploads/files/{uploaded_file['id']}/download",
        headers=auth(outsider_token),
    ).status_code == 404

    listed = client.get("/api/v1/uploads/batches", headers=auth(owner_token))
    assert [item["id"] for item in listed.json()] == [batch["id"]]
    assert client.get("/api/v1/uploads/batches", headers=auth(outsider_token)).json() == []
    stored_path = next((local_upload_storage.root / "uploads").iterdir())
    assert stored_path.read_bytes() == downloaded.content


def test_upload_validation_rejects_mime_signature_size_and_duplicates(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
    monkeypatch,
):
    token = register(client, "upload-validation@example.com", "Uploader")
    assign_test_role(client, "upload-validation@example.com", "Data Manager")
    invalid_mime = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", ("fake.pdf", b"%PDF-1.7\n%%EOF", "text/plain"))],
    )
    assert invalid_mime.status_code == 415

    invalid_signature = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file("fake.pdf", b"not a pdf"))],
    )
    assert invalid_signature.status_code == 422

    settings = uploads_api.get_settings()
    monkeypatch.setattr(
        uploads_api,
        "get_settings",
        lambda: settings.model_copy(update={"max_upload_file_bytes": 8}),
    )
    oversized = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file("large.pdf"))],
    )
    assert oversized.status_code == 413
    monkeypatch.setattr(uploads_api, "get_settings", lambda: settings)

    duplicate_in_batch = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file("one.pdf")), ("files", _pdf_file("two.pdf"))],
    )
    assert duplicate_in_batch.status_code == 409
    assert not list((local_upload_storage.root / "uploads").glob("*"))

    first_upload = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file("report.pdf"))],
    )
    assert first_upload.status_code == 201
    duplicate_upload = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file("copy.pdf"))],
    )
    assert duplicate_upload.status_code == 409


def test_upload_accepts_bangla_csv_and_integrity_checked_docx(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
):
    token = register(client, "upload-formats@example.com", "Uploader")
    assign_test_role(client, "upload-formats@example.com", "Data Manager")
    office_document = io.BytesIO()
    with ZipFile(office_document, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", "<document/>")
    office_document.seek(0)
    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[
            ("files", ("districts.csv", "জেলা,জনসংখ্যা\nঢাকা,100\n".encode(), "text/csv")),
            (
                "files",
                (
                    "report.docx",
                    office_document.getvalue(),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ),
            ),
        ],
    )
    assert response.status_code == 201, response.text
    assert [item["media_type"] for item in response.json()["files"]] == [
        "text/csv",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]

    corrupt_docx = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[
            (
                "files",
                (
                    "corrupt.docx",
                    b"PK\x03\x04invalid archive",
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ),
            )
        ],
    )
    assert corrupt_docx.status_code == 422


def test_upload_retries_failed_jobs_and_enforces_batch_limit(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
):
    token = register(client, "upload-retry@example.com", "Uploader")
    assign_test_role(client, "upload-retry@example.com", "Data Manager")
    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file())],
    )
    assert response.status_code == 201
    batch = response.json()
    assert client.post(
        f"/api/v1/uploads/batches/{batch['id']}/retry",
        headers=auth(token),
    ).status_code == 409

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        job = db.query(ExtractionJob).one()
        job.status = "failed"
        job.attempts = 2
        job.error_message = "temporary error"
        db.commit()
    finally:
        db_generator.close()

    retried = client.post(
        f"/api/v1/uploads/batches/{batch['id']}/retry",
        headers=auth(token),
    )
    assert retried.status_code == 200
    assert retried.json()["files"][0]["jobs"][0]["status"] == "queued"
    assert retried.json()["files"][0]["jobs"][0]["attempts"] == 2
    assert retried.json()["files"][0]["jobs"][0]["error_message"] is None

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        job = db.query(ExtractionJob).one()
        job.status = "failed"
        job.attempts = 3
        db.commit()
    finally:
        db_generator.close()
    exhausted_retries = client.post(
        f"/api/v1/uploads/batches/{batch['id']}/retry",
        headers=auth(token),
    )
    assert exhausted_retries.status_code == 409

    too_many = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[
            ("files", _pdf_file(f"{index}.pdf"))
            for index in range(11)
        ],
    )
    assert too_many.status_code == 422


def test_upload_dispatch_failure_is_visible_and_retryable(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
    monkeypatch,
):
    def fail_dispatch(*_args, **_kwargs):
        raise OperationalError("broker unavailable")

    monkeypatch.setattr(uploads_api.process_extraction_job, "delay", fail_dispatch)
    token = register(client, "upload-dispatch-failure@example.com", "Uploader")
    assign_test_role(client, "upload-dispatch-failure@example.com", "Data Manager")
    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", ("districts.csv", b"name,value\nDhaka,1\n", "text/csv"))],
    )

    assert response.status_code == 201
    assert response.json()["status"] == "failed"
    assert response.json()["files"][0]["jobs"][0]["status"] == "failed"
    assert "Could not queue" in response.json()["files"][0]["jobs"][0]["error_message"]
    job_id = UUID(response.json()["files"][0]["jobs"][0]["id"])
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        assert db.scalar(
            select(AuditLog).where(
                AuditLog.target_id == job_id,
                AuditLog.action == "extraction.dispatch_failed",
            )
        ) is not None
    finally:
        db_generator.close()


def test_upload_dispatches_only_after_the_job_is_persisted(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
    monkeypatch,
):
    dispatched_ids = []

    def dispatch(job_id: str):
        dispatched_ids.append(job_id)
        db_generator = client.app.dependency_overrides[get_db]()
        db = next(db_generator)
        try:
            job = db.query(ExtractionJob).filter_by(id=UUID(job_id)).one()
            assert job.status == "queued"
        finally:
            db_generator.close()

    monkeypatch.setattr(uploads_api.process_extraction_job, "delay", dispatch)
    token = register(client, "upload-dispatch@example.com", "Uploader")
    assign_test_role(client, "upload-dispatch@example.com", "Data Manager")
    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", ("districts.csv", b"name,value\nDhaka,1\n", "text/csv"))],
    )

    assert response.status_code == 201
    assert dispatched_ids == [response.json()["files"][0]["jobs"][0]["id"]]


def test_extracted_content_is_only_visible_to_the_file_owner(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
):
    token = register(client, "content-owner-api@example.com", "Owner")
    outsider_token = register(client, "content-outsider-api@example.com", "Outsider")
    assign_test_role(client, "content-owner-api@example.com", "Data Manager")
    uploaded = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", ("districts.csv", b"name,value\nDhaka,1\n", "text/csv"))],
    )
    file_id = uploaded.json()["files"][0]["id"]

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        db.add(
            ExtractedContent(
                file_id=UUID(file_id),
                content_type="text",
                sequence_number=1,
                cell_coordinate="A2",
                content_text="Dhaka",
                metadata_json={"document_id": str(file_id), "row_index": 2},
            )
        )
        db.commit()
    finally:
        db_generator.close()

    content = client.get(
        f"/api/v1/uploads/files/{file_id}/content",
        headers=auth(token),
    )
    assert content.status_code == 200
    assert content.json()[0]["content_text"] == "Dhaka"
    assert content.json()[0]["metadata_json"]["document_id"] == file_id
    assert client.get(
        f"/api/v1/uploads/files/{file_id}/content",
        headers=auth(outsider_token),
    ).status_code == 404


def test_role_matrix_enforces_upload_and_retry_permissions(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
):
    viewer_token = register(client, "rbac-viewer@example.com", "Viewer")
    assign_test_role(client, "rbac-viewer@example.com", "Viewer")
    reviewer_token = register(client, "rbac-reviewer@example.com", "Reviewer")
    assign_test_role(client, "rbac-reviewer@example.com", "Reviewer")

    assert client.post(
        "/api/v1/uploads/batches",
        headers=auth(viewer_token),
        files=[("files", _pdf_file("viewer.pdf"))],
    ).status_code == 403
    assert client.post(
        "/api/v1/uploads/batches",
        headers=auth(reviewer_token),
        files=[("files", _pdf_file("reviewer.pdf"))],
    ).status_code == 403

    data_manager_token = register(client, "rbac-manager@example.com", "Manager")
    assign_test_role(client, "rbac-manager@example.com", "Data Manager")
    uploaded = client.post(
        "/api/v1/uploads/batches",
        headers=auth(data_manager_token),
        files=[("files", _pdf_file("manager.pdf"))],
    )
    assert uploaded.status_code == 201
    batch_id = UUID(uploaded.json()["id"])

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        job = db.query(ExtractionJob).join(UploadedFile).join(UploadBatch).where(
            UploadBatch.id == batch_id
        ).one()
        job.status = "failed"
        db.commit()
    finally:
        db_generator.close()

    assert client.post(
        f"/api/v1/uploads/batches/{batch_id}/retry",
        headers=auth(reviewer_token),
    ).status_code == 200


def test_super_admin_role_remains_and_roleless_account_defaults_to_viewer(
    client: TestClient,
):
    super_admin_token = register(client, "rbac-super@example.com", "Super")
    assign_test_role(client, "rbac-super@example.com", "Super Admin")

    me = client.get("/api/v1/auth/me", headers=auth(super_admin_token))
    assert me.status_code == 200
    assert "Super Admin" in me.json()["roles"]

    viewer_token = register(client, "rbac-legacy-viewer@example.com", "Viewer")
    viewer_me = client.get("/api/v1/auth/me", headers=auth(viewer_token))
    assert viewer_me.status_code == 200
    assert viewer_me.json()["roles"] == ["Viewer"]

    super_admin_id = me.json()["id"]
    demote = client.put(
        f"/api/v1/auth/users/{super_admin_id}/roles",
        headers=auth(super_admin_token),
        json={"roles": ["Viewer"]},
    )
    assert demote.status_code == 409

    second_admin_token = register(client, "rbac-super-2@example.com", "Super 2")
    assign_test_role(client, "rbac-super-2@example.com", "Super Admin")
    demote = client.put(
        f"/api/v1/auth/users/{super_admin_id}/roles",
        headers=auth(second_admin_token),
        json={"roles": ["Viewer"]},
    )
    assert demote.status_code == 200
    assert demote.json()["roles"] == ["Viewer"]

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        audit = db.scalar(
            select(AuditLog).where(
                AuditLog.action == "user.roles_assigned",
                AuditLog.target_id == UUID(super_admin_id),
            ).order_by(AuditLog.created_at.desc())
        )
        assert audit is not None
        assert audit.details["previous_roles"] == ["Super Admin", "Viewer"]
        assert audit.details["roles"] == ["Viewer"]
    finally:
        db_generator.close()


def test_upload_accepts_the_maximum_ten_files_in_a_batch(
    client: TestClient,
    local_upload_storage: LocalFileStorage,
):
    token = register(client, "upload-ten@example.com", "Uploader")
    assign_test_role(client, "upload-ten@example.com", "Data Manager")
    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[
            (
                "files",
                _pdf_file(
                    f"report-{index}.pdf",
                    f"%PDF-1.7\nreport {index}\n%%EOF\n".encode(),
                ),
            )
            for index in range(10)
        ],
    )
    assert response.status_code == 201
    assert len(response.json()["files"]) == 10
    assert all(len(item["jobs"]) == 1 for item in response.json()["files"])


def test_storage_failure_cleans_objects_and_database_rows(
    client: TestClient,
    tmp_path: Path,
    monkeypatch,
):
    class FailingStorage(LocalFileStorage):
        def put_file(self, key, file_obj, content_type):
            super().put_file(key, file_obj, content_type)
            raise StorageError("simulated storage failure")

    storage = FailingStorage(tmp_path / "failed-storage")
    monkeypatch.setattr(uploads_api, "get_storage", lambda _settings=None: storage)
    token = register(client, "upload-failure@example.com", "Uploader")
    assign_test_role(client, "upload-failure@example.com", "Data Manager")

    response = client.post(
        "/api/v1/uploads/batches",
        headers=auth(token),
        files=[("files", _pdf_file())],
    )
    assert response.status_code == 503
    assert not list((storage.root / "uploads").glob("*"))
    assert client.get("/api/v1/uploads/batches", headers=auth(token)).json() == []


def test_r2_storage_adapter_uses_private_keys_and_configured_bucket():
    class FakeS3Client:
        def __init__(self):
            self.uploaded = None
            self.deleted = None

        def upload_fileobj(self, file_obj, bucket, key, ExtraArgs):
            self.uploaded = (file_obj.read(), bucket, key, ExtraArgs)

        def get_object(self, Bucket, Key):
            return {"Body": io.BytesIO(b"private object")}

        def delete_object(self, Bucket, Key):
            self.deleted = (Bucket, Key)

    settings = Settings(
        storage_backend="r2",
        r2_endpoint_url="https://account.r2.example.test",
        r2_bucket="private-bucket",
        r2_access_key_id="test-access-key",
        r2_secret_access_key="test-secret-key",
    )
    client = FakeS3Client()
    storage = R2FileStorage(settings, client=client)
    key = "uploads/" + "a" * 32

    storage.put_file(key, io.BytesIO(b"private object"), "application/pdf")
    assert client.uploaded == (
        b"private object",
        "private-bucket",
        key,
        {"ContentType": "application/pdf"},
    )
    assert storage.open_file(key).read() == b"private object"
    storage.delete_file(key)
    assert client.deleted == ("private-bucket", key)
    with pytest.raises(ValueError, match="Invalid internal storage key"):
        storage.open_file("../public/file.pdf")
