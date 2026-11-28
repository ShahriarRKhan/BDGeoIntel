from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.dependencies import get_db
from app.api.v1 import intelligence as intelligence_api
from app.core.config import Settings
from app.core.database import Base
from app.main import app
from app.models import District, Division, Role, User, UserRole
from app.services import district_content


@pytest.fixture
def client(monkeypatch) -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)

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


def _register(client: TestClient, email: str) -> str:
    registered = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "display_name": email.split("@")[0],
            "password": "secure-test-password",
        },
    )
    assert registered.status_code == 201
    token = client.post(
        "/api/v1/auth/token",
        data={"username": email, "password": "secure-test-password"},
    )
    assert token.status_code == 200
    return token.json()["access_token"]


def _assign_role(client: TestClient, email: str, role_name: str) -> None:
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        user = db.scalar(select(User).where(User.email == email))
        role = db.scalar(select(Role).where(Role.name == role_name))
        if role is None:
            role = Role(name=role_name, description=f"Test {role_name}.")
            db.add(role)
            db.flush()
        db.add(UserRole(user_id=user.id, role_id=role.id, assigned_by_id=None))
        db.commit()
    finally:
        db_generator.close()


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_source_to_review_to_public_map_hides_unapproved_drafts(client, monkeypatch):
    manager_token = _register(client, "content-manager@example.org")
    reviewer_token = _register(client, "content-reviewer@example.org")
    _assign_role(client, "content-manager@example.org", "Data Manager")
    _assign_role(client, "content-reviewer@example.org", "Reviewer")

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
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
        db.add(district)
        db.commit()
    finally:
        db_generator.close()

    monkeypatch.setattr(
        intelligence_api,
        "fetch_source_document",
        lambda _url: (
            "BBS district report",
            "https://bbs.gov.bd/reports/jashore",
            [{"sequence_number": 1, "quotation": "Jashore is in Khulna Division."}],
        ),
    )
    indexed = client.post(
        "/api/v1/intelligence/sources/urls",
        headers=_auth(manager_token),
        json={
            "url": "https://bbs.gov.bd/reports/jashore",
            "organization": "Bangladesh Bureau of Statistics",
            "source_tier": "primary",
        },
    )
    assert indexed.status_code == 201
    source_id = indexed.json()["id"]

    def generate_draft(*, evidence, **_kwargs):
        return {
            "title": "Jashore district overview",
            "body": "Jashore is in Khulna Division.",
            "event_date": None,
            "date_precision": None,
            "evidence_ids": [str(evidence[0]["id"])],
        }

    monkeypatch.setattr(intelligence_api, "generate_content_draft", generate_draft)
    generated = client.post(
        "/api/v1/intelligence/district-content/drafts",
        headers=_auth(manager_token),
        json={
            "district_code": "4041",
            "content_type": "overview",
            "language": "en",
            "source_ids": [source_id],
        },
    )
    assert generated.status_code == 201
    assert generated.json()["status"] == "pending"
    assert generated.json()["citations"][0]["quote"] == "Jashore is in Khulna Division."

    public_before_review = client.get("/api/v1/intelligence/map-data")
    assert public_before_review.status_code == 200
    assert public_before_review.json()["content"] == []

    forbidden_review = client.post(
        f"/api/v1/intelligence/district-content/drafts/{generated.json()['id']}/review",
        headers=_auth(manager_token),
        json={"action": "approved"},
    )
    assert forbidden_review.status_code == 403

    approved = client.post(
        f"/api/v1/intelligence/district-content/drafts/{generated.json()['id']}/review",
        headers=_auth(reviewer_token),
        json={"action": "approved", "notes": "Source checked."},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "published"

    public_after_review = client.get("/api/v1/intelligence/map-data")
    published_content = public_after_review.json()["content"]
    assert len(published_content) == 1
    assert published_content[0]["district_code"] == "4041"
    assert published_content[0]["body"] == "Jashore is in Khulna Division."
    assert published_content[0]["citations"][0]["source"]["source_tier"] == "primary"


def test_source_ingestion_rejects_private_ip_ranges(monkeypatch):
    monkeypatch.setattr(
        district_content.socket,
        "getaddrinfo",
        lambda *_args, **_kwargs: [
            (2, 1, 6, "", ("10.0.0.4", 443))
        ],
    )

    with pytest.raises(district_content.SourceIngestionError, match="Private and local"):
        district_content._validate_public_url("https://reports.example.org/document.pdf")


def test_html_source_extracts_visible_paragraphs_and_title(monkeypatch):
    monkeypatch.setattr(
        district_content,
        "_read_public_response",
        lambda _url: (
            "https://example.org/report",
            "text/html",
            b"<html><title>Annual report</title><script>hidden</script>"
            b"<p>Official district report.</p></html>",
        ),
    )

    title, url, evidence = district_content.fetch_source_document("https://example.org/report")

    assert title == "Annual report"
    assert url == "https://example.org/report"
    assert evidence[0]["quotation"] == "Official district report."
    assert "hidden" not in evidence[0]["quotation"]


def test_ai_generation_fails_explicitly_when_provider_is_not_configured():
    settings = Settings(
        _env_file=None,
        ai_base_url=None,
        ai_api_key=None,
        ai_model=None,
    )

    with pytest.raises(district_content.AiGenerationError, match="AI generation is not configured"):
        district_content.generate_content_draft(
            content_type="overview",
            language="en",
            district_name="Jashore",
            evidence=[{
                "id": "00000000-0000-0000-0000-000000000001",
                "quotation": "Verified source text.",
                "source_title": "BBS report",
            }],
            settings=settings,
        )
