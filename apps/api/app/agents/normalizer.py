"""Input Normalizer (README section 8.1).

Converts free-form teacher input into a canonical request. Uses an LLM when
enabled (see ``app/services/llm.py``); otherwise a deterministic fallback.
"""

from __future__ import annotations

import json
from typing import Any

from app.agents import prompts
from app.agents.io_schemas import NormalizedRequest
from app.services import llm


def _user(request: dict[str, Any]) -> str:
    return "Normalize this teacher request:\n" + json.dumps(
        request, separators=(",", ":"), default=str
    )


def _is_already_structured(request: dict[str, Any]) -> bool:
    """True when the request already contains canonical form fields from LessonRequest."""
    return bool(
        str(request.get("grade", "")).strip()
        and str(request.get("subject", "")).strip()
        and str(request.get("topic", "")).strip()
        and int(request.get("duration_minutes", 0) or 0) > 0
    )


def normalize(request: dict[str, Any]) -> dict[str, Any]:
    # Fast-path structured form inputs to save a 30s CPU LLM roundtrip.
    if _is_already_structured(request):
        return _fallback(request)
    if llm.enabled():
        return llm.generate_structured(
            prompts.NORMALIZER_SYSTEM,
            _user(request),
            NormalizedRequest,
            agent_stage="normalizer",
        ).model_dump()
    return _fallback(request)


def _fallback(request: dict[str, Any]) -> dict[str, Any]:
    return {
        "grade": str(request.get("grade", "")),
        "subject": request.get("subject", ""),
        "topic": request.get("topic", ""),
        "duration_minutes": int(request.get("duration_minutes", 60)),
        "standards": list(request.get("standards", [])),
        "instructional_strategy": request.get("instructional_strategy"),
        "learner_profiles": list(request.get("learner_profiles", [])),
        "assessment_type": request.get("assessment_type"),
    }
