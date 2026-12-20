from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument


class ApplicationRepository:
    """Mongo access for the existing Mongoose application document shape."""

    def __init__(self, database: Any) -> None:
        self.applications = database["applications"]
        self.jobs = database["jobs"]
        self.users = database["users"]
        self.profiles = database["candidateprofiles"]
        self.resumes = database["resumes"]

    async def insert(self, candidate_id: ObjectId, job: dict[str, Any], resume: dict[str, Any], cover_letter: str | None) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        doc = {
            "jobId": job["_id"], "candidateId": candidate_id, "resumeId": resume["_id"],
            "resumeSnapshot": {key: resume[key] for key in ("originalFilename", "mimeType", "fileSize")},
            "status": "APPLIED", "appliedAt": now, "createdAt": now, "updatedAt": now, "__v": 0,
        }
        if cover_letter is not None:
            doc["coverLetter"] = cover_letter
        result = await self.applications.insert_one(doc)
        doc["_id"] = result.inserted_id
        return doc

    async def find_for_candidate(self, application_id: ObjectId, candidate_id: ObjectId) -> dict[str, Any] | None:
        return await self.applications.find_one({"_id": application_id, "candidateId": candidate_id})

    async def list_candidate(self, candidate_id: ObjectId, query: dict[str, Any], *, skip: int, limit: int, sort_order: int) -> tuple[list[dict[str, Any]], int]:
        filt = {"candidateId": candidate_id, **query}
        return await self._list(filt, skip, limit, sort_order)

    async def recruiter_filter(self, recruiter_id: ObjectId, query: dict[str, Any] | None = None) -> dict[str, Any]:
        owned = await self.jobs.find({"recruiterId": recruiter_id}, {"_id": 1}).to_list(length=None)
        filt: dict[str, Any] = {"jobId": {"$in": [item["_id"] for item in owned]}}
        query = dict(query or {})
        requested_job = query.pop("jobId", None)
        filt.update(query)
        if requested_job is not None:
            filt["$and"] = [{"jobId": {"$in": [item["_id"] for item in owned]}}, {"jobId": requested_job}]
            filt.pop("jobId")
        return filt

    async def list_recruiter(self, recruiter_id: ObjectId, query: dict[str, Any], *, skip: int, limit: int, sort_order: int) -> tuple[list[dict[str, Any]], int]:
        return await self._list(await self.recruiter_filter(recruiter_id, query), skip, limit, sort_order)

    async def _list(self, filt: dict[str, Any], skip: int, limit: int, sort_order: int) -> tuple[list[dict[str, Any]], int]:
        docs = await self.applications.find(filt).sort("appliedAt", sort_order).skip(skip).limit(limit).to_list(length=limit)
        total = await self.applications.count_documents(filt)
        return [await self.populate(doc) for doc in docs], total

    async def find_recruiter(self, recruiter_id: ObjectId, application_id: ObjectId) -> dict[str, Any] | None:
        filt = await self.recruiter_filter(recruiter_id, {"_id": application_id})
        doc = await self.applications.find_one(filt)
        return await self.populate(doc) if doc else None

    async def update_status(self, application: dict[str, Any], status: str, notes: str | None) -> dict[str, Any] | None:
        update: dict[str, Any] = {"status": status, "updatedAt": datetime.now(timezone.utc)}
        if notes is not None:
            update["recruiterNotes"] = notes
        raw = await self.applications.find_one_and_update(
            {"_id": application["_id"], "status": application["status"]},
            {"$set": update}, return_document=ReturnDocument.AFTER,
        )
        return await self.populate(raw) if raw else None

    async def withdraw(self, application: dict[str, Any]) -> dict[str, Any] | None:
        now = datetime.now(timezone.utc)
        raw = await self.applications.find_one_and_update(
            {"_id": application["_id"], "status": "APPLIED"},
            {"$set": {"status": "WITHDRAWN", "withdrawnAt": now, "updatedAt": now}},
            return_document=ReturnDocument.AFTER,
        )
        return await self.populate(raw) if raw else None

    async def get_resume_for_application(self, app: dict[str, Any]) -> dict[str, Any] | None:
        return await self.resumes.find_one({"_id": app["resumeId"], "candidateId": app["candidateId"]})

    async def get_candidate_profile(self, user_id: ObjectId) -> dict[str, Any] | None:
        return await self.profiles.find_one({"userId": user_id})

    async def populate(self, doc: dict[str, Any]) -> dict[str, Any]:
        result = dict(doc)
        job = await self.jobs.find_one({"_id": doc["jobId"]}, {"title": 1, "companyName": 1, "location": 1, "employmentType": 1, "workMode": 1, "deadline": 1})
        candidate = await self.users.find_one({"_id": doc["candidateId"]}, {"name": 1, "email": 1})
        result["jobId"] = ({"_id": job["_id"], **{k: v for k, v in job.items() if k != "_id"}} if job else None)
        result["candidateId"] = ({"_id": candidate["_id"], "name": candidate.get("name"), "email": candidate.get("email")} if candidate else None)
        result.pop("recruiterNotes", None)  # Mongoose select:false contract.
        return result
