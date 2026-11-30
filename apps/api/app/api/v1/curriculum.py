"""Curriculum Library summary endpoint."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import DbSession
from app.config import settings
from app.models import KnowledgeChunk

router = APIRouter(prefix="/curriculum", tags=["curriculum"])


class SourceCount(BaseModel):
    source: str
    chunks: int


class CurriculumSummary(BaseModel):
    rag_enabled: bool
    embedding_model: str
    total_chunks: int = 0
    sources: list[SourceCount] = Field(default_factory=list)


@router.get("/summary", response_model=CurriculumSummary)
async def get_curriculum_summary(db: DbSession) -> CurriculumSummary:
    """Return ingested knowledge chunk counts grouped by source."""
    try:
        total = int(
            await db.scalar(select(func.count()).select_from(KnowledgeChunk)) or 0
        )
        rows = await db.execute(
            select(
                func.coalesce(KnowledgeChunk.source, "unknown"),
                func.count(),
            )
            .group_by(KnowledgeChunk.source)
            .order_by(func.count().desc())
            .limit(20)
        )
        sources = [SourceCount(source=str(src), chunks=int(cnt)) for src, cnt in rows]
    except Exception:  # noqa: BLE001 - graceful fallback if table unavailable
        total = 0
        sources = []

    return CurriculumSummary(
        rag_enabled=settings.rag_enabled,
        embedding_model=settings.embedding_model,
        total_chunks=total,
        sources=sources,
    )
