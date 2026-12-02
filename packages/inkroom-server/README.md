# inkroom (Server)

Plug-and-play FastAPI WebSocket relay, authoritative vector scene store, room-wide undo/redo history, and pluggable auth/storage hooks for Inkroom.

- **Wire Protocol:** v2 (`PROTOCOL_VERSION = 2`)
- **Dependencies:** `fastapi>=0.110.0`, `pydantic>=2.6.0`

## Installation

```bash
pip install inkroom
```

## Quick Start

```python
from fastapi import FastAPI
from inkroom import BoardConfig, create_board_router

app = FastAPI()
board_router, board_service = create_board_router(BoardConfig(), prefix="/board")
app.include_router(board_router)
```

## Pluggable Auth & Role Policies

```python
from fastapi import WebSocket
from inkroom import BoardConfig, DEFAULT_ROLES, Principal, RolePolicy, create_board_router

async def authorize(ws: WebSocket, room_id: str, role: str) -> Principal | None:
    if role == "viewer":
        token = ws.query_params.get("token")
        if not verify_jwt(token):
            return None  # closes WebSocket with code 4403
        return Principal(role="viewer", user_id="u1", display_name="Ada")
    return Principal(role=role)

router, service = create_board_router(
    BoardConfig(
        roles={**DEFAULT_ROLES, "viewer": RolePolicy(can_edit=False, counted_as="viewer")},
        authorize=authorize,
    )
)
```

## Default Roles

| Role | `can_edit` | `can_control` | `can_drive_viewport` |
|---|---|---|---|
| `studio` | Yes | Yes | Yes |
| `pad` | Yes | Yes | Yes |
| `editor` | Yes | Yes | Yes |
| `viewer` | No | No | No |

## `BoardService` API

- `await service.create_room()`
- `service.get_room(room_id)`
- `await service.end_room(room_id, reason="ended")` (broadcasts `session_ended` and closes sockets)
- `service.export_scene(room_id)` / `service.import_scene(room_id, elements)`
