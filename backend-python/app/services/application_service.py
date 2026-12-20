import math
from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError
from app.core.serialization import serialize_document
from app.repositories.application_repo import ApplicationRepository
from app.schemas.application import CreateApplicationRequest, ApplicationStatusUpdate

TRANSITIONS: dict[str, tuple[str, ...]] = {
    "APPLIED": ("SHORTLISTED", "REJECTED", "WITHDRAWN"),
    "SHORTLISTED": ("INTERVIEW", "REJECTED"),
    "INTERVIEW": ("HIRED", "REJECTED"),
    "REJECTED": (), "HIRED": (), "WITHDRAWN": (),
}


def _id(value: str, code: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise ApiError(400, code, "Resource id is invalid")
    return ObjectId(value)


def _public(doc: dict[str, Any]) -> dict[str, Any]:
    # Keep Mongoose's populated reference IDs named _id and all other DB field names.
    return serialize_document(doc) or {}


class ApplicationService:
    def __init__(self, repository: ApplicationRepository) -> None:
        self.repo = repository

    async def create(self, candidate_id: ObjectId, body: CreateApplicationRequest) -> dict[str, Any]:
        job_id = _id(body.jobId, "INVALID_JOB_ID")
        resume_id = _id(body.resumeId, "INVALID_RESUME_ID")
        now = datetime.now(timezone.utc)
        job = await self.repo.jobs.find_one({"_id": job_id, "status": "ACTIVE", "deadline": {"$gt": now}})
        if not job:
            raise ApiError(400, "JOB_NOT_APPLICABLE", "Applications are allowed only for active, non-expired jobs")
        resume = await self.repo.resumes.find_one({"_id": resume_id, "candidateId": candidate_id, "isActive": True})
        if not resume:
            raise ApiError(400, "RESUME_NOT_OWNED", "The selected resume does not belong to this candidate")
        try:
            return _public(await self.repo.insert(candidate_id, job, resume, body.coverLetter))
        except DuplicateKeyError as exc:
            raise ApiError(409, "APPLICATION_ALREADY_EXISTS", "You have already applied to this job") from exc
        except Exception as exc:
            if getattr(exc, "code", None) == 11000:
                raise ApiError(409, "APPLICATION_ALREADY_EXISTS", "You have already applied to this job") from exc
            raise

    async def list_candidate(self, candidate_id: ObjectId, *, page: int, limit: int, status_filter: str | None, sort: str) -> dict[str, Any]:
        docs, total = await self.repo.list_candidate(candidate_id, {"status": status_filter} if status_filter else {}, skip=(page - 1) * limit, limit=limit, sort_order=1 if sort == "oldest" else -1)
        return {"applications": [_public(x) for x in docs], "meta": {"page": page, "limit": limit, "total": total, "totalPages": math.ceil(total / limit)}}

    async def list_recruiter(self, recruiter_id: ObjectId, *, page: int, limit: int, status_filter: str | None, job_id: str | None, sort: str) -> dict[str, Any]:
        filt: dict[str, Any] = {}
        if status_filter:
            filt["status"] = status_filter
        if job_id:
            filt["jobId"] = _id(job_id, "INVALID_JOB_ID")
        docs, total = await self.repo.list_recruiter(recruiter_id, filt, skip=(page - 1) * limit, limit=limit, sort_order=1 if sort == "oldest" else -1)
        return {"applications": [_public(x) for x in docs], "meta": {"page": page, "limit": limit, "total": total, "totalPages": math.ceil(total / limit)}}

    async def candidate_detail(self, candidate_id: ObjectId, application_id: str) -> dict[str, Any]:
        doc = await self.repo.find_for_candidate(_id(application_id, "INVALID_APPLICATION_ID"), candidate_id)
        if not doc:
            raise ApiError(404, "APPLICATION_NOT_FOUND", "Application not found")
        return _public(await self.repo.populate(doc))

    async def recruiter_detail(self, recruiter_id: ObjectId, application_id: str) -> dict[str, Any]:
        doc = await self.repo.find_recruiter(recruiter_id, _id(application_id, "INVALID_APPLICATION_ID"))
        if not doc:
            raise ApiError(404, "APPLICATION_NOT_FOUND", "Application not found")
        return _public(doc)

    async def withdraw(self, candidate_id: ObjectId, application_id: str) -> dict[str, Any]:
        doc = await self.repo.find_for_candidate(_id(application_id, "INVALID_APPLICATION_ID"), candidate_id)
        if not doc:
            raise ApiError(404, "APPLICATION_NOT_FOUND", "Application not found")
        if "WITHDRAWN" not in TRANSITIONS.get(doc.get("status"), ()):
            raise ApiError(400, "INVALID_STATUS_TRANSITION", "This application can no longer be withdrawn")
        updated = await self.repo.withdraw(doc)
        if not updated:
            raise ApiError(400, "INVALID_STATUS_TRANSITION", "This application can no longer be withdrawn")
        return _public(updated)

    async def update_status(self, recruiter_id: ObjectId, application_id: str, body: ApplicationStatusUpdate) -> tuple[dict[str, Any], str]:
        doc = await self.repo.find_recruiter(recruiter_id, _id(application_id, "INVALID_APPLICATION_ID"))
        if not doc:
            raise ApiError(404, "APPLICATION_NOT_FOUND", "Application not found")
        previous = doc["status"]
        if body.status not in TRANSITIONS.get(previous, ()):
            raise ApiError(400, "INVALID_STATUS_TRANSITION", f"Cannot change {previous} to {body.status}")
        updated = await self.repo.update_status(doc, body.status, body.recruiterNotes)
        if not updated:
            raise ApiError(400, "INVALID_STATUS_TRANSITION", "Application status changed concurrently")
        return _public(updated), previous

    async def recruiter_profile(self, recruiter_id: ObjectId, application_id: str) -> dict[str, Any]:
        app = await self.recruiter_detail(recruiter_id, application_id)
        raw = await self.repo.applications.find_one({"_id": ObjectId(application_id)})
        profile = await self.repo.get_candidate_profile(raw["candidateId"]) if raw else None
        return {"application": app, "profile": _public(profile) if profile else None}

    async def recruiter_resume(self, recruiter_id: ObjectId, application_id: str) -> dict[str, Any]:
        app = await self.repo.find_recruiter(recruiter_id, _id(application_id, "INVALID_APPLICATION_ID"))
        if not app:
            raise ApiError(404, "APPLICATION_NOT_FOUND", "Application not found")
        raw = await self.repo.applications.find_one({"_id": ObjectId(application_id)})
        resume = await self.repo.get_resume_for_application(raw) if raw else None
        if not resume:
            raise ApiError(404, "RESUME_NOT_FOUND", "Submitted resume is no longer available")
        return resume
