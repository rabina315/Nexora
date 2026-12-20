from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import SecretStr, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    mongodb_uri: str = "mongodb://localhost:27017/hireai"
    mongodb_database: str | None = None
    frontend_url: str = "http://localhost:3000"
    environment: str = "development"
    cookie_secure: bool | None = None
    port: int = 8000
    jwt_secret: SecretStr = Field(min_length=32)
    jwt_expires_in: str = "15m"
    refresh_token_ttl_days: int = Field(default=30, gt=0)
    upload_dir: str = "backend-python/uploads/resumes"
    gemini_api_key: SecretStr | None = None
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_timeout_seconds: float = Field(default=30.0, gt=0, le=120)
    n8n_webhook_url: str | None = None
    n8n_application_webhook_url: str | None = None
    n8n_status_webhook_url: str | None = None
    n8n_webhook_secret: SecretStr | None = None

    @property
    def secure_cookies(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.environment.lower() == "production"

    @property
    def cors_origins(self) -> list[str]:
        origins = [
            origin.strip().rstrip("/")
            for origin in self.frontend_url.split(",")
            if origin.strip()
        ]
        for origin in origins:
            parsed = urlsplit(origin)
            if (
                "*" in origin
                or parsed.scheme not in {"http", "https"}
                or not parsed.netloc
                or parsed.path
                or parsed.query
                or parsed.fragment
            ):
                raise ValueError("FRONTEND_URL must contain explicit HTTP(S) origins without paths or wildcards")
        if not origins:
            raise ValueError("FRONTEND_URL must contain at least one explicit origin")
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
