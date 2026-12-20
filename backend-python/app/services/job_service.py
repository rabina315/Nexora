from datetime import datetime, timezone
import math
import re
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError
from app.core.serialization import serialize_document
from app.repositories.job_repo import JobRepository
from app.repositories.profile_repo import ProfileRepository
from app.repositories.saved_job_repo import SavedJobRepository
from app.schemas.job import JobCreate, JobUpdate
from app.services.matching_service import TopKCandidateRanker


def _object_id(value: str, code: str, label: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise ApiError(400, code, f"{label} id is invalid")
    return ObjectId(value)


def _clean_fields(fields: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in fields.items() if value is not None}


class JobService:
    def __init__(
        self,
        jobs: JobRepository,
        saved_jobs: SavedJobRepository,
        profiles: ProfileRepository,
    ) -> None:
        self.jobs = jobs
        self.saved_jobs = saved_jobs
        self.profiles = profiles

    async def create_job(self, recruiter_id: ObjectId, input: JobCreate) -> dict[str, Any]:
        doc = await self.jobs.create(recruiter_id, input.model_dump())
        return serialize_document(doc) or {}

    async def list_mine(self, recruiter_id: ObjectId) -> list[dict[str, Any]]:
        return [serialize_document(job) or {} for job in await self.jobs.list_owned(recruiter_id)]

    async def get_job(self, job_id: str, viewer_id: ObjectId | None) -> dict[str, Any]:
        oid = _object_id(job_id, "INVALID_JOB_ID", "Job")
        job = await self.jobs.find_public_or_owned(oid, viewer_id)
        if not job:
            raise ApiError(404, "JOB_NOT_FOUND", "Job not found")
        return serialize_document(job) or {}

    async def get_owned_job(self, job_id: str, recruiter_id: ObjectId) -> dict[str, Any]:
        oid = _object_id(job_id, "INVALID_JOB_ID", "Job")
        job = await self.jobs.find_owned(oid, recruiter_id)
        if not job:
            raise ApiError(404, "JOB_NOT_FOUND", "Job not found or not owned by recruiter")
        return job

    async def update_owned_job(
        self, recruiter_id: ObjectId, job_id: str, input: JobUpdate
    ) -> dict[str, Any]:
        oid = _object_id(job_id, "INVALID_JOB_ID", "Job")
        fields = _clean_fields(input.model_dump(exclude_unset=True))
        job = await self.jobs.update_owned(oid, recruiter_id, fields)
        if not job:
            raise ApiError(404, "JOB_NOT_FOUND", "Job not found or not owned by recruiter")
        return serialize_document(job) or {}

    async def delete_owned_job(self, recruiter_id: ObjectId, job_id: str) -> None:
        oid = _object_id(job_id, "INVALID_JOB_ID", "Job")
        if not await self.jobs.delete_owned(oid, recruiter_id):
            raise ApiError(404, "JOB_NOT_FOUND", "Job not found or not owned by recruiter")

    async def search_jobs(self, filters: dict[str, Any]) -> dict[str, Any]:
        page_value = filters.get("page")
        limit_value = filters.get("limit")
        page = max(1, math.floor(page_value if page_value is not None else 1))
        limit = min(50, max(1, math.floor(limit_value if limit_value is not None else 10)))
        query: dict[str, Any] = {"status": "ACTIVE", "deadline": {"$gt": datetime.now(timezone.utc)}}

        search = filters.get("search")
        if search:
            pattern = re.escape(search)
            query["$or"] = [
                {"title": {"$regex": pattern, "$options": "i"}},
                {"companyName": {"$regex": pattern, "$options": "i"}},
                {"description": {"$regex": pattern, "$options": "i"}},
            ]
        for field in ("location", "skill"):
            value = filters.get(field)
            if value:
                key = "requiredSkills" if field == "skill" else field
                query[key] = {"$regex": re.escape(value), "$options": "i"}
        for field in ("experienceLevel", "employmentType", "workMode"):
            if filters.get(field):
                query[field] = filters[field]
        if filters.get("minSalary") is not None:
            query["salaryMax"] = {"$gte": filters["minSalary"]}
        if filters.get("maxSalary") is not None:
            query["salaryMin"] = {"$lte": filters["maxSalary"]}

        jobs, total = await self.jobs.search_active(
            query, page=page, limit=limit, oldest=filters.get("sort") == "oldest"
        )
        return {
            "jobs": [serialize_document(job) or {} for job in jobs],
            "meta": {
                "page": page,
                "limit": limit,
                "total": total,
                "totalPages": math.ceil(total / limit),
            },
        }

    async def save_job(self, candidate_id: ObjectId, job_id: str) -> None:
        oid = _object_id(job_id, "INVALID_JOB_ID", "Job")
        job = await self.jobs.find_by_id(oid)
        deadline = job.get("deadline") if job else None
        if deadline is not None and deadline.tzinfo is None:
            deadline = deadline.replace(tzinfo=timezone.utc)
        if not job or job.get("status") != "ACTIVE" or deadline is None or deadline <= datetime.now(timezone.utc):
            raise ApiError(404, "JOB_NOT_FOUND", "Active job not found")
        try:
            await self.saved_jobs.save(candidate_id, oid)
        except DuplicateKeyError as exc:
            raise ApiError(409, "JOB_ALREADY_SAVED", "Job is already saved") from exc

    async def unsave_job(self, candidate_id: ObjectId, job_id: str) -> None:
        oid = _object_id(job_id, "INVALID_JOB_ID", "Job")
        if not await self.saved_jobs.delete(candidate_id, oid):
            raise ApiError(404, "SAVED_JOB_NOT_FOUND", "Saved job not found")

    async def list_saved_jobs(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        saved = await self.saved_jobs.list_for_candidate(candidate_id)
        job_docs = await self.jobs.find_many_by_ids([row["jobId"] for row in saved])
        by_id = {job["_id"]: job for job in job_docs}
        result: list[dict[str, Any]] = []
        for row in saved:
            job = by_id.get(row["jobId"])
            if job and job.get("status") not in {"ACTIVE", "CLOSED"}:
                job = None
            result.append({**(serialize_document(row) or {}), "jobId": serialize_document(job)})
        return result

    async def matching_candidates(
        self, job_id: str, recruiter_id: ObjectId, top_k: int
    ) -> list[dict[str, Any]]:
        job = await self.get_owned_job(job_id, recruiter_id)
        ranker = TopKCandidateRanker(job.get("requiredSkills", []), top_k)
        if top_k > 0:
            async for profile in self.profiles.iter_for_matching():
                ranker.add(profile)
        return ranker.results()
