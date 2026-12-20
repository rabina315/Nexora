import asyncio
import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.core.config import Settings
from app.core.errors import ApiError
from app.core.security import create_access_token, hash_password, verify_password
from app.repositories.refresh_token_repo import RefreshTokenRepository
from app.repositories.user_repo import UserRepository
from app.schemas.auth import LoginRequest, RegisterRequest

logger = logging.getLogger("hireai.auth")


def _account_is_active(user: dict[str, Any]) -> bool:
    if not user.get("isActive", True):
        return False
    status = str(user.get("status", "active")).strip().lower()
    return status not in {"suspended", "deactivated", "inactive", "disabled", "blocked", "deleted"}


def _is_expired(value: datetime, now: datetime) -> bool:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value <= now


def public_user(user: dict[str, Any]) -> dict[str, Any]:
    """Expose only the fields in the existing public user response."""
    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "isActive": user.get("isActive", True),
        "createdAt": user["createdAt"],
        "updatedAt": user["updatedAt"],
    }


class AuthService:
    def __init__(
        self,
        users: UserRepository,
        settings: Settings,
        refresh_tokens: RefreshTokenRepository | None = None,
    ) -> None:
        self.users = users
        self.settings = settings
        self.refresh_tokens = refresh_tokens

    def _auth_result(self, user: dict[str, Any]) -> dict[str, Any]:
        return {
            "user": public_user(user),
            "token": create_access_token(
                str(user["_id"]), user["role"], int(user.get("tokenVersion", 0)), self.settings
            ),
        }

    async def _issue_refresh_token(
        self,
        user: dict[str, Any],
        *,
        user_agent: str | None,
        ip_address: str | None,
        family_id: str | None = None,
    ) -> str | None:
        if self.refresh_tokens is None:
            return None
        now = datetime.now(timezone.utc)
        family_id = family_id or secrets.token_urlsafe(24)
        expires_at = now + timedelta(days=self.settings.refresh_token_ttl_days)
        if await self.refresh_tokens.find_family(family_id) is None:
            await self.refresh_tokens.create_family(
                {
                    "recordType": "family",
                    "tokenHash": f"family:{family_id}",
                    "userId": user["_id"],
                    "familyId": family_id,
                    "tokenVersion": int(user.get("tokenVersion", 0)),
                    "expiresAt": expires_at,
                    "revokedAt": None,
                    "createdAt": now,
                    "userAgent": user_agent,
                    "ipAddress": ip_address,
                }
            )
        refresh_token = secrets.token_urlsafe(48)
        await self.refresh_tokens.create_token(
            {
                "recordType": "refresh",
                "tokenHash": hashlib.sha256(refresh_token.encode("utf-8")).hexdigest(),
                "userId": user["_id"],
                "familyId": family_id,
                "tokenVersion": int(user.get("tokenVersion", 0)),
                "role": user["role"],
                "expiresAt": expires_at,
                "revokedAt": None,
                "createdAt": now,
                "userAgent": user_agent,
                "ipAddress": ip_address,
            }
        )
        return refresh_token

    async def _with_refresh_cookie_value(
        self,
        result: dict[str, Any],
        user: dict[str, Any],
        *,
        user_agent: str | None,
        ip_address: str | None,
    ) -> dict[str, Any]:
        token = await self._issue_refresh_token(
            user, user_agent=user_agent, ip_address=ip_address
        )
        if token:
            result["_refresh_token"] = token
        return result

    async def register(
        self,
        input: RegisterRequest,
        *,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> dict[str, Any]:
        if await self.users.find_by_email(str(input.email)):
            raise ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists")
        try:
            user = await self.users.create_user(
                name=input.name.strip(),
                email=str(input.email).lower(),
                password_hash=await asyncio.to_thread(hash_password, input.password),
                role=input.role,
            )
        except DuplicateKeyError as exc:
            # The unique email index handles simultaneous registrations safely.
            raise ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists") from exc
        logger.info(
            "auth.register.succeeded",
            extra={"action": "auth.register.succeeded", "actor_id": str(user["_id"])},
        )
        return await self._with_refresh_cookie_value(
            self._auth_result(user), user, user_agent=user_agent, ip_address=ip_address
        )

    async def login(
        self,
        input: LoginRequest,
        *,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> dict[str, Any]:
        user = await self.users.find_by_email(str(input.email).lower())
        password_matches = user is not None and await asyncio.to_thread(
            verify_password, input.password, user.get("passwordHash", "")
        )
        if not password_matches:
            logger.warning(
                "auth.login.failed",
                extra={"action": "auth.login.failed"},
            )
            raise ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect")
        if not _account_is_active(user):
            logger.warning(
                "auth.login.blocked_inactive",
                extra={
                    "action": "auth.login.blocked_inactive",
                    "actor_id": str(user["_id"]),
                },
            )
            raise ApiError(403, "ACCOUNT_INACTIVE", "This account is inactive")
        logger.info(
            "auth.login.succeeded",
            extra={"action": "auth.login.succeeded", "actor_id": str(user["_id"])},
        )
        return await self._with_refresh_cookie_value(
            self._auth_result(user), user, user_agent=user_agent, ip_address=ip_address
        )

    async def refresh(
        self,
        refresh_token: str | None,
        *,
        user_agent: str | None,
        ip_address: str | None,
    ) -> dict[str, Any]:
        if self.refresh_tokens is None or not refresh_token:
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")
        now = datetime.now(timezone.utc)
        token_hash = hashlib.sha256(refresh_token.encode("utf-8")).hexdigest()
        stored = await self.refresh_tokens.find_token(token_hash)
        if not stored:
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")
        family_id = stored["familyId"]
        if stored.get("revokedAt") is not None:
            await self.refresh_tokens.revoke_family(family_id, now)
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")

        family = await self.refresh_tokens.find_family(family_id)
        if (
            not family
            or family.get("revokedAt") is not None
            or _is_expired(family["expiresAt"], now)
        ):
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")

        consumed = await self.refresh_tokens.consume(token_hash, now)
        if consumed is None:
            latest = await self.refresh_tokens.find_token(token_hash)
            if latest and latest.get("revokedAt") is not None:
                await self.refresh_tokens.revoke_family(family_id, now)
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")

        # Re-check the marker after consuming to close the rotation/replay race.
        family = await self.refresh_tokens.find_family(family_id)
        if not family or family.get("revokedAt") is not None:
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")

        user = await self.users.find_by_id(consumed["userId"])
        try:
            user_token_version_matches = (
                user is not None
                and int(user.get("tokenVersion", 0))
                == int(consumed.get("tokenVersion", 0))
            )
        except (TypeError, ValueError):
            user_token_version_matches = False
        if (
            not user
            or not _account_is_active(user)
            or not user_token_version_matches
            or user.get("role") != consumed.get("role")
        ):
            await self.refresh_tokens.revoke_family(family_id, now)
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")

        rotated = await self._issue_refresh_token(
            user,
            user_agent=user_agent,
            ip_address=ip_address,
            family_id=family_id,
        )
        if not rotated:
            raise ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired")
        logger.info(
            "auth.refresh.succeeded",
            extra={"action": "auth.refresh.succeeded", "actor_id": str(user["_id"])},
        )
        return {
            "token": create_access_token(
                str(user["_id"]), user["role"], int(user.get("tokenVersion", 0)), self.settings
            ),
            "_refresh_token": rotated,
        }

    async def refresh_rate_identity(self, refresh_token: str | None) -> str:
        if not refresh_token or self.refresh_tokens is None:
            return "missing-refresh-token"
        token_hash = hashlib.sha256(refresh_token.encode("utf-8")).hexdigest()
        stored = await self.refresh_tokens.find_token(token_hash)
        if stored:
            user = await self.users.find_by_id(stored["userId"])
            if user and user.get("email"):
                return f"email:{str(user['email']).lower()}"
        return f"refresh-token:{token_hash}"

    async def get_me(self, user_id: ObjectId) -> dict[str, Any]:
        user = await self.users.find_by_id(user_id)
        if not user or not _account_is_active(user):
            raise ApiError(401, "UNAUTHORIZED", "Authentication is required")
        return public_user(user)

    async def logout(self, user_id: ObjectId) -> None:
        if self.refresh_tokens is not None:
            await self.refresh_tokens.revoke_user(user_id, datetime.now(timezone.utc))
        await self.users.increment_token_version(user_id)
