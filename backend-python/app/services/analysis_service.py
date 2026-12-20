import asyncio
import logging
from datetime import datetime
from typing import Any

from bson import ObjectId

from app.core.config import Settings
from app.core.errors import ApiError
from app.core.serialization import serialize_document
from app.repositories.analysis_repo import AnalysisRepository
from app.repositories.resume_repo import ResumeRepository
from app.schemas.analysis import ResumeAnalysisResult
from app.services.ai.base import BaseResumeAnalyzer
from app.services.ai.gemini import GeminiResumeAnalyzer
from app.services.pdf_security import (
    MAX_RESUME_TEXT_LENGTH,
    PdfValidationError,
    extract_validated_pdf_text,
)
from app.services.rate_limiter import MongoRateLimiter, RateLimitRule
from app.services.resume_service import resume_file_path

logger = logging.getLogger("hireai.analysis")

_analysis_locks: set[str] = set()
MAX_TEXT_LENGTH = MAX_RESUME_TEXT_LENGTH


def extract_pdf_text(content: bytes) -> str:
    try:
        return extract_validated_pdf_text(content)
    except PdfValidationError as exc:
        if exc.reason == "empty":
            raise ApiError(422, "EMPTY_RESUME_TEXT", "The PDF does not contain extractable text") from exc
        raise ApiError(422, "PDF_EXTRACTION_FAILED", "Resume text could not be extracted") from exc


class AnalysisService:
    def __init__(
        self,
        resumes: ResumeRepository,
        analyses: AnalysisRepository,
        settings: Settings,
        analyzer: BaseResumeAnalyzer | None = None,
        *,
        rate_limiter: MongoRateLimiter | None = None,
    ) -> None:
        self.resumes, self.analyses, self.settings = resumes, analyses, settings
        self._analyzer = analyzer
        self.rate_limiter = rate_limiter

    def analyzer(self) -> BaseResumeAnalyzer:
        return self._analyzer or GeminiResumeAnalyzer(self.settings)

    async def _check_ai_quota(self, candidate_id: ObjectId) -> None:
        if self.rate_limiter is None:
            return
        await self.rate_limiter.check_many(
            [
                RateLimitRule(
                    "resume-analysis-15m",
                    f"user:{candidate_id}",
                    5,
                    15 * 60,
                ),
                RateLimitRule(
                    "resume-analysis-daily",
                    f"user:{candidate_id}",
                    20,
                    24 * 60 * 60,
                ),
            ]
        )

    async def analyze(self, candidate_id: ObjectId, resume_id: str) -> dict[str, Any]:
        if not ObjectId.is_valid(resume_id):
            raise ApiError(400, "INVALID_RESUME_ID", "resumeId is invalid")
        resume_oid = ObjectId(resume_id)
        resume = await self.resumes.find_for_candidate(candidate_id, resume_oid)
        if not resume:
            raise ApiError(404, "RESUME_NOT_FOUND", "Resume not found")
        if not resume.get("isActive"):
            raise ApiError(400, "RESUME_NOT_ACTIVE", "Only the active resume can be analyzed")
        lock_key = f"{candidate_id}:{resume_oid}"
        if lock_key in _analysis_locks:
            raise ApiError(409, "ANALYSIS_IN_PROGRESS", "An analysis for this resume is already running")
        _analysis_locks.add(lock_key)
        try:
            await self._check_ai_quota(candidate_id)
            try:
                content = await asyncio.to_thread(resume_file_path(self.settings, resume["storageKey"]).read_bytes)
            except FileNotFoundError as exc:
                raise ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred") from exc
            text = await asyncio.to_thread(extract_pdf_text, content)
            try:
                result, provider, model = await self.analyzer().analyze(text)
            except ApiError:
                raise
            except Exception as exc:
                logger.warning("Resume analyzer failed (%s)", type(exc).__name__)
                raise ApiError(502, "AI_PROVIDER_ERROR", "Resume analysis provider is temporarily unavailable") from exc
            try:
                response_data = (
                    result.model_dump()
                    if isinstance(result, ResumeAnalysisResult)
                    else result
                )
                result = ResumeAnalysisResult.model_validate(response_data, strict=True)
            except Exception as exc:
                logger.warning(
                    "Resume analysis result validation failed (%s)",
                    type(exc).__name__,
                )
                raise ApiError(
                    502,
                    "AI_PROVIDER_ERROR",
                    "Resume analysis provider is temporarily unavailable",
                ) from exc
            updated = resume.get("updatedAt")
            if isinstance(updated, datetime):
                version_time = updated.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
            else:
                version_time = str(updated)
            created = await self.analyses.create(
                candidate_id=candidate_id, resume_id=resume_oid,
                resume_version=f"{version_time}-{resume.get('fileSize', 0)}",
                result=result.model_dump(), provider=provider, model=model,
            )
            return serialize_document(created) or {}
        finally:
            _analysis_locks.discard(lock_key)

    async def history(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        return [serialize_document(item) or {} for item in await self.analyses.list_for_candidate(candidate_id)]

    async def detail(self, candidate_id: ObjectId, analysis_id: str) -> dict[str, Any]:
        if not ObjectId.is_valid(analysis_id):
            raise ApiError(400, "INVALID_ANALYSIS_ID", "Analysis id is invalid")
        doc = await self.analyses.find_for_candidate(candidate_id, ObjectId(analysis_id))
        if not doc:
            raise ApiError(404, "ANALYSIS_NOT_FOUND", "Resume analysis not found")
        return serialize_document(doc) or {}
