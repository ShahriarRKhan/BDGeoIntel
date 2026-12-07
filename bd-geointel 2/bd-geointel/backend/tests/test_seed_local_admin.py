from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import dependencies
from app.core.config import Settings
from app.core.database import Base
from app.main import app
from app.seed_local_admin import seed_local_admin


@pytest.fixture
def client_and_session(monkeypatch) -> Generator[tuple[TestClient, sessionmaker], None, None]:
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
        yield test_client, test_session
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def test_seeded_local_admin_can_sign_in_and_reseeding_preserves_password(
    client_and_session,
):
    client, test_session = client_and_session
    settings = Settings(admin_test_mode=True)

    with test_session() as db:
        assert seed_local_admin(db, settings) is True
        assert seed_local_admin(
            db,
            Settings(
                admin_test_mode=True,
                local_admin_password="UpdatedLocalAdmin123!",
            ),
        ) is False

    response = client.post(
        "/api/v1/auth/token",
        data={
            "username": settings.local_admin_email,
            "password": settings.local_admin_password.get_secret_value(),
        },
    )

    assert response.status_code == 200
    account = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {response.json()['access_token']}"},
    )
    assert account.status_code == 200
    assert account.json()["roles"] == ["Super Admin"]


def test_local_admin_seeding_is_disabled_unless_dev_test_mode_is_enabled(
    client_and_session,
):
    _client, test_session = client_and_session

    with test_session() as db:
        assert seed_local_admin(db, Settings()) is False
