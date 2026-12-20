from abc import ABC, abstractmethod
from typing import Any

from app.schemas.analysis import ResumeAnalysisResult


class BaseResumeAnalyzer(ABC):
    @abstractmethod
    async def analyze(self, resume_text: str) -> tuple[ResumeAnalysisResult, str, str]:
        """Return validated analysis, provider name, and provider model."""
        raise NotImplementedError
