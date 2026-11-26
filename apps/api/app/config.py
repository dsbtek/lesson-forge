"""Application settings, loaded from environment variables.

Every field has a development-friendly default so the app (and its tests) can be
imported without a populated ``.env``. Real deployments must override secrets.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ── App ───────────────────────────────────────────────
    environment: str = "development"
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"
    # Stored as a raw string; use `cors_origins_list` for the parsed value.
    cors_origins: str = "http://localhost:3000"

    # ── Database ──────────────────────────────────────────
    database_url: str = "postgresql+asyncpg://forge:forge@postgres:5432/lessonforge"

    # ── Redis ─────────────────────────────────────────────
    redis_url: str = "redis://redis:6379/0"

    # ── Object storage (MinIO / S3) ───────────────────────
    s3_endpoint_url: str = "http://minio:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "lesson-forge"
    s3_region: str = "us-east-1"

    # ── Auth ──────────────────────────────────────────────
    jwt_secret: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    # ── LLM providers ─────────────────────────────────────
    # Reserved for later phases; agents use Ollama (below), not these.
    anthropic_api_key: str = ""
    openai_api_key: str = ""

    # ── Hybrid RAG (README §10) ───────────────────────────
    # Retrieval is gated behind `rag_enabled` (like `llm_enabled`): while false,
    # the worker performs no retrieval and the researcher uses its deterministic
    # fallback, so the app and its tests run fully offline. Embeddings go through
    # the configured provider (`openai_compat` or `ollama`); `embedding_dim` must
    # match `embedding_model` (all-minilm-l6-v2 → 384, nomic-embed-text → 768).
    rag_enabled: bool = False
    embedding_model: str = "all-minilm-l6-v2"
    embedding_dim: int = 384
    rag_top_k: int = 8

    # ── LLM (local llama.cpp / Ollama) ────────────────────
    # Agents produce deterministic fallback output unless `llm_enabled` is true
    # AND the configured provider endpoint is set (`ai_base_url` for
    # `openai_compat`, or `ollama_host` for `ollama`). See app/services/llm.py
    # and docs/model-integration.md for the 2048-token CPU harness rules.
    llm_enabled: bool = False
    llm_provider: str = "openai_compat"
    ai_base_url: str = "http://host.docker.internal:8080/v1"
    ai_api_key: str = "not-needed"
    ai_app_id: str = "lesson-forge"
    ollama_host: str = "http://host.docker.internal:11434"
    llm_model: str = "qwen2.5-1.5b"
    llm_use_virtual_agents: bool = True
    llm_max_tokens: int = 512
    llm_temperature: float = 0.2
    llm_timeout: float = 120.0
    llm_compaction_threshold: int = 1350

    # ── Reflection / repair loop (README §11) ─────────────
    quality_threshold: float = 0.8
    max_revisions: int = 2

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()


settings = get_settings()
