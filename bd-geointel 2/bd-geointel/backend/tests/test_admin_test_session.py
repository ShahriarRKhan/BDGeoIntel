from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import dependencies
from app.api.v1 import auth as auth_api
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
    monkeypatch.setattr(auth_api, "get_settings", lambda: Settings())
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def test_admin_test_session_is_disabled_by_default(client, monkeypatch):
    monkeypatch.setattr(auth_api, "get_settings", lambda: Settings())

    response = client.post("/api/v1/auth/test-admin")

    assert response.status_code == 404
    assert response.json()["detail"] == "Local admin test mode is disabled."


def test_enabled_local_admin_test_session_gets_super_admin_role(client, monkeypatch):
    monkeypatch.setattr(
        auth_api,
        "get_settings",
        lambda: Settings(admin_test_mode=True),
    )

    response = client.post("/api/v1/auth/test-admin")

    assert response.status_code == 200
    token = response.json()["access_token"]
    account = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert account.status_code == 200
    assert account.json()["email"] == "admin-test@localhost.invalid"
    assert account.json()["roles"] == ["Super Admin"]


def test_admin_test_session_requires_development_environment(client, monkeypatch):
    monkeypatch.setattr(
        auth_api,
        "get_settings",
        lambda: Settings(
            environment="production",
            jwt_secret="a-unique-production-secret-with-more-than-32-characters",
            database_url="postgresql+psycopg://geo:strong-password@db.example.test/geointel",
        ),
    )

    response = client.post("/api/v1/auth/test-admin")

    assert response.status_code == 404
