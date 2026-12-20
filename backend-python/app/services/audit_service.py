import logging
from typing import Any

from bson import ObjectId

from app.repositories.audit_repo import AuditRepository

logger = logging.getLogger("hireai.audit")


class AuditService:
    def __init__(self, repository: AuditRepository) -> None:
        self.repository = repository

    async def record(
        self,
        *,
        actor_id: ObjectId,
        target_id: ObjectId | None,
        action: str,
        metadata: dict[str, Any],
        request_id: str | None,
    ) -> dict[str, Any]:
        entry = await self.repository.append(
            {
                "actorId": actor_id,
                "targetId": target_id,
                "action": action,
                "metadata": metadata,
                "requestId": request_id,
            }
        )
        logger.info(
            "audit.action",
            extra={
                "action": action,
                "actor_id": str(actor_id),
                "target_id": str(target_id) if target_id else None,
            },
        )
        return entry
