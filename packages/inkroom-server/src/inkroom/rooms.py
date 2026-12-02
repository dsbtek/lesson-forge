"""Room state, client connections, and pluggable RoomStore protocol."""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from typing import Any, Protocol

from fastapi import WebSocket

from inkroom.config import Principal, RolePolicy
from inkroom.protocol import PROTOCOL_VERSION, Viewport
from inkroom.scene import Scene

_ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


@dataclass
class ClientConn:
    """Active WebSocket connection inside a BoardRoom."""

    ws: WebSocket
    role: str
    policy: RolePolicy
    principal: Principal


@dataclass
class BoardRoom:
    """State of a single collaborative board room."""

    room_id: str
    scene: Scene = field(default_factory=Scene)
    viewport: Viewport = field(default_factory=Viewport)
    active_cue: dict[str, Any] | None = None
    clients: list[ClientConn] = field(default_factory=list)

    def counts(self) -> dict[str, int]:
        out: dict[str, int] = {}
        for c in self.clients:
            bucket = c.policy.counted_as or c.role
            out[bucket] = out.get(bucket, 0) + 1
        return out

    def participants(self) -> list[dict[str, Any]]:
        seen_ids: set[tuple[str, str]] = set()
        result: list[dict[str, Any]] = []
        for c in self.clients:
            uid = c.principal.user_id
            if uid is not None:
                key = (c.role, uid)
                if key in seen_ids:
                    continue
                seen_ids.add(key)
            result.append(
                {
                    "role": c.role,
                    "user_id": uid,
                    "display_name": c.principal.display_name,
                }
            )
        return result

    @property
    def pad_count(self) -> int:
        return self.counts().get("pad", 0)

    @property
    def studio_count(self) -> int:
        return self.counts().get("studio", 0)

    @property
    def viewer_count(self) -> int:
        return self.counts().get("viewer", 0)

    def state_payload(self) -> dict[str, Any]:
        counts = self.counts()
        return {
            "type": "state",
            "protocol": PROTOCOL_VERSION,
            "room_id": self.room_id,
            "elements": self.scene.ordered_elements(),
            "viewport": self.viewport.model_dump(),
            "can_undo": self.scene.history.can_undo,
            "can_redo": self.scene.history.can_redo,
            "active_cue": self.active_cue,
            "participants": self.participants(),
            "counts": counts,
            "pad_count": counts.get("pad", 0),
            "studio_count": counts.get("studio", 0),
            "viewer_count": counts.get("viewer", 0),
        }

    def presence_payload(self) -> dict[str, Any]:
        counts = self.counts()
        return {
            "type": "presence",
            "room_id": self.room_id,
            "participants": self.participants(),
            "counts": counts,
            "pad_count": counts.get("pad", 0),
            "studio_count": counts.get("studio", 0),
            "viewer_count": counts.get("viewer", 0),
        }


class RoomStore(Protocol):
    """Persistence / registry interface for board rooms."""

    def create(
        self, code_length: int = 6, max_elements: int = 5000, max_history: int = 500
    ) -> BoardRoom: ...

    def get(self, room_id: str) -> BoardRoom | None: ...

    def get_or_create(
        self, room_id: str, max_elements: int = 5000, max_history: int = 500
    ) -> BoardRoom: ...

    def delete(self, room_id: str) -> BoardRoom | None: ...


class InMemoryRoomStore:
    """Default single-process in-memory room registry."""

    def __init__(self) -> None:
        self._rooms: dict[str, BoardRoom] = {}

    def create(
        self, code_length: int = 6, max_elements: int = 5000, max_history: int = 500
    ) -> BoardRoom:
        for _ in range(16):
            code = "".join(secrets.choice(_ROOM_ALPHABET) for _ in range(code_length))
            if code not in self._rooms:
                room = BoardRoom(
                    room_id=code,
                    scene=Scene(max_elements=max_elements, max_history=max_history),
                )
                self._rooms[code] = room
                return room
        code = "".join(secrets.choice(_ROOM_ALPHABET) for _ in range(code_length + 2))
        room = BoardRoom(
            room_id=code,
            scene=Scene(max_elements=max_elements, max_history=max_history),
        )
        self._rooms[code] = room
        return room

    def get(self, room_id: str) -> BoardRoom | None:
        return self._rooms.get(room_id.strip().upper())

    def get_or_create(
        self, room_id: str, max_elements: int = 5000, max_history: int = 500
    ) -> BoardRoom:
        key = room_id.strip().upper() or "DEFAULT"
        room = self._rooms.get(key)
        if room is None:
            room = BoardRoom(
                room_id=key,
                scene=Scene(max_elements=max_elements, max_history=max_history),
            )
            self._rooms[key] = room
        return room

    def delete(self, room_id: str) -> BoardRoom | None:
        return self._rooms.pop(room_id.strip().upper(), None)
