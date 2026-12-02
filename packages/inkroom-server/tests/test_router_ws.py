"""WebSocket relay, role policy, authorizer hook, and BoardService tests."""

from __future__ import annotations

from fastapi import FastAPI, WebSocket
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from inkroom import BoardConfig, Principal, RolePolicy, create_board_router


def test_room_creation_and_v2_relay_with_undo():
    app = FastAPI()
    router, _service = create_board_router(BoardConfig())
    app.include_router(router, prefix="/api/v1")

    with TestClient(app) as client:
        res = client.post("/api/v1/board/rooms")
        assert res.status_code == 200
        room_id = res.json()["room_id"]
        assert len(room_id) == 6

        with (
            client.websocket_connect(f"/api/v1/board/ws/{room_id}?role=studio") as studio_ws,
            client.websocket_connect(f"/api/v1/board/ws/{room_id}?role=pad") as pad_ws,
        ):
            studio_state = studio_ws.receive_json()
            assert studio_state["type"] == "state"
            assert studio_state["protocol"] == 2
            assert studio_state["elements"] == []
            assert studio_state["viewport"] == {"x": 0.0, "y": 0.0, "zoom": 1.0}

            presence = studio_ws.receive_json()
            assert presence["type"] == "presence"
            assert presence["pad_count"] == 1
            assert presence["studio_count"] == 1

            pad_state = pad_ws.receive_json()
            assert pad_state["type"] == "state"
            assert pad_state["counts"]["pad"] == 1

            # Pad sends hello + begins + commits a shape
            pad_ws.send_json({"type": "hello", "protocol": 2})
            pad_ws.send_json(
                {
                    "type": "element_begin",
                    "element": {
                        "id": "rect_1",
                        "type": "shape",
                        "kind": "rect",
                        "x": 100,
                        "y": 150,
                        "w": 200,
                        "h": 100,
                    },
                }
            )
            pad_ws.send_json({"type": "element_patch", "id": "rect_1", "patch": {"w": 240}})
            pad_ws.send_json({"type": "element_commit", "id": "rect_1"})

            assert studio_ws.receive_json()["type"] == "element_begin"
            assert studio_ws.receive_json()["type"] == "element_patch"
            ev_commit = studio_ws.receive_json()
            assert ev_commit["type"] == "element_commit"
            assert ev_commit["element"]["w"] == 240

            # Viewport update from pad reaches studio
            pad_ws.send_json({"type": "viewport_update", "x": -150, "y": 40, "zoom": 1.5})
            vp_ev = studio_ws.receive_json()
            assert vp_ev == {"type": "viewport_update", "x": -150.0, "y": 40.0, "zoom": 1.5}

            # Studio triggers undo -> both receive elements_delete
            studio_ws.send_json({"type": "undo"})
            assert studio_ws.receive_json() == {"type": "elements_delete", "ids": ["rect_1"]}
            assert pad_ws.receive_json() == {"type": "elements_delete", "ids": ["rect_1"]}

            # Studio triggers redo -> both receive elements_upsert
            studio_ws.send_json({"type": "redo"})
            redo_studio = studio_ws.receive_json()
            redo_pad = pad_ws.receive_json()
            assert redo_studio["type"] == "elements_upsert"
            assert redo_studio["elements"][0]["id"] == "rect_1"
            assert redo_pad["type"] == "elements_upsert"


def test_viewer_is_read_only_and_authorizer_denies_unauthorized():
    async def auth(ws: WebSocket, room_id: str, role: str) -> Principal | None:
        _ = room_id
        if role == "viewer":
            token = ws.query_params.get("token")
            if token != "valid-student":
                return None
            return Principal(role="viewer", user_id="u1", display_name="Ada")
        return Principal(role=role)

    app = FastAPI()
    router, _service = create_board_router(BoardConfig(authorize=auth))
    app.include_router(router)

    with TestClient(app) as client:
        # Unauthorized viewer rejected with 4403
        try:
            with client.websocket_connect("/board/ws/ROOM1?role=viewer&token=bad"):
                raise AssertionError("Expected 4403 rejection")
        except WebSocketDisconnect as exc:
            assert exc.code == 4403

        # Authorized viewer connects, sees presence, but cannot edit
        with (
            client.websocket_connect("/board/ws/ROOM1?role=studio") as studio_ws,
            client.websocket_connect(
                "/board/ws/ROOM1?role=viewer&token=valid-student"
            ) as viewer_ws,
        ):
            _ = studio_ws.receive_json()
            presence = studio_ws.receive_json()
            assert presence["viewer_count"] == 1
            assert any(p["display_name"] == "Ada" for p in presence["participants"])

            _ = viewer_ws.receive_json()
            viewer_ws.send_json({"type": "clear"})
            err = viewer_ws.receive_json()
            assert err["type"] == "error"
            assert err["code"] == "forbidden"


def test_custom_role_and_protocol_mismatch():
    app = FastAPI()
    cfg = BoardConfig(
        roles={"auditor": RolePolicy(can_edit=False, can_control=False, counted_as="auditor")}
    )
    router, _service = create_board_router(cfg)
    app.include_router(router)

    with TestClient(app) as client:
        with client.websocket_connect("/board/ws/CUSTOM?role=auditor") as ws:
            state = ws.receive_json()
            assert state["counts"]["auditor"] == 1
            ws.send_json({"type": "hello", "protocol": 1})
            err = ws.receive_json()
            assert err["code"] == "protocol_mismatch"
