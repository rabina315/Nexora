from datetime import datetime, timezone
from typing import Any


class AuditRepository:
    """Append-only persistence for security and administrative audit events."""

    def __init__(self, database: Any) -> None:
        self.collection = database["audit_logs"]

    async def append(self, entry: dict[str, Any]) -> dict[str, Any]:
        document = {**entry, "createdAt": datetime.now(timezone.utc)}
        result = await self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    async def list(
        self,
        query: dict[str, Any],
        *,
        page: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        cursor = (
            self.collection.find(query)
            .sort("createdAt", -1)
            .skip((page - 1) * limit)
            .limit(limit)
        )
        entries = await cursor.to_list(length=limit)
        total = await self.collection.count_documents(query)
        return entries, total
