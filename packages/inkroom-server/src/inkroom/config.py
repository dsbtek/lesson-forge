"""Configuration, role policies, principal, and authorizer hooks for Inkroom."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

from fastapi import WebSocket

if TYPE_CHECKING:
    from inkroom.rooms import RoomStore


@dataclass(frozen=True)
class RolePolicy:
    """Permissions and presence bucketing for a WebSocket participant role."""

    can_edit: bool = False
    can_control: bool = False
    can_drive_viewport: bool = False
    counted_as: str | None = None


@dataclass(frozen=True)
class Principal:
    """Authenticated identity attached to a WebSocket connection."""

    role: str
    user_id: str | None = None
    display_name: str | None = None


Authorizer = Callable[[WebSocket, str, str], Awaitable[Principal | None]]


async def allow_all(websocket: WebSocket, room_id: str, role: str) -> Principal:
    """Default permissive authorizer for local-first / unauthenticated rooms."""
    _ = (websocket, room_id)
    return Principal(role=role)


DEFAULT_ROLES: dict[str, RolePolicy] = {
    "studio": RolePolicy(
        can_edit=True, can_control=True, can_drive_viewport=True, counted_as="studio"
    ),
    "pad": RolePolicy(
        can_edit=True, can_control=True, can_drive_viewport=True, counted_as="pad"
    ),
    "editor": RolePolicy(
        can_edit=True, can_control=True, can_drive_viewport=True, counted_as="editor"
    ),
    "viewer": RolePolicy(
        can_edit=False, can_control=False, can_drive_viewport=False, counted_as="viewer"
    ),
}


@dataclass(frozen=True)
class BoardLimits:
    """Server-side validation limits for room scenes and WebSocket payloads."""

    max_elements: int = 5000
    max_history: int = 500
    max_message_bytes: int = 262_144


def _default_store() -> RoomStore:
    from inkroom.rooms import InMemoryRoomStore

    return InMemoryRoomStore()


@dataclass
class BoardConfig:
    """Host configuration passed to ``create_board_router``."""

    roles: dict[str, RolePolicy] = field(default_factory=lambda: dict(DEFAULT_ROLES))
    default_role: str = "pad"
    authorize: Authorizer = allow_all
    store: RoomStore = field(default_factory=_default_store)
    room_code_length: int = 6
    limits: BoardLimits = field(default_factory=BoardLimits)
