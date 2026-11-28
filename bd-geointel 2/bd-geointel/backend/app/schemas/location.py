from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class GroupCreate(BaseModel):
    name: str = Field(min_length=1, max_length=48)


class GroupJoin(BaseModel):
    invitation_code: str = Field(min_length=20, max_length=128)


class SharingUpdate(BaseModel):
    enabled: bool


class LocationUpdate(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0, le=100_000)


class MemberRead(BaseModel):
    user_id: UUID
    display_name: str
    sharing: bool
    location_status: str
    latitude: float | None
    longitude: float | None
    accuracy: float | None
    location_updated_at: datetime | None


class GroupRead(BaseModel):
    id: UUID
    revision: int
    name: str
    creator_id: UUID
    created_at: datetime
    expires_at: datetime
    invitation_expires_at: datetime
    invitation_revoked: bool
    members: list[MemberRead]


class GroupCreated(GroupRead):
    invitation_code: str
