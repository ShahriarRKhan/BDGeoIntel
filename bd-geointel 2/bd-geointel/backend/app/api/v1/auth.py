import re
from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import (
    CurrentUser,
    DbSession,
    get_user_roles,
    require_roles,
)
from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, verify_password
from app.models.intelligence import Role, UserRole
from app.models.user import User
from app.schemas.auth import RoleAssignment, TokenRead, UserAdminRead, UserCreate, UserRead

router = APIRouter(prefix="/auth", tags=["authentication"])
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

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


def ensure_viewer_role(db: DbSession, user: User) -> list[str]:
    roles = get_user_roles(db, user)
    if roles:
        return roles
    role_map = ensure_roles(db)
    db.add(
        UserRole(
            user_id=user.id,
            role_id=role_map["Viewer"].id,
            assigned_by_id=None,
        )
    )
    db.commit()
    return ["Viewer"]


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


def sync_initial_super_admins(db: DbSession) -> int:
    roles = ensure_roles(db)
    emails = {
        email.strip().lower()
        for email in get_settings().initial_super_admin_emails.split(",")
        if email.strip()
    }
    assigned = 0
    if emails:
        users = db.scalars(select(User).where(User.email.in_(emails))).all()
        for user in users:
            existing = db.scalar(
                select(UserRole).where(
                    UserRole.user_id == user.id,
                    UserRole.role_id == roles["Super Admin"].id,
                )
            )
            if existing is None:
                db.add(
                    UserRole(
                        user_id=user.id,
                        role_id=roles["Super Admin"].id,
                        assigned_by_id=None,
                    )
                )
                assigned += 1
    db.commit()
    return assigned


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: DbSession) -> UserRead:
    email = payload.email.strip().lower()
    display_name = payload.display_name.strip()
    if not EMAIL_PATTERN.fullmatch(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if not display_name:
        raise HTTPException(status_code=422, detail="Display name cannot be blank.")
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = User(
        email=email,
        display_name=display_name,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.flush()
        assign_initial_roles(db, user)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        ) from error
    db.refresh(user)
    return UserRead(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        roles=get_user_roles(db, user),
    )


@router.post("/token", response_model=TokenRead)
def login(
    db: DbSession,
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
) -> TokenRead:
    email = form.username.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(form.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    initial_super_admin_emails = {
        email.strip().lower()
        for email in get_settings().initial_super_admin_emails.split(",")
        if email.strip()
    }
    if user.email.lower() in initial_super_admin_emails:
        roles = ensure_roles(db)
        existing = db.scalar(
            select(UserRole).where(
                UserRole.user_id == user.id,
                UserRole.role_id == roles["Super Admin"].id,
            )
        )
        if existing is None:
            db.add(
                UserRole(
                    user_id=user.id,
                    role_id=roles["Super Admin"].id,
                    assigned_by_id=None,
                )
            )
            db.commit()
    return TokenRead(access_token=create_access_token(user.id))


@router.post("/test-admin", response_model=TokenRead)
def create_local_admin_test_session(db: DbSession) -> TokenRead:
    settings = get_settings()
    if not settings.admin_test_mode or settings.environment != "development":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Local admin test mode is disabled.",
        )

    email = "admin-test@localhost.invalid"
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            email=email,
            display_name="Local Admin Test",
            password_hash=hash_password(token_urlsafe(48)),
        )
        db.add(user)
        db.flush()

    roles = ensure_roles(db)
    admin_role = roles["Super Admin"]
    assignment = db.scalar(
        select(UserRole).where(
            UserRole.user_id == user.id,
            UserRole.role_id == admin_role.id,
        )
    )
    if assignment is None:
        db.add(
            UserRole(
                user_id=user.id,
                role_id=admin_role.id,
                assigned_by_id=None,
            )
        )
    db.commit()
    return TokenRead(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserRead)
def read_current_user(user: CurrentUser, db: DbSession) -> UserRead:
    return UserRead(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        roles=ensure_viewer_role(db, user),
    )


@router.get("/users", response_model=list[UserAdminRead])
def list_users(
    db: DbSession,
    _admin: Annotated[User, require_roles("Super Admin")],
) -> list[UserAdminRead]:
    users = list(db.scalars(select(User).order_by(User.created_at, User.email)))
    return [
        UserAdminRead(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            roles=get_user_roles(db, user),
        )
        for user in users
    ]


@router.put("/users/{user_id}/roles", response_model=UserAdminRead)
def assign_roles(
    user_id: UUID,
    payload: RoleAssignment,
    db: DbSession,
    admin: Annotated[User, require_roles("Super Admin")],
) -> UserAdminRead:
    target = db.scalar(select(User).where(User.id == user_id))
    if target is None:
        raise HTTPException(status_code=404, detail="User is unavailable.")

    requested_roles = {role.strip() for role in payload.roles if role.strip()}
    valid_roles = set(name for name, _description in ROLE_NAMES)
    unknown_roles = requested_roles - valid_roles
    if unknown_roles:
        raise HTTPException(
            status_code=422,
            detail="Unknown role: " + ", ".join(sorted(unknown_roles)),
        )

    roles = ensure_roles(db)
    super_admin_role = roles["Super Admin"]
    if "Super Admin" not in requested_roles:
        remaining_super_admins = db.scalar(
            select(Role.id)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(
                Role.name == "Super Admin",
                UserRole.user_id != target.id,
            )
            .limit(1)
        )
        target_is_super_admin = db.scalar(
            select(UserRole.user_id).where(
                UserRole.user_id == target.id,
                UserRole.role_id == super_admin_role.id,
            )
        )
        if target_is_super_admin is not None and remaining_super_admins is None:
            raise HTTPException(
                status_code=409,
                detail="At least one Super Admin must remain assigned.",
            )
    db.query(UserRole).where(UserRole.user_id == target.id).delete(
        synchronize_session=False
    )
    for role_name in sorted(requested_roles):
        db.add(
            UserRole(
                user_id=target.id,
                role_id=roles[role_name].id,
                assigned_by_id=admin.id,
            )
        )
    db.commit()
    db.expire_all()
    return UserAdminRead(
        id=target.id,
        email=target.email,
        display_name=target.display_name,
        roles=get_user_roles(db, target),
    )
