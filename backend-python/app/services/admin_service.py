from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from bson import ObjectId

from app.core.errors import ApiError
from app.core.serialization import serialize_document
from app.repositories.admin_repo import AdminRepository
from app.repositories.refresh_token_repo import RefreshTokenRepository
from app.services.audit_service import AuditService

if TYPE_CHECKING:
    from app.api.deps import AuthenticatedPrincipal

_INACTIVE_STATUSES = {
    "suspended",
    "deactivated",
    "inactive",
    "disabled",
    "blocked",
    "deleted",
}


def _is_active(user: dict[str, Any]) -> bool:
    return bool(user.get("isActive", True)) and str(
        user.get("status", "active")
    ).strip().lower() not in _INACTIVE_STATUSES


def _public_user(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(user["_id"]),
        "name": user.get("name", ""),
        "email": user.get("email", ""),
        "role": user.get("role", ""),
        "isActive": _is_active(user),
        "status": "active" if _is_active(user) else "suspended",
        "isVerified": bool(user.get("isVerified", False)),
        "createdAt": user.get("createdAt"),
        "updatedAt": user.get("updatedAt"),
    }


class AdminService:
    def __init__(
        self,
        repository: AdminRepository,
        refresh_tokens: RefreshTokenRepository,
        audit: AuditService,
    ) -> None:
        self.repository = repository
        self.refresh_tokens = refresh_tokens
        self.audit = audit

    async def stats(self) -> dict[str, Any]:
        return await self.repository.stats()

    async def users(
        self,
        *,
        page: int,
        limit: int,
        search: str | None,
        role: str | None,
        status: str | None,
    ) -> dict[str, Any]:
        rows, total = await self.repository.list_users(
            page=page,
            limit=limit,
            search=search,
            role=role,
            status=status,
        )
        return {
            "users": [_public_user(row) for row in rows],
            "meta": _pagination(page, limit, total),
        }

    async def update_user_status(
        self,
        actor: AuthenticatedPrincipal,
        user_id: str,
        status: str,
        *,
        request_id: str | None,
    ) -> dict[str, Any]:
        target_id = _object_id(user_id, "USER_NOT_FOUND", "User was not found")
        target = await self.repository.find_user(target_id)
        if not target:
            raise ApiError(404, "USER_NOT_FOUND", "User was not found")
        if actor.user_id == target_id and status == "suspended":
            raise ApiError(403, "SELF_SUSPENSION_FORBIDDEN", "You cannot suspend your own account")
        if target.get("role") == "admin" and actor.user.get("isSuperAdmin") is not True:
            raise ApiError(
                403,
                "ADMIN_ACCOUNT_PROTECTED",
                "A super-admin is required to change another admin account",
            )

        previous_status = "active" if _is_active(target) else "suspended"
        if previous_status == status:
            return _public_user(target)
        updated = await self.repository.update_user_status(
            target_id, str(target.get("role", "")), status
        )
        if not updated:
            raise ApiError(409, "USER_UPDATE_CONFLICT", "The user changed while this update was being applied")
        if status == "suspended":
            await self.refresh_tokens.revoke_user(target_id, datetime.now(timezone.utc))
        await self.audit.record(
            actor_id=actor.user_id,
            target_id=target_id,
            action="user.status_updated",
            metadata={"previousStatus": previous_status, "status": status},
            request_id=request_id,
        )
        return _public_user(updated)

    async def update_recruiter_verification(
        self,
        actor: AuthenticatedPrincipal,
        user_id: str,
        verified: bool,
        *,
        request_id: str | None,
    ) -> dict[str, Any]:
        target_id = _object_id(user_id, "USER_NOT_FOUND", "User was not found")
        target = await self.repository.find_user(target_id)
        if not target or target.get("role") != "recruiter":
            raise ApiError(404, "RECRUITER_NOT_FOUND", "Recruiter was not found")
        previous = bool(target.get("isVerified", False))
        if previous == verified:
            return _public_user(target)
        updated = await self.repository.update_recruiter_verification(
            target_id, verified
        )
        if not updated:
            raise ApiError(409, "RECRUITER_UPDATE_CONFLICT", "The recruiter changed while this update was being applied")
        await self.audit.record(
            actor_id=actor.user_id,
            target_id=target_id,
            action="recruiter.verified" if verified else "recruiter.verification_revoked",
            metadata={"verified": verified},
            request_id=request_id,
        )
        return _public_user(updated)

    async def jobs(
        self,
        *,
        page: int,
        limit: int,
        search: str | None,
        status: str | None,
    ) -> dict[str, Any]:
        rows, total = await self.repository.list_jobs(
            page=page,
            limit=limit,
            search=search,
            status=status,
        )
        return {
            "jobs": [serialize_document(row) or {} for row in rows],
            "meta": _pagination(page, limit, total),
        }

    async def moderate_job(
        self,
        actor: AuthenticatedPrincipal,
        job_id: str,
        status: str,
        *,
        request_id: str | None,
    ) -> dict[str, Any]:
        target_id = _object_id(job_id, "JOB_NOT_FOUND", "Job was not found")
        job = await self.repository.find_job(target_id)
        if not job:
            raise ApiError(404, "JOB_NOT_FOUND", "Job was not found")
        previous_status = str(job.get("status", ""))
        if previous_status == status:
            return serialize_document(job) or {}
        updated = await self.repository.moderate_job(target_id, status)
        if not updated:
            raise ApiError(409, "JOB_UPDATE_CONFLICT", "The job changed while this update was being applied")
        await self.audit.record(
            actor_id=actor.user_id,
            target_id=target_id,
            action="job.moderated",
            metadata={"previousStatus": previous_status, "status": status},
            request_id=request_id,
        )
        return serialize_document(updated) or {}

    async def audit_logs(
        self,
        *,
        page: int,
        limit: int,
        action: str | None,
        actor_id: str | None,
    ) -> dict[str, Any]:
        query: dict[str, Any] = {}
        if action:
            query["action"] = action
        if actor_id:
            query["actorId"] = _object_id(
                actor_id, "INVALID_ACTOR_ID", "actorId is invalid"
            )
        entries, total = await self.audit.repository.list(
            query, page=page, limit=limit
        )
        return {
            "auditLogs": [serialize_document(entry) or {} for entry in entries],
            "meta": _pagination(page, limit, total),
        }


def _object_id(value: str, code: str, message: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise ApiError(400, code, message)
    return ObjectId(value)


def _pagination(page: int, limit: int, total: int) -> dict[str, int]:
    return {
        "page": page,
        "limit": limit,
        "total": total,
        "totalPages": (total + limit - 1) // limit,
    }
