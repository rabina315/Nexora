import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from starlette.background import BackgroundTasks
from starlette.requests import Request
from pymongo.errors import DuplicateKeyError

from app.api.deps import AuthenticatedPrincipal
from app.api.v1.applications import create_application
from app.core.config import Settings
from app.core.errors import ApiError
from app.repositories.application_repo import ApplicationRepository
from app.schemas.analysis import ResumeAnalysisResult
from app.schemas.application import ApplicationStatusUpdate, CreateApplicationRequest
from app.services.ai.gemini import GeminiResumeAnalyzer
from app.services.application_service import ApplicationService
from app.services.automation_service import AutomationService


def analysis_result() -> dict:
    return {
        "overallScore": 83, "summary": "Clear experience summary.", "skills": ["Python"],
        "strengths": ["Measured impact"], "weaknesses": ["Limited detail"],
        "missingSkills": ["Docker"], "experienceAnalysis": "Good evidence.",
        "projectAnalysis": "Projects are clear.", "educationAnalysis": "Education is listed.",
        "suggestions": ["Add metrics."], "atsSuggestions": ["Use common headings."],
        "matchedSkills": ["Python"], "improvements": ["Add metrics."],
    }


class FakeApplicationRepo:
    def __init__(self):
        self.jobs = SimpleNamespace(find_one=AsyncMock(return_value={"_id": ObjectId(), "status": "ACTIVE", "deadline": datetime.now(timezone.utc) + timedelta(days=1)}))
        self.resumes = SimpleNamespace(find_one=AsyncMock(return_value={"_id": ObjectId(), "candidateId": ObjectId(), "isActive": True, "originalFilename": "cv.pdf", "mimeType": "application/pdf", "fileSize": 12}))
        self.applications = SimpleNamespace(find_one=AsyncMock())
        self.insert = AsyncMock()
        self.find_for_candidate = AsyncMock()
        self.find_recruiter = AsyncMock()
        self.withdraw = AsyncMock()
        self.update_status = AsyncMock()


@pytest.mark.asyncio
async def test_application_requires_active_resume_and_converts_duplicate():
    repo = FakeApplicationRepo()
    service = ApplicationService(repo)  # type: ignore[arg-type]
    candidate_id = ObjectId()
    repo.resumes.find_one.return_value = None
    with pytest.raises(ApiError) as error:
        await service.create(candidate_id, CreateApplicationRequest(jobId=str(ObjectId()), resumeId=str(ObjectId())))
    assert error.value.code == "RESUME_NOT_OWNED"

    repo.resumes.find_one.return_value = {"_id": ObjectId(), "candidateId": candidate_id, "isActive": True, "originalFilename": "cv.pdf", "mimeType": "application/pdf", "fileSize": 12}
    repo.insert.side_effect = DuplicateKeyError("duplicate", 11000)
    with pytest.raises(ApiError) as duplicate:
        await service.create(candidate_id, CreateApplicationRequest(jobId=str(ObjectId()), resumeId=str(ObjectId())))
    assert duplicate.value.code == "APPLICATION_ALREADY_EXISTS"


@pytest.mark.asyncio
async def test_application_submitted_webhook_fetches_unpopulated_job_fields(monkeypatch):
    job_id = ObjectId()
    candidate_id = ObjectId()
    application_id = ObjectId()
    jobs = SimpleNamespace(
        find_one=AsyncMock(return_value={"title": "Engineer", "companyName": "HireAI"})
    )
    application = {
        "_id": str(application_id),
        "jobId": str(job_id),
        "candidateId": str(candidate_id),
        "status": "APPLIED",
    }
    service = SimpleNamespace(
        create=AsyncMock(return_value=application),
        repo=SimpleNamespace(jobs=jobs),
    )
    app = SimpleNamespace(state=SimpleNamespace(settings=Settings(jwt_secret="x" * 40)))
    request = Request({"type": "http", "app": app})
    outbox_documents: dict[str, dict] = {}

    class OutboxCollection:
        async def update_one(self, query, update, upsert=False):
            outbox_documents.setdefault(query["_id"], update["$setOnInsert"])

    class Database:
        def __getitem__(self, collection_name):
            assert collection_name == "automation_outbox"
            return OutboxCollection()

    from app.api.v1 import applications

    monkeypatch.setattr(applications, "get_request_database", lambda _request: Database())
    background = BackgroundTasks()
    user = AuthenticatedPrincipal(
        user_id=candidate_id,
        role="candidate",
        token_version=0,
        user={"name": "Ada Candidate", "email": "ada@example.com"},
    )

    await create_application(
        CreateApplicationRequest(jobId=str(job_id), resumeId=str(ObjectId())),
        background,
        request,
        user,
        service,
    )

    jobs.find_one.assert_awaited_once_with(
        {"_id": job_id}, {"title": 1, "companyName": 1}
    )
    submitted_task = background.tasks[1]
    submitted_event_id = submitted_task.args[0]
    submitted_record = outbox_documents[submitted_event_id]
    assert submitted_record["eventName"] == "application.submitted"
    assert json.loads(submitted_record["payload"]) == {
        "event": "application.submitted",
        "timestamp": json.loads(submitted_record["payload"])["timestamp"],
        "data": {
            "applicationId": str(application_id),
            "jobId": str(job_id),
            "jobTitle": "Engineer",
            "companyName": "HireAI",
            "candidateId": str(candidate_id),
            "candidateName": "Ada Candidate",
            "candidateEmail": "ada@example.com",
            "status": "APPLIED",
        },
    }


@pytest.mark.asyncio
async def test_recruiter_transition_requires_owned_application_and_valid_state():
    repo = FakeApplicationRepo()
    service = ApplicationService(repo)  # type: ignore[arg-type]
    recruiter_id, app_id = ObjectId(), ObjectId()
    repo.find_recruiter.return_value = {"_id": app_id, "status": "HIRED"}
    with pytest.raises(ApiError) as error:
        await service.update_status(recruiter_id, str(app_id), ApplicationStatusUpdate(status="REJECTED"))
    assert error.value.code == "INVALID_STATUS_TRANSITION"
    repo.find_recruiter.return_value = None
    with pytest.raises(ApiError) as missing:
        await service.update_status(recruiter_id, str(app_id), ApplicationStatusUpdate(status="SHORTLISTED"))
    assert missing.value.code == "APPLICATION_NOT_FOUND"


@pytest.mark.asyncio
async def test_recruiter_job_filter_intersects_owned_job_ids():
    class Cursor:
        async def to_list(self, length=None):
            return [{"_id": ObjectId("000000000000000000000001")}]

    class Jobs:
        def find(self, *args):
            return Cursor()

    repo = object.__new__(ApplicationRepository)
    repo.jobs = Jobs()
    query = await repo.recruiter_filter(ObjectId(), {"jobId": ObjectId("000000000000000000000002")})
    assert query["$and"][0]["jobId"]["$in"] == [ObjectId("000000000000000000000001")]
    assert query["$and"][1]["jobId"] == ObjectId("000000000000000000000002")


@pytest.mark.asyncio
async def test_gemini_structured_json_is_validated():
    class Models:
        async def generate_content(self, **kwargs):
            assert kwargs["config"]["response_mime_type"] == "application/json"
            return SimpleNamespace(text=json.dumps(analysis_result()))

    fake_client = SimpleNamespace(aio=SimpleNamespace(models=Models()))
    settings = Settings(jwt_secret="x" * 40, gemini_api_key="test-key")
    result, provider, model = await GeminiResumeAnalyzer(settings, client=fake_client).analyze("Python engineer")
    assert isinstance(result, ResumeAnalysisResult)
    assert result.matchedSkills == ["Python"]
    assert provider == "gemini" and model == settings.gemini_model


@pytest.mark.asyncio
async def test_outgoing_webhook_uses_hmac_sha256_signature():
    payload_seen: dict = {}

    class Client:
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            return None
        async def post(self, url, *, content, headers):
            payload_seen.update(url=url, content=content, headers=headers)
            return SimpleNamespace(raise_for_status=lambda: None)

    settings = Settings(jwt_secret="x" * 40, n8n_webhook_secret="shared", n8n_application_webhook_url="https://n8n.example/hook")
    await AutomationService(settings, client_factory=lambda **kwargs: Client()).send_event("application.created", {"event": "application.created", "applicationId": "123"})
    expected = hmac.new(b"shared", payload_seen["content"], hashlib.sha256).hexdigest()
    assert payload_seen["url"] == "https://n8n.example/hook"
    assert hmac.compare_digest(payload_seen["headers"]["X-HireAI-Signature"], expected)


def test_n8n_callback_requires_shared_secret(monkeypatch):
    from app.api.v1 import webhooks
    from app.api.deps import enforce_general_rate_limit
    from app.main import app

    class Collection:
        def __init__(self):
            self.rows = []

        async def insert_one(self, doc):
            existing = next(
                (row for row in self.rows if row["eventId"] == doc["eventId"]),
                None,
            )
            if existing:
                raise DuplicateKeyError("duplicate event id", 11000)
            saved = dict(doc)
            self.rows.append(saved)
            return SimpleNamespace(inserted_id=saved["_id"])

        async def find_one(self, query):
            if "_id" in query:
                return next(
                    (row for row in self.rows if row["_id"] == query["_id"]),
                    None,
                )
            return next(
                (row for row in self.rows if row.get("eventId") == query["eventId"]),
                None,
            )

    callback_collection = Collection()

    class Database:
        def __getitem__(self, name):
            assert name == "automationevents"
            return callback_collection

    def fake_database(_request):
        return Database()

    monkeypatch.setattr(webhooks, "get_request_database", fake_database)
    app.state.settings = Settings(jwt_secret="x" * 40, n8n_webhook_secret="shared")
    monkeypatch.setitem(
        app.dependency_overrides, enforce_general_rate_limit, lambda: None
    )
    client = TestClient(app)
    payload = {"event": "application.created", "status": "email_sent"}
    rejected = client.post("/api/v1/webhooks/n8n", json=payload, headers={"X-N8N-Webhook-Secret": "wrong"})
    accepted = client.post("/api/v1/webhooks/n8n", json=payload, headers={"X-N8N-Webhook-Secret": "shared"})
    duplicate = client.post("/api/v1/webhooks/n8n", json=payload, headers={"X-N8N-Webhook-Secret": "shared"})
    timestamp = str(int(time.time()))
    identified_payload = {
        "eventId": "n8n-event-123",
        "event": "application.created",
        "status": "email_sent",
    }
    identified_headers = {
        "X-N8N-Webhook-Secret": "shared",
        "X-HireAI-Timestamp": timestamp,
    }
    identified = client.post(
        "/api/v1/webhooks/n8n",
        json=identified_payload,
        headers=identified_headers,
    )
    identified_duplicate = client.post(
        "/api/v1/webhooks/n8n",
        json=identified_payload,
        headers=identified_headers,
    )
    stale = client.post(
        "/api/v1/webhooks/n8n",
        json={**identified_payload, "eventId": "n8n-event-stale"},
        headers={
            **identified_headers,
            "X-HireAI-Timestamp": str(int(time.time()) - 600),
        },
    )
    assert rejected.status_code == 401
    assert accepted.status_code == 200
    assert duplicate.status_code == 200
    assert duplicate.json()["data"]["id"] == accepted.json()["data"]["id"]
    assert identified.status_code == 200
    assert identified_duplicate.status_code == 200
    assert identified_duplicate.json()["data"]["id"] == identified.json()["data"]["id"]
    assert stale.status_code == 401
    assert len(callback_collection.rows) == 2
    assert accepted.json()["success"] is True
