from collections.abc import Generator
from datetime import date
from uuid import UUID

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
from app.models import (
    AttributeDefinition,
    CandidateClaim,
    ClaimEvidence,
    District,
    Division,
    ExtractedContent,
    ExtractionJob,
    ObservationEvidence,
    PublishedObservation,
    Role,
    Source,
    UploadedFile,
    UploadBatch,
    Unit,
    User,
    UserRole,
)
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


def _verify_source(client: TestClient, reviewer_token: str, source_id: str) -> None:
    response = client.post(
        f"/api/v1/intelligence/sources/{source_id}/verification",
        headers=_auth(reviewer_token),
        json={"action": "verified", "notes": "Publisher and evidence checked."},
    )
    assert response.status_code == 200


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
    _verify_source(client, reviewer_token, source_id)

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
    _verify_source(client, reviewer_token, source.json()["id"])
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
    _verify_source(client, reviewer_token, submitted.json()["source_id"])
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


def test_uploaded_file_source_requires_ownership_and_completed_extraction(client):
    owner_token = _register(client, "source-owner@example.org")
    other_token = _register(client, "source-other@example.org")
    _assign_role(client, "source-owner@example.org", "Data Manager")
    _assign_role(client, "source-other@example.org", "Data Manager")

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        owner = db.scalar(select(User).where(User.email == "source-owner@example.org"))
        batch = UploadBatch(uploaded_by_id=owner.id, status="review")
        db.add(batch)
        db.flush()
        uploaded = UploadedFile(
            batch_id=batch.id,
            original_name="verified.csv",
            storage_key="private/verified.csv",
            media_type="text/csv",
            size_bytes=12,
            sha256="a" * 64,
            status="review",
        )
        db.add(uploaded)
        db.flush()
        db.add(ExtractionJob(
            file_id=uploaded.id,
            status="completed",
            attempts=1,
        ))
        db.add(ExtractedContent(
            file_id=uploaded.id,
            content_type="text",
            sequence_number=1,
            content_text="Verified source evidence.",
        ))
        db.commit()
        file_id = uploaded.id
    finally:
        db_generator.close()

    forbidden = client.post(
        f"/api/v1/intelligence/sources/files/{file_id}",
        headers=_auth(other_token),
        json={"title": "Cross-account source", "source_tier": "primary"},
    )
    assert forbidden.status_code == 403

    allowed = client.post(
        f"/api/v1/intelligence/sources/files/{file_id}",
        headers=_auth(owner_token),
        json={"title": "Owner source", "source_tier": "primary"},
    )
    assert allowed.status_code == 201
    assert allowed.json()["title"] == "Owner source"


def test_source_verification_and_freshness(client, monkeypatch):
    manager_token = _register(client, "source-verifier-manager@example.org")
    reviewer_token = _register(client, "source-verifier-reviewer@example.org")
    _assign_role(client, "source-verifier-manager@example.org", "Data Manager")
    _assign_role(client, "source-verifier-reviewer@example.org", "Reviewer")

    monkeypatch.setattr(
        intelligence_api,
        "fetch_source_document",
        lambda _url: (
            "Verified report",
            "https://example.org/report",
            [{"sequence_number": 1, "quotation": "Evidence text."}],
        ),
    )
    source = client.post(
        "/api/v1/intelligence/sources/urls",
        headers=_auth(manager_token),
        json={"url": "https://example.org/report", "source_tier": "primary"},
    )
    assert source.status_code == 201
    source_id = source.json()["id"]

    forbidden = client.post(
        f"/api/v1/intelligence/sources/{source_id}/verification",
        headers=_auth(manager_token),
        json={"action": "verified"},
    )
    assert forbidden.status_code == 403

    verified = client.post(
        f"/api/v1/intelligence/sources/{source_id}/verification",
        headers=_auth(reviewer_token),
        json={"action": "verified", "notes": "Publisher and evidence checked."},
    )
    assert verified.status_code == 200
    assert verified.json()["verification_status"] == "verified"
    assert verified.json()["verified_by_id"]
    assert verified.json()["verification_notes"] == "Publisher and evidence checked."

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        source_row = db.get(Source, UUID(source.json()["id"]))
        assert source_row is not None
        source_row.url = "https://example.org/report"
        db.commit()
    finally:
        db_generator.close()

    from app.tasks import check_source_url
    monkeypatch.setattr(
        "app.tasks._validate_public_url",
        lambda _url: None,
    )

    class HealthyResponse:
        status_code = 200

    class HealthyClient:
        def __init__(self, *_args, **_kwargs):
            pass
        def __enter__(self):
            return self
        def __exit__(self, *_args):
            return False
        def get(self, _url):
            return HealthyResponse()

    monkeypatch.setattr("app.tasks.httpx.Client", HealthyClient)
    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        source_row = db.get(Source, UUID(source.json()["id"]))
        health_status, http_status = check_source_url(source_row)
        assert health_status == "healthy"
        assert http_status == 200
    finally:
        db_generator.close()


def test_bulk_claim_import_detects_duplicate_and_conflict(client):
    manager_token = _register(client, "bulk-manager@example.org")
    reviewer_token = _register(client, "bulk-reviewer@example.org")
    _assign_role(client, "bulk-manager@example.org", "Data Manager")
    _assign_role(client, "bulk-reviewer@example.org", "Reviewer")

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        division = Division(code="BU", name="Bulk Division")
        db.add(division)
        db.flush()
        district = District(code="B001", division_id=division.id, name="Bulk District")
        db.add(district)
        db.flush()
        unit = Unit(code="bulk_people", name="People", symbol="people")
        db.add(unit)
        db.flush()
        attribute = AttributeDefinition(
            key="bulk_population",
            name="Bulk Population",
            value_type="integer",
            default_unit_id=unit.id,
        )
        db.add(attribute)
        db.flush()
        db.commit()
        district_id = district.id
        attribute_id = attribute.id
    finally:
        db_generator.close()

    def claim(value):
        return {
            "district_id": str(district_id),
            "attribute_id": str(attribute_id),
            "value": value,
            "period_year": 2024,
            "source_title": "BBS bulk report",
            "source_url": "https://example.org/bulk-report",
            "evidence": [{"quotation": f"Bulk population evidence: {value}", "page_number": 3}],
        }

    first = client.post(
        "/api/v1/intelligence/claims/bulk",
        headers=_auth(manager_token),
        json={"claims": [claim(1000)]},
    )
    assert first.status_code == 200, first.json()
    assert len(first.json()["created"]) == 1
    assert first.json()["conflicts"] == []

    conflict = client.post(
        "/api/v1/intelligence/claims/bulk",
        headers=_auth(manager_token),
        json={"claims": [claim(1001)]},
    )
    assert conflict.status_code == 200
    assert len(conflict.json()["conflicts"]) == 1
    assert conflict.json()["conflicts"][0]["existing_value"] == 1000
    assert conflict.json()["conflicts"][0]["incoming_value"] == 1001

    duplicate = client.post(
        "/api/v1/intelligence/claims/bulk",
        headers=_auth(manager_token),
        json={"claims": [claim(1002), claim(1002)]},
    )
    assert duplicate.status_code == 409
    assert "Duplicate" in duplicate.json()["detail"]


def test_rag_chat_refuses_without_verified_evidence(client):
    response = client.post(
        "/api/v1/intelligence/chat",
        json={"question": "What is Jashore population?"},
    )
    assert response.status_code == 200
    assert response.json()["refused"] is True
    assert response.json()["citations"] == []
    assert "don't have verified" in response.json()["answer"]


def test_rag_chat_retrieves_only_verified_published_observations(client):
    reviewer_token = _register(client, "rag-reviewer@example.org")
    _assign_role(client, "rag-reviewer@example.org", "Reviewer")

    db_generator = client.app.dependency_overrides[get_db]()
    db = next(db_generator)
    try:
        division = Division(code="KU", name="Khulna")
        db.add(division)
        db.flush()
        district = District(code="4042", division_id=division.id, name="Jashore")
        db.add(district)
        db.flush()
        attribute = AttributeDefinition(
            key="population",
            name="Population",
            value_type="integer",
        )
        db.add(attribute)
        db.flush()
        source = Source(
            title="BBS census",
            organization="BBS",
            url="https://bbs.gov.bd/census",
            source_tier="primary",
            verification_status="verified",
        )
        db.add(source)
        db.flush()
        reviewer = db.scalar(select(User).where(User.email == "rag-reviewer@example.org"))
        observation = PublishedObservation(
            district_id=district.id,
            attribute_id=attribute.id,
            source_id=source.id,
            value=2871374,
            period_start=date(2022, 1, 1),
            published_by_id=reviewer.id,
            status="published",
        )
        db.add(observation)
        db.flush()
        claim = CandidateClaim(
            district_id=district.id,
            attribute_id=attribute.id,
            source_id=source.id,
            value=2871374,
            period_start=date(2022, 1, 1),
            status="published",
            submitted_by_id=reviewer.id,
        )
        db.add(claim)
        db.flush()
        evidence = ClaimEvidence(
            claim_id=claim.id,
            quotation="Jashore population was 2,871,374.",
            page_number=12,
        )
        db.add(evidence)
        db.flush()
        db.add(ObservationEvidence(
            observation_id=observation.id,
            evidence_id=evidence.id,
        ))
        db.commit()
        district_code = district.code
    finally:
        db_generator.close()

    response = client.post(
        "/api/v1/intelligence/chat",
        json={"question": "What is Jashore population?", "district_code": district_code},
    )
    assert response.status_code == 200
    assert response.json()["refused"] is False
    assert "Jashore" in response.json()["answer"]
    assert response.json()["citations"][0]["source_title"] == "BBS census"
    assert response.json()["citations"][0]["page_number"] == 12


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
