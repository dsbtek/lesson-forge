"""Unit tests for the LLM provider (app/services/llm.py).

These never touch a real model server: the client is faked. They assert the
offline gate, schema-constrained call shapes for both OpenAI-compatible
(llama.cpp) and Ollama providers, markdown fence stripping, and error
normalization.
"""

from __future__ import annotations

import pytest
from pydantic import BaseModel

from app.services import llm


class _Out(BaseModel):
    name: str
    n: int = 0


class _FakeMessage:
    def __init__(self, content: str) -> None:
        self.content = content


class _FakeResponse:
    def __init__(self, content: str) -> None:
        self.message = _FakeMessage(content)


class _FakeOllamaClient:
    def __init__(self, content: str) -> None:
        self._content = content
        self.calls: list[dict] = []

    def chat(self, **kwargs):
        self.calls.append(kwargs)
        return _FakeResponse(self._content)


class _FakeHttpResponse:
    def __init__(
        self,
        payload: dict,
        headers: dict[str, str] | None = None,
        status_code: int = 200,
    ) -> None:
        self._payload = payload
        self.headers = headers or {}
        self.status_code = status_code
        self.text = ""

    def raise_for_status(self) -> None:
        return None

    def json(self) -> dict:
        return self._payload


class _FakeHttpClient:
    def __init__(self, content: str | list[str], headers: dict[str, str] | None = None) -> None:
        self._contents = [content] if isinstance(content, str) else list(content)
        self._headers = headers or {}
        self.calls: list[tuple[str, dict]] = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def post(self, path: str, *, json: dict):
        self.calls.append((path, json))
        idx = min(len(self.calls) - 1, len(self._contents) - 1)
        return _FakeHttpResponse(
            {"choices": [{"message": {"content": self._contents[idx]}}]},
            headers=self._headers,
        )


def test_enabled_reflects_settings_openai_compat(monkeypatch):
    monkeypatch.setattr(llm.settings, "llm_provider", "openai_compat")
    monkeypatch.setattr(llm.settings, "llm_enabled", False)
    assert llm.enabled() is False

    monkeypatch.setattr(llm.settings, "llm_enabled", True)
    monkeypatch.setattr(llm.settings, "ai_base_url", "http://localhost:8080/v1")
    assert llm.enabled() is True

    monkeypatch.setattr(llm.settings, "ai_base_url", "")
    assert llm.enabled() is False


def test_enabled_reflects_settings_ollama(monkeypatch):
    monkeypatch.setattr(llm.settings, "llm_provider", "ollama")
    monkeypatch.setattr(llm.settings, "llm_enabled", False)
    assert llm.enabled() is False

    monkeypatch.setattr(llm.settings, "llm_enabled", True)
    monkeypatch.setattr(llm.settings, "ollama_host", "http://ollama:11434")
    assert llm.enabled() is True

    monkeypatch.setattr(llm.settings, "ollama_host", "")
    assert llm.enabled() is False


def test_generate_structured_openai_compat_builds_call_and_strips_fences(monkeypatch):
    fake = _FakeHttpClient('```json\n{"name": "hi", "n": 3}\n```')
    monkeypatch.setattr(llm.settings, "llm_provider", "openai_compat")
    monkeypatch.setattr(llm.settings, "llm_model", "qwen2.5-1.5b")
    monkeypatch.setattr(llm, "_http_client", lambda: fake)

    result = llm.generate_structured("SYS", "USER", _Out)

    assert isinstance(result, _Out)
    assert result.name == "hi"
    assert result.n == 3

    (path, payload), = fake.calls
    assert path == "chat/completions"
    assert payload["model"] == "qwen2.5-1.5b"
    assert [m["role"] for m in payload["messages"]] == ["system", "user"]
    assert payload["messages"][0]["content"].startswith("SYS")
    assert payload["messages"][1]["content"] == "USER"
    assert payload["response_format"]["type"] == "json_object"
    assert "max_tokens" in payload
    assert "temperature" in payload


def test_generate_structured_ollama_builds_call_and_parses(monkeypatch):
    fake = _FakeOllamaClient('{"name": "hi", "n": 3}')
    monkeypatch.setattr(llm.settings, "llm_provider", "ollama")
    monkeypatch.setattr(llm, "_client", lambda: fake)

    result = llm.generate_structured("SYS", "USER", _Out)

    assert isinstance(result, _Out)
    assert result.name == "hi"
    assert result.n == 3

    (call,) = fake.calls
    assert call["format"] == _Out.model_json_schema()
    assert [m["role"] for m in call["messages"]] == ["system", "user"]
    assert call["messages"][0]["content"] == "SYS"
    assert call["messages"][1]["content"] == "USER"
    assert "num_predict" in call["options"]
    assert "temperature" in call["options"]


def test_generate_structured_wraps_errors(monkeypatch):
    class _BoomHttp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, *args, **kwargs):
            raise RuntimeError("connection refused")

    monkeypatch.setattr(llm.settings, "llm_provider", "openai_compat")
    monkeypatch.setattr(llm, "_http_client", lambda: _BoomHttp())
    with pytest.raises(llm.LLMError):
        llm.generate_structured("s", "u", _Out)

    class _BoomOllama:
        def chat(self, **kwargs):
            raise RuntimeError("connection refused")

    monkeypatch.setattr(llm.settings, "llm_provider", "ollama")
    monkeypatch.setattr(llm, "_client", lambda: _BoomOllama())
    with pytest.raises(llm.LLMError):
        llm.generate_structured("s", "u", _Out)


def test_stage_routing_selects_virtual_agent_and_token_budget(monkeypatch):
    monkeypatch.setattr(llm.settings, "llm_provider", "openai_compat")
    monkeypatch.setattr(llm.settings, "llm_use_virtual_agents", True)
    monkeypatch.setattr(llm.settings, "llm_model", "qwen2.5-1.5b")

    norm_profile = llm.resolve_stage_profile("normalizer")
    assert norm_profile.model == "json-extractor"
    assert norm_profile.max_tokens == 220
    assert norm_profile.temperature == 0.0
    assert norm_profile.memory_mode == "off"

    des_profile = llm.resolve_stage_profile("designer")
    assert des_profile.model == "qwen2.5-1.5b"
    assert des_profile.max_tokens == 640
    assert des_profile.temperature == 0.2
    assert des_profile.memory_mode == "read_only"

    # When provider is ollama, virtual agent aliases fall back to settings.llm_model
    monkeypatch.setattr(llm.settings, "llm_provider", "ollama")
    ollama_profile = llm.resolve_stage_profile("normalizer")
    assert ollama_profile.model == "qwen2.5-1.5b"


def test_build_router_headers_includes_memory_mode_and_tenant_ids(monkeypatch):
    monkeypatch.setattr(llm.settings, "ai_api_key", "ak_lesson-forge_123")
    monkeypatch.setattr(llm.settings, "ai_app_id", "lesson-forge")

    headers = llm._build_router_headers(
        memory_mode="read_only",
        user_id="teacher_42",
        session_id="sess_99",
    )
    assert headers["Authorization"] == "Bearer ak_lesson-forge_123"
    assert headers["X-App-Id"] == "lesson-forge"
    assert headers["X-Memory-Mode"] == "read_only"
    assert headers["X-User-Id"] == "teacher_42"
    assert headers["X-Session-Id"] == "sess_99"


def test_json_repair_guard_recovers_from_malformed_first_attempt(monkeypatch):
    # Attempt 1 emits broken JSON; Attempt 2 (json-extractor repair) emits valid JSON.
    fake = _FakeHttpClient(
        content=['{"name": "broken", "n": }', '{"name": "fixed", "n": 7}'],
        headers={"X-Context-Tokens": "612", "X-Memories-Recalled": "2"},
    )
    monkeypatch.setattr(llm.settings, "llm_provider", "openai_compat")
    monkeypatch.setattr(llm.settings, "llm_use_virtual_agents", True)
    monkeypatch.setattr(llm, "_http_client", lambda **kwargs: fake)

    result = llm.generate_structured("SYS", "USER", _Out, agent_stage="designer")

    assert result.name == "fixed"
    assert result.n == 7
    assert len(fake.calls) == 2

    first_path, first_payload = fake.calls[0]
    second_path, second_payload = fake.calls[1]
    assert first_path == "chat/completions"
    assert first_payload["model"] == "qwen2.5-1.5b"
    assert second_path == "chat/completions"
    assert second_payload["model"] == "json-extractor"
    assert second_payload["temperature"] == 0.0

    telemetry = llm.get_last_telemetry()
    assert telemetry["stage"] == "designer"
    assert telemetry["context_tokens"] == 612
    assert telemetry["memories_recalled"] == 2
    assert telemetry["repaired"] is True


def test_proactive_session_compaction_triggers_at_threshold(monkeypatch):
    fake = _FakeHttpClient(
        content='{"name": "ok", "n": 1}',
        headers={"X-Context-Tokens": "1420", "X-Memories-Recalled": "3"},
    )
    monkeypatch.setattr(llm.settings, "llm_provider", "openai_compat")
    monkeypatch.setattr(llm.settings, "llm_compaction_threshold", 1350)
    monkeypatch.setattr(llm, "_http_client", lambda **kwargs: fake)

    result = llm.generate_structured(
        "SYS",
        "USER",
        _Out,
        memory_mode="auto",
        user_id="teacher_1",
        session_id="chat_001",
    )
    assert result.name == "ok"
    assert len(fake.calls) == 2
    assert fake.calls[1][0] == "sessions/chat_001/compact"
