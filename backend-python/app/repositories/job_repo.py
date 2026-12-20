from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument


class JobRepository:
    def __init__(self, database: Any) -> None:
        self.collection = database["jobs"]

    async def create(self, recruiter_id: ObjectId, fields: dict[str, Any]) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        job = {
            **fields,
            "recruiterId": recruiter_id,
            "createdAt": now,
            "updatedAt": now,
            "__v": 0,
        }
        result = await self.collection.insert_one(job)
        job["_id"] = result.inserted_id
        return job

    async def find_by_id(self, job_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one({"_id": job_id})

    async def find_owned(self, job_id: ObjectId, recruiter_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one({"_id": job_id, "recruiterId": recruiter_id})

    async def find_public_or_owned(
        self, job_id: ObjectId, recruiter_id: ObjectId | None
    ) -> dict[str, Any] | None:
        query: dict[str, Any] = {"_id": job_id, "status": "ACTIVE"}
        if recruiter_id is not None:
            query = {"_id": job_id, "$or": [{"status": "ACTIVE"}, {"recruiterId": recruiter_id}]}
        return await self.collection.find_one(query)

    async def list_owned(self, recruiter_id: ObjectId) -> list[dict[str, Any]]:
        cursor = self.collection.find({"recruiterId": recruiter_id}).sort("createdAt", -1)
        return await cursor.to_list(length=None)

    async def update_owned(
        self, job_id: ObjectId, recruiter_id: ObjectId, fields: dict[str, Any]
    ) -> dict[str, Any] | None:
        return await self.collection.find_one_and_update(
            {"_id": job_id, "recruiterId": recruiter_id},
            {"$set": {**fields, "updatedAt": datetime.now(timezone.utc)}},
            return_document=ReturnDocument.AFTER,
        )

    async def delete_owned(self, job_id: ObjectId, recruiter_id: ObjectId) -> bool:
        result = await self.collection.delete_one({"_id": job_id, "recruiterId": recruiter_id})
        return result.deleted_count > 0

    async def search_active(
        self, query: dict[str, Any], *, page: int, limit: int, oldest: bool
    ) -> tuple[list[dict[str, Any]], int]:
        sort_order = 1 if oldest else -1
        cursor = self.collection.find(query).sort("createdAt", sort_order).skip((page - 1) * limit).limit(limit)
        jobs = await cursor.to_list(length=limit)
        total = await self.collection.count_documents(query)
        return jobs, total

    async def find_many_by_ids(self, job_ids: list[ObjectId]) -> list[dict[str, Any]]:
        if not job_ids:
            return []
        cursor = self.collection.find({"_id": {"$in": job_ids}})
        return await cursor.to_list(length=len(job_ids))
