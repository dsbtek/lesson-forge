"""Room-wide undo/redo operation history."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class HistoryOp:
    """Represents a reversible change to one or more elements."""

    before: dict[str, dict[str, Any] | None]
    after: dict[str, dict[str, Any] | None]


class HistoryStack:
    """Bounded undo/redo stack for a board room."""

    def __init__(self, max_entries: int = 500) -> None:
        self._max_entries = max(1, max_entries)
        self._undo: list[HistoryOp] = []
        self._redo: list[HistoryOp] = []

    @property
    def can_undo(self) -> bool:
        return len(self._undo) > 0

    @property
    def can_redo(self) -> bool:
        return len(self._redo) > 0

    def push(self, op: HistoryOp) -> None:
        if not op.before and not op.after:
            return
        self._undo.append(op)
        if len(self._undo) > self._max_entries:
            self._undo.pop(0)
        self._redo.clear()

    def pop_undo(self) -> HistoryOp | None:
        if not self._undo:
            return None
        op = self._undo.pop()
        self._redo.append(op)
        return op

    def pop_redo(self) -> HistoryOp | None:
        if not self._redo:
            return None
        op = self._redo.pop()
        self._undo.append(op)
        return op

    def clear(self) -> None:
        self._undo.clear()
        self._redo.clear()
