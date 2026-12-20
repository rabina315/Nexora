from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    require_admin,
)
from app.core.database import get_request_database
from app.repositories.admin_repo import AdminRepository
from app.repositories.audit_repo import AuditRepository
from app.repositories.refresh_token_repo import RefreshTokenRepository
from app.schemas.admin import (
    AdminJobModerationUpdate,
    AdminRecruiterVerificationUpdate,
    AdminUserStatusUpdate,
)
from app.schemas.auth import UserRole
from app.services.admin_service import AdminService
from app.services.audit_service import AuditService

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
AdminJobStatus = Literal["DRAFT", "ACTIVE", "CLOSED", "EXPIRED", "PAUSED", "REMOVED"]


def get_admin_service(request: Request) -> AdminService:
    database = get_request_database(request)
    audit = AuditService(AuditRepository(database))
    return AdminService(
        AdminRepository(database),
        RefreshTokenRepository(database["refresh_tokens"]),
        audit,
    )


@router.get("/stats")
async def admin_stats(
    _admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    return {"success": True, "data": {"stats": await service.stats()}}


@router.get("/users")
async def admin_users(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=100),
    role: UserRole | None = None,
    status: Literal["active", "suspended"] | None = None,
    _admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    result = await service.users(
        page=page,
        limit=limit,
        search=search,
        role=role,
        status=status,
    )
    return {"success": True, "data": result["users"], "meta": result["meta"]}


@router.patch("/users/{user_id}/status")
async def update_user_status(
    user_id: str,
    body: AdminUserStatusUpdate,
    request: Request,
    admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    user = await service.update_user_status(
        admin,
        user_id,
        body.status,
        request_id=getattr(request.state, "request_id", None),
    )
    return {"success": True, "data": {"user": user}}


@router.patch("/users/{user_id}/verification")
async def update_recruiter_verification(
    user_id: str,
    body: AdminRecruiterVerificationUpdate,
    request: Request,
    admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    user = await service.update_recruiter_verification(
        admin,
        user_id,
        body.verified,
        request_id=getattr(request.state, "request_id", None),
    )
    return {"success": True, "data": {"user": user}}


@router.get("/jobs")
async def admin_jobs(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=100),
    status: AdminJobStatus | None = None,
    _admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    result = await service.jobs(
        page=page,
        limit=limit,
        search=search,
        status=status,
    )
    return {"success": True, "data": result["jobs"], "meta": result["meta"]}


@router.patch("/jobs/{job_id}/moderation")
async def moderate_job(
    job_id: str,
    body: AdminJobModerationUpdate,
    request: Request,
    admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    job = await service.moderate_job(
        admin,
        job_id,
        body.status,
        request_id=getattr(request.state, "request_id", None),
    )
    return {"success": True, "data": {"job": job}}


@router.get("/audit-logs")
async def admin_audit_logs(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    action: str | None = Query(default=None, max_length=120),
    actor_id: str | None = Query(default=None, alias="actorId", max_length=24),
    _admin: AuthenticatedPrincipal = Depends(require_admin),
    service: AdminService = Depends(get_admin_service),
) -> dict[str, Any]:
    result = await service.audit_logs(
        page=page,
        limit=limit,
        action=action,
        actor_id=actor_id,
    )
    return {
        "success": True,
        "data": result["auditLogs"],
        "meta": result["meta"],
    }
