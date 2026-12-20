import asyncio
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId

from app.core.config import Settings
from app.core.errors import ApiError
from app.core.serialization import serialize_document
from app.repositories.interview_repo import InterviewRepository
from app.repositories.resume_repo import ResumeRepository
from app.schemas.interview import AnswerInterviewRequest, StartInterviewRequest
from app.services.ai.interview import GeminiMockInterviewer
from app.services.analysis_service import extract_pdf_text
from app.services.rate_limiter import MongoRateLimiter, RateLimitRule
from app.services.resume_service import resume_file_path

MAX_STORED_RESUME_CHARS = 8000


def _public_session(doc: dict[str, Any] | None) -> dict[str, Any]:
    if not doc:
        return {}
    cleaned = {k: v for k, v in doc.items() if k != "resumeText"}
    return serialize_document(cleaned) or {}


class InterviewService:
    """Coordinates AI mock interview sessions for candidates."""

    def __init__(
        self,
        resumes: ResumeRepository,
        interviews: InterviewRepository,
        settings: Settings,
        interviewer: GeminiMockInterviewer | None = None,
        *,
        rate_limiter: MongoRateLimiter | None = None,
    ) -> None:
        self.resumes = resumes
        self.interviews = interviews
        self.settings = settings
        self._interviewer = interviewer
        self.rate_limiter = rate_limiter

    def interviewer(self) -> GeminiMockInterviewer:
        return self._interviewer or GeminiMockInterviewer(self.settings)

    async def _check_ai_quota(self, candidate_id: ObjectId) -> None:
        if self.rate_limiter is None:
            return
        identity = f"user:{candidate_id}"
        await self.rate_limiter.check_many(
            [
                RateLimitRule("interview-ai-15m", identity, 20, 15 * 60),
                RateLimitRule("interview-ai-daily", identity, 100, 24 * 60 * 60),
            ]
        )

    async def _load_resume_context(
        self, candidate_id: ObjectId, resume_id: str | None
    ) -> tuple[ObjectId | None, str | None, str | None]:
        if not resume_id:
            return None, None, None
        if not ObjectId.is_valid(resume_id):
            raise ApiError(400, "INVALID_RESUME_ID", "resumeId is invalid")
        resume_oid = ObjectId(resume_id)
        resume = await self.resumes.find_for_candidate(candidate_id, resume_oid)
        if not resume:
            raise ApiError(404, "RESUME_NOT_FOUND", "Resume not found")
        try:
            content = await asyncio.to_thread(
                resume_file_path(self.settings, resume["storageKey"]).read_bytes
            )
        except FileNotFoundError as exc:
            raise ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred") from exc
        text = await asyncio.to_thread(extract_pdf_text, content)
        return resume_oid, resume.get("originalFilename"), text[:MAX_STORED_RESUME_CHARS]

    async def start_session(
        self, candidate_id: ObjectId, payload: StartInterviewRequest
    ) -> dict[str, Any]:
        await self._check_ai_quota(candidate_id)
        resume_oid, resume_filename, resume_text = await self._load_resume_context(
            candidate_id, payload.resume_id
        )
        ai = self.interviewer()
        first = await ai.generate_first_question(
            role_title=payload.role_title,
            difficulty=payload.difficulty,
            question_count=payload.question_count,
            resume_text=resume_text,
        )
        now = datetime.now(timezone.utc)
        doc: dict[str, Any] = {
            "candidateId": candidate_id,
            "resumeId": resume_oid,
            "resumeFilename": resume_filename,
            "roleTitle": payload.role_title,
            "difficulty": payload.difficulty,
            "questionCount": payload.question_count,
            "status": "IN_PROGRESS",
            "resumeText": resume_text,
            "currentQuestion": {
                "index": 1,
                "topic": first.topic,
                "question": first.question,
            },
            "turns": [],
            "scorecard": None,
            "provider": "gemini",
            "model": ai.model,
            "createdAt": now,
            "updatedAt": now,
            "completedAt": None,
        }
        created = await self.interviews.create(doc)
        return _public_session(created)

    async def submit_answer(
        self,
        candidate_id: ObjectId,
        session_id: str,
        payload: AnswerInterviewRequest,
    ) -> dict[str, Any]:
        if not ObjectId.is_valid(session_id):
            raise ApiError(400, "INVALID_SESSION_ID", "Interview session id is invalid")
        session_oid = ObjectId(session_id)
        session = await self.interviews.find_for_candidate(candidate_id, session_oid)
        if not session:
            raise ApiError(404, "INTERVIEW_NOT_FOUND", "Mock interview session not found")

        current_q = session.get("currentQuestion")
        if session.get("status") == "COMPLETED" or not current_q:
            raise ApiError(400, "INTERVIEW_ALREADY_COMPLETED", "This mock interview session is already completed")

        await self._check_ai_quota(candidate_id)
        turns: list[dict[str, Any]] = list(session.get("turns", []))
        question_count = int(session.get("questionCount", 5))
        needs_next = len(turns) + 1 < question_count

        ai = self.interviewer()
        evaluation = await ai.evaluate_and_advance(
            role_title=session["roleTitle"],
            difficulty=session["difficulty"],
            question_count=question_count,
            resume_text=session.get("resumeText"),
            previous_turns=turns,
            current_question=current_q["question"],
            answer_text=payload.answer_text,
            needs_next_question=needs_next,
        )

        now = datetime.now(timezone.utc)
        turns.append(
            {
                "index": current_q["index"],
                "topic": current_q["topic"],
                "question": current_q["question"],
                "answer": payload.answer_text,
                "score": evaluation.score,
                "feedback": evaluation.feedback,
                "answeredAt": now,
            }
        )

        update: dict[str, Any] = {"turns": turns, "updatedAt": now}
        if needs_next:
            next_question = (evaluation.next_question or "").strip() or (
                f"Tell me about a challenging problem you solved relevant to {session['roleTitle']}."
            )
            next_topic = (evaluation.next_topic or "").strip() or "Follow-up"
            update["currentQuestion"] = {
                "index": len(turns) + 1,
                "topic": next_topic,
                "question": next_question,
            }
        else:
            scorecard = await ai.generate_scorecard(
                role_title=session["roleTitle"],
                difficulty=session["difficulty"],
                turns=turns,
            )
            update["currentQuestion"] = None
            update["status"] = "COMPLETED"
            update["scorecard"] = scorecard.model_dump()
            update["completedAt"] = now

        updated = await self.interviews.update_session(session_oid, candidate_id, update)
        if not updated:
            raise ApiError(404, "INTERVIEW_NOT_FOUND", "Mock interview session not found")
        return _public_session(updated)

    async def list_sessions(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        sessions = await self.interviews.list_for_candidate(candidate_id)
        return [_public_session(item) for item in sessions]

    async def get_session(self, candidate_id: ObjectId, session_id: str) -> dict[str, Any]:
        if not ObjectId.is_valid(session_id):
            raise ApiError(400, "INVALID_SESSION_ID", "Interview session id is invalid")
        doc = await self.interviews.find_for_candidate(candidate_id, ObjectId(session_id))
        if not doc:
            raise ApiError(404, "INTERVIEW_NOT_FOUND", "Mock interview session not found")
        return _public_session(doc)
