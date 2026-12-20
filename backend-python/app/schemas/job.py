from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

JobStatus = Literal["DRAFT", "ACTIVE", "CLOSED", "EXPIRED"]
ExperienceLevel = Literal["ENTRY", "MID", "SENIOR", "LEAD"]
EmploymentType = Literal["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT"]
WorkMode = Literal["REMOTE", "HYBRID", "ONSITE"]


class JobFields(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=3, max_length=160)
    companyName: str = Field(min_length=2, max_length=160)
    description: str = Field(min_length=30, max_length=12000)
    requiredSkills: list[str] = Field(min_length=1, max_length=50)
    preferredSkills: list[str] = Field(default_factory=list, max_length=50)
    experienceLevel: ExperienceLevel
    location: str = Field(min_length=2, max_length=160)
    employmentType: EmploymentType
    workMode: WorkMode
    salaryMin: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    salaryMax: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    education: str | None = Field(default=None, max_length=500)
    deadline: datetime

    @field_validator("salaryMin", "salaryMax", "education", mode="before")
    @classmethod
    def reject_explicit_nulls(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Field cannot be null")
        return value

    @field_validator("title", "companyName", "description", "location", "currency", "education", mode="before")
    @classmethod
    def trim_strings(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.upper()

    @field_validator("requiredSkills", "preferredSkills", mode="before")
    @classmethod
    def trim_skill_values(cls, values: Any) -> Any:
        return [value.strip() if isinstance(value, str) else value for value in values] if isinstance(values, list) else values

    @field_validator("requiredSkills", "preferredSkills")
    @classmethod
    def validate_skill_values(cls, values: list[str]) -> list[str]:
        if any(not value or len(value) > 80 for value in values):
            raise ValueError("Skills must contain 1 to 80 characters")
        return values

    @model_validator(mode="after")
    def validate_salary_order(self) -> "JobFields":
        if self.salaryMin is not None and self.salaryMax is not None and self.salaryMin > self.salaryMax:
            raise ValueError("salaryMax must be greater than or equal to salaryMin")
        return self


class JobCreate(JobFields):
    status: JobStatus = "DRAFT"

    @model_validator(mode="after")
    def deadline_must_be_future(self) -> "JobCreate":
        deadline = self.deadline
        if deadline.tzinfo is None:
            deadline = deadline.replace(tzinfo=timezone.utc)
        if deadline <= datetime.now(timezone.utc):
            raise ValueError("Deadline must be in the future")
        return self


class JobUpdate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str | None = Field(default=None, min_length=3, max_length=160)
    companyName: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, min_length=30, max_length=12000)
    requiredSkills: list[str] | None = Field(default=None, min_length=1, max_length=50)
    preferredSkills: list[str] | None = Field(default=None, max_length=50)
    experienceLevel: ExperienceLevel | None = None
    location: str | None = Field(default=None, min_length=2, max_length=160)
    employmentType: EmploymentType | None = None
    workMode: WorkMode | None = None
    salaryMin: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    salaryMax: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    education: str | None = Field(default=None, max_length=500)
    deadline: datetime | None = None
    status: JobStatus | None = None

    @field_validator(
        "title", "companyName", "description", "requiredSkills", "preferredSkills",
        "experienceLevel", "location", "employmentType", "workMode", "salaryMin",
        "salaryMax", "currency", "education", "deadline", "status", mode="before"
    )
    @classmethod
    def reject_explicit_nulls(cls, value: Any) -> Any:
        if value is None:
            raise ValueError("Field cannot be null")
        return value

    @field_validator(
        "title", "companyName", "description", "location", "currency", "education", mode="before"
    )
    @classmethod
    def trim_strings(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        return value.upper() if value else value

    @field_validator("requiredSkills", "preferredSkills", mode="before")
    @classmethod
    def trim_skill_values(cls, values: Any) -> Any:
        return [value.strip() if isinstance(value, str) else value for value in values] if isinstance(values, list) else values

    @field_validator("requiredSkills", "preferredSkills")
    @classmethod
    def validate_skill_values(cls, values: list[str] | None) -> list[str] | None:
        if values is not None and any(not value or len(value) > 80 for value in values):
            raise ValueError("Skills must contain 1 to 80 characters")
        return values

    @model_validator(mode="after")
    def validate_salary_pair(self) -> "JobUpdate":
        if self.salaryMin is not None and self.salaryMax is not None and self.salaryMin > self.salaryMax:
            raise ValueError("salaryMax must be greater than or equal to salaryMin")
        return self


class JobStatusUpdate(BaseModel):
    status: JobStatus
