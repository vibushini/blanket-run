from pathlib import Path
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE_PATH = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    """Application settings loaded from environment variables or optional backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Blanket Run API"
    app_version: str = "0.1.0"
    app_env: str = "development"
    api_prefix: str = "/api"
    log_level: str = "INFO"
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'data' / 'blanket_run.db').as_posix()}"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Local-first AI / Ollama configuration (Phases 7-9)
    ai_enabled: bool = False
    ollama_host: str = "http://127.0.0.1:11434"
    ollama_model_id: str = "qwen2.5:3b"
    ai_timeout_seconds: float = Field(default=25.0, gt=0.0, le=120.0)
    ai_max_tokens: int = Field(default=800, ge=64, le=4096)
    ai_num_ctx: int = Field(default=4096, ge=512, le=16384)
    ai_temperature: float = Field(default=0.1, ge=0.0, le=1.0)
    ai_max_requests_per_run: int = Field(default=10, ge=1, le=20)
    ai_max_tool_calls: int = Field(default=6, ge=1, le=20)

    # Public read-only demo deployment (all off by default; local behaviour unchanged)
    public_demo_mode: bool = False
    demo_seed_on_startup: bool = False
    frontend_dist_dir: str | None = None

    @field_validator("ollama_host")
    @classmethod
    def validate_local_ollama_host(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or parsed.hostname not in (
            "127.0.0.1",
            "localhost",
            "::1",
        ):
            raise ValueError(
                "OLLAMA_HOST must use a local loopback address (127.0.0.1, localhost, or ::1)."
            )
        return value

    @model_validator(mode="after")
    def validate_public_demo_ai(self) -> "Settings":
        if self.public_demo_mode and self.ai_enabled:
            raise ValueError(
                "PUBLIC_DEMO_MODE requires AI_ENABLED=false: the public demo uses deterministic "
                "matching only. Run locally with AI_ENABLED=true for live Strands + Ollama."
            )
        return self


settings = Settings()
