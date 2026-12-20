from typing import Any
import logging

from fastapi import Request
from pymongo import AsyncMongoClient
from pymongo.errors import ConfigurationError, PyMongoError

from app.core.config import Settings

logger = logging.getLogger("hireai.database")

_INDEXES: tuple[tuple[str, list[tuple[str, int]], dict[str, Any]], ...] = (
    ("users", [("email", 1)], {"unique": True, "name": "users_email_unique"}),
    ("users", [("role", 1), ("isActive", 1)], {"name": "users_role_active"}),
    ("refresh_tokens", [("tokenHash", 1)], {"unique": True, "name": "refresh_tokens_hash_unique"}),
    ("refresh_tokens", [("userId", 1)], {"name": "refresh_tokens_user_id"}),
    ("refresh_tokens", [("expiresAt", 1)], {"expireAfterSeconds": 0, "name": "refresh_tokens_expiry_ttl"}),
    ("jobs", [("recruiterId", 1)], {"name": "jobs_recruiter_id"}),
    ("jobs", [("status", 1)], {"name": "jobs_status"}),
    ("jobs", [("createdAt", 1)], {"name": "jobs_created_at"}),
    (
        "applications",
        [("jobId", 1), ("candidateId", 1)],
        {"unique": True, "name": "applications_job_candidate_unique"},
    ),
    ("applications", [("candidateId", 1)], {"name": "applications_candidate_id"}),
    ("applications", [("jobId", 1)], {"name": "applications_job_id"}),
    ("resumes", [("candidateId", 1), ("createdAt", -1)], {"name": "resumes_candidate_created"}),
    (
        "resumeanalyses",
        [("candidateId", 1), ("createdAt", -1)],
        {"name": "resumeanalyses_candidate_created"},
    ),
    (
        "mock_interviews",
        [("candidateId", 1), ("createdAt", -1)],
        {"name": "mock_interviews_candidate_created"},
    ),
    (
        "savedjobs",
        [("candidateId", 1), ("jobId", 1)],
        {"unique": True, "name": "savedjobs_candidate_job_unique"},
    ),
    (
        "rate_limits",
        [("expiresAt", 1)],
        {"expireAfterSeconds": 0, "name": "rate_limits_expiry_ttl"},
    ),
    (
        "automation_outbox",
        [("status", 1), ("nextRetryAt", 1), ("lockedUntil", 1)],
        {"name": "automation_outbox_status_retry"},
    ),
    (
        "automationevents",
        [("eventId", 1)],
        {
            "unique": True,
            "partialFilterExpression": {"eventId": {"$type": "string"}},
            "name": "automationevents_event_id_unique",
        },
    ),
    ("audit_logs", [("createdAt", -1)], {"name": "audit_logs_created_at"}),
    ("audit_logs", [("actorId", 1)], {"name": "audit_logs_actor_id"}),
    ("audit_logs", [("action", 1)], {"name": "audit_logs_action"}),
)


def create_mongo_client(settings: Settings) -> AsyncMongoClient:
    """Create one async client for this FastAPI application's event loop."""
    return AsyncMongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5_000)


def get_database(client: AsyncMongoClient, settings: Settings) -> Any:
    """Use an explicit database name, or the database embedded in the URI."""
    if settings.mongodb_database:
        return client[settings.mongodb_database]

    try:
        return client.get_default_database()
    except ConfigurationError:
        # The legacy Mongoose connection omitted a database in its URI, which
        # uses MongoDB's conventional `test` database. Preserve that behavior.
        return client["test"]


async def ensure_indexes(database: Any) -> None:
    """Create required indexes, continuing startup if legacy data conflicts."""
    for collection_name, keys, options in _INDEXES:
        try:
            await database[collection_name].create_index(keys, **options)
        except PyMongoError as exc:
            logger.warning(
                "Could not ensure MongoDB index %s on %s (%s)",
                options["name"],
                collection_name,
                type(exc).__name__,
            )


async def check_mongodb(client: AsyncMongoClient, settings: Settings) -> None:
    database = get_database(client, settings)
    await database.command("ping")


def get_request_database(request: Request) -> Any:
    """FastAPI dependency for future route handlers needing MongoDB."""
    return get_database(request.app.state.mongo_client, request.app.state.settings)
