from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


DifficultyLevel = Literal["Junior", "Mid", "Senior"]


class StartInterviewRequest(BaseModel):
    role_title: str = Field(min_length=2, max_length=120)
    difficulty: DifficultyLevel = "Mid"
    resume_id: str | None = None
    question_count: int = Field(default=5, ge=1, le=10)

    @field_validator("role_title")
    @classmethod
    def clean_role_title(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("role_title must contain at least 2 characters")
        return cleaned

    @field_validator("resume_id")
    @classmethod
    def normalize_resume_id(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AnswerInterviewRequest(BaseModel):
    answer_text: str = Field(min_length=1, max_length=8000)

    @field_validator("answer_text")
    @classmethod
    def clean_answer_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("answer_text cannot be empty")
        return cleaned


class GeneratedQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=5, max_length=2000)
    topic: str = Field(min_length=1, max_length=120)


class AnswerEvaluation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    score: int = Field(ge=0, le=100)
    feedback: str = Field(min_length=1, max_length=2000)
    next_question: str | None = Field(default=None, max_length=2000)
    next_topic: str | None = Field(default=None, max_length=120)


class FinalScorecard(BaseModel):
    model_config = ConfigDict(extra="forbid")

    overall_score: int = Field(ge=0, le=100)
    summary: str = Field(min_length=1, max_length=3000)
    strengths: list[str] = Field(min_length=1, max_length=10)
    improvements: list[str] = Field(min_length=1, max_length=10)
