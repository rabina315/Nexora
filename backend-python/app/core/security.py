from datetime import datetime, timedelta, timezone
import re
from typing import Any

import bcrypt
import jwt
from jwt import InvalidTokenError

from app.core.config import Settings

JWT_ALGORITHM = "HS256"
BCRYPT_ROUNDS = 12


def _bcrypt_bytes(password: str) -> bytes:
    # bcryptjs truncates input to bcrypt's 72-byte limit; preserve that behavior.
    return password.encode("utf-8")[:72]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_bcrypt_bytes(password), bcrypt.gensalt(rounds=BCRYPT_ROUNDS)).decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(_bcrypt_bytes(password), password_hash.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        return False


def _expires_in_seconds(value: str) -> int:
    """Parse common jsonwebtoken duration strings (for example ``15m``)."""
    match = re.fullmatch(
        r"\s*(\d+(?:\.\d+)?)\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)\s*",
        value,
        re.I,
    )
    if match:
        amount = float(match.group(1))
        unit = match.group(2).lower()
        if unit in {"ms", "msec", "msecs", "millisecond", "milliseconds"}:
            multiplier = 0.001
        elif unit in {"s", "sec", "secs", "second", "seconds"}:
            multiplier = 1
        elif unit in {"m", "min", "mins", "minute", "minutes"}:
            multiplier = 60
        elif unit in {"h", "hr", "hrs", "hour", "hours"}:
            multiplier = 3600
        elif unit in {"d", "day", "days"}:
            multiplier = 86400
        elif unit in {"w", "week", "weeks"}:
            multiplier = 604800
        else:
            multiplier = 31_557_600
        return int(amount * multiplier)
    if value.strip().isdigit():
        # JWT_EXPIRES_IN is read as a string by Node's config, so jsonwebtoken's
        # ms parser treats a bare numeric string as milliseconds.
        return int(int(value.strip()) / 1000)
    raise ValueError("JWT_EXPIRES_IN must be a duration such as 15m, 1h, or 900s")


def create_access_token(user_id: str, role: str, token_version: int, settings: Settings) -> str:
    now = datetime.now(timezone.utc)
    claims = {
        "sub": user_id,
        "role": role,
        "tokenVersion": token_version,
        "iat": now,
        "exp": now + timedelta(seconds=_expires_in_seconds(settings.jwt_expires_in)),
    }
    return jwt.encode(claims, settings.jwt_secret.get_secret_value(), algorithm=JWT_ALGORITHM)


def decode_access_token(token: str, settings: Settings) -> dict[str, Any]:
    claims = jwt.decode(
        token,
        settings.jwt_secret.get_secret_value(),
        algorithms=[JWT_ALGORITHM],
        options={"require": ["sub", "role", "tokenVersion", "exp"]},
    )
    if not isinstance(claims.get("sub"), str) or not isinstance(claims.get("role"), str):
        raise InvalidTokenError("Required claim has an invalid type")
    if isinstance(claims.get("tokenVersion"), bool) or not isinstance(claims.get("tokenVersion"), int):
        raise InvalidTokenError("tokenVersion has an invalid type")
    return claims
