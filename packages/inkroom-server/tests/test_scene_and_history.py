"""Unit tests for Scene, HistoryStack, and limit enforcement."""

from __future__ import annotations

import pytest

from inkroom.protocol import FreehandElement, ShapeElement
from inkroom.scene import Scene, SceneLimitError


def _shape(el_id: str, x: float = 0.0) -> ShapeElement:
    return ShapeElement(id=el_id, type="shape", kind="rect", x=x, y=10.0, w=100.0, h=60.0)


def test_begin_patch_commit_and_undo_redo():
    scene = Scene()
    scene.begin(_shape("s1", x=10))
    assert "s1" not in scene.elements
    assert "s1" in scene.in_progress

    scene.patch("s1", patch_data={"x": 50.0, "label": "API"})
    committed = scene.commit("s1")
    assert committed is not None
    assert committed["x"] == 50.0
    assert committed["label"] == "API"
    assert "s1" in scene.elements
    assert scene.history.can_undo

    # Move s1 via upsert
    scene.upsert([_shape("s1", x=200)])
    assert scene.elements["s1"]["x"] == 200.0

    # Delete s1
    deleted = scene.delete(["s1"])
    assert deleted == ["s1"]
    assert "s1" not in scene.elements

    # Undo delete -> s1 restored at x=200
    res1 = scene.undo()
    assert res1 is not None
    assert scene.elements["s1"]["x"] == 200.0

    # Undo move -> s1 back at x=50
    res2 = scene.undo()
    assert res2 is not None
    assert scene.elements["s1"]["x"] == 50.0

    # Redo move -> s1 at x=200
    res3 = scene.redo()
    assert res3 is not None
    assert scene.elements["s1"]["x"] == 200.0


def test_freehand_append_patch():
    scene = Scene()
    el = FreehandElement(id="f1", type="freehand", x=0, y=0, points=[[1.0, 2.0]])
    scene.begin(el)
    scene.patch("f1", append=[[3.0, 4.0, 0.7], [5.0, 6.0, 0.8]])
    committed = scene.commit("f1")
    assert committed is not None
    assert len(committed["points"]) == 3


def test_scene_limit_enforcement():
    scene = Scene(max_elements=2)
    scene.upsert([_shape("a"), _shape("b")])
    with pytest.raises(SceneLimitError):
        scene.upsert([_shape("c")])
    with pytest.raises(SceneLimitError):
        scene.begin(_shape("d"))
