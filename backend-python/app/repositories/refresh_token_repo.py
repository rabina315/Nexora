from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument


class RefreshTokenRepository:
    """Persistence for hashed refresh tokens and their revocable families."""

    def __init__(self, collection: Any) -> None:
        self.collection = collection

    async def create_family(self, family: dict[str, Any]) -> None:
        await self.collection.insert_one(family)

    async def create_token(self, token: dict[str, Any]) -> None:
        await self.collection.insert_one(token)

    async def find_token(self, token_hash: str) -> dict[str, Any] | None:
        return await self.collection.find_one(
            {"recordType": "refresh", "tokenHash": token_hash}
        )

    async def find_family(self, family_id: str) -> dict[str, Any] | None:
        return await self.collection.find_one(
            {"recordType": "family", "familyId": family_id}
        )

    async def consume(self, token_hash: str, now: datetime) -> dict[str, Any] | None:
        return await self.collection.find_one_and_update(
            {
                "recordType": "refresh",
                "tokenHash": token_hash,
                "revokedAt": None,
                "expiresAt": {"$gt": now},
            },
            {"$set": {"revokedAt": now}},
            return_document=ReturnDocument.BEFORE,
        )

    async def revoke_family(self, family_id: str, now: datetime) -> None:
        await self.collection.update_one(
            {"recordType": "family", "familyId": family_id, "revokedAt": None},
            {"$set": {"revokedAt": now}},
        )
        await self.collection.update_many(
            {"recordType": "refresh", "familyId": family_id, "revokedAt": None},
            {"$set": {"revokedAt": now}},
        )

    async def revoke_user(self, user_id: ObjectId, now: datetime) -> None:
        await self.collection.update_many(
            {"userId": user_id, "revokedAt": None},
            {"$set": {"revokedAt": now}},
        )
