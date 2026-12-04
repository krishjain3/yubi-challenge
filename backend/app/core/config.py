"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """VoiceGuard AI backend settings."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "VoiceGuard AI"
    APP_VERSION: str = "1.1.0"
    APP_ENV: str = "development"
    LOG_LEVEL: str = "INFO"

    DATABASE_URL: str = "sqlite:///./voiceguard.db"
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20

    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173"

    MAX_UPLOAD_SIZE_MB: int = 10
    BATCH_CONCURRENCY_LIMIT: int = 10
    MAX_BATCH_RECORDS: int = 2000

    # Background Queue (Celery + Redis)
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"
    CELERY_TASK_ALWAYS_EAGER: bool = False
    CELERY_TASK_TIME_LIMIT: int = 60
    CELERY_TASK_SOFT_TIME_LIMIT: int = 45
    CELERY_MAX_RETRIES: int = 3
    JOB_LEASE_SECONDS: int = 90
    MAX_MANUAL_RETRIES: int = 5

    # Optional external LLM provider (OpenAI-compatible)
    VOICEGUARD_LLM_API_KEY: str = ""
    VOICEGUARD_LLM_BASE_URL: str = "https://api.openai.com/v1"
    VOICEGUARD_LLM_MODEL: str = "gpt-4o-mini"
    VOICEGUARD_LLM_TIMEOUT_SECONDS: float = 8.0

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def llm_enabled(self) -> bool:
        return bool(self.VOICEGUARD_LLM_API_KEY and self.VOICEGUARD_LLM_API_KEY.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
