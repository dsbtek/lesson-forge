"""LLM provider & CPU harness — local OpenAI-compatible (llama.cpp) or Ollama.

Implements the multi-stage orchestration harness patterns from
``docs/model-integration.md``:
  1. Stage-specific virtual agent routing (``json-extractor``, ``qwen2.5-1.5b``)
     with bounded ``max_tokens`` tailored to a 2048-token CPU context window.
  2. Explicit ``X-Memory-Mode`` isolation (``off`` for stateless JSON extraction
     stages, ``read_only`` for stages that benefit from teacher context without
     polluting ``session_messages``), plus ``X-App-Id`` and ``X-User-Id`` headers.
  3. 2-attempt self-healing JSON & Pydantic schema repair guard via
     ``json-extractor`` when small quantized models emit malformed JSON.
  4. Response header telemetry capture (``X-Context-Tokens``,
     ``X-Memories-Recalled``) and proactive session compaction when context
     tokens exceed ``settings.llm_compaction_threshold`` (1350).

Agents call :func:`generate_structured` only when :func:`enabled` is true.
Otherwise they use their deterministic fallback so tests and offline runs
need no external model server.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from app.config import settings
from app.core.resilience import retry_with_backoff

T = TypeVar("T", bound=BaseModel)

_FENCE_RE = re.compile(r"^```(?:json)?\s*\n?(.*?)\n?```\s*$", re.DOTALL)


class LLMError(RuntimeError):
    """Raised when a configured LLM generation fails."""


@dataclass(frozen=True)
class StageProfile:
    """Per-stage model, token budget, temperature, and memory mode configuration."""

    model: str
    max_tokens: int
    temperature: float
    memory_mode: str = "off"


# Tailored to the 2048-token context window of local CPU models (docs/model-integration.md §2 & §5).
STAGE_PROFILES: dict[str, StageProfile] = {
    "normalizer": StageProfile(
        model="json-extractor",
        max_tokens=220,
        temperature=0.0,
        memory_mode="off",
    ),
    "researcher": StageProfile(
        model="json-extractor",
        max_tokens=384,
        temperature=0.0,
        memory_mode="off",
    ),
    "designer": StageProfile(
        model="qwen2.5-1.5b",
        max_tokens=640,
        temperature=0.2,
        memory_mode="read_only",
    ),
    "differentiation": StageProfile(
        model="json-extractor",
        max_tokens=320,
        temperature=0.2,
        memory_mode="off",
    ),
    "assessment": StageProfile(
        model="json-extractor",
        max_tokens=384,
        temperature=0.2,
        memory_mode="off",
    ),
    "critic": StageProfile(
        model="json-extractor",
        max_tokens=256,
        temperature=0.0,
        memory_mode="off",
    ),
}

# Holds telemetry from the most recent LLM call so graph nodes / worker can emit it.
_LAST_TELEMETRY: dict[str, Any] = {}


def get_last_telemetry() -> dict[str, Any]:
    """Return a copy of the telemetry captured during the most recent LLM call."""
    return dict(_LAST_TELEMETRY)


def enabled() -> bool:
    """True when agents should call the LLM instead of their fallback."""
    if not settings.llm_enabled:
        return False
    if settings.llm_provider == "ollama":
        return bool(settings.ollama_host)
    return bool(settings.ai_base_url)


def resolve_stage_profile(
    agent_stage: str | None = None,
    *,
    model: str | None = None,
    max_tokens: int | None = None,
    temperature: float | None = None,
    memory_mode: str | None = None,
) -> StageProfile:
    """Resolve the effective model, max_tokens, temperature, and memory_mode for a call."""
    profile = STAGE_PROFILES.get(agent_stage or "")
    use_virtual = (
        settings.llm_provider == "openai_compat" and settings.llm_use_virtual_agents
    )

    if model is not None:
        target_model = model
    elif profile is not None and use_virtual:
        target_model = profile.model
    else:
        target_model = settings.llm_model

    if max_tokens is not None:
        target_max_tokens = max_tokens
    elif profile is not None:
        target_max_tokens = profile.max_tokens
    else:
        target_max_tokens = settings.llm_max_tokens

    if temperature is not None:
        target_temp = temperature
    elif profile is not None:
        target_temp = profile.temperature
    else:
        target_temp = settings.llm_temperature

    if memory_mode is not None:
        target_memory_mode = memory_mode
    elif profile is not None:
        target_memory_mode = profile.memory_mode
    else:
        target_memory_mode = "off"

    return StageProfile(
        model=target_model,
        max_tokens=target_max_tokens,
        temperature=target_temp,
        memory_mode=target_memory_mode,
    )


def _client():
    """Return a sync Ollama client. Imported lazily so offline paths need no dep."""
    import ollama

    return ollama.Client(host=settings.ollama_host, timeout=settings.llm_timeout)


def _build_router_headers(
    *,
    memory_mode: str = "off",
    user_id: str | None = None,
    session_id: str | None = None,
) -> dict[str, str]:
    """Build HTTP headers for the llama.cpp multi-model & memory router."""
    headers: dict[str, str] = {
        "Content-Type": "application/json",
        "X-Memory-Mode": memory_mode,
    }
    if settings.ai_api_key:
        headers["Authorization"] = f"Bearer {settings.ai_api_key}"
    if settings.ai_app_id:
        headers["X-App-Id"] = settings.ai_app_id
    if user_id:
        headers["X-User-Id"] = str(user_id)
    if session_id:
        headers["X-Session-Id"] = str(session_id)
    return headers


def _http_client(
    *,
    memory_mode: str = "off",
    user_id: str | None = None,
    session_id: str | None = None,
):
    """Return a sync httpx client for OpenAI-compatible endpoints."""
    import httpx

    headers = _build_router_headers(
        memory_mode=memory_mode,
        user_id=user_id,
        session_id=session_id,
    )
    base_url = settings.ai_base_url.rstrip("/") + "/"
    return httpx.Client(
        base_url=base_url,
        headers=headers,
        timeout=settings.llm_timeout,
    )


def _strip_json_fences(raw: str) -> str:
    """Remove conversational text and markdown code fences around JSON output."""
    text = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*\n?(.*?)\n?```", text, re.DOTALL)
    if fence_match:
        text = fence_match.group(1).strip()
    first_brace = text.find("{")
    last_brace = text.rfind("}")
    if first_brace != -1 and last_brace != -1 and last_brace > first_brace:
        return text[first_brace : last_brace + 1]
    return text


def _generate_ollama(
    system: str,
    user: str,
    schema: type[T],
    model: str,
    max_tokens: int,
    temperature: float,
    agent_stage: str | None = None,
) -> T:
    response = _client().chat(
        model=model,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        format=schema.model_json_schema(),
        options={
            "temperature": temperature,
            "num_predict": max_tokens,
        },
    )
    _LAST_TELEMETRY.clear()
    _LAST_TELEMETRY.update(
        {
            "stage": agent_stage,
            "model": model,
            "memory_mode": "off",
            "context_tokens": 0,
            "memories_recalled": 0,
            "repaired": False,
        }
    )
    return schema.model_validate_json(response.message.content)


@retry_with_backoff(retries=2, initial_delay=0.5)
def _post_chat_completion(
    client: Any, payload: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Send a chat/completions request with automatic response_format fallback."""
    resp = client.post("chat/completions", json=payload)
    status_code = getattr(resp, "status_code", 200)
    if status_code == 400 and "response_format" in getattr(resp, "text", ""):
        fallback_payload = dict(payload)
        fallback_payload.pop("response_format", None)
        resp = client.post("chat/completions", json=fallback_payload)
    resp.raise_for_status()
    raw_headers = getattr(resp, "headers", {}) or {}
    headers = {str(k).lower(): str(v) for k, v in raw_headers.items()}
    return resp.json(), headers


def _open_http_client(
    *,
    memory_mode: str = "off",
    user_id: str | None = None,
    session_id: str | None = None,
):
    """Call ``_http_client``, falling back to no-arg call if monkeypatched in tests."""
    try:
        return _http_client(
            memory_mode=memory_mode,
            user_id=user_id,
            session_id=session_id,
        )
    except TypeError:
        return _http_client()


def _generate_openai_compat(
    system: str,
    user: str,
    schema: type[T],
    model: str,
    max_tokens: int,
    temperature: float,
    *,
    memory_mode: str = "off",
    user_id: str | None = None,
    session_id: str | None = None,
    agent_stage: str | None = None,
) -> T:
    # Compact JSON schema representation saves ~30-45% schema tokens in the 2048 window.
    json_schema = schema.model_json_schema()
    compact_schema = json.dumps(json_schema, separators=(",", ":"))
    schema_hint = (
        "\n\nRespond ONLY with a valid JSON object matching this JSON schema "
        "(no markdown fences, no extra text):\n"
        + compact_schema
    )
    payload: dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system + schema_hint},
            {"role": "user", "content": user},
        ],
        "max_tokens": max_tokens,
        "temperature": temperature,
        "response_format": {"type": "json_object"},
    }

    with _open_http_client(
        memory_mode=memory_mode,
        user_id=user_id,
        session_id=session_id,
    ) as client:
        data, headers = _post_chat_completion(client, payload)
        content = data["choices"][0]["message"]["content"] or ""
        cleaned = _strip_json_fences(content)

        ctx_tokens = int(headers.get("x-context-tokens", "0") or 0)
        recalled = int(headers.get("x-memories-recalled", "0") or 0)
        repaired = False

        try:
            parsed = schema.model_validate_json(cleaned)
        except (ValidationError, json.JSONDecodeError, ValueError) as first_err:
            # Stage 2 Repair Guard (docs/model-integration.md §3 LocalModelHarness.extract_json):
            # Send a stateless repair turn via json-extractor (temperature=0.0, memory_mode=off).
            repair_model = (
                "json-extractor"
                if settings.llm_use_virtual_agents
                else model
            )
            repair_prompt = (
                f"Fix invalid JSON or schema mismatch ({first_err}) and return ONLY valid JSON "
                f"matching the schema:\nSchema:\n{compact_schema}\n\n"
                f"Invalid JSON:\n{cleaned[:1200]}"
            )
            repair_payload: dict[str, Any] = {
                "model": repair_model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": repair_prompt},
                ],
                "max_tokens": max_tokens,
                "temperature": 0.0,
                "response_format": {"type": "json_object"},
            }
            repair_data, repair_headers = _post_chat_completion(client, repair_payload)
            repair_content = repair_data["choices"][0]["message"]["content"] or ""
            repair_cleaned = _strip_json_fences(repair_content)
            ctx_tokens = max(
                ctx_tokens,
                int(repair_headers.get("x-context-tokens", "0") or 0),
            )
            parsed = schema.model_validate_json(repair_cleaned)
            repaired = True

        # Proactive session compaction if stateful session approaches the 2048 ceiling.
        if (
            session_id
            and memory_mode in {"auto", "session_only"}
            and ctx_tokens >= settings.llm_compaction_threshold
            and hasattr(client, "post")
        ):
            try:
                client.post(f"sessions/{session_id}/compact", json={})
            except Exception:  # noqa: BLE001 - compaction is best-effort
                pass

    _LAST_TELEMETRY.clear()
    _LAST_TELEMETRY.update(
        {
            "stage": agent_stage,
            "model": model,
            "memory_mode": memory_mode,
            "context_tokens": ctx_tokens,
            "memories_recalled": recalled,
            "repaired": repaired,
        }
    )
    return parsed


def generate_structured(
    system: str,
    user: str,
    schema: type[T],
    *,
    model: str | None = None,
    max_tokens: int | None = None,
    temperature: float | None = None,
    agent_stage: str | None = None,
    memory_mode: str | None = None,
    user_id: str | None = None,
    session_id: str | None = None,
) -> T:
    """Generate a JSON object constrained to ``schema`` and validate it.

    Routes the request using ``agent_stage`` (when provided) to pick the virtual
    agent / base model, ``max_tokens``, ``temperature``, and ``X-Memory-Mode``
    from :data:`STAGE_PROFILES`. Any failure after repair is re-raised as
    :class:`LLMError`.
    """
    profile = resolve_stage_profile(
        agent_stage,
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        memory_mode=memory_mode,
    )

    try:
        if settings.llm_provider == "ollama":
            return _generate_ollama(
                system,
                user,
                schema,
                profile.model,
                profile.max_tokens,
                profile.temperature,
                agent_stage=agent_stage,
            )
        return _generate_openai_compat(
            system,
            user,
            schema,
            profile.model,
            profile.max_tokens,
            profile.temperature,
            memory_mode=profile.memory_mode,
            user_id=user_id,
            session_id=session_id,
            agent_stage=agent_stage,
        )
    except LLMError:
        raise
    except Exception as exc:  # noqa: BLE001 - normalize every provider failure
        raise LLMError(
            f"{settings.llm_provider} structured generation failed: {exc}"
        ) from exc
