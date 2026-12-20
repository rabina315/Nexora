from datetime import datetime

from pydantic import BaseModel


class ResumePublic(BaseModel):
    id: str
    candidateId: str
    originalFilename: str
    mimeType: str
    fileSize: int
    isActive: bool
    createdAt: datetime
    updatedAt: datetime


class ResumeListResponse(BaseModel):
    success: bool = True
    data: dict[str, list[ResumePublic]]


class ResumeResponse(BaseModel):
    success: bool = True
    data: dict[str, ResumePublic]
