import asyncio
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator
import logging
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo import AsyncMongoClient

from app.api.v1.health import router as health_router
from app.api.v1.auth import router as auth_router
from app.api.v1.jobs import router as jobs_router
from app.api.v1.profiles import router as profiles_router
from app.api.v1.resumes import router as resumes_router
from app.api.v1.applications import router as applications_router
from app.api.v1.analysis import router as analysis_router
from app.api.v1.interviews import router as interviews_router
from app.api.v1.webhooks import router as webhooks_router
from app.core.config import get_settings
from app.core.database import create_mongo_client, ensure_indexes, get_database
from app.core.errors import install_error_handlers
from app.core.logging_config import bind_request_id, configure_logging, reset_request_id
from app.api.v1.admin import router as admin_router
from app.repositories.automation_outbox_repo import AutomationOutboxRepository
from app.services.automation.outbox import AutomationOutbox

settings = get_settings()
configure_logging()
logger = logging.getLogger("hireai.http")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    client: AsyncMongoClient = create_mongo_client(settings)
    app.state.mongo_client = client
    app.state.settings = settings
    try:
        database = get_database(client, settings)
        await ensure_indexes(database)
        outbox_worker = asyncio.create_task(
            AutomationOutbox(
                settings,
                AutomationOutboxRepository(database),
            ).run_forever()
        )
        yield
    finally:
        if "outbox_worker" in locals():
            outbox_worker.cancel()
            try:
                await outbox_worker
            except asyncio.CancelledError:
                pass
        await client.close()


app = FastAPI(title="NEXORA Python API", version="0.1.0", lifespan=lifespan)
install_error_handlers(app)


@app.middleware("http")
async def request_context_and_security_headers(request: Request, call_next):
    request_id = uuid4().hex
    request.state.request_id = request_id
    context_token = bind_request_id(request_id)
    started_at = perf_counter()
    try:
        try:
            response = await call_next(request)
        except Exception as exc:
            latency_ms = round((perf_counter() - started_at) * 1000, 2)
            logger.error(
                "http.request.failed",
                extra={
                    "method": request.method,
                    "path": request.url.path,
                    "error_type": type(exc).__name__,
                    "latency_ms": latency_ms,
                },
            )
            response = JSONResponse(
                status_code=500,
                content={
                    "success": False,
                    "error": {
                        "code": "INTERNAL_SERVER_ERROR",
                        "message": "An unexpected error occurred",
                    },
                },
            )
        latency_ms = round((perf_counter() - started_at) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), geolocation=()"
        logger.info(
            "http.request.completed",
            extra={
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "latency_ms": latency_ms,
            },
        )
        return response
    finally:
        reset_request_id(context_token)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["X-Request-ID"],
)

app.include_router(health_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(profiles_router, prefix="/api/v1/candidates", tags=["candidates"])
app.include_router(resumes_router, prefix="/api/v1/resumes", tags=["resumes"])
app.include_router(jobs_router, prefix="/api/v1/jobs", tags=["jobs"])
app.include_router(applications_router, prefix="/api/v1/applications", tags=["applications"])
app.include_router(analysis_router, prefix="/api/v1/ai/resume", tags=["resume-analysis"])
app.include_router(interviews_router, prefix="/api/v1/ai/interviews", tags=["mock-interviews"])
app.include_router(webhooks_router, prefix="/api/v1/webhooks", tags=["webhooks"])
app.include_router(admin_router, prefix="/api/v1/admin", tags=["admin"])
