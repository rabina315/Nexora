from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, Cookie, Depends, Request, Response, status

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    get_audit_service,
    get_auth_service,
    get_current_user,
    get_rate_limiter,
    require_roles,
)
from app.core.errors import ApiError
from app.services.auth_service import AuthService
from app.services.audit_service import AuditService
from app.core.config import Settings, get_settings
from app.services.rate_limiter import MongoRateLimiter, RateLimitRule
from app.schemas.auth import (
    AuthSuccessResponse,
    LoginRequest,
    MessageSuccessResponse,
    RegisterRequest,
    UserRole,
    UserSuccessResponse,
)

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
_REFRESH_COOKIE = "hireai_refresh"


def _set_refresh_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        key=_REFRESH_COOKIE,
        value=token,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        max_age=settings.refresh_token_ttl_days * 24 * 60 * 60,
        path="/api/v1/auth",
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=_REFRESH_COOKIE,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/api/v1/auth",
    )


def _auth_rate_rules(request: Request, email_identity: str) -> list[RateLimitRule]:
    client_ip = request.client.host if request.client else "unknown"
    return [
        RateLimitRule("auth-ip", f"ip:{client_ip}", 30, 15 * 60),
        RateLimitRule("auth-email", email_identity, 10, 15 * 60),
    ]


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=AuthSuccessResponse)
async def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    limiter: MongoRateLimiter = Depends(get_rate_limiter),
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    await limiter.check_many(
        _auth_rate_rules(request, f"email:{str(body.email).lower()}")
    )
    data = await service.register(
        body,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )
    refresh_token = data.pop("_refresh_token", None)
    if refresh_token:
        _set_refresh_cookie(response, refresh_token, settings)
    return {"success": True, "data": data}


@router.post("/login", response_model=AuthSuccessResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    limiter: MongoRateLimiter = Depends(get_rate_limiter),
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    await limiter.check_many(
        _auth_rate_rules(request, f"email:{str(body.email).lower()}")
    )
    data = await service.login(
        body,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )
    refresh_token = data.pop("_refresh_token", None)
    if refresh_token:
        _set_refresh_cookie(response, refresh_token, settings)
    return {"success": True, "data": data}


@router.post("/refresh")
async def refresh(
    request: Request,
    response: Response,
    limiter: MongoRateLimiter = Depends(get_rate_limiter),
    refresh_token: str | None = Cookie(default=None, alias=_REFRESH_COOKIE),
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    client_ip = request.client.host if request.client else "unknown"
    await limiter.check_many(
        [RateLimitRule("auth-ip", f"ip:{client_ip}", 30, 15 * 60)]
    )
    email_identity = await service.refresh_rate_identity(refresh_token)
    if email_identity == "missing-refresh-token":
        email_identity = f"missing:{client_ip}"
    await limiter.check_many(
        [RateLimitRule("auth-email", email_identity, 10, 15 * 60)]
    )
    try:
        data = await service.refresh(
            refresh_token,
            user_agent=request.headers.get("user-agent"),
            ip_address=request.client.host if request.client else None,
        )
    except ApiError:
        _clear_refresh_cookie(response, settings)
        raise ApiError(
            401,
            "INVALID_REFRESH_TOKEN",
            "Refresh token is invalid or expired",
            headers={"Set-Cookie": response.headers["set-cookie"]},
        )
    rotated = data.pop("_refresh_token")
    _set_refresh_cookie(response, rotated, settings)
    return {"success": True, "data": data}


@router.get("/me", response_model=UserSuccessResponse)
async def me(
    current_user: AuthenticatedPrincipal = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
) -> dict[str, Any]:
    user = await service.get_me(current_user.user_id)
    return {"success": True, "data": {"user": user}}


@router.post("/logout", response_model=MessageSuccessResponse)
async def logout(
    response: Response,
    current_user: AuthenticatedPrincipal = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    await service.logout(current_user.user_id)
    _clear_refresh_cookie(response, settings)
    return {"success": True, "data": {"message": "Logged out successfully"}}


@router.post("/logout-all", response_model=MessageSuccessResponse)
async def logout_all(
    request: Request,
    response: Response,
    current_user: AuthenticatedPrincipal = Depends(get_current_user),
    service: AuthService = Depends(get_auth_service),
    audit: AuditService = Depends(get_audit_service),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    await service.logout(current_user.user_id)
    await audit.record(
        actor_id=current_user.user_id,
        target_id=current_user.user_id,
        action="auth.logout_all",
        metadata={},
        request_id=getattr(request.state, "request_id", None),
    )
    _clear_refresh_cookie(response, settings)
    return {"success": True, "data": {"message": "Logged out successfully"}}


def _role_probe(role: UserRole) -> Callable[..., Any]:
    async def probe(
        _current_user: AuthenticatedPrincipal = Depends(require_roles([role])),
    ) -> dict[str, Any]:
        return {"success": True, "data": {"message": f"{role.title()} access granted"}}

    return probe


router.add_api_route("/candidate-test", _role_probe("candidate"), methods=["GET"])
router.add_api_route("/recruiter-test", _role_probe("recruiter"), methods=["GET"])
router.add_api_route("/admin-test", _role_probe("admin"), methods=["GET"])
