from typing import Literal

from pydantic import BaseModel

AdminAccountStatus = Literal["active", "suspended"]
JobModerationStatus = Literal["ACTIVE", "PAUSED", "REMOVED"]


class AdminUserStatusUpdate(BaseModel):
    status: AdminAccountStatus


class AdminRecruiterVerificationUpdate(BaseModel):
    verified: bool


class AdminJobModerationUpdate(BaseModel):
    status: JobModerationStatus
