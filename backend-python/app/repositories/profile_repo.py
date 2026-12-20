from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument


class ProfileRepository:
    def __init__(self, database: Any) -> None:
        self.collection = database["candidateprofiles"]

    async def find_for_user(self, user_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one({"userId": user_id})

    async def upsert_for_user(self, user_id: ObjectId, fields: dict[str, Any]) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc)
        return await self.collection.find_one_and_update(
            {"userId": user_id},
            {
                "$set": {"userId": user_id, **fields, "updatedAt": now},
                "$setOnInsert": {"createdAt": now, "__v": 0},
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )

    def iter_for_matching(self) -> Any:
        cursor = self.collection.find(
            {}, {"userId": 1, "skills": 1, "projects.technologies": 1}
        ).sort("userId", 1)

        async def profiles():
            async for profile in cursor:
                yield profile

        return profiles()
