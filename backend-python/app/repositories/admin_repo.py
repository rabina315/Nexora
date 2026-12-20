import asyncio
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument

_INACTIVE_STATUSES = [
    "suspended",
    "deactivated",
    "inactive",
    "disabled",
    "blocked",
    "deleted",
]


def active_user_query() -> dict[str, Any]:
    return {
        "$and": [
            {"$or": [{"isActive": True}, {"isActive": {"$exists": False}}]},
            {"status": {"$nin": _INACTIVE_STATUSES}},
        ]
    }


def suspended_user_query() -> dict[str, Any]:
    return {
        "$or": [
            {"isActive": False},
            {"status": {"$in": _INACTIVE_STATUSES}},
        ]
    }


class AdminRepository:
    def __init__(self, database: Any) -> None:
        self.database = database
        self.users = database["users"]
        self.jobs = database["jobs"]

    async def stats(self) -> dict[str, Any]:
        since = datetime.now(timezone.utc) - timedelta(days=1)
        outbox = self.database["automation_outbox"]
        events = self.database["automationevents"]
        counts = await asyncio.gather(
            self.users.count_documents({}),
            self.users.count_documents({"role": "candidate"}),
            self.users.count_documents({"role": "recruiter"}),
            self.users.count_documents(active_user_query()),
            self.users.count_documents(suspended_user_query()),
            self.jobs.count_documents({}),
            self.database["applications"].count_documents({}),
            outbox.count_documents({"status": "pending"}),
            outbox.count_documents({"status": "delivered", "updatedAt": {"$gte": since}}),
            outbox.count_documents({"status": "failed", "updatedAt": {"$gte": since}}),
            events.count_documents({"receivedAt": {"$gte": since}}),
        )
        return {
            "totalUsers": counts[0],
            "candidates": counts[1],
            "recruiters": counts[2],
            "activeUsers": counts[3],
            "suspendedUsers": counts[4],
            "totalJobs": counts[5],
            "totalApplications": counts[6],
            "automation": {
                "pending": counts[7],
                "deliveredLast24Hours": counts[8],
                "failedLast24Hours": counts[9],
                "callbacksLast24Hours": counts[10],
            },
        }

    async def list_users(
        self,
        *,
        page: int,
        limit: int,
        search: str | None,
        role: str | None,
        status: str | None,
    ) -> tuple[list[dict[str, Any]], int]:
        clauses: list[dict[str, Any]] = []
        if search:
            pattern = re.escape(search.strip())
            clauses.append(
                {
                    "$or": [
                        {"name": {"$regex": pattern, "$options": "i"}},
                        {"email": {"$regex": pattern, "$options": "i"}},
                    ]
                }
            )
        if role:
            clauses.append({"role": role})
        if status == "active":
            clauses.append(active_user_query())
        elif status == "suspended":
            clauses.append(suspended_user_query())
        query: dict[str, Any] = {"$and": clauses} if clauses else {}
        projection = {
            "name": 1,
            "email": 1,
            "role": 1,
            "isActive": 1,
            "status": 1,
            "isVerified": 1,
            "createdAt": 1,
            "updatedAt": 1,
        }
        cursor = (
            self.users.find(query, projection)
            .sort("createdAt", -1)
            .skip((page - 1) * limit)
            .limit(limit)
        )
        rows = await cursor.to_list(length=limit)
        total = await self.users.count_documents(query)
        return rows, total

    async def find_user(self, user_id: ObjectId) -> dict[str, Any] | None:
        return await self.users.find_one({"_id": user_id})

    async def update_user_status(
        self, user_id: ObjectId, role: str, status: str
    ) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc)
        update: dict[str, Any] = {
            "$set": {
                "isActive": status == "active",
                "status": status,
                "updatedAt": now,
            }
        }
        if status == "suspended":
            update["$inc"] = {"tokenVersion": 1}
        return await self.users.find_one_and_update(
            {"_id": user_id, "role": role},
            update,
            return_document=ReturnDocument.AFTER,
        )

    async def update_recruiter_verification(
        self, user_id: ObjectId, verified: bool
    ) -> dict[str, Any] | None:
        return await self.users.find_one_and_update(
            {"_id": user_id, "role": "recruiter"},
            {
                "$set": {
                    "isVerified": verified,
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
            return_document=ReturnDocument.AFTER,
        )

    async def list_jobs(
        self,
        *,
        page: int,
        limit: int,
        search: str | None,
        status: str | None,
    ) -> tuple[list[dict[str, Any]], int]:
        clauses: list[dict[str, Any]] = []
        if search:
            pattern = re.escape(search.strip())
            clauses.append(
                {
                    "$or": [
                        {"title": {"$regex": pattern, "$options": "i"}},
                        {"companyName": {"$regex": pattern, "$options": "i"}},
                    ]
                }
            )
        if status:
            clauses.append({"status": status})
        query: dict[str, Any] = {"$and": clauses} if clauses else {}
        cursor = (
            self.jobs.find(query)
            .sort("createdAt", -1)
            .skip((page - 1) * limit)
            .limit(limit)
        )
        rows = await cursor.to_list(length=limit)
        total = await self.jobs.count_documents(query)
        return rows, total

    async def find_job(self, job_id: ObjectId) -> dict[str, Any] | None:
        return await self.jobs.find_one({"_id": job_id})

    async def moderate_job(
        self, job_id: ObjectId, status: str
    ) -> dict[str, Any] | None:
        return await self.jobs.find_one_and_update(
            {"_id": job_id},
            {
                "$set": {
                    "status": status,
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
            return_document=ReturnDocument.AFTER,
        )
