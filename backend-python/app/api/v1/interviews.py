from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    require_roles,
)
from app.core.database import get_request_database
from app.repositories.interview_repo import InterviewRepository
from app.repositories.automation_outbox_repo import AutomationOutboxRepository
from app.repositories.resume_repo import ResumeRepository
from app.schemas.interview import AnswerInterviewRequest, StartInterviewRequest
from app.services.automation.n8n_webhook import N8nWebhookDispatcher
from app.services.automation.outbox import AutomationOutbox
from app.services.interview_service import InterviewService
from app.services.rate_limiter import MongoRateLimiter

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
candidate_only = require_roles(["candidate"])


def get_interview_service(request: Request) -> InterviewService:
    database = get_request_database(request)
    return InterviewService(
        ResumeRepository(database),
        InterviewRepository(database),
        request.app.state.settings,
        rate_limiter=MongoRateLimiter(database["rate_limits"]),
    )


@router.post("/start", status_code=status.HTTP_201_CREATED)
async def start_interview(
    body: StartInterviewRequest,
    user: AuthenticatedPrincipal = Depends(candidate_only),
    service: InterviewService = Depends(get_interview_service),
) -> dict[str, Any]:
    session = await service.start_session(user.user_id, body)
    return {"success": True, "data": {"session": session}}


@router.post("/{session_id}/answer")
async def answer_interview(
    session_id: str,
    body: AnswerInterviewRequest,
    background: BackgroundTasks,
    request: Request,
    user: AuthenticatedPrincipal = Depends(candidate_only),
    service: InterviewService = Depends(get_interview_service),
) -> dict[str, Any]:
    session = await service.submit_answer(user.user_id, session_id, body)
    if session.get("status") == "COMPLETED":
        scorecard = session.get("scorecard") or {}
        settings = request.app.state.settings
        dispatcher = N8nWebhookDispatcher(
            settings,
            outbox=AutomationOutbox(
                settings,
                AutomationOutboxRepository(get_request_database(request)),
            ),
        )
        event_id = await dispatcher.enqueue_event(
            "interview.completed",
            {
                "sessionId": session["_id"],
                "candidateId": session["candidateId"],
                "candidateName": user.user.get("name"),
                "candidateEmail": user.user.get("email"),
                "roleTitle": session["roleTitle"],
                "difficulty": session["difficulty"],
                "overallScore": scorecard.get("overall_score"),
                "summary": scorecard.get("summary"),
                "completedAt": session.get("completedAt"),
            },
        )
        background.add_task(dispatcher.deliver_event, event_id)
    return {"success": True, "data": {"session": session}}


@router.get("")
async def list_interviews(
    user: AuthenticatedPrincipal = Depends(candidate_only),
    service: InterviewService = Depends(get_interview_service),
) -> dict[str, Any]:
    sessions = await service.list_sessions(user.user_id)
    return {"success": True, "data": {"sessions": sessions}}


@router.get("/{session_id}")
async def get_interview(
    session_id: str,
    user: AuthenticatedPrincipal = Depends(candidate_only),
    service: InterviewService = Depends(get_interview_service),
) -> dict[str, Any]:
    session = await service.get_session(user.user_id, session_id)
    return {"success": True, "data": {"session": session}}
