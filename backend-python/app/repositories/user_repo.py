from datetime import datetime, timezone
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


class UserRepository:
    """Persistence-only operations for the existing MongoDB ``users`` collection."""

    def __init__(self, collection: Any) -> None:
        self.collection = collection

    async def find_by_email(self, email: str) -> dict[str, Any] | None:
        return await self.collection.find_one({"email": email})

    async def find_by_id(self, user_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one({"_id": user_id})

    async def create_user(self, *, name: str, email: str, password_hash: str, role: str) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        user: dict[str, Any] = {
            "name": name,
            "email": email,
            "passwordHash": password_hash,
            "role": role,
            "isActive": True,
            "tokenVersion": 0,
            "__v": 0,
            "createdAt": now,
            "updatedAt": now,
        }
        result = await self.collection.insert_one(user)
        user["_id"] = result.inserted_id
        return user

    async def increment_token_version(self, user_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one_and_update(
            {"_id": user_id},
            {"$inc": {"tokenVersion": 1}, "$set": {"updatedAt": datetime.now(timezone.utc)}},
            return_document=ReturnDocument.AFTER,
        )
