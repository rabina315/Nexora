from typing import Any
import math

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    get_current_user,
    get_job_service,
    get_optional_current_user,
    require_roles,
    verify_job_owner,
)
from app.services.job_service import JobService
from app.schemas.job import JobCreate, JobStatusUpdate, JobUpdate

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
recruiter_only = require_roles(["recruiter"])
candidate_only = require_roles(["candidate"])


def _query_text(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


def _query_number(value: str | None) -> float | None:
    if value is None or not value.strip():
        return None
    try:
        parsed = float(value)
    except ValueError:
        return None
    return parsed if math.isfinite(parsed) and parsed >= 0 else None


@router.get("")
async def list_jobs(
    search: str | None = None,
    location: str | None = None,
    skill: str | None = None,
    experienceLevel: str | None = None,
    employmentType: str | None = None,
    workMode: str | None = None,
    minSalary: str | None = None,
    maxSalary: str | None = None,
    page: str | None = None,
    limit: str | None = None,
    sort: str | None = None,
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    try:
        parsed_page = int(page) if page is not None else 1
    except ValueError:
        parsed_page = 1
    try:
        parsed_limit = int(limit) if limit is not None else 10
    except ValueError:
        parsed_limit = 10
    result = await service.search_jobs(
        {
            "search": _query_text(search),
            "location": _query_text(location),
            "skill": _query_text(skill),
            "experienceLevel": _query_text(experienceLevel),
            "employmentType": _query_text(employmentType),
            "workMode": _query_text(workMode),
            "minSalary": _query_number(minSalary),
            "maxSalary": _query_number(maxSalary),
            "page": parsed_page,
            "limit": parsed_limit,
            "sort": _query_text(sort),
        }
    )
    return {"success": True, "data": result["jobs"], "meta": result["meta"]}


@router.get("/saved")
async def saved_jobs(
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    return {"success": True, "data": {"jobs": await service.list_saved_jobs(current_user.user_id)}}


@router.get("/mine")
async def my_jobs(
    current_user: AuthenticatedPrincipal = Depends(recruiter_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    return {"success": True, "data": {"jobs": await service.list_mine(current_user.user_id)}}


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_job(
    body: JobCreate,
    current_user: AuthenticatedPrincipal = Depends(recruiter_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    job = await service.create_job(current_user.user_id, body)
    return {"success": True, "data": {"job": job}}


@router.get("/{job_id}/matches")
async def match_candidates(
    job_id: str,
    top_k: int = Query(default=10, ge=0, le=100),
    _owned_job: dict[str, Any] = Depends(verify_job_owner),
    current_user: AuthenticatedPrincipal = Depends(recruiter_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    matches = await service.matching_candidates(job_id, current_user.user_id, top_k)
    return {"success": True, "data": {"matches": matches}}


@router.get("/{job_id}")
async def job_detail(
    job_id: str,
    current_user: AuthenticatedPrincipal | None = Depends(get_optional_current_user),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    viewer_id = current_user.user_id if current_user else None
    job = await service.get_job(job_id, viewer_id)
    return {"success": True, "data": {"job": job}}


@router.patch("/{job_id}")
async def update_job(
    job_id: str,
    body: JobUpdate,
    _owned_job: dict[str, Any] = Depends(verify_job_owner),
    current_user: AuthenticatedPrincipal = Depends(recruiter_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    job = await service.update_owned_job(current_user.user_id, job_id, body)
    return {"success": True, "data": {"job": job}}


@router.patch("/{job_id}/status")
async def update_job_status(
    job_id: str,
    body: JobStatusUpdate,
    _owned_job: dict[str, Any] = Depends(verify_job_owner),
    current_user: AuthenticatedPrincipal = Depends(recruiter_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    job = await service.update_owned_job(
        current_user.user_id, job_id, JobUpdate(status=body.status)
    )
    return {"success": True, "data": {"job": job}}


@router.delete("/{job_id}")
async def delete_job(
    job_id: str,
    _owned_job: dict[str, Any] = Depends(verify_job_owner),
    current_user: AuthenticatedPrincipal = Depends(recruiter_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    await service.delete_owned_job(current_user.user_id, job_id)
    return {"success": True, "data": {"message": "Job deleted successfully"}}


@router.post("/{job_id}/save", status_code=status.HTTP_201_CREATED)
async def save_job(
    job_id: str,
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    await service.save_job(current_user.user_id, job_id)
    return {"success": True, "data": {"message": "Job saved successfully"}}


@router.delete("/{job_id}/save")
async def unsave_job(
    job_id: str,
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: JobService = Depends(get_job_service),
) -> dict[str, Any]:
    await service.unsave_job(current_user.user_id, job_id)
    return {"success": True, "data": {"message": "Job removed from saved jobs"}}
