import asyncio
import hashlib
import hmac
import json
import logging
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from app.core.config import Settings
from app.repositories.automation_outbox_repo import AutomationOutboxRepository

logger = logging.getLogger("hireai.automation_outbox")


def deterministic_event_id(destination: str, event_name: str, value: Any) -> str:
    canonical = json.dumps(
        value,
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
        default=str,
    ).encode("utf-8")
    material = b"\0".join(
        (destination.encode("utf-8"), event_name.encode("utf-8"), canonical)
    )
    return hashlib.sha256(material).hexdigest()


class AutomationOutbox:
    def __init__(
        self,
        settings: Settings,
        repository: AutomationOutboxRepository,
        *,
        client_factory: Any = httpx.AsyncClient,
        retry_base_delay_seconds: float = 1.0,
    ) -> None:
        self.settings = settings
        self.repository = repository
        self.client_factory = client_factory
        self.retry_base_delay_seconds = retry_base_delay_seconds

    async def enqueue(
        self,
        *,
        event_id: str,
        event_name: str,
        destination: str,
        payload: bytes,
        signature_required: bool,
    ) -> None:
        now = datetime.now(timezone.utc)
        await self.repository.enqueue(
            {
                "_id": event_id,
                "eventId": event_id,
                "eventName": event_name,
                "destination": destination,
                "payload": payload.decode("utf-8"),
                "signatureRequired": signature_required,
                "status": "pending",
                "attempts": 0,
                "lastError": None,
                "nextRetryAt": now,
                "createdAt": now,
                "updatedAt": now,
            }
        )

    async def deliver_event(self, event_id: str) -> None:
        while True:
            record = await self.repository.claim_next(event_id)
            if record is None:
                return
            retry_at = await self._deliver_claimed(record)
            if retry_at is None:
                return
            await asyncio.sleep(max(0.0, (retry_at - datetime.now(timezone.utc)).total_seconds()))

    async def run_once(self) -> bool:
        record = await self.repository.claim_next()
        if record is None:
            return False
        await self._deliver_claimed(record)
        return True

    async def run_forever(self, poll_interval_seconds: float = 1.0) -> None:
        while True:
            try:
                found = await self.run_once()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Outbox worker iteration failed (%s)", type(exc).__name__)
                found = False
            if not found:
                await asyncio.sleep(poll_interval_seconds)

    async def _deliver_claimed(self, record: dict[str, Any]) -> datetime | None:
        destination = record["destination"]
        url, secret, signature_required = self._destination_settings(destination)
        event_id = record["eventId"]
        if not url:
            await self.repository.mark_failed(
                event_id,
                attempts=record["attempts"],
                error="WebhookURLNotConfigured",
                retryable=False,
                retry_delay_seconds=0,
            )
            logger.warning("Outbox event %s has no configured webhook URL", event_id)
            return None
        if signature_required and not secret:
            await self.repository.mark_failed(
                event_id,
                attempts=record["attempts"],
                error="WebhookSecretNotConfigured",
                retryable=False,
                retry_delay_seconds=0,
            )
            logger.warning("Outbox event %s has no configured signing secret", event_id)
            return None

        payload = record["payload"].encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "X-HireAI-Event-Id": event_id,
            "X-HireAI-Timestamp": str(int(time.time())),
        }
        if secret:
            headers["X-HireAI-Signature"] = hmac.new(
                secret.encode("utf-8"), payload, hashlib.sha256
            ).hexdigest()

        try:
            async with self.client_factory(timeout=5.0) as client:
                response = await client.post(url, content=payload, headers=headers)
                response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            status_code = exc.response.status_code
            retryable = status_code == 429 or status_code >= 500
            return await self._record_failure(
                record, f"HTTPStatus:{status_code}", retryable
            )
        except Exception as exc:
            return await self._record_failure(record, type(exc).__name__, True)

        await self.repository.mark_delivered(event_id)
        logger.info("Outbox event delivered", extra={"event": record["eventName"]})
        return None

    async def _record_failure(
        self, record: dict[str, Any], error: str, retryable: bool
    ) -> datetime | None:
        attempts = int(record["attempts"])
        delay = min(self.retry_base_delay_seconds * (2 ** (attempts - 1)), 8.0)
        retry_at = await self.repository.mark_failed(
            record["eventId"],
            attempts=attempts,
            error=error,
            retryable=retryable,
            retry_delay_seconds=delay,
        )
        logger.warning(
            "Outbox delivery failed",
            extra={"event": record["eventName"], "attempt": attempts, "error": error},
        )
        return retry_at

    def _destination_settings(self, destination: str) -> tuple[str | None, str, bool]:
        secret = (
            self.settings.n8n_webhook_secret.get_secret_value()
            if self.settings.n8n_webhook_secret
            else ""
        )
        if destination == "application":
            return self.settings.n8n_application_webhook_url, secret, True
        if destination == "status":
            return self.settings.n8n_status_webhook_url, secret, True
        return self.settings.n8n_webhook_url, secret, False
