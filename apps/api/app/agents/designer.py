"""Instructional Designer (README section 8.3).

Builds the core lesson structure as structured data. Uses an LLM when enabled;
otherwise a deterministic 5E fallback whose section durations sum exactly to the
requested duration. Accepts repair notes so the reflection loop (README §11) can
steer a re-design.
"""

from __future__ import annotations

import json
from typing import Any

from app.agents import prompts
from app.agents.io_schemas import DesignOutput
from app.services import llm

_5E = [
    ("engage", "Engage / Hook"),
    ("explore", "Explore / Investigation"),
    ("explain", "Explain / Direct Instruction"),
    ("elaborate", "Elaborate / Guided Practice"),
    ("evaluate", "Evaluate / Closure"),
]


def _split_duration(total: int, n: int) -> list[int]:
    """Split ``total`` minutes across ``n`` sections summing exactly to total."""
    base = total // n
    durations = [base] * n
    for i in range(total - base * n):
        durations[i] += 1
    return durations


def _user(request: dict[str, Any], research: dict[str, Any], repair_notes: list[str] | None) -> str:
    total = int(request.get("duration_minutes", 60))
    # Compact research payload to preserve token budget in the 2048-token window.
    compact_research = {
        "standards": [
            {
                "code": s.get("code"),
                "description": (str(s.get("description") or ""))[:240],
            }
            for s in (research.get("standards") or [])[:5]
        ],
        "learning_requirements": (research.get("learning_requirements") or [])[:6],
    }
    parts = [
        "Design a lesson for this request:\n"
        + json.dumps(request, separators=(",", ":"), default=str),
        "Curriculum research:\n"
        + json.dumps(compact_research, separators=(",", ":"), default=str),
        f"Section durations MUST sum to exactly {total} minutes.",
    ]
    if repair_notes:
        parts.append("Fix these issues from the previous attempt:\n- " + "\n- ".join(repair_notes))
    return "\n\n".join(parts)


def _reconcile_durations(draft: dict[str, Any], total: int) -> dict[str, Any]:
    """Ensure section durations sum to ``total`` and all sections/objectives
    have stable IDs so minor 1.5B arithmetic or ID omissions do not force a full
    multi-agent repair loop on CPU.
    """
    for idx, obj in enumerate(draft.get("objectives") or [], start=1):
        if not obj.get("id"):
            obj["id"] = f"obj-{idx}"
    sections = draft.get("sections") or []
    for idx, sec in enumerate(sections, start=1):
        if not sec.get("id"):
            sec["id"] = f"sec-{idx}"
    if not sections or total <= 0:
        return draft
    current = sum(max(0, int(s.get("duration_minutes", 0))) for s in sections)
    if current == total:
        return draft
    if current <= 0:
        for s, dur in zip(sections, _split_duration(total, len(sections)), strict=True):
            s["duration_minutes"] = dur
        return draft
    # Scale proportionally and place any rounding remainder on the longest section.
    scaled = [
        max(1, int(round(int(s.get("duration_minutes", 1)) * total / current)))
        for s in sections
    ]
    diff = total - sum(scaled)
    longest_idx = max(range(len(scaled)), key=lambda i: scaled[i])
    if scaled[longest_idx] + diff >= 1:
        scaled[longest_idx] += diff
    else:
        scaled = _split_duration(total, len(sections))
    for s, dur in zip(sections, scaled, strict=True):
        s["duration_minutes"] = dur
    return draft


def design(
    request: dict[str, Any],
    research: dict[str, Any],
    repair_notes: list[str] | None = None,
    *,
    user_id: str | None = None,
) -> dict[str, Any]:
    if llm.enabled():
        total = int(request.get("duration_minutes", 60))
        out = llm.generate_structured(
            prompts.DESIGNER_SYSTEM,
            _user(request, research, repair_notes),
            DesignOutput,
            agent_stage="designer",
            user_id=user_id,
        ).model_dump()
        return _reconcile_durations(out, total)
    return _fallback(request, research)


def _fallback(request: dict[str, Any], research: dict[str, Any]) -> dict[str, Any]:
    topic = request.get("topic") or request.get("subject") or "the topic"
    total = int(request.get("duration_minutes", 60))
    durations = _split_duration(total, len(_5E))

    sections = [
        {
            "id": sid,
            "title": title,
            "duration_minutes": dur,
            "teacher_actions": [f"Facilitate the {title.lower()} phase for {topic}."],
            "student_actions": [f"Participate in {title.lower()} activities about {topic}."],
            "materials": [],
        }
        for (sid, title), dur in zip(_5E, durations, strict=True)
    ]

    objectives = [
        {
            "id": "obj-1",
            "text": f"Students will investigate and explain key ideas about {topic}.",
            "assessment_ids": [],
        }
    ]

    return {
        "objectives": objectives,
        "sections": sections,
        "materials": ["Chart paper", "Student notebooks"],
        "vocabulary": [],
    }
