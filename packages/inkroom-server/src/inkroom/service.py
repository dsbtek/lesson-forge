"""Programmatic BoardService for host applications."""

from __future__ import annotations

from typing import Any

from fastapi import WebSocket

from inkroom.config import BoardConfig
from inkroom.protocol import BoardElement, parse_inbound_message
from inkroom.rooms import BoardRoom, ClientConn


class BoardService:
    """Host-facing API to manage rooms, broadcast events, and export/import scenes."""

    def __init__(self, config: BoardConfig) -> None:
        self.config = config

    async def create_room(self) -> BoardRoom:
        return self.config.store.create(
            code_length=self.config.room_code_length,
            max_elements=self.config.limits.max_elements,
            max_history=self.config.limits.max_history,
        )

    def get_room(self, room_id: str) -> BoardRoom | None:
        return self.config.store.get(room_id)

    def get_or_create_room(self, room_id: str) -> BoardRoom:
        return self.config.store.get_or_create(
            room_id,
            max_elements=self.config.limits.max_elements,
            max_history=self.config.limits.max_history,
        )

    async def broadcast(
        self,
        room: BoardRoom,
        payload: dict[str, Any],
        *,
        exclude: WebSocket | None = None,
    ) -> None:
        dead: list[ClientConn] = []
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

    async def broadcast_to_room(self, room_id: str, payload: dict[str, Any]) -> None:
        room = self.get_room(room_id)
        if room is not None:
            await self.broadcast(room, payload)

    async def end_room(self, room_id: str, reason: str = "ended") -> None:
        room = self.config.store.delete(room_id)
        if room is None:
            return
        for conn in list(room.clients):
            try:
                await conn.ws.send_json({"type": "session_ended", "reason": reason})
                await conn.ws.close(code=1000)
            except Exception:  # noqa: BLE001
                pass
        room.clients.clear()

    def export_scene(self, room_id: str) -> list[dict[str, Any]]:
        room = self.get_room(room_id)
        return room.scene.ordered_elements() if room is not None else []

    def import_scene(self, room_id: str, elements: list[dict[str, Any]]) -> list[dict[str, Any]]:
        room = self.get_or_create_room(room_id)
        parsed: list[BoardElement] = []
        for raw in elements:
            msg = parse_inbound_message({"type": "element_begin", "element": raw})
            parsed.append(msg.element)  # type: ignore[union-attr]
        room.scene.elements.clear()
        room.scene.in_progress.clear()
        room.scene.history.clear()
        if not parsed:
            return []
        return room.scene.upsert(parsed)
