from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class UserCreate(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    display_name: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=10, max_length=128)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    roles: list[str] = Field(default_factory=list)


class TokenRead(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenSubject(BaseModel):
    sub: UUID


class RoleAssignment(BaseModel):
    roles: list[str] = Field(min_length=1)


class UserAdminRead(UserRead):
    pass
