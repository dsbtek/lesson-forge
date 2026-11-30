"""ARQ worker: runs the LangGraph pipeline and streams progress.

For each generation the worker:
  1. marks the GenerationRun running,
  2. streams the graph, emitting an AgentEvent row + a Redis Stream entry per node,
  3. persists a LessonVersion with the finalized content,
  4. emits a terminal generation.completed / generation.failed event.

No LLM calls happen yet — the graph nodes are deterministic stubs.
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import func, select

from app.config import settings
from app.db.session import async_session_factory
from app.graph import NODE_LABELS, get_graph
from app.models import AgentEvent, GenerationRun, Lesson, LessonVersion
from app.rag import retrieval
from app.schemas.events import EventType, StreamEvent
from app.services.redis import arq_redis_settings, events_stream_key, get_redis


async def _emit(redis: Redis, db, generation_id: str, event: StreamEvent) -> None:
    """Publish an event to the Redis stream and persist it as an AgentEvent."""
    await redis.xadd(events_stream_key(generation_id), {"data": event.model_dump_json()})
    db.add(
        AgentEvent(
            generation_id=uuid.UUID(generation_id),
            agent=event.agent,
            event_type=str(event.event),
            payload=event.data,
        )
    )
    await db.commit()


async def _next_version(db, lesson_id: uuid.UUID) -> int:
    count = await db.scalar(
        select(func.count()).select_from(LessonVersion).where(LessonVersion.lesson_id == lesson_id)
    )
    return int(count or 0) + 1


async def run_generation(ctx: dict, generation_id: str, request: dict[str, Any]) -> dict[str, Any]:
    redis: Redis = ctx["stream_redis"]

    async with async_session_factory() as db:
        run = await db.get(GenerationRun, uuid.UUID(generation_id))
        if run is None:
            return {"error": f"generation run {generation_id} not found"}

        run.status = "running"
        run.started_at = datetime.now(UTC)
        await db.commit()

        await _emit(
            redis,
            db,
            generation_id,
            StreamEvent(
                event=EventType.GENERATION_STARTED,
                generation_id=generation_id,
                message="Starting generation",
            ),
        )

        try:
            # Hybrid RAG retrieval (README §10). Gated by RAG_ENABLED; soft-degrades so a
            # store/model outage never fails the run. Runs on this (main-loop) session,
            # then injects evidence into the graph's initial state for the sync research node.
            evidence: list[dict[str, Any]] = []
            if retrieval.available():
                await _emit(
                    redis,
                    db,
                    generation_id,
                    StreamEvent(
                        event=EventType.RETRIEVAL_STARTED,
                        generation_id=generation_id,
                        agent="curriculum_researcher",
                        message="Retrieving curriculum evidence",
                    ),
                )
                report = await retrieval.retrieve_for_request(db, request)
                evidence = report.evidence
                await _emit(
                    redis,
                    db,
                    generation_id,
                    StreamEvent(
                        event=EventType.RETRIEVAL_COMPLETED,
                        generation_id=generation_id,
                        agent="curriculum_researcher",
                        message=f"Retrieved {report.count} evidence chunk(s)",
                        data={
                            "count": report.count,
                            "mode": report.mode,
                            "degraded": report.degraded,
                        },
                    ),
                )

            lesson = await db.get(Lesson, run.lesson_id)
            user_id = str(lesson.user_id) if lesson and lesson.user_id else ""

            graph = get_graph()
            initial: dict[str, Any] = {
                "request": request,
                "evidence": evidence,
                "generation_id": generation_id,
                "lesson_id": str(run.lesson_id),
                "user_id": user_id,
                "history": [],
                "revision": run.revision,
            }

            final_state: dict[str, Any] = {}
            total_nodes = len(NODE_LABELS)
            completed = 0

            # Allow the repair loop to revisit nodes without tripping the default
            # recursion limit (each revision replays design → … → validate).
            config = {"recursion_limit": settings.max_revisions * 10 + 10}

            node_to_stage = {
                "normalize": "normalizer",
                "research": "researcher",
                "design": "designer",
                "differentiate": "differentiation",
                "assess": "assessment",
                "critic": "critic",
            }
            next_node_map = {
                "normalize": "research",
                "research": "design",
                "design": "differentiate",
                "differentiate": "assess",
                "assess": "critic",
                "critic": "validate",
                "repair": "design",
            }

            await _emit(
                redis,
                db,
                generation_id,
                StreamEvent(
                    event=EventType.AGENT_STARTED,
                    generation_id=generation_id,
                    agent=NODE_LABELS["normalize"],
                    message=f"{NODE_LABELS['normalize']} started",
                    progress=5,
                ),
            )

            async for update in graph.astream(initial, stream_mode="updates", config=config):
                for node_name, partial in update.items():
                    completed += 1
                    if partial:
                        final_state.update(partial)
                    label = NODE_LABELS.get(node_name, node_name)
                    progress = min(100, int(completed / total_nodes * 100))

                    if node_name == "repair":
                        data = {
                            "revision": partial.get("revision"),
                            "repair_notes": partial.get("repair_notes", []),
                        }
                        await _emit(
                            redis,
                            db,
                            generation_id,
                            StreamEvent(
                                event=EventType.REPAIR_STARTED,
                                generation_id=generation_id,
                                agent=label,
                                message="Repairing lesson after review",
                                data=data,
                            ),
                        )
                        await _emit(
                            redis,
                            db,
                            generation_id,
                            StreamEvent(
                                event=EventType.REPAIR_COMPLETED,
                                generation_id=generation_id,
                                agent=label,
                                message="Repair prepared; regenerating",
                                progress=progress,
                                data=data,
                            ),
                        )
                    else:
                        stage_key = node_to_stage.get(node_name)
                        stage_metrics = (
                            (partial or {}).get("llm_metrics", {}).get(stage_key)
                            if stage_key
                            else None
                        )
                        msg = f"{label} completed"
                        if stage_metrics:
                            model_name = stage_metrics.get("model", "")
                            ctx_toks = stage_metrics.get("context_tokens", 0)
                            recalled = stage_metrics.get("memories_recalled", 0)
                            extras = [f"model={model_name}"] if model_name else []
                            if ctx_toks:
                                extras.append(f"ctx={ctx_toks}/2048 tok")
                            if recalled:
                                extras.append(f"memories={recalled}")
                            if stage_metrics.get("repaired"):
                                extras.append("json-repaired")
                            if extras:
                                msg = f"{label} completed ({', '.join(extras)})"
                        await _emit(
                            redis,
                            db,
                            generation_id,
                            StreamEvent(
                                event=EventType.AGENT_COMPLETED,
                                generation_id=generation_id,
                                agent=label,
                                message=msg,
                                progress=progress,
                                data=stage_metrics or {},
                            ),
                        )

                    next_node = next_node_map.get(node_name)
                    if next_node and next_node in NODE_LABELS:
                        next_label = NODE_LABELS[next_node]
                        await _emit(
                            redis,
                            db,
                            generation_id,
                            StreamEvent(
                                event=EventType.AGENT_STARTED,
                                generation_id=generation_id,
                                agent=next_label,
                                message=f"{next_label} started",
                                progress=progress,
                            ),
                        )

            validation = final_state.get("validation", {})
            if not validation.get("valid", True):
                await _emit(
                    redis,
                    db,
                    generation_id,
                    StreamEvent(
                        event=EventType.VALIDATION_FAILED,
                        generation_id=generation_id,
                        message="Deterministic validation failed",
                        data=validation,
                    ),
                )

            content = final_state.get("final_content", {})
            version_number = await _next_version(db, run.lesson_id)
            version = LessonVersion(
                lesson_id=run.lesson_id,
                version=version_number,
                content=content,
                status="final",
            )
            db.add(version)
            await db.flush()

            run.status = "completed"
            run.completed_at = datetime.now(UTC)
            run.quality_score = final_state.get("review", {}).get("score")
            await db.commit()

            await _emit(
                redis,
                db,
                generation_id,
                StreamEvent(
                    event=EventType.GENERATION_COMPLETED,
                    generation_id=generation_id,
                    message="Generation complete",
                    data={
                        "lesson_id": str(run.lesson_id),
                        "lesson_version_id": str(version.id),
                        "version": version_number,
                    },
                ),
            )
            return {"status": "completed", "lesson_version_id": str(version.id)}

        except (Exception, asyncio.CancelledError) as exc:  # noqa: BLE001
            err_msg = (
                "Generation timed out or was cancelled on worker"
                if isinstance(exc, asyncio.CancelledError)
                else str(exc)
            )
            run.status = "failed"
            run.error = err_msg[:2000]
            run.completed_at = datetime.now(UTC)
            await db.commit()
            await _emit(
                redis,
                db,
                generation_id,
                StreamEvent(
                    event=EventType.GENERATION_FAILED,
                    generation_id=generation_id,
                    message=f"Generation failed: {err_msg}",
                    data={"error": err_msg},
                ),
            )
            raise


async def on_startup(ctx: dict) -> None:
    ctx["stream_redis"] = get_redis()


async def on_shutdown(ctx: dict) -> None:
    redis: Redis | None = ctx.get("stream_redis")
    if redis is not None:
        await redis.aclose()


class WorkerSettings:
    """ARQ worker settings — referenced as ``app.workers.arq_worker.WorkerSettings``."""

    functions = [run_generation]
    redis_settings = arq_redis_settings()
    on_startup = on_startup
    on_shutdown = on_shutdown
    # Multi-stage CPU llama.cpp pipelines need >300s (ARQ's default) when under load.
    job_timeout = 900
