from datetime import datetime, timezone
import hashlib
import hmac
import json
import logging
import time
from typing import Any

import httpx

from app.core.config import Settings
from app.services.automation.outbox import AutomationOutbox, deterministic_event_id

logger = logging.getLogger("hireai.n8n_webhook")


class N8nWebhookDispatcher:
    """Non-blocking async dispatcher for n8n automation webhooks."""

    def __init__(
        self,
        settings: Settings,
        client_factory: Any = httpx.AsyncClient,
        *,
        outbox: AutomationOutbox | None = None,
    ) -> None:
        self.settings = settings
        self.client_factory = client_factory
        self.outbox = outbox

    async def enqueue_event(self, event: str, data: dict[str, Any]) -> str:
        if self.outbox is None:
            raise RuntimeError("An outbox is required to persist webhook events")
        envelope = {
            "event": event,
            "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "data": data,
        }
        body = json.dumps(envelope, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        event_id = deterministic_event_id("general", event, data)
        await self.outbox.enqueue(
            event_id=event_id,
            event_name=event,
            destination="general",
            payload=body,
            signature_required=False,
        )
        return event_id

    async def deliver_event(self, event_id: str) -> None:
        if self.outbox is None:
            raise RuntimeError("An outbox is required to deliver persisted events")
        await self.outbox.deliver_event(event_id)

    async def send(self, event: str, data: dict[str, Any]) -> None:
        if self.outbox is not None:
            event_id = await self.enqueue_event(event, data)
            await self.deliver_event(event_id)
            return

        url = (self.settings.n8n_webhook_url or "").strip()
        if not url:
            logger.debug("N8N_WEBHOOK_URL is not configured; skipping event %s", event)
            return

        envelope = {
            "event": event,
            "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "data": data,
        }
        body = json.dumps(envelope, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        event_id = deterministic_event_id("general", event, data)
        headers = {
            "Content-Type": "application/json",
            "X-HireAI-Event-Id": event_id,
            "X-HireAI-Timestamp": str(int(time.time())),
        }

        secret = self.settings.n8n_webhook_secret.get_secret_value() if self.settings.n8n_webhook_secret else ""
        if secret:
            headers["X-HireAI-Signature"] = hmac.new(
                secret.encode("utf-8"), body, hashlib.sha256
            ).hexdigest()

        try:
            async with self.client_factory(timeout=5.0) as client:
                response = await client.post(url, content=body, headers=headers)
                response.raise_for_status()
        except Exception as exc:
            logger.warning(
                "n8n webhook delivery failed (%s)", type(exc).__name__,
                extra={"event": event},
            )
