"""Lesson endpoints: generate, read, update, regenerate section, export."""

from __future__ import annotations

import json
import uuid

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import desc, func, select

from app.api.deps import ArqPool, CurrentUser, DbSession
from app.core.rate_limit import generation_rate_limit
from app.models import Export, GenerationRun, Lesson, LessonVersion, User
from app.schemas.lesson import (
    DashboardStats,
    ExportRead,
    ExportRequest,
    GenerateResponse,
    LessonContentUpdate,
    LessonRead,
    LessonRequest,
    LessonSection,
    LessonUpdate,
    LessonVersionRead,
)
from app.services import llm
from app.services.export import render_export, save_export_artifact
from app.services.generation import start_generation

router = APIRouter(prefix="/lessons", tags=["lessons"])


async def _get_owned_lesson(db: DbSession, lesson_id: uuid.UUID, user: User) -> Lesson:
    lesson = await db.get(Lesson, lesson_id)
    if lesson is None or lesson.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    return lesson


@router.post("/generate", response_model=GenerateResponse, status_code=status.HTTP_202_ACCEPTED)
async def generate_lesson(
    req: LessonRequest,
    db: DbSession,
    arq: ArqPool,
    current_user: CurrentUser,
    _rate_limit: generation_rate_limit = None,
) -> GenerateResponse:
    lesson, run = await start_generation(db, arq, current_user, req)
    return GenerateResponse(generation_id=run.id, lesson_id=lesson.id, status=run.status)


@router.get("/stats", response_model=DashboardStats)
async def get_dashboard_stats(db: DbSession, current_user: CurrentUser) -> DashboardStats:
    """Return workspace summary metrics for the Overview dashboard."""
    lesson_ids_q = select(Lesson.id).where(Lesson.user_id == current_user.id)
    total_lessons = int(
        await db.scalar(
            select(func.count()).select_from(Lesson).where(Lesson.user_id == current_user.id)
        )
        or 0
    )
    ready_lessons = int(
        await db.scalar(
            select(func.count(func.distinct(LessonVersion.lesson_id))).where(
                LessonVersion.lesson_id.in_(lesson_ids_q)
            )
        )
        or 0
    )
    avg_score_raw = await db.scalar(
        select(func.avg(GenerationRun.quality_score)).where(
            GenerationRun.lesson_id.in_(lesson_ids_q),
            GenerationRun.quality_score.is_not(None),
        )
    )
    total_exports = int(
        await db.scalar(
            select(func.count())
            .select_from(Export)
            .join(LessonVersion, Export.lesson_version_id == LessonVersion.id)
            .where(LessonVersion.lesson_id.in_(lesson_ids_q))
        )
        or 0
    )
    return DashboardStats(
        total_lessons=total_lessons,
        ready_lessons=ready_lessons,
        avg_quality_score=round(float(avg_score_raw), 3) if avg_score_raw is not None else None,
        total_exports=total_exports,
    )


@router.get("", response_model=list[LessonRead])
async def list_lessons(db: DbSession, current_user: CurrentUser) -> list[LessonRead]:
    lessons = list(
        await db.scalars(
            select(Lesson)
            .where(Lesson.user_id == current_user.id)
            .order_by(desc(Lesson.created_at))
        )
    )
    if not lessons:
        return []

    lesson_ids = [lesson.id for lesson in lessons]
    version_counts_rows = await db.execute(
        select(LessonVersion.lesson_id, func.count())
        .where(LessonVersion.lesson_id.in_(lesson_ids))
        .group_by(LessonVersion.lesson_id)
    )
    versions_by_lesson = {lid: int(cnt) for lid, cnt in version_counts_rows}

    runs = list(
        await db.scalars(
            select(GenerationRun)
            .where(GenerationRun.lesson_id.in_(lesson_ids))
            .order_by(desc(GenerationRun.created_at))
        )
    )
    latest_run_by_lesson: dict[uuid.UUID, GenerationRun] = {}
    for r in runs:
        latest_run_by_lesson.setdefault(r.lesson_id, r)

    out: list[LessonRead] = []
    for lesson in lessons:
        v_count = versions_by_lesson.get(lesson.id, 0)
        run = latest_run_by_lesson.get(lesson.id)
        if v_count > 0:
            latest_status = "Ready"
        elif run and run.status in {"queued", "running"}:
            latest_status = "Generating"
        elif run and run.status == "failed":
            latest_status = "Failed"
        else:
            latest_status = "Draft"
        out.append(
            LessonRead(
                id=lesson.id,
                title=lesson.title,
                subject=lesson.subject,
                grade=lesson.grade,
                duration_minutes=lesson.duration_minutes,
                latest_status=latest_status,
                quality_score=run.quality_score if run else None,
                versions_count=v_count,
                created_at=lesson.created_at,
            )
        )
    return out


@router.get("/{lesson_id}", response_model=LessonRead)
async def get_lesson(lesson_id: uuid.UUID, db: DbSession, current_user: CurrentUser) -> Lesson:
    return await _get_owned_lesson(db, lesson_id, current_user)


@router.get("/{lesson_id}/versions", response_model=list[LessonVersionRead])
async def list_versions(
    lesson_id: uuid.UUID, db: DbSession, current_user: CurrentUser
) -> list[LessonVersion]:
    await _get_owned_lesson(db, lesson_id, current_user)
    result = await db.scalars(
        select(LessonVersion)
        .where(LessonVersion.lesson_id == lesson_id)
        .order_by(desc(LessonVersion.version))
    )
    return list(result)


@router.patch("/{lesson_id}", response_model=LessonRead)
async def update_lesson(
    lesson_id: uuid.UUID,
    payload: LessonUpdate,
    db: DbSession,
    current_user: CurrentUser,
) -> Lesson:
    lesson = await _get_owned_lesson(db, lesson_id, current_user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(lesson, field, value)
    await db.commit()
    await db.refresh(lesson)
    return lesson


@router.patch("/{lesson_id}/content", response_model=LessonVersionRead)
async def save_lesson_content(
    lesson_id: uuid.UUID,
    payload: LessonContentUpdate,
    db: DbSession,
    current_user: CurrentUser,
) -> LessonVersion:
    """Persist teacher edits to lesson content as a new LessonVersion."""
    lesson = await _get_owned_lesson(db, lesson_id, current_user)
    latest = await db.scalar(
        select(LessonVersion)
        .where(LessonVersion.lesson_id == lesson_id)
        .order_by(desc(LessonVersion.version))
        .limit(1)
    )
    merged = dict(latest.content) if latest else {}
    merged.update(payload.content)
    if merged.get("title"):
        lesson.title = str(merged["title"])

    next_ver = (latest.version + 1) if latest else 1
    version = LessonVersion(
        lesson_id=lesson.id,
        version=next_ver,
        content=merged,
        status="edited",
    )
    db.add(version)
    await db.commit()
    await db.refresh(version)
    return version


@router.post(
    "/{lesson_id}/sections/{section_id}/regenerate",
    response_model=GenerateResponse | LessonVersionRead,
    status_code=status.HTTP_202_ACCEPTED,
)
async def regenerate_section(
    lesson_id: uuid.UUID,
    section_id: str,
    db: DbSession,
    arq: ArqPool,
    current_user: CurrentUser,
) -> GenerateResponse | LessonVersion:
    """Regenerate a single section when a version exists; else enqueue full generation."""
    lesson = await _get_owned_lesson(db, lesson_id, current_user)
    latest = await db.scalar(
        select(LessonVersion)
        .where(LessonVersion.lesson_id == lesson_id)
        .order_by(desc(LessonVersion.version))
        .limit(1)
    )
    if latest is None:
        req = LessonRequest(
            grade=lesson.grade or "",
            subject=lesson.subject or "",
            topic=lesson.title,
            duration_minutes=lesson.duration_minutes or 60,
        )
        _, run = await start_generation(db, arq, current_user, req)
        return GenerateResponse(generation_id=run.id, lesson_id=lesson.id, status=run.status)

    content = dict(latest.content)
    sections = [dict(s) for s in content.get("sections", [])]
    target_idx = next(
        (
            i
            for i, s in enumerate(sections)
            if (s.get("id") or f"sec-{i}") == section_id
        ),
        None,
    )
    if target_idx is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Section not found")

    target = sections[target_idx]
    target_dur = int(target.get("duration_minutes", 10))
    if llm.enabled():
        sys_prompt = (
            "You are an Instructional Designer. Regenerate ONLY this single lesson section "
            "with fresh, engaging teacher_actions and student_actions. Keep duration_minutes "
            f"equal to {target_dur}. Return ONLY valid JSON matching the schema."
        )
        user_prompt = json.dumps(
            {
                "lesson": lesson.title,
                "grade": lesson.grade,
                "subject": lesson.subject,
                "section": target,
            },
            separators=(",", ":"),
        )
        updated_sec = llm.generate_structured(
            sys_prompt,
            user_prompt,
            LessonSection,
            agent_stage="designer",
            user_id=str(current_user.id),
        ).model_dump()
        updated_sec["id"] = target.get("id") or section_id
        updated_sec["duration_minutes"] = target_dur
    else:
        phase_title = target.get("title", "this phase")
        updated_sec = dict(target)
        updated_sec["teacher_actions"] = [
            f"Guide an interactive check-in for {phase_title} ({lesson.title})."
        ]
        updated_sec["student_actions"] = [
            f"Collaborate and share evidence during {target.get('title', 'this phase')}."
        ]

    sections[target_idx] = updated_sec
    content["sections"] = sections
    version = LessonVersion(
        lesson_id=lesson.id,
        version=latest.version + 1,
        content=content,
        status="edited",
    )
    db.add(version)
    await db.commit()
    await db.refresh(version)
    return version


@router.post(
    "/{lesson_id}/exports", response_model=ExportRead, status_code=status.HTTP_202_ACCEPTED
)
async def create_export(
    lesson_id: uuid.UUID,
    payload: ExportRequest,
    db: DbSession,
    current_user: CurrentUser,
) -> Export:
    await _get_owned_lesson(db, lesson_id, current_user)

    if payload.version_id is not None:
        version = await db.get(LessonVersion, payload.version_id)
    else:
        version = await db.scalar(
            select(LessonVersion)
            .where(LessonVersion.lesson_id == lesson_id)
            .order_by(desc(LessonVersion.version))
            .limit(1)
        )
    if version is None or version.lesson_id != lesson_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No lesson version available to export",
        )

    # Render the export artifact into the requested format (Phase 4).
    data, ext, _mime = render_export(version.content, payload.format)
    export_id = uuid.uuid4()
    save_export_artifact(str(export_id), data, ext)

    download_url = f"/api/v1/lessons/{lesson_id}/exports/{export_id}/download"
    export = Export(
        id=export_id,
        lesson_version_id=version.id,
        format=payload.format,
        status="completed",
        storage_url=download_url,
    )
    db.add(export)
    await db.commit()
    await db.refresh(export)
    return export


@router.get("/{lesson_id}/exports/{export_id}/download")
async def download_export(
    lesson_id: uuid.UUID,
    export_id: uuid.UUID,
    db: DbSession,
    current_user: CurrentUser,
) -> Response:
    """Download a rendered export artifact (Phase 4)."""
    await _get_owned_lesson(db, lesson_id, current_user)
    export = await db.get(Export, export_id)
    if export is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Export not found")

    version = await db.get(LessonVersion, export.lesson_version_id)
    if version is None or version.lesson_id != lesson_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Export not found")

    data, ext, mime_type = render_export(version.content, export.format)
    filename = f"lesson_{lesson_id}_{export.format}.{ext}"

    return Response(
        content=data,
        media_type=mime_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
