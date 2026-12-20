from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

UserRole = Literal["candidate", "recruiter", "admin"]
PublicRegistrationRole = Literal["candidate", "recruiter"]


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    role: PublicRegistrationRole

    @field_validator("name", mode="before")
    @classmethod
    def trim_name(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("password")
    @classmethod
    def require_letter_and_digit(cls, value: str) -> str:
        if not any(char in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ" for char in value) or not any(
            char in "0123456789" for char in value
        ):
            raise ValueError("Password must contain a letter and a number")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class PublicUser(BaseModel):
    id: str
    name: str
    email: str
    role: UserRole
    isActive: bool
    createdAt: datetime
    updatedAt: datetime


class AuthData(BaseModel):
    user: PublicUser
    token: str


class AuthSuccessResponse(BaseModel):
    success: Literal[True] = True
    data: AuthData


class UserSuccessResponse(BaseModel):
    success: Literal[True] = True
    data: dict[str, PublicUser]


class MessageSuccessResponse(BaseModel):
    success: Literal[True] = True
    data: dict[str, str]


class ErrorEnvelope(BaseModel):
    success: Literal[False] = False
    error: dict[str, object]
