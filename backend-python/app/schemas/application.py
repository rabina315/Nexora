from typing import Literal
from pydantic import BaseModel, Field, field_validator

ApplicationStatus = Literal["APPLIED", "SHORTLISTED", "INTERVIEW", "REJECTED", "HIRED", "WITHDRAWN"]
RecruiterStatus = Literal["SHORTLISTED", "INTERVIEW", "REJECTED", "HIRED"]


class CreateApplicationRequest(BaseModel):
    jobId: str = Field(pattern=r"^[a-fA-F0-9]{24}$")
    resumeId: str = Field(pattern=r"^[a-fA-F0-9]{24}$")
    coverLetter: str | None = Field(default=None, max_length=5000)

    @field_validator("coverLetter", mode="before")
    @classmethod
    def trim_cover_letter(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("coverLetter cannot be null")
        return value.strip() if value is not None else None


class ApplicationStatusUpdate(BaseModel):
    status: RecruiterStatus
    recruiterNotes: str | None = Field(default=None, max_length=5000)

    @field_validator("recruiterNotes", mode="before")
    @classmethod
    def trim_notes(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("recruiterNotes cannot be null")
        return value.strip() if value is not None else None

