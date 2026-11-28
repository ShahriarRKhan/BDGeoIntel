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


def test_content_revision_supersession_and_withdrawal_are_audited(client, monkeypatch):
    author_token = _register(client, "lifecycle-author@example.org")
    reviewer_token = _register(client, "lifecycle-reviewer@example.org")
    _assign_role(client, "lifecycle-author@example.org", "Super Admin")
    _assign_role(client, "lifecycle-author@example.org", "Reviewer")
    _assign_role(client, "lifecycle-reviewer@example.org", "Reviewer")

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        division = Division(code="SY", name="Sylhet")
        db.add(division)
        db.flush()
        db.add(District(code="6091", division_id=division.id, name="Sylhet"))
        db.commit()
    finally:
        db_generator.close()

    monkeypatch.setattr(
        intelligence_api,
        "fetch_source_document",
        lambda _url: (
            "Official report",
            "https://bbs.gov.bd/reports/sylhet",
            [{"sequence_number": 1, "quotation": "Cited source text."}],
        ),
    )
    source = client.post(
        "/api/v1/intelligence/sources/urls",
        headers=_auth(author_token),
        json={"url": "https://bbs.gov.bd/reports/sylhet", "source_tier": "primary"},
    )
    assert source.status_code == 201
    monkeypatch.setattr(
        intelligence_api,
        "generate_content_draft",
        lambda *, evidence, **_kwargs: {
            "title": "District overview",
            "body": "Evidence-backed overview.",
            "event_date": None,
            "date_precision": None,
            "evidence_ids": [str(evidence[0]["id"])],
        },
    )

    def create_draft():
        return client.post(
            "/api/v1/intelligence/district-content/drafts",
            headers=_auth(author_token),
            json={
                "district_code": "6091",
                "content_type": "overview",
                "language": "en",
                "source_ids": [source.json()["id"]],
            },
        )

    original = create_draft()
    assert original.status_code == 201
    self_review = client.post(
        f"/api/v1/intelligence/district-content/drafts/{original.json()['id']}/review",
        headers=_auth(author_token),
        json={"action": "approved"},
    )
    assert self_review.status_code == 403

    returned = client.post(
        f"/api/v1/intelligence/district-content/drafts/{original.json()['id']}/review",
        headers=_auth(reviewer_token),
        json={"action": "changes_requested", "notes": "Clarify the district context."},
    )
    assert returned.status_code == 200
    assert returned.json()["status"] == "changes_requested"

    evidence_id = original.json()["citations"][0]["evidence_id"]
    revision = client.post(
        f"/api/v1/intelligence/district-content/drafts/{original.json()['id']}/revisions",
        headers=_auth(author_token),
        json={
            "title": "Revised district overview",
            "body": "Revised evidence-backed overview.",
            "evidence_ids": [evidence_id],
        },
    )
    assert revision.status_code == 201
    assert revision.json()["version"] == 2
    assert revision.json()["previous_version_id"] == original.json()["id"]

    first_approval = client.post(
        f"/api/v1/intelligence/district-content/drafts/{revision.json()['id']}/review",
        headers=_auth(reviewer_token),
        json={"action": "approved"},
    )
    assert first_approval.status_code == 200
    next_draft = create_draft()
    assert next_draft.status_code == 201
    assert next_draft.json()["version"] == 3
    second_approval = client.post(
        f"/api/v1/intelligence/district-content/drafts/{next_draft.json()['id']}/review",
        headers=_auth(reviewer_token),
        json={"action": "approved"},
    )
    assert second_approval.status_code == 200
    assert second_approval.json()["supersedes_content_id"] == revision.json()["id"]

    published = client.get("/api/v1/intelligence/map-data").json()["content"]
    assert [item["id"] for item in published] == [next_draft.json()["id"]]
    withdrawn = client.post(
        f"/api/v1/intelligence/district-content/drafts/{next_draft.json()['id']}/withdraw",
        headers=_auth(reviewer_token),
        json={"reason": "Source was withdrawn by the publisher."},
    )
    assert withdrawn.status_code == 200
    assert withdrawn.json()["status"] == "withdrawn"
    assert client.get("/api/v1/intelligence/map-data").json()["content"] == []

    history = client.get(
        "/api/v1/intelligence/district-content/drafts?status_filter=all",
        headers=_auth(reviewer_token),
    )
    assert history.status_code == 200
    assert {item["status"] for item in history.json()} >= {
        "changes_requested",
        "superseded",
        "withdrawn",
    }
    report = client.get(
        "/api/v1/intelligence/reports/workflow?district_code=6091",
        headers=_auth(reviewer_token),
    )
    assert report.status_code == 200
    latest = next(item for item in report.json()["content_submissions"] if item["id"] == next_draft.json()["id"])
    assert latest["ai_model"] == "unconfigured"
    assert latest["citations"][0]["quote"] == "Cited source text."
    assert latest["review_actions"][-1]["action"] == "withdrawn"


def test_numeric_claim_requires_evidence_and_withdrawn_values_are_not_public(client):
    author_token = _register(client, "metric-author@example.org")
    reviewer_token = _register(client, "metric-reviewer@example.org")
    _assign_role(client, "metric-author@example.org", "Super Admin")
    _assign_role(client, "metric-author@example.org", "Reviewer")
    _assign_role(client, "metric-reviewer@example.org", "Reviewer")
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        division = Division(code="RA", name="Rajshahi")
        db.add(division)
        db.flush()
        db.add(District(code="5081", division_id=division.id, name="Rajshahi"))
        db.commit()
    finally:
        db_generator.close()

    attribute = client.post(
        "/api/v1/intelligence/attributes",
        headers=_auth(author_token),
        json={
            "key": "population_count_test",
            "name": "Population count test",
            "value_type": "integer",
            "unit_code": "person_test",
            "unit_name": "Person",
            "unit_symbol": "people",
        },
    )
    assert attribute.status_code == 201
    me = client.get("/api/v1/auth/me", headers=_auth(author_token))
    assert me.status_code == 200
    district = client.get("/api/v1/intelligence/districts").json()[0]

    claim_body = {
        "district_id": district["id"],
        "attribute_id": attribute.json()["id"],
        "value": 1234,
        "period_year": 2022,
        "source_title": "BBS district report",
        "source_url": "https://bbs.gov.bd/reports/rajshahi",
        "evidence": [{"quotation": "Population count: 1,234.", "page_number": 12}],
    }
    no_evidence = {**claim_body, "evidence": []}
    rejected_submission = client.post(
        "/api/v1/intelligence/claims",
        headers=_auth(author_token),
        json=no_evidence,
    )
    assert rejected_submission.status_code == 422

    submitted = client.post(
        "/api/v1/intelligence/claims",
        headers=_auth(author_token),
        json=claim_body,
    )
    assert submitted.status_code == 201
    assert submitted.json()["submitted_by_id"] == me.json()["id"]
    own_review = client.post(
        f"/api/v1/intelligence/claims/{submitted.json()['id']}/review",
        headers=_auth(author_token),
        json={"action": "approved"},
    )
    assert own_review.status_code == 403

    approved = client.post(
        f"/api/v1/intelligence/claims/{submitted.json()['id']}/review",
        headers=_auth(reviewer_token),
        json={"action": "approved", "notes": "Evidence and period checked."},
    )
    assert approved.status_code == 200
    public = client.get("/api/v1/intelligence/map-data").json()["observations"]
    assert len(public) == 1
    assert public[0]["citations"][0]["quote"] == "Population count: 1,234."
    assert public[0]["period_start"] == "2022-01-01"

    observation_id = public[0]["id"]
    assert approved.json()["published_observation_id"] == observation_id
    assert approved.json()["published_observation_status"] == "published"
    withdrawn = client.post(
        f"/api/v1/intelligence/observations/{observation_id}/withdraw",
        headers=_auth(reviewer_token),
        json={"reason": "The source report was corrected."},
    )
    assert withdrawn.status_code == 200
    refreshed_claim = client.get(
        "/api/v1/intelligence/claims",
        headers=_auth(reviewer_token),
    ).json()[0]
    assert refreshed_claim["published_observation_status"] == "withdrawn"
    assert client.get("/api/v1/intelligence/map-data").json()["observations"] == []

    report = client.get("/api/v1/intelligence/reports/workflow", headers=_auth(reviewer_token))
    assert report.status_code == 200
    assert report.json()["claims_by_status"]["published"] == 1
    filtered_report = client.get(
        f"/api/v1/intelligence/reports/workflow?district_code=5081&submitter_id={me.json()['id']}&state=published",
        headers=_auth(reviewer_token),
    )
    assert filtered_report.status_code == 200
    assert filtered_report.json()["claims_by_status"] == {"published": 1}
    assert filtered_report.json()["district_content_by_status"] == {}
    assert filtered_report.json()["filters"]["district_code"] == "5081"
    numeric_claim = filtered_report.json()["numeric_claims"][0]
    assert numeric_claim["source_url"] == "https://bbs.gov.bd/reports/rajshahi"
    assert numeric_claim["evidence"][0]["quotation"] == "Population count: 1,234."
    assert numeric_claim["review_actions"][0]["action"] == "approved"
    empty_period = client.get(
        "/api/v1/intelligence/reports/workflow?since=2999-01-01&until=2999-12-31",
        headers=_auth(reviewer_token),
    )
    assert empty_period.status_code == 200
    assert empty_period.json()["claims_by_status"] == {}
    assert client.get(
        "/api/v1/intelligence/reports/workflow?since=2025-01-01&until=2024-12-31",
        headers=_auth(reviewer_token),
    ).status_code == 422
    assert client.get(
        "/api/v1/intelligence/reports/workflow?district_code=missing",
        headers=_auth(reviewer_token),
    ).status_code == 404
    csv_report = client.get("/api/v1/intelligence/reports/workflow.csv", headers=_auth(reviewer_token))
    assert csv_report.status_code == 200
    assert "district-content-workflow.csv" in csv_report.headers["content-disposition"]
    coverage = client.get("/api/v1/intelligence/reports/district-coverage", headers=_auth(reviewer_token))
    assert coverage.status_code == 200
    assert coverage.json()[0]["published_numeric_observations"] == 0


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
