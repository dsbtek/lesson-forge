"""Authoritative vector scene store with live-preview and undo/redo support."""

from __future__ import annotations

import copy
from typing import Any

from inkroom.history import HistoryOp, HistoryStack
from inkroom.protocol import BoardElement, parse_inbound_message


class SceneLimitError(ValueError):
    """Raised when a scene exceeds configured capacity limits."""


class Scene:
    """Authoritative element map + in-progress previews + undo history."""

    def __init__(self, max_elements: int = 5000, max_history: int = 500) -> None:
        self._max_elements = max_elements
        self.elements: dict[str, dict[str, Any]] = {}
        self.in_progress: dict[str, dict[str, Any]] = {}
        self.history = HistoryStack(max_entries=max_history)

    def ordered_elements(self) -> list[dict[str, Any]]:
        return sorted(
            self.elements.values(),
            key=lambda el: (float(el.get("z", 0.0)), str(el.get("id", ""))),
        )

    def begin(self, element: BoardElement) -> dict[str, Any]:
        data = element.model_dump()
        el_id = data["id"]
        if (
            el_id not in self.elements
            and len(self.elements) + len(self.in_progress) >= self._max_elements
        ):
            raise SceneLimitError(f"Room element limit ({self._max_elements}) reached")
        self.in_progress[el_id] = data
        return data

    def patch(
        self,
        el_id: str,
        patch_data: dict[str, Any] | None = None,
        append: list[list[float]] | None = None,
    ) -> dict[str, Any] | None:
        target = self.in_progress.get(el_id) or self.elements.get(el_id)
        if target is None:
            return None
        updated = copy.deepcopy(target)
        if patch_data:
            for k, v in patch_data.items():
                if k in ("id", "type"):
                    continue
                updated[k] = v
        if append and updated.get("type") == "freehand":
            pts = list(updated.get("points") or [])
            pts.extend(append)
            updated["points"] = pts

        # Validate the patched element against the Pydantic model
        validated = parse_inbound_message({"type": "element_begin", "element": updated})
        dumped = validated.element.model_dump()  # type: ignore[union-attr]
        if el_id in self.in_progress:
            self.in_progress[el_id] = dumped
        else:
            self.elements[el_id] = dumped
        return dumped

    def commit(self, el_id: str) -> dict[str, Any] | None:
        draft = self.in_progress.pop(el_id, None)
        if draft is None:
            return self.elements.get(el_id)
        before_el = copy.deepcopy(self.elements.get(el_id))
        self.elements[el_id] = draft
        self.history.push(HistoryOp(before={el_id: before_el}, after={el_id: copy.deepcopy(draft)}))
        return draft

    def upsert(self, items: list[BoardElement]) -> list[dict[str, Any]]:
        before: dict[str, dict[str, Any] | None] = {}
        after: dict[str, dict[str, Any] | None] = {}
        dumped_list: list[dict[str, Any]] = []
        new_count = sum(1 for item in items if item.id not in self.elements)
        if len(self.elements) + new_count > self._max_elements:
            raise SceneLimitError(f"Room element limit ({self._max_elements}) reached")

        for item in items:
            el_id = item.id
            before[el_id] = copy.deepcopy(self.elements.get(el_id))
            dumped = item.model_dump()
            self.elements[el_id] = dumped
            self.in_progress.pop(el_id, None)
            after[el_id] = copy.deepcopy(dumped)
            dumped_list.append(dumped)

        self.history.push(HistoryOp(before=before, after=after))
        return dumped_list

    def delete(self, ids: list[str]) -> list[str]:
        before: dict[str, dict[str, Any] | None] = {}
        after: dict[str, dict[str, Any] | None] = {}
        deleted: list[str] = []
        for el_id in ids:
            self.in_progress.pop(el_id, None)
            existing = self.elements.pop(el_id, None)
            if existing is not None:
                before[el_id] = existing
                after[el_id] = None
                deleted.append(el_id)
        if deleted:
            self.history.push(HistoryOp(before=before, after=after))
        return deleted

    def clear(self) -> None:
        if self.elements:
            before: dict[str, dict[str, Any] | None] = {
                k: copy.deepcopy(v) for k, v in self.elements.items()
            }
            after: dict[str, dict[str, Any] | None] = {k: None for k in before}
            self.history.push(HistoryOp(before=before, after=after))
        self.elements.clear()
        self.in_progress.clear()

    def _apply_snapshot(
        self, snapshot: dict[str, dict[str, Any] | None]
    ) -> tuple[list[dict[str, Any]], list[str]]:
        upserts: list[dict[str, Any]] = []
        deletes: list[str] = []
        for el_id, state in snapshot.items():
            if state is None:
                if el_id in self.elements:
                    self.elements.pop(el_id, None)
                deletes.append(el_id)
            else:
                copied = copy.deepcopy(state)
                self.elements[el_id] = copied
                upserts.append(copied)
        return upserts, deletes

    def undo(self) -> tuple[list[dict[str, Any]], list[str]] | None:
        op = self.history.pop_undo()
        if op is None:
            return None
        return self._apply_snapshot(op.before)

    def redo(self) -> tuple[list[dict[str, Any]], list[str]] | None:
        op = self.history.pop_redo()
        if op is None:
            return None
        return self._apply_snapshot(op.after)
