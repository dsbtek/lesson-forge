"""Unit tests for revamped backend endpoints (stats, versioning, curriculum, generations)."""

from __future__ import annotations

from app.api.v1.curriculum import CurriculumSummary, SourceCount
from app.schemas.lesson import DashboardStats, GenerationStatus, LessonContentUpdate, LessonRead


def test_dashboard_stats_and_enriched_lesson_schemas():
    stats = DashboardStats(
        total_lessons=5,
        ready_lessons=4,
        avg_quality_score=0.91,
        total_exports=3,
    )
    assert stats.total_lessons == 5
    assert stats.avg_quality_score == 0.91

    lesson = LessonRead(
        id="11111111-1111-1111-1111-111111111111",
        title="Earth Systems",
        subject="Science",
        grade="5",
        duration_minutes=60,
        latest_status="Ready",
        quality_score=0.94,
        versions_count=2,
        created_at="2026-11-30T12:00:00Z",
    )
    assert lesson.latest_status == "Ready"
    assert lesson.versions_count == 2


def test_curriculum_summary_and_generation_status_schemas():
    summary = CurriculumSummary(
        rag_enabled=True,
        embedding_model="all-minilm-l6-v2",
        total_chunks=120,
        sources=[SourceCount(source="NERDC", chunks=100)],
    )
    assert summary.total_chunks == 120
    assert summary.sources[0].source == "NERDC"

    gen = GenerationStatus(
        id="22222222-2222-2222-2222-222222222222",
        lesson_id="11111111-1111-1111-1111-111111111111",
        lesson_title="Earth Systems",
        status="completed",
        revision=0,
        quality_score=0.92,
    )
    assert gen.lesson_title == "Earth Systems"

    patch = LessonContentUpdate(content={"title": "Updated Title"})
    assert patch.content["title"] == "Updated Title"
