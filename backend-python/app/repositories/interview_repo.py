from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument


class InterviewRepository:
    """Persistence for AI mock interview sessions in MongoDB."""

    def __init__(self, database: Any) -> None:
        self.collection = database["mock_interviews"]

    async def create(self, document: dict[str, Any]) -> dict[str, Any]:
        inserted = await self.collection.insert_one(document)
        document["_id"] = inserted.inserted_id
        return document

    async def list_for_candidate(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        cursor = self.collection.find({"candidateId": candidate_id}).sort("createdAt", -1)
        return await cursor.to_list(length=None)

    async def find_for_candidate(self, candidate_id: ObjectId, session_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one({"_id": session_id, "candidateId": candidate_id})

    async def update_session(
        self,
        session_id: ObjectId,
        candidate_id: ObjectId,
        update: dict[str, Any],
    ) -> dict[str, Any] | None:
        return await self.collection.find_one_and_update(
            {"_id": session_id, "candidateId": candidate_id},
            {"$set": update},
            return_document=ReturnDocument.AFTER,
        )
