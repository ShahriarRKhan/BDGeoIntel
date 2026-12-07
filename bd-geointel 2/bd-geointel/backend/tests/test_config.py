import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_production_settings_reject_default_secrets():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(environment="production")


def test_admin_test_mode_is_limited_to_development():
    settings = Settings(admin_test_mode=True)

    assert settings.admin_test_mode is True
    with pytest.raises(ValidationError, match="ADMIN_TEST_MODE"):
        Settings(
            environment="production",
            admin_test_mode=True,
            jwt_secret="a-unique-production-secret-with-more-than-32-characters",
            database_url="postgresql+psycopg://geo:strong-password@db.example.test/geointel",
        )


def test_local_admin_test_password_must_be_at_least_twelve_characters():
    with pytest.raises(ValidationError, match="LOCAL_ADMIN_PASSWORD"):
        Settings(admin_test_mode=True, local_admin_password="short")


def test_production_settings_reject_default_database_password():
    with pytest.raises(ValidationError, match="database password"):
        Settings(
            environment="production",
            jwt_secret="a-unique-production-secret-with-more-than-32-characters",
        )


def test_production_settings_accept_non_default_credentials():
    settings = Settings(
        environment="production",
        jwt_secret="a-unique-production-secret-with-more-than-32-characters",
        database_url="postgresql+psycopg://geo:strong-password@db.example.test/geointel",
    )

    assert settings.environment == "production"


def test_storage_defaults_to_local_private_storage():
    settings = Settings()

    assert settings.storage_backend == "local"
    assert settings.storage_root.name == "storage"


def test_scanned_pdf_ocr_is_optional_and_defaults_to_bengali_and_english():
    settings = Settings()

    assert settings.ocr_enabled is False
    assert settings.ocr_languages == "ben+eng"


def test_docling_pdf_processing_is_enabled_by_default():
    assert Settings().docling_enabled is True


def test_r2_storage_requires_all_credentials():
    with pytest.raises(ValidationError, match="R2_ENDPOINT_URL"):
        Settings(storage_backend="r2")
