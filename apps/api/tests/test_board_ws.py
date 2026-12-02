"""Host-integration smoke tests for the Inkroom-powered Virtual Glass Board."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1 import board

_test_app = FastAPI()
_test_app.include_router(board.router, prefix="/api/v1")


def test_board_room_creation_and_lookup():
    with TestClient(_test_app) as client:
        res = client.post("/api/v1/board/rooms")
        assert res.status_code == 200
        data = res.json()
        room_id = data["room_id"]
        assert len(room_id) == 6
        assert data["elements_count"] == 0

        res2 = client.get(f"/api/v1/board/rooms/{room_id}")
        assert res2.status_code == 200
        assert res2.json()["room_id"] == room_id


def test_board_websocket_v2_relay_and_undo():
    with TestClient(_test_app) as client:
        room_id = client.post("/api/v1/board/rooms").json()["room_id"]

        with (
            client.websocket_connect(f"/api/v1/board/ws/{room_id}?role=studio") as studio_ws,
            client.websocket_connect(f"/api/v1/board/ws/{room_id}?role=pad") as pad_ws,
        ):
            studio_state = studio_ws.receive_json()
            assert studio_state["type"] == "state"
            assert studio_state["protocol"] == 2
            assert studio_state["elements"] == []

            presence = studio_ws.receive_json()
            assert presence["type"] == "presence"
            assert presence["pad_count"] == 1
            assert presence["studio_count"] == 1

            pad_state = pad_ws.receive_json()
            assert pad_state["type"] == "state"

            pad_ws.send_json({"type": "hello", "protocol": 2})
            pad_ws.send_json(
                {
                    "type": "elements_upsert",
                    "elements": [
                        {
                            "id": "s1",
                            "type": "shape",
                            "kind": "rect",
                            "x": 100,
                            "y": 120,
                            "w": 160,
                            "h": 80,
                        }
                    ],
                }
            )
            ev = studio_ws.receive_json()
            assert ev["type"] == "elements_upsert"
            assert ev["elements"][0]["id"] == "s1"

            studio_ws.send_json({"type": "undo"})
            assert studio_ws.receive_json() == {"type": "elements_delete", "ids": ["s1"]}
            assert pad_ws.receive_json() == {"type": "elements_delete", "ids": ["s1"]}
