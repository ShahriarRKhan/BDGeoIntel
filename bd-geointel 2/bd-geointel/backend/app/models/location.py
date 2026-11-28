from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.core.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class LocationGroup(Base):
    __tablename__ = "location_groups"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(48))
    creator_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    invitation_digest: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    invitation_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    invitation_revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    memberships: Mapped[list["LocationMembership"]] = relationship(
        back_populates="group", cascade="all, delete-orphan"
    )


class LocationMembership(Base):
    __tablename__ = "location_memberships"

    group_id: Mapped[UUID] = mapped_column(
        ForeignKey("location_groups.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    sharing: Mapped[bool] = mapped_column(Boolean, default=False)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    accuracy: Mapped[float | None] = mapped_column(Float)
    location_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    group: Mapped[LocationGroup] = relationship(back_populates="memberships")
    user: Mapped["User"] = relationship(back_populates="memberships")
