import os
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.repositories.user_repo import UserRepository
from app.services.auth_service import AuthService
from app.schemas.auth import LoginRequest, RegisterRequest
from pydantic import ValidationError

NODE_BCRYPT_HASH = "$2b$12$591oWxufCSHYqfiwq0F6QOkx93YvhuyZnSJuZL8wGJKhvOgIUZqWe"
NODE_BCRYPT_PASSWORD = "HireAI-Node-Bcrypt-123"
NODE_JWT = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
    "eyJzdWIiOiI1MDdmMWY3N2JjZjg2Y2Q3OTk0MzkwMTEiLCJyb2xlIjoiY2FuZGlkYXRlIiwidG9rZW5WZXJzaW9uIjo0LCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6NDEwMjQ0NDgwMH0."
    "XDGWLLDqzX-BcnFQPEPHDU3tLCM3YeJi84NKJnbGI8U"
)


def make_settings() -> Settings:
    return Settings(
        mongodb_uri="mongodb://localhost:27017/hireai_test",
        jwt_secret="phase-2-test-secret-that-is-long-enough",
        jwt_expires_in="15m",
    )


class FakeUserRepository:
    def __init__(self) -> None:
        self.users: dict[ObjectId, dict] = {}

    async def find_by_email(self, email: str) -> dict | None:
        return next((user for user in self.users.values() if user["email"] == email), None)

    async def find_by_id(self, user_id: ObjectId) -> dict | None:
        return self.users.get(user_id)

    async def create_user(self, *, name: str, email: str, password_hash: str, role: str) -> dict:
        user_id = ObjectId()
        now = datetime.now(timezone.utc)
        user = {
            "_id": user_id,
            "name": name,
            "email": email,
            "passwordHash": password_hash,
            "role": role,
            "isActive": True,
            "tokenVersion": 0,
            "createdAt": now,
            "updatedAt": now,
        }
        self.users[user_id] = user
        return user

    async def increment_token_version(self, user_id: ObjectId) -> dict | None:
        user = self.users.get(user_id)
        if user:
            user["tokenVersion"] += 1
        return user


def test_python_verifies_node_bcryptjs_hash() -> None:
    assert verify_password(NODE_BCRYPT_PASSWORD, NODE_BCRYPT_HASH)
    assert not verify_password("incorrect-password", NODE_BCRYPT_HASH)


@pytest.mark.asyncio
async def test_login_accepts_existing_node_bcryptjs_hash() -> None:
    users = FakeUserRepository()
    user_id = ObjectId()
    now = datetime.now(timezone.utc)
    users.users[user_id] = {
        "_id": user_id,
        "name": "Existing Candidate",
        "email": "existing@example.com",
        "passwordHash": NODE_BCRYPT_HASH,
        "role": "candidate",
        "isActive": True,
        "tokenVersion": 0,
        "createdAt": now,
        "updatedAt": now,
    }

    result = await AuthService(users, make_settings()).login(
        LoginRequest(email="EXISTING@example.com", password=NODE_BCRYPT_PASSWORD)
    )
    assert result["user"]["email"] == "existing@example.com"
    assert result["user"]["role"] == "candidate"
    assert result["token"]


def test_public_registration_rejects_admin_role() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest(
            name="HireAI Admin",
            email="admin@example.com",
            password="AdminPassword123",
            role="admin",  # type: ignore[arg-type]
        )


def test_password_hashing_uses_bcrypt_and_verifies() -> None:
    hashed = hash_password("HireAI-Password-123")
    assert hashed.startswith(("$2a$", "$2b$", "$2y$"))
    assert bcrypt.checkpw(b"HireAI-Password-123", hashed.encode("ascii"))
    assert verify_password("HireAI-Password-123", hashed)


def test_jwt_claims_and_invalid_secret() -> None:
    settings = make_settings()
    node_claims = decode_access_token(NODE_JWT, settings)
    assert node_claims["sub"] == "507f1f77bcf86cd799439011"
    assert node_claims["role"] == "candidate"
    assert node_claims["tokenVersion"] == 4

    token = create_access_token("507f1f77bcf86cd799439011", "candidate", 4, settings)
    claims = decode_access_token(token, settings)
    assert claims["sub"] == "507f1f77bcf86cd799439011"
    assert claims["role"] == "candidate"
    assert claims["tokenVersion"] == 4
    assert "iat" in claims and "exp" in claims

    with pytest.raises(jwt.InvalidTokenError):
        wrong_secret_settings = Settings(
            mongodb_uri="mongodb://localhost:27017/hireai_test",
            jwt_secret="wrong-secret-that-is-long-enough",
            jwt_expires_in="15m",
        )
        decode_access_token(token, wrong_secret_settings)

    expired_claims = {
        "sub": "507f1f77bcf86cd799439011",
        "role": "candidate",
        "tokenVersion": 4,
        "exp": datetime.now(timezone.utc) - timedelta(seconds=1),
    }
    expired_token = jwt.encode(
        expired_claims,
        settings.jwt_secret.get_secret_value(),
        algorithm="HS256",
    )
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(expired_token, settings)


def test_logout_invalidates_previous_token_and_role_guard_rejects() -> None:
    os.environ.setdefault("JWT_SECRET", "phase-2-test-secret-that-is-long-enough")
    from app.main import app
    from app.api.deps import get_auth_service, get_rate_limiter, get_user_repository

    users = FakeUserRepository()
    settings = make_settings()

    async def override_user_repository() -> FakeUserRepository:
        return users

    class NoopRateLimiter:
        async def check_many(self, _rules):
            return None

    # Replace only settings used for token signing/verification in this test app.
    original_settings = app.state.settings if hasattr(app.state, "settings") else None
    try:
        with TestClient(app) as client:
            app.state.settings = settings
            # get_settings is a separate dependency from app.state settings.
            from app.core.config import get_settings

            app.dependency_overrides[get_settings] = lambda: settings
            app.dependency_overrides[get_user_repository] = override_user_repository
            app.dependency_overrides[get_auth_service] = lambda: AuthService(users, settings)
            app.dependency_overrides[get_rate_limiter] = lambda: NoopRateLimiter()

            response = client.post(
                "/api/v1/auth/register",
                json={"name": "Test Candidate", "email": "candidate@example.com", "password": "Candidate123", "role": "candidate"},
            )
            assert response.status_code == 201
            token = response.json()["data"]["token"]

            forbidden = client.get("/api/v1/auth/admin-test", headers={"Authorization": f"Bearer {token}"})
            assert forbidden.status_code == 403
            assert forbidden.json()["error"]["code"] == "FORBIDDEN"

            logged_out = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {token}"})
            assert logged_out.status_code == 200
            invalidated = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
            assert invalidated.status_code == 401
            assert invalidated.json()["error"]["code"] == "INVALID_TOKEN"
    finally:
        app.dependency_overrides.clear()
        if original_settings is not None:
            app.state.settings = original_settings
