"""Tests for the Virtual Glass Board WebSocket relay and room endpoints."""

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
        assert data["strokes_count"] == 0

        res2 = client.get(f"/api/v1/board/rooms/{room_id}")
        assert res2.status_code == 200
        assert res2.json()["room_id"] == room_id


def test_board_websocket_strokes_undo_redo_clear_and_state_sync():
    with TestClient(_test_app) as client:
        room_id = client.post("/api/v1/board/rooms").json()["room_id"]

        with (
            client.websocket_connect(f"/api/v1/board/ws/{room_id}?role=studio") as studio_ws,
            client.websocket_connect(f"/api/v1/board/ws/{room_id}?role=pad") as pad_ws,
        ):
            # Initial state for studio, then presence update when pad joins
            studio_state = studio_ws.receive_json()
            assert studio_state["type"] == "state"
            assert studio_state["strokes"] == []

            presence = studio_ws.receive_json()
            assert presence["type"] == "presence"
            assert presence["pad_count"] == 1
            assert presence["studio_count"] == 1

            pad_state = pad_ws.receive_json()
            assert pad_state["type"] == "state"
            assert pad_state["pad_count"] == 1
            assert pad_state["studio_count"] == 1

            # Pad draws a stroke -> Studio receives stroke_start, stroke_point, stroke_end
            pad_ws.send_json(
                {
                    "type": "stroke_start",
                    "stroke_id": "s1",
                    "color": "#38bdf8",
                    "width": 5,
                    "x": 0.25,
                    "y": 0.5,
                }
            )
            pad_ws.send_json({"type": "stroke_point", "stroke_id": "s1", "x": 0.3, "y": 0.55})
            pad_ws.send_json({"type": "stroke_end", "stroke_id": "s1"})

            ev1 = studio_ws.receive_json()
            ev2 = studio_ws.receive_json()
            ev3 = studio_ws.receive_json()
            assert ev1["type"] == "stroke_start"
            assert ev1["stroke_id"] == "s1"
            assert ev2["type"] == "stroke_point"
            assert ev3["type"] == "stroke_end"

            # Studio triggers undo -> both studio and pad receive undo
            studio_ws.send_json({"type": "undo"})
            assert studio_ws.receive_json()["type"] == "undo"
            assert pad_ws.receive_json()["type"] == "undo"

            # Studio triggers redo -> both receive redo with restored stroke
            studio_ws.send_json({"type": "redo"})
            redo_studio = studio_ws.receive_json()
            redo_pad = pad_ws.receive_json()
            assert redo_studio["type"] == "redo"
            assert redo_studio["stroke"]["id"] == "s1"
            assert len(redo_studio["stroke"]["points"]) == 2
            assert redo_pad["type"] == "redo"

            # Clear board
            pad_ws.send_json({"type": "clear"})
            assert studio_ws.receive_json()["type"] == "clear"
            assert pad_ws.receive_json()["type"] == "clear"
