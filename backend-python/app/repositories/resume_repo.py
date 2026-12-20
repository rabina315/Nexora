from datetime import datetime, timezone
from typing import Any

from bson import ObjectId


class ResumeRepository:
    def __init__(self, database: Any) -> None:
        self.collection = database["resumes"]

    async def list_for_candidate(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        cursor = self.collection.find({"candidateId": candidate_id}).sort("createdAt", -1)
        return await cursor.to_list(length=None)

    async def find_for_candidate(
        self, candidate_id: ObjectId, resume_id: ObjectId
    ) -> dict[str, Any] | None:
        return await self.collection.find_one({"_id": resume_id, "candidateId": candidate_id})

    async def has_active_resume(self, candidate_id: ObjectId) -> bool:
        return await self.collection.find_one(
            {"candidateId": candidate_id, "isActive": True}, {"_id": 1}
        ) is not None

    async def create_resume(
        self,
        *,
        candidate_id: ObjectId,
        original_filename: str,
        storage_key: str,
        file_size: int,
        is_active: bool,
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        resume = {
            "candidateId": candidate_id,
            "originalFilename": original_filename,
            "storageKey": storage_key,
            "mimeType": "application/pdf",
            "fileSize": file_size,
            "isActive": is_active,
            "createdAt": now,
            "updatedAt": now,
            "__v": 0,
        }
        result = await self.collection.insert_one(resume)
        resume["_id"] = result.inserted_id
        return resume

    async def clear_active_for_candidate(self, candidate_id: ObjectId) -> None:
        await self.collection.update_many(
            {"candidateId": candidate_id},
            {"$set": {"isActive": False, "updatedAt": datetime.now(timezone.utc)}},
        )

    async def set_active(self, candidate_id: ObjectId, resume_id: ObjectId) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc)
        return await self.collection.find_one_and_update(
            {"_id": resume_id, "candidateId": candidate_id},
            {"$set": {"isActive": True, "updatedAt": now}},
            return_document=True,
        )

    async def delete_for_candidate(
        self, candidate_id: ObjectId, resume_id: ObjectId
    ) -> dict[str, Any] | None:
        return await self.collection.find_one_and_delete(
            {"_id": resume_id, "candidateId": candidate_id}
        )
