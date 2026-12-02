"""FastAPI router factory for Inkroom WebSocket relay and room REST endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ValidationError

from inkroom.config import BoardConfig
from inkroom.protocol import (
    ClearMsg,
    CueUpdateMsg,
    ElementBeginMsg,
    ElementCommitMsg,
    ElementPatchMsg,
    ElementsDeleteMsg,
    ElementsUpsertMsg,
    HelloMsg,
    LaserMsg,
    RedoMsg,
    UndoMsg,
    Viewport,
    ViewportUpdateMsg,
    parse_inbound_message,
)
from inkroom.rooms import ClientConn
from inkroom.scene import SceneLimitError
from inkroom.service import BoardService


class BoardRoomInfo(BaseModel):
    room_id: str
    elements_count: int
    pad_count: int
    studio_count: int
    viewer_count: int
    counts: dict[str, int]


def create_board_router(
    config: BoardConfig | None = None,
    *,
    prefix: str = "/board",
) -> tuple[APIRouter, BoardService]:
    """Create a FastAPI APIRouter and paired BoardService for Inkroom."""
    cfg = config or BoardConfig()
    service = BoardService(cfg)
    router = APIRouter(prefix=prefix, tags=["board"])

    @router.post("/rooms", response_model=BoardRoomInfo)
    async def create_board_room() -> BoardRoomInfo:
        room = await service.create_room()
        return BoardRoomInfo(
            room_id=room.room_id,
            elements_count=len(room.scene.elements),
            pad_count=room.pad_count,
            studio_count=room.studio_count,
            viewer_count=room.viewer_count,
            counts=room.counts(),
        )

    @router.get("/rooms/{room_id}", response_model=BoardRoomInfo)
    async def get_board_room(room_id: str) -> BoardRoomInfo:
        room = service.get_or_create_room(room_id)
        return BoardRoomInfo(
            room_id=room.room_id,
            elements_count=len(room.scene.elements),
            pad_count=room.pad_count,
            studio_count=room.studio_count,
            viewer_count=room.viewer_count,
            counts=room.counts(),
        )

    @router.websocket("/ws/{room_id}")
    async def board_websocket(
        websocket: WebSocket,
        room_id: str,
        role: str = Query(default=cfg.default_role),
    ) -> None:
        norm_role = role if role in cfg.roles else cfg.default_role
        policy = cfg.roles[norm_role]
        norm_room = room_id.strip().upper() or "DEFAULT"

        principal = await cfg.authorize(websocket, norm_room, norm_role)
        if principal is None:
            await websocket.close(code=4403)
            return

        await websocket.accept()
        room = service.get_or_create_room(norm_room)
        conn = ClientConn(ws=websocket, role=norm_role, policy=policy, principal=principal)
        room.clients.append(conn)

        try:
            await websocket.send_json(room.state_payload())
            await service.broadcast(room, room.presence_payload(), exclude=websocket)

            while True:
                raw_text = await websocket.receive_text()
                if len(raw_text.encode("utf-8")) > cfg.limits.max_message_bytes:
                    await websocket.send_json(
                        {
                            "type": "error",
                            "code": "payload_too_large",
                            "message": "Message exceeds size limit",
                        }
                    )
                    continue

                try:
                    raw_obj: Any = json.loads(raw_text)
                    msg = parse_inbound_message(raw_obj)
                except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                    if isinstance(raw_obj if "raw_obj" in locals() else None, dict) and raw_obj.get(
                        "type"
                    ) == "hello":
                        await websocket.send_json(
                            {
                                "type": "error",
                                "code": "protocol_mismatch",
                                "message": str(exc),
                            }
                        )
                        await websocket.close(code=4400)
                        return
                    await websocket.send_json(
                        {"type": "error", "code": "invalid_message", "message": str(exc)}
                    )
                    continue

                if isinstance(msg, HelloMsg):
                    continue

                if isinstance(msg, ElementBeginMsg):
                    if not policy.can_edit:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role is read-only"}
                        )
                        continue
                    try:
                        dumped = room.scene.begin(msg.element)
                    except SceneLimitError as exc:
                        await websocket.send_json(
                            {"type": "error", "code": "limit_exceeded", "message": str(exc)}
                        )
                        continue
                    await service.broadcast(
                        room, {"type": "element_begin", "element": dumped}, exclude=websocket
                    )

                elif isinstance(msg, ElementPatchMsg):
                    if not policy.can_edit:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role is read-only"}
                        )
                        continue
                    try:
                        patched = room.scene.patch(msg.id, msg.patch, msg.append)
                    except (ValidationError, ValueError) as exc:
                        await websocket.send_json(
                            {"type": "error", "code": "invalid_patch", "message": str(exc)}
                        )
                        continue
                    if patched is not None:
                        relay: dict[str, Any] = {"type": "element_patch", "id": msg.id}
                        if msg.patch is not None:
                            relay["patch"] = msg.patch
                        if msg.append is not None:
                            relay["append"] = msg.append
                        await service.broadcast(room, relay, exclude=websocket)

                elif isinstance(msg, ElementCommitMsg):
                    if not policy.can_edit:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role is read-only"}
                        )
                        continue
                    committed = room.scene.commit(msg.id)
                    if committed is not None:
                        await service.broadcast(
                            room,
                            {"type": "element_commit", "id": msg.id, "element": committed},
                            exclude=websocket,
                        )

                elif isinstance(msg, ElementsUpsertMsg):
                    if not policy.can_edit:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role is read-only"}
                        )
                        continue
                    try:
                        dumped_list = room.scene.upsert(msg.elements)
                    except SceneLimitError as exc:
                        await websocket.send_json(
                            {"type": "error", "code": "limit_exceeded", "message": str(exc)}
                        )
                        continue
                    await service.broadcast(
                        room,
                        {"type": "elements_upsert", "elements": dumped_list},
                        exclude=websocket,
                    )

                elif isinstance(msg, ElementsDeleteMsg):
                    if not policy.can_edit:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role is read-only"}
                        )
                        continue
                    deleted = room.scene.delete(msg.ids)
                    if deleted:
                        await service.broadcast(
                            room,
                            {"type": "elements_delete", "ids": deleted},
                            exclude=websocket,
                        )

                elif isinstance(msg, UndoMsg):
                    if not policy.can_control:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role cannot undo"}
                        )
                        continue
                    res = room.scene.undo()
                    if res is not None:
                        upserts, deletes = res
                        if upserts:
                            await service.broadcast(
                                room, {"type": "elements_upsert", "elements": upserts}
                            )
                        if deletes:
                            await service.broadcast(
                                room, {"type": "elements_delete", "ids": deletes}
                            )

                elif isinstance(msg, RedoMsg):
                    if not policy.can_control:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role cannot redo"}
                        )
                        continue
                    res = room.scene.redo()
                    if res is not None:
                        upserts, deletes = res
                        if upserts:
                            await service.broadcast(
                                room, {"type": "elements_upsert", "elements": upserts}
                            )
                        if deletes:
                            await service.broadcast(
                                room, {"type": "elements_delete", "ids": deletes}
                            )

                elif isinstance(msg, ClearMsg):
                    if not policy.can_control:
                        await websocket.send_json(
                            {"type": "error", "code": "forbidden", "message": "Role cannot clear"}
                        )
                        continue
                    room.scene.clear()
                    room.viewport = Viewport()
                    await service.broadcast(room, {"type": "clear"})

                elif isinstance(msg, ViewportUpdateMsg):
                    if not policy.can_drive_viewport:
                        await websocket.send_json(
                            {
                                "type": "error",
                                "code": "forbidden",
                                "message": "Role cannot drive viewport",
                            }
                        )
                        continue
                    room.viewport = Viewport(x=msg.x, y=msg.y, zoom=msg.zoom)
                    await service.broadcast(
                        room,
                        {
                            "type": "viewport_update",
                            "x": room.viewport.x,
                            "y": room.viewport.y,
                            "zoom": room.viewport.zoom,
                        },
                        exclude=websocket,
                    )

                elif isinstance(msg, LaserMsg):
                    if not policy.can_edit:
                        continue
                    await service.broadcast(
                        room,
                        msg.model_dump(exclude_none=True),
                        exclude=websocket,
                    )

                elif isinstance(msg, CueUpdateMsg):
                    if not policy.can_control:
                        await websocket.send_json(
                            {
                                "type": "error",
                                "code": "forbidden",
                                "message": "Role cannot update cue",
                            }
                        )
                        continue
                    room.active_cue = msg.cue
                    await service.broadcast(
                        room,
                        {"type": "cue_update", "cue": room.active_cue},
                        exclude=websocket,
                    )
        except WebSocketDisconnect:
            pass
        finally:
            if conn in room.clients:
                room.clients.remove(conn)
            await service.broadcast(room, room.presence_payload())

    return router, service
