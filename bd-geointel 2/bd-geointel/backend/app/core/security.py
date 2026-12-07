from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from uuid import UUID

import httpx
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import Settings, get_settings

ALGORITHM = "HS256"
password_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")


@dataclass(frozen=True)
class SupabaseIdentity:
    user_id: UUID
    email: str
    display_name: str


def hash_password(password: str) -> str:
    return password_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return password_context.verify(password, password_hash)


def create_access_token(user_id: UUID) -> str:
    settings = get_settings()
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_minutes)
    return jwt.encode(
        {"sub": str(user_id), "exp": expires},
        settings.jwt_secret,
        algorithm=ALGORITHM,
    )


def decode_access_token(token: str) -> UUID:
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[ALGORITHM])
        subject = payload.get("sub")
        if not isinstance(subject, str):
            raise ValueError("Invalid token subject")
        return UUID(subject)
    except (JWTError, ValueError) as error:
        raise ValueError("Invalid or expired access token.") from error


def _extract_display_name(email: str, metadata: object) -> str:
    if isinstance(metadata, dict):
        for key in ("display_name", "full_name", "name"):
            candidate = metadata.get(key)
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip()[:40]
    local_part = email.split("@", 1)[0].strip() or "GeoIntel User"
    return local_part[:40]


def verify_supabase_token(token: str, settings: Settings | None = None) -> SupabaseIdentity:
    active_settings = settings or get_settings()
    if not active_settings.supabase_url or not active_settings.supabase_anon_key:
        raise ValueError("Supabase token verification is not configured.")

    url = f"{active_settings.supabase_url.rstrip('/')}/auth/v1/user"
    headers = {
        "Authorization": f"Bearer {token}",
        "apikey": active_settings.supabase_anon_key,
    }
    try:
        response = httpx.get(url, headers=headers, timeout=5.0)
    except httpx.HTTPError as error:
        raise ValueError("Unable to verify Supabase access token.") from error

    if response.status_code != 200:
        raise ValueError("Invalid or expired access token.")

    data = response.json()
    subject = data.get("id")
    email = data.get("email")
    confirmed_at = data.get("email_confirmed_at") or data.get("confirmed_at")
    if (
        not isinstance(subject, str)
        or not isinstance(email, str)
        or not email.strip()
        or not isinstance(confirmed_at, str)
        or not confirmed_at.strip()
    ):
        raise ValueError("A confirmed Supabase email address is required.")

    clean_email = email.strip().lower()
    return SupabaseIdentity(
        user_id=UUID(subject),
        email=clean_email,
        display_name=_extract_display_name(clean_email, data.get("user_metadata")),
    )
