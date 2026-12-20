import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from starlette.datastructures import UploadFile

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    get_current_user,
    get_resume_service,
    require_roles,
    verify_resume_owner,
)
from app.core.errors import ApiError
from app.services.resume_service import MAX_RESUME_SIZE, ResumeService

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
candidate_only = require_roles(["candidate"])
_SAFE_DOWNLOAD_FILENAME = re.compile(r'["\r\n]')


@router.post("")
async def create_resume(
    request: Request,
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ResumeService = Depends(get_resume_service),
) -> dict[str, Any]:
    try:
        form = await request.form(max_files=1)
    except HTTPException as exc:
        raise ApiError(400, "UPLOAD_ERROR", "Resume upload is invalid") from exc
    resume = form.get("resume")
    if not isinstance(resume, UploadFile):
        raise ApiError(400, "RESUME_REQUIRED", "A PDF resume file is required")
    content = await resume.read(MAX_RESUME_SIZE + 1)
    if len(content) > MAX_RESUME_SIZE:
        raise ApiError(400, "UPLOAD_ERROR", "Resume file must be 5 MB or smaller")
    created = await service.upload_resume(
        current_user.user_id,
        resume.filename or "",
        resume.content_type,
        content,
    )
    return {"success": True, "data": {"resume": created}}


@router.get("")
async def list_resumes(
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ResumeService = Depends(get_resume_service),
) -> dict[str, Any]:
    return {"success": True, "data": {"resumes": await service.list_resumes(current_user.user_id)}}


@router.get("/{resume_id}")
async def download_resume(
    resume_id: str,
    _owned_resume: dict[str, Any] = Depends(verify_resume_owner),
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ResumeService = Depends(get_resume_service),
) -> Response:
    resume, content = await service.download_resume(current_user.user_id, resume_id)
    filename = _SAFE_DOWNLOAD_FILENAME.sub("", resume["originalFilename"])
    return Response(
        content=content,
        media_type=resume["mimeType"],
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.patch("/{resume_id}/active")
async def activate_resume(
    resume_id: str,
    _owned_resume: dict[str, Any] = Depends(verify_resume_owner),
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ResumeService = Depends(get_resume_service),
) -> dict[str, Any]:
    resume = await service.set_active(current_user.user_id, resume_id)
    return {"success": True, "data": {"resume": resume}}


@router.delete("/{resume_id}")
async def delete_resume(
    resume_id: str,
    _owned_resume: dict[str, Any] = Depends(verify_resume_owner),
    current_user: AuthenticatedPrincipal = Depends(candidate_only),
    service: ResumeService = Depends(get_resume_service),
) -> dict[str, Any]:
    await service.delete_resume(current_user.user_id, resume_id)
    return {"success": True, "data": {"message": "Resume deleted successfully"}}
