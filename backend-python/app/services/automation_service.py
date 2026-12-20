import hashlib
import hmac
import json
import logging
import time
from typing import Any

import httpx

from app.core.config import Settings
from app.services.automation.outbox import AutomationOutbox, deterministic_event_id

logger = logging.getLogger("hireai.automation")


class AutomationService:
    """Application/status n8n bridge preserving its existing raw JSON contract."""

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

    @staticmethod
    def signature(payload: bytes, secret: str) -> str:
        return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()

    async def enqueue_event(self, event_name: str, event: dict[str, Any]) -> str:
        if self.outbox is None:
            raise RuntimeError("An outbox is required to persist webhook events")
        destination = "application" if event_name == "application.created" else "status"
        payload = json.dumps(
            event, ensure_ascii=False, separators=(",", ":"), sort_keys=True
        ).encode("utf-8")
        event_id = deterministic_event_id(destination, event_name, event)
        await self.outbox.enqueue(
            event_id=event_id,
            event_name=event_name,
            destination=destination,
            payload=payload,
            signature_required=True,
        )
        return event_id

    async def deliver_event(self, event_id: str) -> None:
        if self.outbox is None:
            raise RuntimeError("An outbox is required to deliver persisted events")
        await self.outbox.deliver_event(event_id)

    async def send_event(self, event_name: str, event: dict[str, Any]) -> None:
        if self.outbox is not None:
            event_id = await self.enqueue_event(event_name, event)
            await self.deliver_event(event_id)
            return

        destination = "application" if event_name == "application.created" else "status"
        url = (
            self.settings.n8n_application_webhook_url
            if destination == "application"
            else self.settings.n8n_status_webhook_url
        )
        secret = self.settings.n8n_webhook_secret.get_secret_value() if self.settings.n8n_webhook_secret else ""
        if not url:
            logger.info("n8n webhook URL is not configured", extra={"event": event_name})
            return
        if not secret:
            logger.error("n8n webhook secret is not configured; event was not sent", extra={"event": event_name})
            return
        payload = json.dumps(event, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")
        event_id = deterministic_event_id(destination, event_name, event)
        headers = {
            "Content-Type": "application/json",
            "X-HireAI-Signature": self.signature(payload, secret),
            "X-HireAI-Event-Id": event_id,
            "X-HireAI-Timestamp": str(int(time.time())),
        }
        try:
            async with self.client_factory(timeout=5.0) as client:
                response = await client.post(url, content=payload, headers=headers)
                response.raise_for_status()
        except Exception as exc:
            logger.warning(
                "n8n event delivery failed (%s)", type(exc).__name__,
                extra={"event": event_name},
            )


