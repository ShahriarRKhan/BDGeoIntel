import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "BD GeoIntel API"
    environment: str = "development"
    database_url: str = (
        "postgresql+psycopg://geointel:geointel@localhost:5432/geointel"
    )
    redis_url: str = "redis://localhost:6379/0"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    jwt_secret: str = "local-development-only-secret-change-before-deploy"
    access_token_minutes: int = 30
    supabase_url: str | None = None
    supabase_anon_key: str | None = None
    admin_test_mode: bool = False
    local_admin_email: str = "admin@geointel.local"
    local_admin_password: SecretStr = SecretStr("Admin123!Secure")
    max_upload_file_bytes: int = 25 * 1024 * 1024
    storage_backend: Literal["local", "r2"] = "local"
    storage_root: Path = Path("./storage")
    ocr_enabled: bool = False
    ocr_languages: str = "ben+eng"
    docling_enabled: bool = True
    initial_super_admin_emails: str = ""
    ai_base_url: str | None = None
    ai_api_key: SecretStr | None = None
    ai_model: str | None = None
    ilovepdf_public_key: str | None = None
    ilovepdf_secret_key: SecretStr | None = None
    ilovepdf_ocr_enabled: bool = False
    ilovepdf_ai_enabled: bool = False
    ilovepdf_monthly_credit_limit: int = 2500
    r2_endpoint_url: str | None = None
    r2_bucket: str | None = None
    r2_region: str = "auto"
    r2_access_key_id: SecretStr | None = None
    r2_secret_access_key: SecretStr | None = None

    @model_validator(mode="after")
    def require_production_secret(self):
        if self.max_upload_file_bytes <= 0:
            raise ValueError("MAX_UPLOAD_FILE_BYTES must be positive.")
        if self.ilovepdf_monthly_credit_limit <= 0:
            raise ValueError("ILOVEPDF_MONTHLY_CREDIT_LIMIT must be positive.")
        if (self.ilovepdf_ocr_enabled or self.ilovepdf_ai_enabled) and (
            self.ilovepdf_secret_key is None
            or not self.ilovepdf_secret_key.get_secret_value().strip()
        ):
            raise ValueError(
                "ILOVEPDF_SECRET_KEY is required when iLovePDF processing is enabled."
            )
        if self.environment == "production" and len(self.jwt_secret) < 32:
            raise ValueError("JWT_SECRET must be at least 32 characters in production.")
        if self.environment == "production" and self.jwt_secret.startswith(
            "local-development-only"
        ):
            raise ValueError("Set a unique JWT_SECRET in production.")
        if self.admin_test_mode and self.environment != "development":
            raise ValueError(
                "ADMIN_TEST_MODE can only be enabled when ENVIRONMENT=development."
            )
        if self.admin_test_mode:
            local_admin_email = self.local_admin_email.strip().lower()
            local_admin_password = self.local_admin_password.get_secret_value()
            if not re.fullmatch(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", local_admin_email):
                raise ValueError("LOCAL_ADMIN_EMAIL must be a valid email address.")
            if len(local_admin_password) < 12:
                raise ValueError("LOCAL_ADMIN_PASSWORD must be at least 12 characters.")
        if self.environment == "production" and make_url(
            self.database_url
        ).password == "geointel":
            raise ValueError("Set a non-default database password in production.")
        if self.storage_backend == "r2":
            required_values = {
                "R2_ENDPOINT_URL": self.r2_endpoint_url,
                "R2_BUCKET": self.r2_bucket,
                "R2_ACCESS_KEY_ID": (
                    self.r2_access_key_id.get_secret_value()
                    if self.r2_access_key_id
                    else None
                ),
                "R2_SECRET_ACCESS_KEY": (
                    self.r2_secret_access_key.get_secret_value()
                    if self.r2_secret_access_key
                    else None
                ),
            }
            missing_values = [
                name for name, value in required_values.items()
                if not value or not value.strip()
            ]
            if missing_values:
                raise ValueError(
                    "R2 storage requires: " + ", ".join(missing_values) + "."
                )
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
