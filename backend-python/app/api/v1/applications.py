from typing import Any, Literal

from bson import ObjectId
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response

from app.api.deps import (
    AuthenticatedPrincipal,
    enforce_general_rate_limit,
    require_roles,
    verify_application_access,
)
from app.core.database import get_request_database
from app.core.errors import ApiError
from app.repositories.application_repo import ApplicationRepository
from app.repositories.automation_outbox_repo import AutomationOutboxRepository
from app.schemas.application import ApplicationStatus, ApplicationStatusUpdate, CreateApplicationRequest
from app.services.application_service import ApplicationService
from app.services.automation.n8n_webhook import N8nWebhookDispatcher
from app.services.automation.outbox import AutomationOutbox
from app.services.automation_service import AutomationService
from app.services.resume_service import resume_file_path
import asyncio

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
candidate_only = require_roles(["candidate"])
recruiter_only = require_roles(["recruiter"])


def get_service(request: Request) -> ApplicationService:
    return ApplicationService(ApplicationRepository(get_request_database(request)))


@router.post("", status_code=201)
async def create_application(body: CreateApplicationRequest, background: BackgroundTasks, request: Request, user: AuthenticatedPrincipal = Depends(candidate_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    application = await service.create(user.user_id, body)
    settings = request.app.state.settings
    job_ref = application.get("jobId")
    job_id = job_ref.get("_id") if isinstance(job_ref, dict) else job_ref
    job_title = job_ref.get("title") if isinstance(job_ref, dict) else None
    company_name = job_ref.get("companyName") if isinstance(job_ref, dict) else None
    job_object_id = (
        ObjectId(job_id)
        if isinstance(job_id, str) and ObjectId.is_valid(job_id)
        else job_id if isinstance(job_id, ObjectId) else None
    )
    if (job_title is None or company_name is None) and job_object_id is not None:
        job_doc = await service.repo.jobs.find_one({"_id": job_object_id}, {"title": 1, "companyName": 1})
        if job_doc:
            job_title = job_title or job_doc.get("title")
            company_name = company_name or job_doc.get("companyName")
    event = {"event": "application.created", "applicationId": application["_id"], "jobId": job_id, "candidateId": application["candidateId"], "status": application["status"]}
    outbox = AutomationOutbox(
        settings,
        AutomationOutboxRepository(get_request_database(request)),
    )
    automation = AutomationService(settings, outbox=outbox)
    created_event_id = await automation.enqueue_event("application.created", event)
    background.add_task(automation.deliver_event, created_event_id)
    submitted = N8nWebhookDispatcher(settings, outbox=outbox)
    submitted_event_id = await submitted.enqueue_event(
        "application.submitted",
        {
            "applicationId": application["_id"],
            "jobId": job_id,
            "jobTitle": job_title,
            "companyName": company_name,
            "candidateId": application["candidateId"],
            "candidateName": user.user.get("name"),
            "candidateEmail": user.user.get("email"),
            "status": application["status"],
        },
    )
    background.add_task(
        submitted.deliver_event,
        submitted_event_id,
    )
    return {"success": True, "data": {"application": application}}


@router.get("/mine")
async def my_applications(page: int = Query(1, ge=1), limit: int = Query(10, ge=1, le=50), status_filter: ApplicationStatus | None = Query(None, alias="status"), sort: Literal["newest", "oldest"] = "newest", user: AuthenticatedPrincipal = Depends(candidate_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    result = await service.list_candidate(user.user_id, page=page, limit=limit, status_filter=status_filter, sort=sort)
    return {"success": True, "data": result["applications"], "meta": result["meta"]}


@router.get("/mine/{application_id}")
async def my_application(application_id: str, _application: dict[str, Any] = Depends(verify_application_access), user: AuthenticatedPrincipal = Depends(candidate_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    return {"success": True, "data": {"application": await service.candidate_detail(user.user_id, application_id)}}


@router.patch("/{application_id}/withdraw")
async def withdraw(application_id: str, _application: dict[str, Any] = Depends(verify_application_access), user: AuthenticatedPrincipal = Depends(candidate_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    return {"success": True, "data": {"application": await service.withdraw(user.user_id, application_id)}}


@router.get("/recruiter")
async def recruiter_applications(page: int = Query(1, ge=1), limit: int = Query(10, ge=1, le=50), status_filter: ApplicationStatus | None = Query(None, alias="status"), job_id: str | None = Query(None, alias="jobId", pattern=r"^[a-fA-F0-9]{24}$"), sort: Literal["newest", "oldest"] = "newest", user: AuthenticatedPrincipal = Depends(recruiter_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    result = await service.list_recruiter(user.user_id, page=page, limit=limit, status_filter=status_filter, job_id=job_id, sort=sort)
    return {"success": True, "data": result["applications"], "meta": result["meta"]}


@router.get("/recruiter/{application_id}")
async def recruiter_application(application_id: str, _application: dict[str, Any] = Depends(verify_application_access), user: AuthenticatedPrincipal = Depends(recruiter_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    return {"success": True, "data": {"application": await service.recruiter_detail(user.user_id, application_id)}}


@router.patch("/recruiter/{application_id}/status")
async def update_application_status(application_id: str, body: ApplicationStatusUpdate, background: BackgroundTasks, request: Request, _application: dict[str, Any] = Depends(verify_application_access), user: AuthenticatedPrincipal = Depends(recruiter_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    application, previous = await service.update_status(user.user_id, application_id, body)
    job_ref, candidate_ref = application["jobId"], application["candidateId"]
    job_id = job_ref.get("_id") if isinstance(job_ref, dict) else job_ref
    candidate_id = candidate_ref.get("_id") if isinstance(candidate_ref, dict) else candidate_ref
    event = {"event": "application.status_updated", "applicationId": application["_id"], "jobId": job_id, "candidateId": candidate_id, "previousStatus": previous, "status": application["status"]}
    settings = request.app.state.settings
    outbox = AutomationOutbox(
        settings,
        AutomationOutboxRepository(get_request_database(request)),
    )
    automation = AutomationService(settings, outbox=outbox)
    status_event_id = await automation.enqueue_event("application.status_updated", event)
    background.add_task(automation.deliver_event, status_event_id)
    dispatcher = N8nWebhookDispatcher(settings, outbox=outbox)
    submitted_event_id = await dispatcher.enqueue_event(
        "application.status_updated",
        {
            "applicationId": application["_id"],
            "jobId": job_id,
            "jobTitle": job_ref.get("title") if isinstance(job_ref, dict) else None,
            "companyName": job_ref.get("companyName") if isinstance(job_ref, dict) else None,
            "candidateId": candidate_id,
            "candidateName": candidate_ref.get("name") if isinstance(candidate_ref, dict) else None,
            "candidateEmail": candidate_ref.get("email") if isinstance(candidate_ref, dict) else None,
            "previousStatus": previous,
            "status": application["status"],
        },
    )
    background.add_task(
        dispatcher.deliver_event,
        submitted_event_id,
    )
    return {"success": True, "data": {"application": application}}


@router.get("/recruiter/{application_id}/profile")
async def recruiter_candidate_profile(application_id: str, _application: dict[str, Any] = Depends(verify_application_access), user: AuthenticatedPrincipal = Depends(recruiter_only), service: ApplicationService = Depends(get_service)) -> dict[str, Any]:
    return {"success": True, "data": await service.recruiter_profile(user.user_id, application_id)}


@router.get("/recruiter/{application_id}/resume")
async def recruiter_application_resume(application_id: str, request: Request, _application: dict[str, Any] = Depends(verify_application_access), user: AuthenticatedPrincipal = Depends(recruiter_only), service: ApplicationService = Depends(get_service)) -> Response:
    resume = await service.recruiter_resume(user.user_id, application_id)
    try:
        content = await asyncio.to_thread(resume_file_path(request.app.state.settings, resume["storageKey"]).read_bytes)
    except FileNotFoundError as exc:
        raise ApiError(500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred") from exc
    filename = str(resume.get("originalFilename", "resume.pdf")).replace('"', "").replace("\r", "").replace("\n", "")
    return Response(content=content, media_type=resume.get("mimeType", "application/pdf"), headers={"Content-Disposition": f'attachment; filename="{filename}"'})
