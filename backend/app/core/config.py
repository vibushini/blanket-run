from pathlib import Path
from tempfile import gettempdir
from typing import Annotated, Any, Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from backend.app.sandbox.origin import normalize_origin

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

    # Interactive public sandbox (off by default). Each visitor gets a private, temporary,
    # synthetic SQLite copy of the demo data; see backend/app/sandbox/.
    public_sandbox_mode: bool = False
    sandbox_dir: str = Field(default_factory=lambda: str(Path(gettempdir()) / "blanket_run_sandboxes"))
    sandbox_max_sessions: int = Field(default=100, ge=1, le=1000)
    sandbox_idle_ttl_seconds: int = Field(default=3600, ge=60, le=86_400)
    sandbox_max_age_seconds: int = Field(default=6 * 3600, ge=300, le=7 * 86_400)
    sandbox_evict_idle_after_seconds: int = Field(default=900, ge=30, le=86_400)
    sandbox_max_db_bytes: int = Field(default=4 * 1024 * 1024, ge=256 * 1024, le=64 * 1024 * 1024)
    sandbox_max_body_bytes: int = Field(default=16 * 1024, ge=1024, le=1024 * 1024)
    sandbox_max_relief_requests: int = Field(default=40, ge=1, le=1000)
    sandbox_max_donations: int = Field(default=40, ge=1, le=1000)
    sandbox_max_distributions: int = Field(default=40, ge=1, le=1000)
    sandbox_max_recommendations: int = Field(default=200, ge=1, le=5000)
    sandbox_writes_per_minute: int = Field(default=40, ge=1, le=10_000)
    sandbox_requests_per_minute_per_ip: int = Field(default=300, ge=1, le=100_000)
    sandbox_new_sessions_per_hour_per_ip: int = Field(default=20, ge=1, le=10_000)
    sandbox_cookie_secure: bool = True
    # Security hardening (see docs/DEPLOYMENT.md, "Interactive sandbox security settings").
    # Exact browser origins (scheme://host[:port]) allowed to make sandbox changes. When set,
    # ONLY these are accepted; when empty, the request's own Host (never X-Forwarded-Host) and
    # CORS_ORIGINS are accepted. Comma-separated or a JSON list.
    sandbox_allowed_origins: Annotated[list[str], NoDecode] = []
    # Where the per-client rate-limit address comes from:
    #   peer                  - the TCP peer (direct connections, local development)
    #   forwarded_first       - first X-Forwarded-For entry (only behind a proxy that overwrites it)
    #   forwarded_rightmost   - entry SANDBOX_TRUSTED_PROXY_HOPS from the right of X-Forwarded-For
    sandbox_client_ip_source: Literal["peer", "forwarded_first", "forwarded_rightmost"] = "peer"
    sandbox_trusted_proxy_hops: int = Field(default=1, ge=1, le=5)
    sandbox_new_sessions_per_hour_global: int = Field(default=300, ge=1, le=100_000)
    # Requests admitted per sandbox (running + queued; at most 2 run at once) and per client.
    sandbox_max_concurrent_requests_per_session: int = Field(default=16, ge=1, le=64)
    sandbox_max_concurrent_requests_per_ip: int = Field(default=32, ge=1, le=256)
    sandbox_body_timeout_seconds: float = Field(default=10.0, gt=0.0, le=120.0)
    sandbox_lock_timeout_seconds: float = Field(default=5.0, gt=0.0, le=60.0)
    sandbox_rate_limiter_max_keys: int = Field(default=10_000, ge=100, le=1_000_000)

    @field_validator("sandbox_allowed_origins", mode="before")
    @classmethod
    def parse_sandbox_allowed_origins(cls, value: Any) -> Any:
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return []
            if text.startswith("["):
                import json

                return json.loads(text)
            return [item.strip() for item in text.split(",") if item.strip()]
        return value

    @field_validator("sandbox_allowed_origins")
    @classmethod
    def validate_sandbox_allowed_origins(cls, value: list[str]) -> list[str]:
        normalized: list[str] = []
        for item in value:
            origin = normalize_origin(item)
            if origin is None:
                raise ValueError(
                    f"SANDBOX_ALLOWED_ORIGINS entry {item!r} is not an exact http(s) origin "
                    "(expected scheme://host[:port] with no path, query or wildcard)."
                )
            normalized.append(origin)
        return normalized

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
        if self.public_demo_mode and self.public_sandbox_mode:
            raise ValueError(
                "PUBLIC_DEMO_MODE (read-only) and PUBLIC_SANDBOX_MODE (interactive) are mutually "
                "exclusive; enable at most one."
            )
        if self.public_sandbox_mode and self.ai_enabled:
            raise ValueError(
                "PUBLIC_SANDBOX_MODE requires AI_ENABLED=false: the public sandbox uses "
                "deterministic matching only. Run locally with AI_ENABLED=true for live Strands + "
                "Ollama."
            )
        if self.public_sandbox_mode and self.demo_seed_on_startup:
            raise ValueError(
                "DEMO_SEED_ON_STARTUP seeds the shared database and must be false with "
                "PUBLIC_SANDBOX_MODE; each sandbox is seeded from its own template copy."
            )
        if self.public_sandbox_mode and not Path(self.sandbox_dir).is_absolute():
            raise ValueError("SANDBOX_DIR must be an absolute path.")
        if self.public_demo_mode and self.ai_enabled:
            raise ValueError(
                "PUBLIC_DEMO_MODE requires AI_ENABLED=false: the public demo uses deterministic "
                "matching only. Run locally with AI_ENABLED=true for live Strands + Ollama."
            )
        return self


settings = Settings()
