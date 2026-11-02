"""Runtime configuration. Secrets are read only from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration shared by the API, graph, and provider adapters."""

    model_config = SettingsConfigDict(env_file=(".env", "../.env"), env_file_encoding="utf-8", extra="ignore")

    app_name: str = "ARGUS — Agent-based Root-cause & Governance Understanding System"
    environment: str = Field(default="development", validation_alias=AliasChoices("ENVIRONMENT", "APP_ENV"))
    api_prefix: str = "/api"
    database_url: str = f"sqlite:///{(Path(__file__).resolve().parents[1] / 'data' / 'argus.db').as_posix()}"
    redis_url: str = "redis://redis:6379/0"
    cors_origins: str = "http://localhost:3000"
    demo_mode: str = "live"  # live | record | replay
    # Resolve against the repository so the API works from any working directory.
    fixtures_dir: Path = Path(__file__).resolve().parents[2] / "fixtures"
    sec_user_agent: str = "ReverseBusinessFailure contact@example.com"
    sec_base_url: str = "https://data.sec.gov"
    sec_ticker_directory_url: str = "https://www.sec.gov/files/company_tickers.json"
    exa_api_key: str | None = None
    cerebras_api_key: str | None = None
    cerebras_model: str = "gpt-oss-120b"
    openai_api_key: str | None = None
    sarvam_api_key: str | None = None
    sarvam_base_url: str = "https://api.sarvam.ai"
    sarvam_chat_model: str = "sarvam-105b"
    sarvam_stt_model: str = "saaras:v4"
    # Sarvam's current low-latency Bulbul v4 model identifier.
    sarvam_tts_model: str = "bulbul:v4-flash"
    sarvam_tts_speaker: str | None = None
    # sarvam-105b reasons before answering; reasoning tokens count against max_tokens.
    # "none" answers ~4x faster on the large research context; raise for deeper reasoning.
    sarvam_reasoning_effort: str = "none"  # none | low | high | max
    sarvam_chat_max_tokens: int = Field(default=4_096, ge=256)
    sarvam_chat_temperature: float = Field(default=0.3, ge=0, le=2)
    # After this many seconds the offline analyst answers instead of keeping the user waiting.
    sarvam_chat_timeout_seconds: float = Field(default=45.0, ge=5.0, le=300.0)
    # Conversation engine: "auto" tries Qwen3, then Sarvam, then the offline analyst.
    assistant_provider: str = "auto"  # auto | qwen | sarvam | offline
    # Qwen3 over any OpenAI-compatible API. Defaults target Cerebras; for others set e.g.
    # Groq https://api.groq.com/openai/v1 + qwen/qwen3-32b, OpenRouter https://openrouter.ai/api/v1
    # + qwen/qwen3-235b-a22b-2507, or local Ollama http://localhost:11434/v1 + qwen3.
    qwen_api_key: str | None = None
    qwen_base_url: str = "https://api.cerebras.ai/v1"
    qwen_model: str = "qwen-3.8-27b"
    qwen_temperature: float = Field(default=0.6, ge=0, le=2)
    qwen_max_tokens: int = Field(default=4_096, ge=256)
    # Qwen3 thinks before answering; "low" keeps answers fast without losing the reasoning step.
    qwen_reasoning_effort: str = "low"  # none | low | medium | high
    qwen_timeout_seconds: float = Field(default=45.0, ge=5.0, le=300.0)
    # Logos for any listed company, looked up by ticker and cached on disk.
    logo_source_url: str = "https://financialmodelingprep.com/image-stock/{ticker}.png"
    logo_cache_dir: Path = Path(__file__).resolve().parents[1] / "data" / "logo-cache"
    max_voice_seconds: int = Field(default=30, ge=1, le=30)
    max_voice_bytes: int = Field(default=2_500_000, ge=100_000)
    max_assistant_context_chars: int = Field(default=60_000, ge=2_000)

    @property
    def fixture_path(self) -> Path:
        return self.fixtures_dir.resolve()

    @property
    def is_replay(self) -> bool:
        return self.demo_mode.lower() == "replay"

    @property
    def is_recording(self) -> bool:
        return self.demo_mode.lower() == "record"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
