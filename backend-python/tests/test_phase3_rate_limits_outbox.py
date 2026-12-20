import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
from bson import ObjectId

from app.core.config import Settings
from app.core.errors import ApiError
import app.services.rate_limiter as rate_limiter_module
from app.services.analysis_service import AnalysisService
from app.services.automation.outbox import AutomationOutbox
from app.services.automation_service import AutomationService
from app.services.interview_service import InterviewService
from app.services.rate_limiter import MongoRateLimiter, RateLimitRule


class CounterCollection:
    def __init__(self) -> None:
        self.documents: dict[str, dict] = {}

    async def find_one_and_update(
        self, query, update, *, upsert=False, return_document=None
    ):
        counter_id = query["_id"]
        document = self.documents.get(counter_id)
        if document is None:
            if not upsert:
                return None
            document = {"_id": counter_id}
            document.update(update.get("$setOnInsert", {}))
            self.documents[counter_id] = document
        document["count"] = document.get("count", 0) + update["$inc"]["count"]
        return dict(document)


class InMemoryOutboxRepository:
    def __init__(self) -> None:
        self.documents: dict[str, dict] = {}

    async def enqueue(self, document):
        self.documents.setdefault(document["_id"], dict(document))

    async def claim_next(self, event_id=None):
        now = datetime.now(timezone.utc)
        for key, document in self.documents.items():
            if event_id is not None and key != event_id:
                continue
            retry_at = document["nextRetryAt"]
            if retry_at.tzinfo is None:
                retry_at = retry_at.replace(tzinfo=timezone.utc)
            if (
                document["status"] == "pending"
                and document["attempts"] < 3
                and retry_at <= now
            ):
                document["attempts"] += 1
                document["lockedUntil"] = now + timedelta(seconds=30)
                return dict(document)
        return None

    async def mark_delivered(self, event_id):
        self.documents[event_id].update(
            status="delivered",
            lastError=None,
            deliveredAt=datetime.now(timezone.utc),
        )

    async def mark_failed(
        self,
        event_id,
        *,
        attempts,
        error,
        retryable,
        retry_delay_seconds,
    ):
        document = self.documents[event_id]
        document["lastError"] = error
        if retryable and attempts < 3:
            retry_at = datetime.now(timezone.utc) + timedelta(
                seconds=retry_delay_seconds
            )
            document["status"] = "pending"
            document["nextRetryAt"] = retry_at
            return retry_at
        document["status"] = "failed"
        document["nextRetryAt"] = None
        return None


@pytest.mark.asyncio
async def test_mongo_rate_limit_is_shared_and_returns_retry_after():
    collection = CounterCollection()
    first_worker = MongoRateLimiter(collection)
    second_worker = MongoRateLimiter(collection)
    rule = RateLimitRule("auth-ip", "ip:192.0.2.10", 2, 60)

    await first_worker.check_many([rule])
    await second_worker.check_many([rule])
    with pytest.raises(ApiError) as limited:
        await first_worker.check_many([rule])

    assert limited.value.status_code == 429
    assert int(limited.value.headers["Retry-After"]) > 0


@pytest.mark.asyncio
async def test_resume_and_interview_ai_quotas_are_per_user():
    limiter = MongoRateLimiter(CounterCollection())
    settings = Settings(jwt_secret="phase-3-test-secret-that-is-long-enough")
    candidate_id = ObjectId()
    analysis = AnalysisService(
        None, None, settings, rate_limiter=limiter  # type: ignore[arg-type]
    )
    for _ in range(5):
        await analysis._check_ai_quota(candidate_id)
    with pytest.raises(ApiError) as resume_limit:
        await analysis._check_ai_quota(candidate_id)
    assert resume_limit.value.status_code == 429

    interviews = InterviewService(
        None, None, settings, rate_limiter=limiter  # type: ignore[arg-type]
    )
    other_candidate_id = ObjectId()
    for _ in range(20):
        await interviews._check_ai_quota(other_candidate_id)
    with pytest.raises(ApiError) as interview_limit:
        await interviews._check_ai_quota(other_candidate_id)
    assert interview_limit.value.status_code == 429


@pytest.mark.asyncio
async def test_resume_and_interview_daily_ai_caps_are_enforced(monkeypatch):
    clock = [1_700_000_000]
    monkeypatch.setattr(
        rate_limiter_module,
        "time",
        SimpleNamespace(time=lambda: clock[0]),
    )
    base = clock[0] - clock[0] % (24 * 60 * 60) + 12 * 60 * 60
    clock[0] = base
    settings = Settings(jwt_secret="phase-3-test-secret-that-is-long-enough")

    analysis = AnalysisService(
        None, None, settings, rate_limiter=MongoRateLimiter(CounterCollection())  # type: ignore[arg-type]
    )
    for window in range(4):
        for _ in range(5):
            await analysis._check_ai_quota(ObjectId("000000000000000000000001"))
        clock[0] += 15 * 60
    with pytest.raises(ApiError) as resume_daily_limit:
        await analysis._check_ai_quota(ObjectId("000000000000000000000001"))
    assert resume_daily_limit.value.status_code == 429

    clock[0] = base
    interviews = InterviewService(
        None, None, settings, rate_limiter=MongoRateLimiter(CounterCollection())  # type: ignore[arg-type]
    )
    candidate_id = ObjectId("000000000000000000000002")
    for _ in range(5):
        for _ in range(20):
            await interviews._check_ai_quota(candidate_id)
        clock[0] += 15 * 60
    with pytest.raises(ApiError) as interview_daily_limit:
        await interviews._check_ai_quota(candidate_id)
    assert interview_daily_limit.value.status_code == 429


@pytest.mark.asyncio
async def test_outbox_retries_transient_failures_and_preserves_webhook_contract():
    attempts: list[dict] = []

    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def post(self, url, *, content, headers):
            attempts.append({"url": url, "content": content, "headers": headers})
            if len(attempts) < 3:
                raise httpx.ConnectError("temporary network issue")
            return SimpleNamespace(raise_for_status=lambda: None)

    settings = Settings(
        jwt_secret="phase-3-test-secret-that-is-long-enough",
        n8n_webhook_secret="test-shared-secret",
        n8n_application_webhook_url="https://n8n.example/application",
    )
    repository = InMemoryOutboxRepository()
    outbox = AutomationOutbox(
        settings,
        repository,  # type: ignore[arg-type]
        client_factory=lambda **_kwargs: Client(),
        retry_base_delay_seconds=0.001,
    )
    service = AutomationService(settings, outbox=outbox)
    event = {"event": "application.created", "applicationId": "123"}
    event_id = await service.enqueue_event("application.created", event)
    await service.deliver_event(event_id)

    record = repository.documents[event_id]
    assert len(attempts) == 3
    assert record["status"] == "delivered"
    assert record["attempts"] == 3
    assert json.loads(record["payload"]) == event
    assert attempts[-1]["content"] == record["payload"].encode("utf-8")
    headers = attempts[-1]["headers"]
    assert headers["X-HireAI-Event-Id"] == event_id
    assert headers["X-HireAI-Timestamp"].isdigit()
    assert hmac.compare_digest(
        headers["X-HireAI-Signature"],
        hmac.new(
            b"test-shared-secret", attempts[-1]["content"], hashlib.sha256
        ).hexdigest(),
    )


@pytest.mark.asyncio
async def test_outbox_records_failed_state_after_bounded_retries():
    class Client:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def post(self, *_args, **_kwargs):
            raise httpx.ConnectError("temporary network issue")

    settings = Settings(
        jwt_secret="phase-3-test-secret-that-is-long-enough",
        n8n_webhook_secret="test-shared-secret",
        n8n_status_webhook_url="https://n8n.example/status",
    )
    repository = InMemoryOutboxRepository()
    outbox = AutomationOutbox(
        settings,
        repository,  # type: ignore[arg-type]
        client_factory=lambda **_kwargs: Client(),
        retry_base_delay_seconds=0.001,
    )
    service = AutomationService(settings, outbox=outbox)
    event_id = await service.enqueue_event(
        "application.status_updated",
        {"event": "application.status_updated", "applicationId": "123"},
    )
    await service.deliver_event(event_id)

    record = repository.documents[event_id]
    assert record["status"] == "failed"
    assert record["attempts"] == 3
    assert record["lastError"] == "ConnectError"
