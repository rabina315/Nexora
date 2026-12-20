import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from app.core.database import check_mongodb

router = APIRouter()
logger = logging.getLogger("hireai.health")


async def _health_response(request: Request) -> JSONResponse:
    try:
        await check_mongodb(request.app.state.mongo_client, request.app.state.settings)
        connected = True
    except Exception as exc:
        logger.warning("database.health_check_failed (%s)", type(exc).__name__)
        connected = False

    status_code = 200 if connected else 503
    return JSONResponse(
        status_code=status_code,
        content={
            "success": connected,
            "data": {
                "service": "nexora-python-api",
                "api": "connected",
                "database": "connected" if connected else "disconnected",
                "environment": request.app.state.settings.environment,
            },
        },
    )


@router.get("/health")
async def health(request: Request) -> JSONResponse:
    """Report API health and verify MongoDB with a lightweight ping."""
    return await _health_response(request)


@router.get("/health/ready")
async def readiness(request: Request) -> JSONResponse:
    """Report readiness only when the application can reach MongoDB."""
    return await _health_response(request)
