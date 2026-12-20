from typing import Any
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _trim_optional(value: Any) -> Any:
    return value.strip() if isinstance(value, str) else value


def _validate_optional_url(value: str | None) -> str | None:
    if value in (None, ""):
        return value
    parsed = urlparse(value)
    if not parsed.scheme or not parsed.netloc:
        raise ValueError("Enter a valid URL")
    if len(value) > 500:
        raise ValueError("URL must be 500 characters or fewer")
    return value


class EducationInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    institution: str = Field(min_length=1, max_length=200)
    degree: str = Field(min_length=1, max_length=160)
    fieldOfStudy: str | None = Field(default=None, max_length=160)
    startYear: int | None = Field(default=None, ge=1900, le=2100)
    endYear: int | None = Field(default=None, ge=1900, le=2100)

    @field_validator("fieldOfStudy", "startYear", "endYear", mode="before")
    @classmethod
    def reject_explicit_nulls(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Field cannot be null")
        return value

    @field_validator("institution", "degree", "fieldOfStudy", mode="before")
    @classmethod
    def trim_strings(cls, value: Any) -> Any:
        return _trim_optional(value)


class ExperienceInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    company: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=160)
    startDate: str | None = Field(default=None, max_length=20)
    endDate: str | None = Field(default=None, max_length=20)
    description: str | None = Field(default=None, max_length=3000)

    @field_validator("startDate", "endDate", "description", mode="before")
    @classmethod
    def reject_explicit_nulls(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Field cannot be null")
        return value

    @field_validator("company", "title", "startDate", "endDate", "description", mode="before")
    @classmethod
    def trim_strings(cls, value: Any) -> Any:
        return _trim_optional(value)


class ProjectInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=3000)
    url: str | None = Field(default=None, max_length=500)
    technologies: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("description", "url", mode="before")
    @classmethod
    def reject_explicit_nulls(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Field cannot be null")
        return value

    @field_validator("name", "description", "url", mode="before")
    @classmethod
    def trim_strings(cls, value: Any) -> Any:
        return _trim_optional(value)

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        return _validate_optional_url(value)

    @field_validator("technologies", mode="before")
    @classmethod
    def trim_technologies(cls, values: Any) -> Any:
        return [_trim_optional(value) for value in values] if isinstance(values, list) else values

    @field_validator("technologies")
    @classmethod
    def validate_technologies(cls, values: list[str]) -> list[str]:
        if any(not value or len(value) > 80 for value in values):
            raise ValueError("Technologies must contain 1 to 80 characters")
        return values


class CandidateProfileInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    fullName: str = Field(min_length=2, max_length=100)
    phone: str | None = Field(default=None, max_length=30)
    location: str | None = Field(default=None, max_length=160)
    bio: str | None = Field(default=None, max_length=2000)
    avatarUrl: str | None = Field(default=None, max_length=500)
    skills: list[str] = Field(default_factory=list, max_length=50)
    education: list[EducationInput] = Field(default_factory=list, max_length=20)
    experience: list[ExperienceInput] = Field(default_factory=list, max_length=20)
    projects: list[ProjectInput] = Field(default_factory=list, max_length=30)
    linkedinUrl: str | None = Field(default=None, max_length=500)
    githubUrl: str | None = Field(default=None, max_length=500)
    portfolioUrl: str | None = Field(default=None, max_length=500)
    targetJobRole: str | None = Field(default=None, max_length=160)

    @field_validator(
        "phone", "location", "bio", "avatarUrl", "linkedinUrl", "githubUrl",
        "portfolioUrl", "targetJobRole", mode="before"
    )
    @classmethod
    def reject_explicit_nulls(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Field cannot be null")
        return value

    @field_validator(
        "fullName", "phone", "location", "bio", "avatarUrl", "linkedinUrl",
        "githubUrl", "portfolioUrl", "targetJobRole", mode="before"
    )
    @classmethod
    def trim_strings(cls, value: Any) -> Any:
        return _trim_optional(value)

    @field_validator("avatarUrl", "linkedinUrl", "githubUrl", "portfolioUrl")
    @classmethod
    def validate_urls(cls, value: str | None) -> str | None:
        return _validate_optional_url(value)

    @field_validator("skills", mode="before")
    @classmethod
    def trim_skills(cls, values: Any) -> Any:
        return [_trim_optional(value) for value in values] if isinstance(values, list) else values

    @field_validator("skills")
    @classmethod
    def validate_skills(cls, values: list[str]) -> list[str]:
        if any(not value or len(value) > 80 for value in values):
            raise ValueError("Skills must contain 1 to 80 characters")
        return values

    def to_mongo(self) -> dict[str, Any]:
        return self.model_dump(exclude_none=True)
