from datetime import datetime, timedelta, timezone
from typing import Any

from pymongo import ReturnDocument


class AutomationOutboxRepository:
    """Durable, atomically claimed n8n delivery records."""

    def __init__(self, database: Any) -> None:
        self.collection = database["automation_outbox"]

    async def enqueue(self, document: dict[str, Any]) -> None:
        await self.collection.update_one(
            {"_id": document["_id"]},
            {"$setOnInsert": document},
            upsert=True,
        )

    async def claim_next(
        self, event_id: str | None = None
    ) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc)
        query: dict[str, Any] = {
            "status": "pending",
            "attempts": {"$lt": 3},
            "nextRetryAt": {"$lte": now},
            "$or": [
                {"lockedUntil": {"$exists": False}},
                {"lockedUntil": {"$lte": now}},
            ],
        }
        if event_id is not None:
            query["_id"] = event_id
        return await self.collection.find_one_and_update(
            query,
            {
                "$inc": {"attempts": 1},
                "$set": {
                    "lockedUntil": now + timedelta(seconds=30),
                    "updatedAt": now,
                },
            },
            sort=[("nextRetryAt", 1), ("createdAt", 1)],
            return_document=ReturnDocument.AFTER,
        )

    async def mark_delivered(self, event_id: str) -> None:
        now = datetime.now(timezone.utc)
        await self.collection.update_one(
            {"_id": event_id},
            {
                "$set": {
                    "status": "delivered",
                    "deliveredAt": now,
                    "updatedAt": now,
                    "lastError": None,
                },
                "$unset": {"lockedUntil": ""},
            },
        )

    async def mark_failed(
        self,
        event_id: str,
        *,
        attempts: int,
        error: str,
        retryable: bool,
        retry_delay_seconds: float,
    ) -> datetime | None:
        now = datetime.now(timezone.utc)
        should_retry = retryable and attempts < 3
        next_retry = (
            now + timedelta(seconds=retry_delay_seconds) if should_retry else None
        )
        fields: dict[str, Any] = {
            "status": "pending" if should_retry else "failed",
            "lastError": error,
            "updatedAt": now,
            "nextRetryAt": next_retry,
        }
        await self.collection.update_one(
            {"_id": event_id},
            {"$set": fields, "$unset": {"lockedUntil": ""}},
        )
        return next_retry
