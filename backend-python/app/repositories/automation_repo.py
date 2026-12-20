import hashlib
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError


class AutomationRepository:
    """Stores n8n delivery callbacks as append-only operational records."""

    def __init__(self, database: Any) -> None:
        self.collection = database["automationevents"]

    async def record_callback(self, body: dict[str, Any]) -> dict[str, Any]:
        callback_id = ObjectId(
            hashlib.sha256(body["eventId"].encode("utf-8")).digest()[:12]
        )
        document = {
            **body,
            "_id": callback_id,
            "receivedAt": datetime.now(timezone.utc),
        }
        try:
            result = await self.collection.insert_one(document)
            document["_id"] = result.inserted_id
            return document
        except DuplicateKeyError:
            existing = await self.collection.find_one({"_id": callback_id})
            if existing is None:
                existing = await self.collection.find_one(
                    {"eventId": body["eventId"]}
                )
            if existing is None:
                raise
            return existing
