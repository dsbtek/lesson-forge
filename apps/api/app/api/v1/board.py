"""Virtual Glass Board WebSocket relay and room state manager.

Powered by the ``inkroom`` server package. LessonForge-specific auth and
class-session hooks can be plugged into ``BoardConfig`` here.
"""

from __future__ import annotations

from inkroom import BoardConfig, create_board_router

router, board_service = create_board_router(BoardConfig(), prefix="/board")
