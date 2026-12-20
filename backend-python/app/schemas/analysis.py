from pydantic import BaseModel, ConfigDict, Field, field_validator


def _bullets() -> list[str]:
    return Field(max_length=30)


class ResumeAnalysisRequest(BaseModel):
    resumeId: str = Field(pattern=r"^[a-fA-F0-9]{24}$")


class ResumeAnalysisResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Legacy frontend/Mongo contract; requested names are additive aliases.
    overallScore: int = Field(ge=0, le=100)
    summary: str = Field(min_length=1, max_length=3000)
    skills: list[str] = _bullets()
    strengths: list[str] = _bullets()
    weaknesses: list[str] = _bullets()
    missingSkills: list[str] = _bullets()
    experienceAnalysis: str = Field(min_length=1, max_length=3000)
    projectAnalysis: str = Field(min_length=1, max_length=3000)
    educationAnalysis: str = Field(min_length=1, max_length=3000)
    suggestions: list[str] = _bullets()
    atsSuggestions: list[str] = _bullets()
    matchedSkills: list[str] = _bullets()
    improvements: list[str] = _bullets()

    @field_validator("skills", "strengths", "weaknesses", "missingSkills", "suggestions", "atsSuggestions", "matchedSkills", "improvements")
    @classmethod
    def validate_items(cls, items: list[str]) -> list[str]:
        cleaned = [item.strip() for item in items]
        if any(not item or len(item) > 500 for item in cleaned):
            raise ValueError("Analysis list items must contain 1 to 500 characters")
        return cleaned

