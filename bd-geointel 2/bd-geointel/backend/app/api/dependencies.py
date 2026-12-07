from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import decode_access_token, hash_password, verify_supabase_token
from app.models.user import User
from app.models.intelligence import Role, UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/token")
DbSession = Annotated[Session, Depends(get_db)]

ROLE_NAMES = (
    ("Super Admin", "Full administrative and role-management access."),
    ("Data Manager", "Upload, ingestion, source, and district-data management."),
    ("Reviewer", "Review and approve extracted intelligence."),
    ("Viewer", "Read assigned or public application data."),
)


def ensure_roles(db: DbSession) -> dict[str, Role]:
    roles: dict[str, Role] = {}
    for name, description in ROLE_NAMES:
        role = db.scalar(select(Role).where(Role.name == name))
        if role is None:
            role = Role(name=name, description=description)
            db.add(role)
            db.flush()
        roles[name] = role
    return roles


def assign_initial_roles(db: DbSession, user: User) -> None:
    roles = ensure_roles(db)
    super_admin_emails = {
        email.strip().lower()
        for email in get_settings().initial_super_admin_emails.split(",")
        if email.strip()
    }
    role_name = "Super Admin" if user.email.lower() in super_admin_emails else "Viewer"
    db.add(
        UserRole(
            user_id=user.id,
            role_id=roles[role_name].id,
            assigned_by_id=None,
        )
    )


def _provision_supabase_user(db: DbSession, token: str) -> User:
    settings = get_settings()
    if not (settings.supabase_url and settings.supabase_anon_key):
        raise ValueError("Invalid or expired access token.")

    identity = verify_supabase_token(token, settings)
    user = db.scalar(select(User).where(User.id == identity.user_id))
    if user is None:
        existing_email_user = db.scalar(select(User).where(User.email == identity.email))
        if existing_email_user is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "This email belongs to a different application account. "
                    "Contact an administrator to link your account."
                ),
            )
    if user is None:
        user = User(
            id=identity.user_id,
            email=identity.email,
            display_name=identity.display_name,
            password_hash=hash_password(token_urlsafe(48)),
        )
        db.add(user)
        try:
            db.flush()
            assign_initial_roles(db, user)
            db.commit()
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(User).where(User.id == identity.user_id))
            if user is None:
                raise ValueError("Unable to provision authenticated user.")
        else:
            db.refresh(user)
    return user


def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)],
    db: DbSession,
) -> User:
    try:
        user_id: UUID = decode_access_token(token)
    except ValueError as local_error:
        try:
            return _provision_supabase_user(db, token)
        except ValueError as supabase_error:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=str(local_error),
                headers={"WWW-Authenticate": "Bearer"},
            ) from supabase_error

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_user_roles(db: DbSession, user: User) -> list[str]:
    return list(
        db.scalars(
            select(Role.name)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user.id)
        )
    )


def require_roles(*allowed_roles: str):
    def dependency(db: DbSession, user: CurrentUser) -> User:
        roles = get_user_roles(db, user)
        if not set(allowed_roles).intersection(roles):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account does not have permission to perform this action.",
            )
        return user

    return Depends(dependency)


CurrentUser = Annotated[User, Depends(get_current_user)]
