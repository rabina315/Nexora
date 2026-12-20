from typing import Any

from fastapi import APIRouter, Depends, Request, status

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    require_roles,
)
from app.core.database import get_request_database
from app.repositories.analysis_repo import AnalysisRepository
from app.repositories.resume_repo import ResumeRepository
from app.schemas.analysis import ResumeAnalysisRequest
from app.services.analysis_service import AnalysisService
from app.services.rate_limiter import MongoRateLimiter

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
candidate_only = require_roles(["candidate"])


def get_analysis_service(request: Request) -> AnalysisService:
    database = get_request_database(request)
    return AnalysisService(
        ResumeRepository(database),
        AnalysisRepository(database),
        request.app.state.settings,
        rate_limiter=MongoRateLimiter(database["rate_limits"]),
    )


@router.post("/analyze", status_code=status.HTTP_201_CREATED)
async def analyze_resume(body: ResumeAnalysisRequest, user: AuthenticatedPrincipal = Depends(candidate_only), service: AnalysisService = Depends(get_analysis_service)) -> dict[str, Any]:
    result = await service.analyze(user.user_id, body.resumeId)
    return {"success": True, "data": {"analysis": result}}


@router.get("/analyses")
async def analysis_history(user: AuthenticatedPrincipal = Depends(candidate_only), service: AnalysisService = Depends(get_analysis_service)) -> dict[str, Any]:
    return {"success": True, "data": {"analyses": await service.history(user.user_id)}}


@router.get("/analyses/{analysis_id}")
async def analysis_detail(analysis_id: str, user: AuthenticatedPrincipal = Depends(candidate_only), service: AnalysisService = Depends(get_analysis_service)) -> dict[str, Any]:
    return {"success": True, "data": {"analysis": await service.detail(user.user_id, analysis_id)}}
