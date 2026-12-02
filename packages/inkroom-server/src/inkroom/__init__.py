"""Inkroom: plug-and-play collaborative diagramming & virtual glass board server."""

from __future__ import annotations

__version__ = "0.1.0"

from inkroom.config import (
    DEFAULT_ROLES,
    Authorizer,
    BoardConfig,
    BoardLimits,
    Principal,
    RolePolicy,
    allow_all,
)
from inkroom.protocol import PROTOCOL_VERSION, Viewport
from inkroom.rooms import BoardRoom, ClientConn, InMemoryRoomStore, RoomStore
from inkroom.router import BoardRoomInfo, create_board_router
from inkroom.service import BoardService

__all__ = [
    "__version__",
    "PROTOCOL_VERSION",
    "Authorizer",
    "BoardConfig",
    "BoardLimits",
    "BoardRoom",
    "BoardRoomInfo",
    "BoardService",
    "ClientConn",
    "DEFAULT_ROLES",
    "InMemoryRoomStore",
    "Principal",
    "RolePolicy",
    "RoomStore",
    "Viewport",
    "allow_all",
    "create_board_router",
]
