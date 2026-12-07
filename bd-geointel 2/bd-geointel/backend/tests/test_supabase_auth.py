from collections.abc import Generator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import dependencies
from app.core import security
from app.core.config import Settings
from app.core.database import Base
from app.main import app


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

    app.dependency_overrides[dependencies.get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _mock_supabase_user(monkeypatch, user_id: str, email: str, display_name: str = "Supabase User"):
    class FakeResponse:
        status_code = 200

        def json(self):
            return {
                "id": user_id,
                "email": email,
                "email_confirmed_at": "2026-01-01T00:00:00Z",
                "user_metadata": {"display_name": display_name},
            }

    monkeypatch.setattr(security.httpx, "get", lambda *args, **kwargs: FakeResponse())


def test_confirmed_supabase_user_is_provisioned_as_viewer(client, monkeypatch):
    settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
    )
    monkeypatch.setattr(dependencies, "get_settings", lambda: settings)
    user_id = str(uuid4())
    _mock_supabase_user(monkeypatch, user_id, "viewer@example.test", "Field Viewer")
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer supabase-access-token"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == user_id
    assert body["email"] == "viewer@example.test"
    assert body["display_name"] == "Field Viewer"
    assert body["roles"] == ["Viewer"]


def test_confirmed_allowlisted_supabase_user_gets_super_admin(client, monkeypatch):
    settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        initial_super_admin_emails="boss@example.test",
    )
    monkeypatch.setattr(dependencies, "get_settings", lambda: settings)
    user_id = str(uuid4())
    _mock_supabase_user(monkeypatch, user_id, "boss@example.test", "Lead Admin")
    users_response = client.get(
        "/api/v1/auth/users",
        headers={"Authorization": "Bearer supabase-access-token"},
    )

    assert users_response.status_code == 200
    assert len(users_response.json()) == 1
    assert users_response.json()[0]["roles"] == ["Super Admin"]


def test_unconfirmed_supabase_email_is_rejected(client, monkeypatch):
    settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
    )
    monkeypatch.setattr(dependencies, "get_settings", lambda: settings)

    class FakeResponse:
        status_code = 200

        def json(self):
            return {
                "id": str(uuid4()),
                "email": "unconfirmed@example.test",
                "email_confirmed_at": None,
            }

    monkeypatch.setattr(security.httpx, "get", lambda *args, **kwargs: FakeResponse())

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer unconfirmed-token"},
    )
    assert response.status_code == 401


def test_invalid_supabase_token_is_rejected(client, monkeypatch):
    settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
    )
    monkeypatch.setattr(dependencies, "get_settings", lambda: settings)

    class FakeResponse:
        status_code = 401

    monkeypatch.setattr(security.httpx, "get", lambda *args, **kwargs: FakeResponse())

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer invalid-token"},
    )
    assert response.status_code == 401


def test_supabase_identity_cannot_inherit_local_account_by_email(client, monkeypatch):
    settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
    )
    monkeypatch.setattr(dependencies, "get_settings", lambda: settings)
    email = "existing@example.test"
    registration = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "display_name": "Local Account",
            "password": "valid-local-password",
        },
    )
    assert registration.status_code == 201
    _mock_supabase_user(monkeypatch, str(uuid4()), email)

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer different-supabase-identity"},
    )

    assert response.status_code == 409
    assert "different application account" in response.json()["detail"]
