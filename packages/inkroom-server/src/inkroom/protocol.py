"""Inkroom Wire Protocol v2 schemas, validators, and payload builders."""

from __future__ import annotations

import math
import re
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, field_validator

PROTOCOL_VERSION = 2

MAX_COORD = 1_000_000.0
MIN_ZOOM = 0.1
MAX_ZOOM = 8.0

_COLOR_RE = re.compile(
    r"^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}"
    r"(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|transparent)$"
)


def validate_color(value: str) -> str:
    v = value.strip()
    if not _COLOR_RE.match(v):
        raise ValueError(f"Invalid CSS color: {value!r}")
    return v


def clamp_coord(val: float) -> float:
    if not math.isfinite(val):
        raise ValueError("Coordinate must be finite")
    if abs(val) > MAX_COORD:
        raise ValueError(f"Coordinate {val} exceeds limit ±{MAX_COORD}")
    return float(val)


def clamp_zoom(val: float) -> float:
    if not math.isfinite(val):
        raise ValueError("Zoom must be finite")
    return max(MIN_ZOOM, min(MAX_ZOOM, float(val)))


class StrokeStyle(BaseModel):
    color: str = "#1e293b"
    width: float = Field(default=2.0, ge=0.5, le=64.0)
    dash: Literal["solid", "dashed", "dotted"] = "solid"
    opacity: float = Field(default=1.0, ge=0.0, le=1.0)

    @field_validator("color")
    @classmethod
    def _check_color(cls, v: str) -> str:
        return validate_color(v)


class Binding(BaseModel):
    elementId: str = Field(min_length=1, max_length=128)
    anchor: Literal["auto", "n", "e", "s", "w"] = "auto"


class _BaseElement(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    x: float
    y: float
    rotation: float = 0.0
    z: float = 0.0
    stroke: StrokeStyle = Field(default_factory=StrokeStyle)
    fill: str | None = None
    locked: bool = False
    groupId: str | None = Field(default=None, max_length=128)
    updatedAt: int = 0
    updatedBy: str | None = Field(default=None, max_length=128)

    @field_validator("x", "y", "rotation", "z")
    @classmethod
    def _check_finite(cls, v: float) -> float:
        return clamp_coord(v)

    @field_validator("fill")
    @classmethod
    def _check_fill(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return validate_color(v)


class FreehandElement(_BaseElement):
    type: Literal["freehand"]
    points: list[list[float]] = Field(default_factory=list, max_length=10_000)
    highlighter: bool = False

    @field_validator("points")
    @classmethod
    def _check_points(cls, pts: list[list[float]]) -> list[list[float]]:
        out: list[list[float]] = []
        for pt in pts:
            if len(pt) < 2 or len(pt) > 3:
                raise ValueError("Freehand point must have 2 or 3 numbers")
            x = clamp_coord(pt[0])
            y = clamp_coord(pt[1])
            if len(pt) == 3:
                p = float(pt[2])
                if not math.isfinite(p):
                    raise ValueError("Pressure must be finite")
                out.append([x, y, max(0.0, min(1.0, p))])
            else:
                out.append([x, y])
        return out


class LinearElement(_BaseElement):
    type: Literal["line", "arrow"]
    points: list[list[float]] = Field(min_length=2, max_length=1000)
    startHead: Literal["none", "arrow", "triangle", "dot"] = "none"
    endHead: Literal["none", "arrow", "triangle", "dot"] = "none"
    startBinding: Binding | None = None
    endBinding: Binding | None = None
    label: str | None = Field(default=None, max_length=2000)

    @field_validator("points")
    @classmethod
    def _check_points(cls, pts: list[list[float]]) -> list[list[float]]:
        out: list[list[float]] = []
        for pt in pts:
            if len(pt) != 2:
                raise ValueError("Linear point must have 2 numbers")
            out.append([clamp_coord(pt[0]), clamp_coord(pt[1])])
        return out


class ShapeElement(_BaseElement):
    type: Literal["shape"]
    kind: str = Field(min_length=1, max_length=64)
    w: float = Field(ge=1.0, le=100_000.0)
    h: float = Field(ge=1.0, le=100_000.0)
    radius: float | None = Field(default=None, ge=0.0, le=1000.0)
    label: str | None = Field(default=None, max_length=2000)
    fontSize: float | None = Field(default=None, ge=6.0, le=200.0)


class TextElement(_BaseElement):
    type: Literal["text"]
    text: str = Field(default="", max_length=2000)
    fontSize: float = Field(default=18.0, ge=6.0, le=200.0)
    align: Literal["left", "center", "right"] = "left"


class StickyElement(_BaseElement):
    type: Literal["sticky"]
    w: float = Field(ge=20.0, le=10_000.0)
    h: float = Field(ge=20.0, le=10_000.0)
    text: str = Field(default="", max_length=2000)


BoardElement = Annotated[
    FreehandElement | LinearElement | ShapeElement | TextElement | StickyElement,
    Field(discriminator="type"),
]


class Viewport(BaseModel):
    x: float = 0.0
    y: float = 0.0
    zoom: float = 1.0

    @field_validator("x", "y")
    @classmethod
    def _check_xy(cls, v: float) -> float:
        return clamp_coord(v)

    @field_validator("zoom")
    @classmethod
    def _check_zoom(cls, v: float) -> float:
        return clamp_zoom(v)


class ClientInfo(BaseModel):
    name: str | None = Field(default=None, max_length=128)
    version: str | None = Field(default=None, max_length=64)


class HelloMsg(BaseModel):
    type: Literal["hello"]
    protocol: int
    client: ClientInfo | None = None

    @field_validator("protocol")
    @classmethod
    def _check_protocol(cls, v: int) -> int:
        if v != PROTOCOL_VERSION:
            raise ValueError(f"Unsupported protocol version {v}; expected {PROTOCOL_VERSION}")
        return v


class ElementBeginMsg(BaseModel):
    type: Literal["element_begin"]
    element: BoardElement


class ElementPatchMsg(BaseModel):
    type: Literal["element_patch"]
    id: str = Field(min_length=1, max_length=128)
    patch: dict[str, Any] | None = None
    append: list[list[float]] | None = Field(default=None, max_length=2000)


class ElementCommitMsg(BaseModel):
    type: Literal["element_commit"]
    id: str = Field(min_length=1, max_length=128)


class ElementsUpsertMsg(BaseModel):
    type: Literal["elements_upsert"]
    elements: list[BoardElement] = Field(min_length=1, max_length=500)


class ElementsDeleteMsg(BaseModel):
    type: Literal["elements_delete"]
    ids: list[str] = Field(min_length=1, max_length=500)


class UndoMsg(BaseModel):
    type: Literal["undo"]


class RedoMsg(BaseModel):
    type: Literal["redo"]


class ClearMsg(BaseModel):
    type: Literal["clear"]


class ViewportUpdateMsg(BaseModel):
    type: Literal["viewport_update"]
    x: float
    y: float
    zoom: float

    @field_validator("x", "y")
    @classmethod
    def _check_xy(cls, v: float) -> float:
        return clamp_coord(v)

    @field_validator("zoom")
    @classmethod
    def _check_zoom(cls, v: float) -> float:
        return clamp_zoom(v)


class LaserMsg(BaseModel):
    type: Literal["laser"]
    x: float | None = None
    y: float | None = None
    end: bool = False

    @field_validator("x", "y")
    @classmethod
    def _check_xy(cls, v: float | None) -> float | None:
        return clamp_coord(v) if v is not None else None


class CueUpdateMsg(BaseModel):
    type: Literal["cue_update"]
    cue: dict[str, Any] | None = None


InboundMessage = Annotated[
    (
        HelloMsg
        | ElementBeginMsg
        | ElementPatchMsg
        | ElementCommitMsg
        | ElementsUpsertMsg
        | ElementsDeleteMsg
        | UndoMsg
        | RedoMsg
        | ClearMsg
        | ViewportUpdateMsg
        | LaserMsg
        | CueUpdateMsg
    ),
    Field(discriminator="type"),
]


class _InboundEnvelope(BaseModel):
    msg: InboundMessage


def parse_inbound_message(raw: Any) -> InboundMessage:
    """Validate and parse a raw JSON dict into a typed InboundMessage."""
    return _InboundEnvelope(msg=raw).msg
