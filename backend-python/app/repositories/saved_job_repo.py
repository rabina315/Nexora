from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError


class SavedJobRepository:
    def __init__(self, database: Any) -> None:
        self.collection = database["savedjobs"]

    async def save(self, candidate_id: ObjectId, job_id: ObjectId) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        saved_job = {
            "candidateId": candidate_id,
            "jobId": job_id,
            "createdAt": now,
            "updatedAt": now,
            "__v": 0,
        }
        try:
            result = await self.collection.insert_one(saved_job)
        except DuplicateKeyError:
            raise
        saved_job["_id"] = result.inserted_id
        return saved_job

    async def delete(self, candidate_id: ObjectId, job_id: ObjectId) -> bool:
        result = await self.collection.delete_one({"candidateId": candidate_id, "jobId": job_id})
        return result.deleted_count > 0

    async def list_for_candidate(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        cursor = self.collection.find({"candidateId": candidate_id}).sort("createdAt", -1)
        return await cursor.to_list(length=None)
