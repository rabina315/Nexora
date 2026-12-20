from copy import deepcopy
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.api.deps import enforce_general_rate_limit, get_user_repository
from app.core.config import Settings, get_settings
from app.core.logging_config import JsonLogFormatter, bind_request_id, reset_request_id
from app.core.security import create_access_token
from app.main import app
from app.repositories.user_repo import UserRepository
from app.services.admin_service import AdminService


def _settings() -> Settings:
    return Settings(jwt_secret="phase-4-admin-test-secret-that-is-long-enough")


def _user(role: str, *, is_active: bool = True) -> dict:
    now = datetime.now(timezone.utc)
    return {
        "_id": ObjectId(),
        "name": f"{role.title()} User",
        "email": f"{role}@example.com",
        "role": role,
        "isActive": is_active,
        "status": "active" if is_active else "suspended",
        "tokenVersion": 0,
        "createdAt": now,
        "updatedAt": now,
    }


class FakeUsersCollection:
    def __init__(self, users: list[dict]) -> None:
        self.users = {user["_id"]: user for user in users}

    async def find_one(self, query):
        return self.users.get(query.get("_id"))


class FakeAdminRepository:
    def __init__(self, users: list[dict]) -> None:
        self.users = {user["_id"]: user for user in users}

    async def find_user(self, user_id):
        user = self.users.get(user_id)
        return deepcopy(user) if user else None

    async def update_user_status(self, user_id, role, status):
        user = self.users.get(user_id)
        if not user or user["role"] != role:
            return None
        user["isActive"] = status == "active"
        user["status"] = status
        user["updatedAt"] = datetime.now(timezone.utc)
        if status == "suspended":
            user["tokenVersion"] = user.get("tokenVersion", 0) + 1
        return deepcopy(user)


class FakeRefreshTokens:
    def __init__(self) -> None:
        self.revoked_users: list[ObjectId] = []

    async def revoke_user(self, user_id, _now):
        self.revoked_users.append(user_id)


class FakeAuditService:
    def __init__(self) -> None:
        self.entries: list[dict] = []

    async def record(self, **entry):
        self.entries.append(entry)
        return entry


def _auth_overrides(settings: Settings, users: list[dict]) -> dict:
    collection = FakeUsersCollection(users)
    return {
        get_settings: lambda: settings,
        get_user_repository: lambda: UserRepository(collection),
        enforce_general_rate_limit: lambda: None,
    }


def test_admin_routes_enforce_database_role_and_return_stats():
    settings = _settings()
    users = [_user("candidate"), _user("recruiter"), _user("admin")]
    stats = {
        "totalUsers": 3,
        "candidates": 1,
        "recruiters": 1,
        "activeUsers": 3,
        "suspendedUsers": 0,
        "totalJobs": 2,
        "totalApplications": 4,
        "automation": {"pending": 0, "deliveredLast24Hours": 1, "failedLast24Hours": 0},
    }
    from app.api.v1.admin import get_admin_service

    app.state.settings = settings
    app.dependency_overrides.update(_auth_overrides(settings, users))
    app.dependency_overrides[get_admin_service] = lambda: SimpleNamespace(
        stats=AsyncMock(return_value=stats)
    )
    try:
        client = TestClient(app)
        for user in users[:2]:
            token = create_access_token(
                str(user["_id"]), user["role"], user["tokenVersion"], settings
            )
            response = client.get(
                "/api/v1/admin/stats",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert response.status_code == 403

        admin = users[2]
        token = create_access_token(
            str(admin["_id"]), admin["role"], admin["tokenVersion"], settings
        )
        response = client.get(
            "/api/v1/admin/stats",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 200
        assert response.json()["data"]["stats"] == stats
    finally:
        app.dependency_overrides.clear()


def test_admin_suspension_revokes_sessions_and_writes_audit_log():
    settings = _settings()
    admin = _user("admin")
    candidate = _user("candidate")
    recruiter = _user("recruiter")
    admin_repository = FakeAdminRepository([admin, candidate, recruiter])
    refresh_tokens = FakeRefreshTokens()
    audit = FakeAuditService()
    service = AdminService(
        admin_repository,  # type: ignore[arg-type]
        refresh_tokens,  # type: ignore[arg-type]
        audit,  # type: ignore[arg-type]
    )
    from app.api.v1.admin import get_admin_service

    app.state.settings = settings
    app.dependency_overrides.update(
        _auth_overrides(settings, [admin, candidate, recruiter])
    )
    app.dependency_overrides[get_admin_service] = lambda: service
    admin_token = create_access_token(
        str(admin["_id"]), "admin", admin["tokenVersion"], settings
    )
    candidate_token = create_access_token(
        str(candidate["_id"]), "candidate", candidate["tokenVersion"], settings
    )
    recruiter_token = create_access_token(
        str(recruiter["_id"]), "recruiter", recruiter["tokenVersion"], settings
    )
    try:
        client = TestClient(app)
        for target in (candidate, recruiter):
            response = client.patch(
                f"/api/v1/admin/users/{target['_id']}/status",
                json={"status": "suspended"},
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert response.status_code == 200
            assert response.json()["data"]["user"]["status"] == "suspended"
            assert admin_repository.users[target["_id"]]["tokenVersion"] == 1

        assert admin_repository.users[candidate["_id"]]["tokenVersion"] == 1
        assert refresh_tokens.revoked_users == [candidate["_id"], recruiter["_id"]]
        assert audit.entries[0]["action"] == "user.status_updated"
        assert audit.entries[0]["request_id"] is not None

        for token in (candidate_token, recruiter_token):
            rejected = client.get(
                "/api/v1/admin/stats",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert rejected.status_code == 401
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_admin_cannot_suspend_self():
    admin = _user("admin")
    repository = FakeAdminRepository([admin])
    service = AdminService(
        repository,  # type: ignore[arg-type]
        FakeRefreshTokens(),  # type: ignore[arg-type]
        FakeAuditService(),  # type: ignore[arg-type]
    )
    from app.api.deps import AuthenticatedPrincipal
    from app.core.errors import ApiError

    actor = AuthenticatedPrincipal(admin["_id"], "admin", 0, admin)
    with pytest.raises(ApiError) as error:
        await service.update_user_status(
            actor,
            str(admin["_id"]),
            "suspended",
            request_id="request-id",
        )
    assert error.value.status_code == 403
    assert error.value.code == "SELF_SUSPENSION_FORBIDDEN"


@pytest.mark.asyncio
async def test_admin_cannot_modify_peer_admin_without_database_super_admin_flag():
    actor_user = _user("admin")
    target_user = _user("admin")
    repository = FakeAdminRepository([actor_user, target_user])
    service = AdminService(
        repository,  # type: ignore[arg-type]
        FakeRefreshTokens(),  # type: ignore[arg-type]
        FakeAuditService(),  # type: ignore[arg-type]
    )
    from app.api.deps import AuthenticatedPrincipal
    from app.core.errors import ApiError

    actor = AuthenticatedPrincipal(
        actor_user["_id"], "admin", 0, actor_user
    )
    with pytest.raises(ApiError) as error:
        await service.update_user_status(
            actor,
            str(target_user["_id"]),
            "suspended",
            request_id="request-id",
        )
    assert error.value.status_code == 403
    assert error.value.code == "ADMIN_ACCOUNT_PROTECTED"
    assert repository.users[target_user["_id"]]["isActive"] is True


def test_health_readiness_and_request_id_headers(monkeypatch):
    from app.api.v1 import health

    app.state.settings = _settings()
    app.state.mongo_client = object()
    ping = AsyncMock(return_value=None)
    monkeypatch.setattr(health, "check_mongodb", ping)

    client = TestClient(app)
    health_response = client.get("/api/v1/health")
    ready_response = client.get("/api/v1/health/ready")
    health_request_id = health_response.headers["x-request-id"]
    ready_request_id = ready_response.headers["x-request-id"]

    assert health_response.status_code == 200
    assert ready_response.status_code == 200
    assert health_response.json()["data"]["database"] == "connected"
    assert ready_response.json()["data"]["database"] == "connected"
    assert len(health_request_id) == 32
    assert len(ready_request_id) == 32
    assert health_request_id != ready_request_id
    assert ping.await_count == 2


def test_health_returns_unready_when_mongodb_ping_fails(monkeypatch):
    from app.api.v1 import health

    app.state.settings = _settings()
    app.state.mongo_client = object()

    async def fail_ping(*_args, **_kwargs):
        raise RuntimeError("database details should not be exposed")

    monkeypatch.setattr(health, "check_mongodb", fail_ping)
    response = TestClient(app).get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.headers.get("x-request-id")
    assert "database details" not in response.text


def test_log_formatter_redacts_credentials_and_binds_request_id():
    import logging

    request_id = bind_request_id("correlation-id")
    try:
        record = logging.LogRecord(
            "hireai.test",
            logging.INFO,
            __file__,
            1,
            "password=%s refresh_token=%s resume_text=%s",
            ("pass-value", "a" * 48, "private resume body"),
            None,
        )
        formatted = JsonLogFormatter().format(record)
    finally:
        reset_request_id(request_id)

    assert "correlation-id" in formatted
    assert "pass-value" not in formatted
    assert "a" * 48 not in formatted
    assert "private resume body" not in formatted
