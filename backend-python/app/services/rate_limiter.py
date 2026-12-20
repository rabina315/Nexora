import hashlib
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError


@dataclass(frozen=True)
class RateLimitRule:
    policy: str
    identity: str
    limit: int
    window_seconds: int


class MongoRateLimiter:
    """Atomic fixed-window counters shared by all API workers."""

    def __init__(self, collection: Any) -> None:
        self.collection = collection

    async def check_many(self, rules: Sequence[RateLimitRule]) -> None:
        for rule in rules:
            await self._consume(rule)

    async def _consume(self, rule: RateLimitRule) -> None:
        now = time.time()
        window_start = int(now) - int(now) % rule.window_seconds
        window_end = window_start + rule.window_seconds
        identity_hash = hashlib.sha256(rule.identity.encode("utf-8")).hexdigest()
        counter_id = hashlib.sha256(
            f"{rule.policy}:{identity_hash}:{window_start}".encode("utf-8")
        ).hexdigest()
        expires_at = datetime.fromtimestamp(window_end + 60, timezone.utc)
        query = {"_id": counter_id}
        update = {
            "$inc": {"count": 1},
            "$setOnInsert": {
                "policy": rule.policy,
                "identityHash": identity_hash,
                "windowStart": datetime.fromtimestamp(window_start, timezone.utc),
                "expiresAt": expires_at,
            },
        }
        try:
            counter = await self.collection.find_one_and_update(
                query,
                update,
                upsert=True,
                return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            # A concurrent first request can win the upsert after this request's
            # initial lookup; retry the atomic increment against that document.
            counter = await self.collection.find_one_and_update(
                query,
                {"$inc": {"count": 1}},
                return_document=ReturnDocument.AFTER,
            )

        if int(counter["count"]) > rule.limit:
            retry_after = max(1, int(window_end - time.time()))
            raise ApiError(
                429,
                "RATE_LIMITED",
                "Too many requests",
                headers={"Retry-After": str(retry_after)},
            )
