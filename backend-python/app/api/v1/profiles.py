from typing import Any

from fastapi import APIRouter, Depends

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    get_current_user,
    get_profile_service,
    require_roles,
)
from app.core.errors import ApiError
from app.schemas.candidate import CandidateProfileInput
from app.services.profile_service import ProfileService

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
candidate_only = require_roles(["candidate"])


@router.get("/profile")
async def get_profile(
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ProfileService = Depends(get_profile_service),
) -> dict[str, Any]:
    profile = await service.get_profile(current_user.user_id)
    return {"success": True, "data": {"profile": profile}}


@router.put("/profile")
@router.patch("/profile")
async def update_profile(
    body: CandidateProfileInput,
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ProfileService = Depends(get_profile_service),
) -> dict[str, Any]:
    profile = await service.upsert_profile(current_user.user_id, body)
    if not profile:
        raise ApiError(500, "PROFILE_SAVE_FAILED", "Candidate profile could not be saved")
    return {"success": True, "data": {"profile": profile}}
