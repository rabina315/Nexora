from datetime import datetime, timezone
from typing import Any

from bson import ObjectId


class AnalysisRepository:
    """Uses the collection name Mongoose derives for model ResumeAnalysis."""

    def __init__(self, database: Any) -> None:
        self.collection = database["resumeanalyses"]

    async def create(self, *, candidate_id: ObjectId, resume_id: ObjectId, resume_version: str, result: dict[str, Any], provider: str, model: str) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        doc = {
            "candidateId": candidate_id, "resumeId": resume_id, "resumeVersion": resume_version,
            "overallScore": result["overallScore"], "analysis": result, "provider": provider,
            "model": model, "promptVersion": "resume-analysis-v1", "createdAt": now, "updatedAt": now,
        }
        inserted = await self.collection.insert_one(doc)
        doc["_id"] = inserted.inserted_id
        return doc

    async def list_for_candidate(self, candidate_id: ObjectId) -> list[dict[str, Any]]:
        cursor = self.collection.find({"candidateId": candidate_id}, {"analysis": 0}).sort("createdAt", -1)
        return await cursor.to_list(length=None)

    async def find_for_candidate(self, candidate_id: ObjectId, analysis_id: ObjectId) -> dict[str, Any] | None:
        return await self.collection.find_one({"_id": analysis_id, "candidateId": candidate_id})
