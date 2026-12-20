import asyncio
import json
import logging

from google import genai

from app.core.config import Settings
from app.core.errors import ApiError
from app.schemas.analysis import ResumeAnalysisResult
from app.services.ai.base import BaseResumeAnalyzer
from app.services.ai.prompt_utils import UNTRUSTED_CONTENT_INSTRUCTION, untrusted_xml

logger = logging.getLogger("hireai.gemini")

PROMPT_VERSION = "resume-analysis-v1"
MAX_GEMINI_RESPONSE_CHARS = 100_000


def build_prompt(text: str) -> str:
    return f"""Review only the resume text between the markers. Do not invent facts or infer protected traits. Give specific, evidence-based, constructive feedback. Return a JSON object matching the supplied schema. Skills should list skills explicitly present; matchedSkills should agree with skills; missingSkills should be based only on stated career targets; improvements should be actionable suggestions.

{UNTRUSTED_CONTENT_INSTRUCTION}
{untrusted_xml("candidate_resume_data", text, max_chars=40_000)}"""


class GeminiResumeAnalyzer(BaseResumeAnalyzer):
    def __init__(self, settings: Settings, client: object | None = None) -> None:
        key = settings.gemini_api_key.get_secret_value() if settings.gemini_api_key else ""
        if not key:
            raise ApiError(503, "AI_NOT_CONFIGURED", "Resume analysis is not configured")
        self.settings = settings
        self.client = client or genai.Client(api_key=key)
        self.model = settings.gemini_model

    async def analyze(self, resume_text: str) -> tuple[ResumeAnalysisResult, str, str]:
        try:
            response = await asyncio.wait_for(
                self.client.aio.models.generate_content(
                    model=self.model,
                    contents=build_prompt(resume_text),
                    config={
                        "response_mime_type": "application/json",
                        "response_json_schema": ResumeAnalysisResult.model_json_schema(),
                        "system_instruction": UNTRUSTED_CONTENT_INSTRUCTION,
                    },
                ),
                timeout=self.settings.gemini_timeout_seconds,
            )
            raw = response.text
            if not raw or len(raw) > MAX_GEMINI_RESPONSE_CHARS:
                raise ValueError("Gemini response is empty or too large")
            result = ResumeAnalysisResult.model_validate(json.loads(raw), strict=True)
            return result, "gemini", self.model
        except ApiError:
            raise
        except Exception as exc:
            logger.warning(
                "Gemini resume analysis failed (model=%s, error_type=%s)",
                self.model,
                type(exc).__name__,
            )
            # Rate limits and provider failures intentionally share the established safe 502 response.
            raise ApiError(502, "AI_PROVIDER_ERROR", "Resume analysis provider is temporarily unavailable") from exc
