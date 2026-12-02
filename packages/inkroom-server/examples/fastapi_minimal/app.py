"""Minimal standalone FastAPI host demonstrating Inkroom."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from inkroom import BoardConfig, create_board_router

app = FastAPI(title="Inkroom Minimal Server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

board_router, board_service = create_board_router(BoardConfig(), prefix="/board")
app.include_router(board_router)
