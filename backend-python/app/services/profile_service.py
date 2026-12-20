from typing import Any

from bson import ObjectId

from app.repositories.profile_repo import ProfileRepository
from app.schemas.candidate import CandidateProfileInput
from app.core.serialization import serialize_document


class ProfileService:
    def __init__(self, repository: ProfileRepository) -> None:
        self.repository = repository

    async def get_profile(self, user_id: ObjectId) -> dict[str, Any] | None:
        return serialize_document(await self.repository.find_for_user(user_id))

    async def upsert_profile(
        self, user_id: ObjectId, profile: CandidateProfileInput
    ) -> dict[str, Any] | None:
        result = await self.repository.upsert_for_user(user_id, profile.to_mongo())
        return serialize_document(result)
