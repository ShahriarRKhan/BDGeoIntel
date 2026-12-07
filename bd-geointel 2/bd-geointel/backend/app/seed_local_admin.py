from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import ensure_roles
from app.core.config import Settings, get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.intelligence import UserRole
from app.models.user import User


def seed_local_admin(db: Session, settings: Settings) -> bool:
    if not settings.admin_test_mode or settings.environment != "development":
        return False

    email = settings.local_admin_email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    created = user is None
    if user is None:
        user = User(
            email=email,
            display_name="Local Admin",
            password_hash=hash_password(
                settings.local_admin_password.get_secret_value()
            ),
        )
        db.add(user)
        db.flush()

    admin_role = ensure_roles(db)["Super Admin"]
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
    return created


def main() -> None:
    settings = get_settings()
    with SessionLocal() as db:
        created = seed_local_admin(db, settings)
    if created:
        print(f"Created local Super Admin account: {settings.local_admin_email}")


if __name__ == "__main__":
    main()
