from collections.abc import Callable, Sequence
from dataclasses import dataclass
import logging
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError

from app.core.config import Settings, get_settings
from app.core.database import get_request_database
from app.core.errors import ApiError
from app.core.security import decode_access_token
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.repositories.job_repo import JobRepository
from app.repositories.profile_repo import ProfileRepository
from app.repositories.refresh_token_repo import RefreshTokenRepository
from app.repositories.resume_repo import ResumeRepository
from app.repositories.saved_job_repo import SavedJobRepository
from app.schemas.auth import UserRole
from app.services.auth_service import AuthService
from app.services.audit_service import AuditService
from app.services.job_service import JobService
from app.services.profile_service import ProfileService
from app.services.rate_limiter import MongoRateLimiter, RateLimitRule
from app.services.resume_service import ResumeService

bearer_scheme = HTTPBearer(auto_error=False)
logger = logging.getLogger("hireai.authorization")


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user_id: ObjectId
    role: UserRole
    token_version: int
    user: dict[str, Any]


def get_user_repository(request: Request) -> UserRepository:
    return UserRepository(get_request_database(request)["users"])


def get_refresh_token_repository(request: Request) -> RefreshTokenRepository:
    return RefreshTokenRepository(get_request_database(request)["refresh_tokens"])


def get_rate_limiter(request: Request) -> MongoRateLimiter:
    return MongoRateLimiter(get_request_database(request)["rate_limits"])


def get_audit_service(request: Request) -> AuditService:
    return AuditService(AuditRepository(get_request_database(request)))


async def enforce_general_rate_limit(
    request: Request,
    limiter: MongoRateLimiter = Depends(get_rate_limiter),
) -> None:
    client_ip = request.client.host if request.client else "unknown"
    rules = [
        RateLimitRule("general-ip", f"ip:{client_ip}", 120, 60),
    ]
    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() == "bearer" and token:
        try:
            claims = decode_access_token(token, request.app.state.settings)
            user_id = str(claims["sub"])
            rules.append(RateLimitRule("general-user", f"user:{user_id}", 300, 60))
        except (InvalidTokenError, KeyError, TypeError, ValueError):
            pass
    await limiter.check_many(rules)


def get_profile_service(request: Request) -> ProfileService:
    return ProfileService(ProfileRepository(get_request_database(request)))


def get_resume_service(request: Request, settings: Settings = Depends(get_settings)) -> ResumeService:
    return ResumeService(ResumeRepository(get_request_database(request)), settings)


def get_job_service(request: Request) -> JobService:
    database = get_request_database(request)
    return JobService(
        JobRepository(database),
        SavedJobRepository(database),
        ProfileRepository(database),
    )


def get_auth_service(
    users: UserRepository = Depends(get_user_repository),
    refresh_tokens: RefreshTokenRepository = Depends(get_refresh_token_repository),
    settings: Settings = Depends(get_settings),
) -> AuthService:
    return AuthService(users, settings, refresh_tokens)


def _active_user(user: dict[str, Any]) -> bool:
    if not user.get("isActive", True):
        return False
    status = str(user.get("status", "active")).strip().lower()
    return status not in {"suspended", "deactivated", "inactive", "disabled", "blocked", "deleted"}


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    users: UserRepository = Depends(get_user_repository),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedPrincipal:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise ApiError(401, "UNAUTHORIZED", "A Bearer token is required")

    try:
        claims = decode_access_token(credentials.credentials, settings)
        user_id = ObjectId(claims["sub"])
    except (InvalidTokenError, InvalidId, KeyError, TypeError, ValueError) as exc:
        raise ApiError(401, "INVALID_TOKEN", "Authentication token is invalid or expired") from exc

    user = await users.find_by_id(user_id)
    try:
        token_version_matches = (
            user is not None
            and int(user.get("tokenVersion", 0)) == claims["tokenVersion"]
        )
    except (TypeError, ValueError):
        token_version_matches = False
    if not user or not _active_user(user) or not token_version_matches:
        raise ApiError(401, "INVALID_TOKEN", "Authentication token is invalid or expired")

    database_role = user.get("role")
    if (
        database_role not in {"candidate", "recruiter", "admin"}
        or claims.get("role") != database_role
    ):
        raise ApiError(401, "INVALID_TOKEN", "Authentication token is invalid or expired")
    return AuthenticatedPrincipal(user_id, database_role, claims["tokenVersion"], user)


async def require_admin(
    current_user: AuthenticatedPrincipal = Depends(get_current_user),
) -> AuthenticatedPrincipal:
    if current_user.role != "admin" or current_user.user.get("isActive") is not True:
        logger.warning(
            "authorization.admin.denied",
            extra={
                "action": "authorization.admin.denied",
                "actor_id": str(current_user.user_id),
            },
        )
        raise ApiError(
            403,
            "ADMIN_REQUIRED",
            "Administrator access is required",
        )
    return current_user


async def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    users: UserRepository = Depends(get_user_repository),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedPrincipal | None:
    if credentials is None:
        return None
    return await get_current_user(credentials, users, settings)


def require_roles(roles: Sequence[UserRole]) -> Callable[..., Any]:
    allowed_roles = frozenset(roles)

    async def role_guard(
        current_user: AuthenticatedPrincipal = Depends(get_current_user),
    ) -> AuthenticatedPrincipal:
        if current_user.role not in allowed_roles:
            raise ApiError(403, "FORBIDDEN", "You do not have permission to access this resource")
        return current_user

    return role_guard


async def verify_job_owner(
    job_id: str,
    request: Request,
    current_user: AuthenticatedPrincipal = Depends(require_roles(["recruiter"])),
) -> dict[str, Any]:
    try:
        object_id = ObjectId(job_id)
    except (InvalidId, TypeError) as exc:
        raise ApiError(404, "JOB_NOT_FOUND", "Job was not found") from exc
    job = await get_request_database(request)["jobs"].find_one({"_id": object_id})
    if not job or job.get("recruiterId") != current_user.user_id:
        raise ApiError(404, "JOB_NOT_FOUND", "Job was not found")
    return job


async def verify_resume_owner(
    resume_id: str,
    request: Request,
    current_user: AuthenticatedPrincipal = Depends(require_roles(["candidate"])),
) -> dict[str, Any]:
    try:
        object_id = ObjectId(resume_id)
    except (InvalidId, TypeError) as exc:
        raise ApiError(404, "RESUME_NOT_FOUND", "Resume was not found") from exc
    resume = await get_request_database(request)["resumes"].find_one({"_id": object_id})
    if not resume or resume.get("candidateId") != current_user.user_id:
        raise ApiError(404, "RESUME_NOT_FOUND", "Resume was not found")
    return resume


async def verify_application_access(
    application_id: str,
    request: Request,
    current_user: AuthenticatedPrincipal = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        object_id = ObjectId(application_id)
    except (InvalidId, TypeError) as exc:
        raise ApiError(404, "APPLICATION_NOT_FOUND", "Application was not found") from exc
    database = get_request_database(request)
    application = await database["applications"].find_one({"_id": object_id})
    if not application:
        raise ApiError(404, "APPLICATION_NOT_FOUND", "Application was not found")
    if current_user.role == "candidate":
        allowed = application.get("candidateId") == current_user.user_id
    elif current_user.role == "recruiter":
        job_id = application.get("jobId")
        job = await database["jobs"].find_one({"_id": job_id}) if job_id else None
        allowed = bool(job and job.get("recruiterId") == current_user.user_id)
    else:
        allowed = False
    if not allowed:
        raise ApiError(404, "APPLICATION_NOT_FOUND", "Application was not found")
    return application
