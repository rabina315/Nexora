import asyncio
import json
import logging
from typing import Any

from google import genai

from app.core.config import Settings
from app.core.errors import ApiError
from app.schemas.interview import (
    AnswerEvaluation,
    DifficultyLevel,
    FinalScorecard,
    GeneratedQuestion,
)
from app.services.ai.prompt_utils import UNTRUSTED_CONTENT_INSTRUCTION, untrusted_xml

logger = logging.getLogger("hireai.interview")

MAX_GEMINI_ATTEMPTS = 3
RETRY_BASE_DELAY_SECONDS = 2
MAX_GEMINI_RESPONSE_CHARS = 100_000


def _is_transient_gemini_error(exc: Exception) -> bool:
    status_code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if status_code in {429, 503}:
        return True
    message = str(exc).upper()
    return any(token in message for token in ("429", "RESOURCE_EXHAUSTED", "503", "UNAVAILABLE"))


class GeminiMockInterviewer:
    """Gemini-backed interviewer for generating questions, evaluations, and scorecards."""

    def __init__(self, settings: Settings, client: object | None = None) -> None:
        key = settings.gemini_api_key.get_secret_value() if settings.gemini_api_key else ""
        if not key:
            raise ApiError(503, "AI_NOT_CONFIGURED", "Mock interview AI is not configured")
        self.settings = settings
        self.client = client or genai.Client(api_key=key)
        self.model = settings.gemini_model

    async def _generate_json(self, prompt: str, schema_cls: type[Any]) -> Any:
        try:
            return await asyncio.wait_for(
                self._generate_json_with_retries(prompt, schema_cls),
                timeout=self.settings.gemini_timeout_seconds,
            )
        except asyncio.TimeoutError as exc:
            logger.warning(
                "Gemini mock interview timed out (model=%s)",
                self.model,
            )
            raise ApiError(
                502,
                "AI_PROVIDER_ERROR",
                "Mock interview provider is temporarily unavailable",
            ) from exc

    async def _generate_json_with_retries(
        self, prompt: str, schema_cls: type[Any]
    ) -> Any:
        for attempt in range(MAX_GEMINI_ATTEMPTS):
            try:
                response = await self.client.aio.models.generate_content(
                    model=self.model,
                    contents=prompt,
                    config={
                        "response_mime_type": "application/json",
                        "response_json_schema": schema_cls.model_json_schema(),
                        "system_instruction": UNTRUSTED_CONTENT_INSTRUCTION,
                    },
                )
                raw = response.text
                if not raw or len(raw) > MAX_GEMINI_RESPONSE_CHARS:
                    raise ValueError("Gemini response is empty or too large")
                return schema_cls.model_validate(json.loads(raw), strict=True)
            except ApiError:
                raise
            except Exception as exc:
                if _is_transient_gemini_error(exc) and attempt < MAX_GEMINI_ATTEMPTS - 1:
                    delay = RETRY_BASE_DELAY_SECONDS * (2 ** attempt)
                    logger.warning(
                        "Transient Gemini mock interview error (model=%s, attempt=%s/%s); retrying in %ss: %s",
                        self.model,
                        attempt + 1,
                        MAX_GEMINI_ATTEMPTS,
                        delay,
                        type(exc).__name__,
                    )
                    await asyncio.sleep(delay)
                    continue
                logger.warning(
                    "Gemini mock interview failed (model=%s, error_type=%s)",
                    self.model,
                    type(exc).__name__,
                )
                raise ApiError(502, "AI_PROVIDER_ERROR", "Mock interview provider is temporarily unavailable") from exc

    async def generate_first_question(
        self,
        *,
        role_title: str,
        difficulty: DifficultyLevel,
        question_count: int,
        resume_text: str | None,
    ) -> GeneratedQuestion:
        resume_block = (
            f"\n{untrusted_xml('candidate_resume_data', resume_text, max_chars=4000)}\n"
            if resume_text
            else "\nNo resume was provided; tailor the question to the role and level.\n"
        )
        prompt = (
            f"{UNTRUSTED_CONTENT_INSTRUCTION}\n"
            f"You are an expert technical and behavioral interviewer conducting a {difficulty}-level "
            f"mock interview for a {untrusted_xml('target_role', role_title, max_chars=120)} "
            f"role ({question_count} questions total).\n"
            f"{resume_block}\n"
            "Generate the opening interview question (Question 1). Make it clear, focused, and realistic "
            "for the target role and seniority. Also provide a short 1-4 word topic label."
        )
        return await self._generate_json(prompt, GeneratedQuestion)

    async def evaluate_and_advance(
        self,
        *,
        role_title: str,
        difficulty: DifficultyLevel,
        question_count: int,
        resume_text: str | None,
        previous_turns: list[dict[str, Any]],
        current_question: str,
        answer_text: str,
        needs_next_question: bool,
    ) -> AnswerEvaluation:
        history_lines = "\n".join(
            "<turn>"
            + untrusted_xml("topic", str(turn.get("topic", "")), max_chars=120)
            + untrusted_xml("question", str(turn.get("question", "")), max_chars=2000)
            + untrusted_xml("answer", str(turn.get("answer", "")), max_chars=8000)
            + "</turn>"
            for turn in previous_turns
        )[:20_000]
        resume_hint = (
            f"\n{untrusted_xml('candidate_resume_data', resume_text, max_chars=2500)}\n"
            if resume_text
            else ""
        )
        next_instruction = (
            f"Then generate Question {len(previous_turns) + 2} of {question_count} in `next_question` "
            "and a short label in `next_topic`. Build naturally on the candidate's background or previous "
            "answers without repeating earlier topics."
            if needs_next_question
            else "This was the final question, so set `next_question` and `next_topic` to null."
        )
        prompt = (
            f"{UNTRUSTED_CONTENT_INSTRUCTION}\n"
            f"You are evaluating a {difficulty}-level "
            f"{untrusted_xml('target_role', role_title, max_chars=120)} mock interview.\n"
            f"{resume_hint}"
            f"<previous_turns>{history_lines or 'None'}</previous_turns>\n\n"
            f"{untrusted_xml('current_question', current_question, max_chars=2000)}\n"
            f"{untrusted_xml('candidate_answer', answer_text, max_chars=8000)}\n"
            "Score the candidate's answer from 0 to 100 based on clarity, technical accuracy, depth, and relevance. "
            "Provide concise, constructive feedback (2-4 sentences) highlighting what was strong and what was missing. "
            f"{next_instruction}"
        )
        return await self._generate_json(prompt, AnswerEvaluation)

    async def generate_scorecard(
        self,
        *,
        role_title: str,
        difficulty: DifficultyLevel,
        turns: list[dict[str, Any]],
    ) -> FinalScorecard:
        transcript = "\n\n".join(
            "<turn>"
            + untrusted_xml("topic", str(turn.get("topic", "")), max_chars=120)
            + untrusted_xml("question", str(turn.get("question", "")), max_chars=2000)
            + untrusted_xml("answer", str(turn.get("answer", "")), max_chars=8000)
            + untrusted_xml("feedback", str(turn.get("feedback", "")), max_chars=2000)
            + "</turn>"
            for turn in turns
        )[:30_000]
        prompt = (
            f"{UNTRUSTED_CONTENT_INSTRUCTION}\n"
            f"You have completed a {difficulty}-level "
            f"{untrusted_xml('target_role', role_title, max_chars=120)} mock interview.\n"
            f"<interview_transcript>{transcript}</interview_transcript>\n\n"
            "Produce a final scorecard with:\n"
            "- `overall_score` (0-100 reflecting overall performance across all questions)\n"
            "- `summary` (concise overall assessment)\n"
            "- `strengths` (2-5 specific bullet points)\n"
            "- `improvements` (2-5 actionable bullet points)"
        )
        return await self._generate_json(prompt, FinalScorecard)
