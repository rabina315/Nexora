from typing import Any

from pydantic import BaseModel, Field


class N8NCallback(BaseModel):
    eventId: str | None = Field(default=None, max_length=200)
    event: str = Field(min_length=1, max_length=120)
    status: str = Field(min_length=1, max_length=80)
    message: str | None = Field(default=None, max_length=1000)
    metadata: dict[str, Any] = Field(default_factory=dict)
