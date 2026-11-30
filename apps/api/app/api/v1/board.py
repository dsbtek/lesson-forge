"""Virtual Glass Board WebSocket relay and room state manager.

Implements the local-first mobile-pad (/pad) to laptop-studio (/studio)
stroke protocol from docs/virtual-glass-board.md.md:
  - Normalized [0, 1] board coordinates independent of phone/laptop resolution.
  - Live stroke streaming (stroke_start, stroke_point, stroke_end).
  - Board commands (clear, undo, redo) and LessonForge cue sync (cue_update).
  - Peer presence tracking (pad_count, studio_count).
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

router = APIRouter(prefix="/board", tags=["board"])

_ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _clamp01(val: Any) -> float:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(1.0, num))


def _clamp_y(val: Any) -> float:
    try:
        num = float(val)
    except (TypeError, ValueError):
        return 0.0
    return max(0.0, min(100.0, num))


@dataclass
class _ClientConn:
    ws: WebSocket
    role: str


@dataclass
class BoardRoom:
    room_id: str
    strokes: list[dict[str, Any]] = field(default_factory=list)
    redo_stack: list[dict[str, Any]] = field(default_factory=list)
    active_cue: dict[str, Any] | None = None
    scroll_y: float = 0.0
    clients: list[_ClientConn] = field(default_factory=list)

    @property
    def pad_count(self) -> int:
        return sum(1 for c in self.clients if c.role == "pad")

    @property
    def studio_count(self) -> int:
        return sum(1 for c in self.clients if c.role == "studio")

    def state_payload(self) -> dict[str, Any]:
        return {
            "type": "state",
            "room_id": self.room_id,
            "strokes": self.strokes,
            "can_undo": len(self.strokes) > 0,
            "can_redo": len(self.redo_stack) > 0,
            "active_cue": self.active_cue,
            "scroll_y": self.scroll_y,
            "pad_count": self.pad_count,
            "studio_count": self.studio_count,
        }

    def presence_payload(self) -> dict[str, Any]:
        return {
            "type": "presence",
            "room_id": self.room_id,
            "pad_count": self.pad_count,
            "studio_count": self.studio_count,
        }


class BoardRoomManager:
    """In-memory registry of active glass-board rooms."""

    def __init__(self) -> None:
        self._rooms: dict[str, BoardRoom] = {}

    def create_room(self) -> BoardRoom:
        for _ in range(16):
            code = "".join(secrets.choice(_ROOM_ALPHABET) for _ in range(6))
            if code not in self._rooms:
                room = BoardRoom(room_id=code)
                self._rooms[code] = room
                return room
        code = "".join(secrets.choice(_ROOM_ALPHABET) for _ in range(8))
        room = BoardRoom(room_id=code)
        self._rooms[code] = room
        return room

    def get_or_create(self, room_id: str) -> BoardRoom:
        key = room_id.strip().upper() or "DEFAULT"
        room = self._rooms.get(key)
        if room is None:
            room = BoardRoom(room_id=key)
            self._rooms[key] = room
        return room

    async def broadcast(
        self, room: BoardRoom, payload: dict[str, Any], *, exclude: WebSocket | None = None
    ) -> None:
        dead: list[_ClientConn] = []
        for conn in list(room.clients):
            if exclude is not None and conn.ws is exclude:
                continue
            try:
                await conn.ws.send_json(payload)
            except Exception:  # noqa: BLE001
                dead.append(conn)
        for conn in dead:
            if conn in room.clients:
                room.clients.remove(conn)


room_manager = BoardRoomManager()


class BoardRoomInfo(BaseModel):
    room_id: str
    strokes_count: int
    pad_count: int
    studio_count: int


@router.post("/rooms", response_model=BoardRoomInfo)
async def create_board_room() -> BoardRoomInfo:
    room = room_manager.create_room()
    return BoardRoomInfo(
        room_id=room.room_id,
        strokes_count=len(room.strokes),
        pad_count=room.pad_count,
        studio_count=room.studio_count,
    )


@router.get("/rooms/{room_id}", response_model=BoardRoomInfo)
async def get_board_room(room_id: str) -> BoardRoomInfo:
    room = room_manager.get_or_create(room_id)
    return BoardRoomInfo(
        room_id=room.room_id,
        strokes_count=len(room.strokes),
        pad_count=room.pad_count,
        studio_count=room.studio_count,
    )


@router.websocket("/ws/{room_id}")
async def board_websocket(
    websocket: WebSocket,
    room_id: str,
    role: str = Query(default="pad"),
) -> None:
    await websocket.accept()
    norm_role = "studio" if role == "studio" else "pad"
    room = room_manager.get_or_create(room_id)
    conn = _ClientConn(ws=websocket, role=norm_role)
    room.clients.append(conn)

    try:
        await websocket.send_json(room.state_payload())
        await room_manager.broadcast(room, room.presence_payload(), exclude=websocket)

        while True:
            msg = await websocket.receive_json()
            if not isinstance(msg, dict):
                await websocket.send_json({"type": "error", "message": "Invalid message payload"})
                continue

            msg_type = msg.get("type")

            if msg_type == "stroke_start":
                stroke_id = str(msg.get("stroke_id") or "")
                if not stroke_id:
                    continue
                color = str(msg.get("color") or "#ffffff")
                try:
                    width = max(1.0, min(32.0, float(msg.get("width", 4))))
                except (TypeError, ValueError):
                    width = 4.0
                x = _clamp01(msg.get("x"))
                y = _clamp_y(msg.get("y"))
                room.strokes.append(
                    {
                        "id": stroke_id,
                        "color": color,
                        "width": width,
                        "points": [{"x": x, "y": y}],
                    }
                )
                room.redo_stack.clear()
                await room_manager.broadcast(
                    room,
                    {
                        "type": "stroke_start",
                        "stroke_id": stroke_id,
                        "color": color,
                        "width": width,
                        "x": x,
                        "y": y,
                    },
                    exclude=websocket,
                )

            elif msg_type == "stroke_point":
                stroke_id = str(msg.get("stroke_id") or "")
                x = _clamp01(msg.get("x"))
                y = _clamp_y(msg.get("y"))
                for s in reversed(room.strokes):
                    if s["id"] == stroke_id:
                        s["points"].append({"x": x, "y": y})
                        break
                await room_manager.broadcast(
                    room,
                    {
                        "type": "stroke_point",
                        "stroke_id": stroke_id,
                        "x": x,
                        "y": y,
                    },
                    exclude=websocket,
                )

            elif msg_type == "stroke_end":
                stroke_id = str(msg.get("stroke_id") or "")
                await room_manager.broadcast(
                    room,
                    {"type": "stroke_end", "stroke_id": stroke_id},
                    exclude=websocket,
                )

            elif msg_type == "clear":
                room.strokes.clear()
                room.redo_stack.clear()
                room.scroll_y = 0.0
                await room_manager.broadcast(room, {"type": "clear"})

            elif msg_type == "scroll_update":
                room.scroll_y = _clamp_y(msg.get("scroll_y"))
                await room_manager.broadcast(
                    room,
                    {"type": "scroll_update", "scroll_y": room.scroll_y},
                    exclude=websocket,
                )

            elif msg_type == "undo":
                if room.strokes:
                    removed = room.strokes.pop()
                    room.redo_stack.append(removed)
                    await room_manager.broadcast(
                        room,
                        {"type": "undo", "stroke_id": removed["id"]},
                    )

            elif msg_type == "redo":
                if room.redo_stack:
                    restored = room.redo_stack.pop()
                    room.strokes.append(restored)
                    await room_manager.broadcast(
                        room,
                        {"type": "redo", "stroke": restored},
                    )

            elif msg_type == "cue_update":
                cue = msg.get("cue")
                room.active_cue = cue if isinstance(cue, dict) else None
                await room_manager.broadcast(
                    room,
                    {"type": "cue_update", "cue": room.active_cue},
                    exclude=websocket,
                )

            else:
                await websocket.send_json(
                    {"type": "error", "message": f"Unknown message type: {msg_type}"}
                )
    except WebSocketDisconnect:
        pass
    finally:
        if conn in room.clients:
            room.clients.remove(conn)
        await room_manager.broadcast(room, room.presence_payload())
