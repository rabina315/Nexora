import hashlib
import hmac
import json
import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Header, Request

from app.api.deps import enforce_general_rate_limit
from app.core.database import get_request_database
from app.core.errors import ApiError
from app.repositories.automation_repo import AutomationRepository
from app.schemas.automation import N8NCallback

router = APIRouter(dependencies=[Depends(enforce_general_rate_limit)])
logger = logging.getLogger("hireai.webhooks")


@router.post("/n8n")
async def n8n_callback(
    body: N8NCallback,
    request: Request,
    supplied_secret: str | None = Header(default=None, alias="X-N8N-Webhook-Secret"),
    event_id_header: str | None = Header(default=None, alias="X-HireAI-Event-Id"),
    timestamp_header: str | None = Header(default=None, alias="X-HireAI-Timestamp"),
) -> dict[str, Any]:
    settings = request.app.state.settings
    expected = settings.n8n_webhook_secret.get_secret_value() if settings.n8n_webhook_secret else ""
    if not expected or not supplied_secret or not hmac.compare_digest(expected, supplied_secret):
        logger.warning(
            "security.webhook_auth.failed",
            extra={"action": "security.webhook_auth.failed"},
        )
        raise ApiError(401, "INVALID_WEBHOOK_SECRET", "Webhook authentication failed")
    event_id_header = event_id_header.strip() if event_id_header else None
    supplied_event_id = event_id_header or body.eventId
    if event_id_header and len(event_id_header) > 200:
        raise ApiError(400, "INVALID_WEBHOOK_EVENT_ID", "Webhook event identifier is invalid")
    if event_id_header and body.eventId and event_id_header != body.eventId:
        raise ApiError(400, "INVALID_WEBHOOK_EVENT_ID", "Webhook event identifier is invalid")
    if timestamp_header and len(timestamp_header) > 100:
        raise ApiError(401, "INVALID_WEBHOOK_TIMESTAMP", "Webhook timestamp is invalid")
    if supplied_event_id and not timestamp_header:
        raise ApiError(401, "INVALID_WEBHOOK_TIMESTAMP", "Webhook timestamp is required")
    if timestamp_header:
        try:
            try:
                event_timestamp = datetime.fromtimestamp(
                    float(timestamp_header), timezone.utc
                )
            except ValueError:
                event_timestamp = datetime.fromisoformat(
                    timestamp_header.replace("Z", "+00:00")
                )
                if event_timestamp.tzinfo is None:
                    event_timestamp = event_timestamp.replace(tzinfo=timezone.utc)
        except (OverflowError, OSError, TypeError, ValueError) as exc:
            raise ApiError(
                401, "INVALID_WEBHOOK_TIMESTAMP", "Webhook timestamp is invalid"
            ) from exc
        if abs((datetime.now(timezone.utc) - event_timestamp).total_seconds()) > 300:
            raise ApiError(
                401,
                "INVALID_WEBHOOK_TIMESTAMP",
                "Webhook timestamp is outside the accepted replay window",
            )

    callback = body.model_dump()
    if supplied_event_id:
        callback["eventId"] = supplied_event_id
    else:
        canonical = json.dumps(
            callback, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        ).encode("utf-8")
        callback["eventId"] = hashlib.sha256(canonical).hexdigest()
    saved = await AutomationRepository(
        get_request_database(request)
    ).record_callback(callback)
    return {"success": True, "data": {"message": "Webhook delivery status recorded", "id": str(saved["_id"])}}
