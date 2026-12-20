import asyncio
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any

import pytest
from bson import ObjectId
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient

from app.api.deps import (
    enforce_general_rate_limit,
    get_audit_service,
    get_auth_service,
    get_current_user,
    get_rate_limiter,
    get_user_repository,
)
from app.core.config import Settings
from app.core.errors import ApiError
from app.core.security import create_access_token
from app.services.auth_service import AuthService


class FakeUsers:
    def __init__(self, user: dict[str, Any]) -> None:
        self.user = user

    async def find_by_id(self, user_id: ObjectId) -> dict[str, Any] | None:
        return self.user if self.user["_id"] == user_id else None

    async def increment_token_version(self, user_id: ObjectId) -> dict[str, Any] | None:
        if self.user["_id"] != user_id:
            return None
        self.user["tokenVersion"] = self.user.get("tokenVersion", 0) + 1
        return self.user


class FakeRefreshTokens:
    def __init__(self) -> None:
        self.families: dict[str, dict[str, Any]] = {}
        self.tokens: dict[str, dict[str, Any]] = {}

    async def create_family(self, family: dict[str, Any]) -> None:
        self.families[family["familyId"]] = deepcopy(family)

    async def create_token(self, token: dict[str, Any]) -> None:
        self.tokens[token["tokenHash"]] = deepcopy(token)

    async def find_token(self, token_hash: str) -> dict[str, Any] | None:
        token = self.tokens.get(token_hash)
        return deepcopy(token) if token else None

    async def find_family(self, family_id: str) -> dict[str, Any] | None:
        family = self.families.get(family_id)
        return deepcopy(family) if family else None

    async def consume(self, token_hash: str, now: datetime) -> dict[str, Any] | None:
        token = self.tokens.get(token_hash)
        if not token or token["revokedAt"] is not None or token["expiresAt"] <= now:
            return None
        prior = deepcopy(token)
        token["revokedAt"] = now
        return prior

    async def revoke_family(self, family_id: str, now: datetime) -> None:
        family = self.families.get(family_id)
        if family and family["revokedAt"] is None:
            family["revokedAt"] = now
        for token in self.tokens.values():
            if token["familyId"] == family_id and token["revokedAt"] is None:
                token["revokedAt"] = now

    async def revoke_user(self, user_id: ObjectId, now: datetime) -> None:
        for family in self.families.values():
            if family["userId"] == user_id and family["revokedAt"] is None:
                family["revokedAt"] = now
        for token in self.tokens.values():
            if token["userId"] == user_id and token["revokedAt"] is None:
                token["revokedAt"] = now


class NoopRateLimiter:
    async def check_many(self, _rules):
        return None


class FakeAuditRecorder:
    def __init__(self) -> None:
        self.entries: list[dict[str, Any]] = []

    async def record(self, **entry: Any) -> dict[str, Any]:
        self.entries.append(entry)
        return entry


def build_auth() -> tuple[AuthService, FakeUsers, FakeRefreshTokens, Settings]:
    settings = Settings(
        mongodb_uri="mongodb://localhost:27017/hireai_test",
        jwt_secret="phase-1-test-secret-that-is-long-enough",
        jwt_expires_in="15m",
    )
    user = {
        "_id": ObjectId(),
        "name": "Test User",
        "email": "test@example.com",
        "role": "candidate",
        "isActive": True,
        "tokenVersion": 0,
    }
    users = FakeUsers(user)
    refresh_tokens = FakeRefreshTokens()
    service = AuthService(users, settings, refresh_tokens)  # type: ignore[arg-type]
    return service, users, refresh_tokens, settings


def test_cors_origins_are_explicit_and_reject_wildcards() -> None:
    settings = Settings(
        jwt_secret="phase-1-test-secret-that-is-long-enough",
        frontend_url="https://app.example.com, http://localhost:3000",
    )
    assert settings.cors_origins == [
        "https://app.example.com",
        "http://localhost:3000",
    ]

    wildcard_settings = Settings(
        jwt_secret="phase-1-test-secret-that-is-long-enough",
        frontend_url="*",
    )
    with pytest.raises(ValueError):
        _ = wildcard_settings.cors_origins


def test_cookie_secure_override_and_production_default() -> None:
    secret = "phase-5-cookie-test-secret-that-is-long-enough"
    assert Settings(jwt_secret=secret).secure_cookies is False
    assert Settings(jwt_secret=secret, environment="production").secure_cookies is True
    assert Settings(
        jwt_secret=secret,
        environment="production",
        cookie_secure=False,
    ).secure_cookies is False
    assert Settings(
        jwt_secret=secret,
        environment="development",
        cookie_secure=True,
    ).secure_cookies is True


@pytest.mark.asyncio
async def test_live_database_role_rejects_stale_role_token() -> None:
    service, users, _refresh_tokens, settings = build_auth()
    token = create_access_token(str(users.user["_id"]), "candidate", 0, settings)
    users.user["role"] = "recruiter"

    with pytest.raises(ApiError) as error:
        await get_current_user(
            HTTPAuthorizationCredentials(scheme="Bearer", credentials=token),
            users,  # type: ignore[arg-type]
            settings,
        )
    assert error.value.status_code == 401
    assert error.value.code == "INVALID_TOKEN"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "inactive_state",
    [{"isActive": False}, {"status": "suspended"}, {"status": "deactivated"}],
)
async def test_live_database_blocks_inactive_user(inactive_state: dict[str, Any]) -> None:
    _service, users, _refresh_tokens, settings = build_auth()
    token = create_access_token(str(users.user["_id"]), "candidate", 0, settings)
    users.user.update(inactive_state)

    with pytest.raises(ApiError) as error:
        await get_current_user(
            HTTPAuthorizationCredentials(scheme="Bearer", credentials=token),
            users,  # type: ignore[arg-type]
            settings,
        )
    assert error.value.status_code == 401


@pytest.mark.asyncio
async def test_refresh_rotation_and_replay_revokes_entire_family() -> None:
    service, users, refresh_tokens, _settings = build_auth()
    old_token = await service._issue_refresh_token(
        users.user, user_agent="pytest", ip_address="127.0.0.1"
    )
    assert old_token

    rotated = await service.refresh(
        old_token, user_agent="pytest", ip_address="127.0.0.1"
    )
    new_token = rotated["_refresh_token"]
    assert rotated["token"]
    assert new_token != old_token

    with pytest.raises(ApiError) as replay_error:
        await service.refresh(
            old_token, user_agent="pytest", ip_address="127.0.0.1"
        )
    assert replay_error.value.code == "INVALID_REFRESH_TOKEN"
    family = next(iter(refresh_tokens.families.values()))
    assert family["revokedAt"] is not None
    with pytest.raises(ApiError):
        await service.refresh(
            new_token, user_agent="pytest", ip_address="127.0.0.1"
        )


@pytest.mark.asyncio
async def test_logout_all_invalidates_access_and_refresh_tokens() -> None:
    service, users, _refresh_tokens, settings = build_auth()
    access_token = create_access_token(
        str(users.user["_id"]), "candidate", 0, settings
    )
    refresh_token = await service._issue_refresh_token(
        users.user, user_agent="pytest", ip_address="127.0.0.1"
    )
    assert refresh_token

    await service.logout(users.user["_id"])

    with pytest.raises(ApiError):
        await get_current_user(
            HTTPAuthorizationCredentials(
                scheme="Bearer", credentials=access_token
            ),
            users,  # type: ignore[arg-type]
            settings,
        )
    with pytest.raises(ApiError):
        await service.refresh(
            refresh_token, user_agent="pytest", ip_address="127.0.0.1"
        )


def test_refresh_endpoint_rotates_http_only_cookie_and_rejects_replay() -> None:
    from app.core.config import get_settings
    from app.main import app

    service, users, refresh_tokens, settings = build_auth()
    old_token = asyncio.run(
        service._issue_refresh_token(
            users.user, user_agent="pytest", ip_address="127.0.0.1"
        )
    )
    assert old_token
    overrides = {
        get_settings: lambda: settings,
        get_user_repository: lambda: users,
        get_auth_service: lambda: service,
        get_rate_limiter: lambda: NoopRateLimiter(),
        enforce_general_rate_limit: lambda: None,
    }
    app.dependency_overrides.update(overrides)
    try:
        with TestClient(app) as client:
            client.cookies.set("hireai_refresh", old_token, path="/api/v1/auth")
            rotated = client.post("/api/v1/auth/refresh")
            assert rotated.status_code == 200
            assert rotated.json()["data"]["token"]
            cookie = rotated.headers["set-cookie"].lower()
            assert "httponly" in cookie
            assert "samesite=lax" in cookie
            assert "path=/api/v1/auth" in cookie
            assert rotated.headers["x-content-type-options"] == "nosniff"

            replayed = client.post(
                "/api/v1/auth/refresh",
                headers={"Cookie": f"hireai_refresh={old_token}"},
            )
            assert replayed.status_code == 401
            assert next(iter(refresh_tokens.families.values()))["revokedAt"] is not None
    finally:
        for dependency in overrides:
            app.dependency_overrides.pop(dependency, None)


def test_logout_all_endpoint_invalidates_access_and_clears_refresh_cookie() -> None:
    from app.core.config import get_settings
    from app.main import app

    service, users, _refresh_tokens, settings = build_auth()
    access_token = create_access_token(
        str(users.user["_id"]), "candidate", 0, settings
    )
    audit = FakeAuditRecorder()
    overrides = {
        get_settings: lambda: settings,
        get_user_repository: lambda: users,
        get_auth_service: lambda: service,
        get_rate_limiter: lambda: NoopRateLimiter(),
        enforce_general_rate_limit: lambda: None,
        get_audit_service: lambda: audit,
    }
    app.dependency_overrides.update(overrides)
    try:
        with TestClient(app) as client:
            client.cookies.set("hireai_refresh", "unused", path="/api/v1/auth")
            response = client.post(
                "/api/v1/auth/logout-all",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            assert response.status_code == 200
            assert "max-age=0" in response.headers["set-cookie"].lower()
            assert audit.entries[0]["action"] == "auth.logout_all"
            assert audit.entries[0]["request_id"] == response.headers["x-request-id"]
            invalidated = client.get(
                "/api/v1/auth/me",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            assert invalidated.status_code == 401
    finally:
        for dependency in overrides:
            app.dependency_overrides.pop(dependency, None)
