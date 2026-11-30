"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BOARD_COLORS,
  drawStrokesOnCanvas,
  getBoardWsUrl,
  type BoardStroke,
  type LessonCue,
} from "@/lib/board";
import {
  ArrowLeftIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
} from "@/components/Icons";

function PadInner() {
  const searchParams = useSearchParams();
  const initialRoom = (searchParams.get("room") || "").trim().toUpperCase();

  const [roomInput, setRoomInput] = useState(initialRoom || "STUDIO");
  const [roomId, setRoomId] = useState(initialRoom || "STUDIO");
  const [connected, setConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [studioCount, setStudioCount] = useState(0);

  const [color, setColor] = useState(BOARD_COLORS[0].value);
  const [width, setWidth] = useState(4);
  const [activeCue, setActiveCue] = useState<LessonCue | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const strokesRef = useRef<BoardStroke[]>([]);
  const drawingStrokeIdRef = useRef<string | null>(null);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokesOnCanvas(
      ctx,
      strokesRef.current,
      { x: 0, y: 0, w: canvas.width, h: canvas.height },
      { glow: true, scaleWidth: canvas.width / 1280 },
    );
  }, []);

  // Resize canvas to crisp device pixel ratio inside 16:9 container
  useEffect(() => {
    const syncSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      redraw();
    };
    syncSize();
    window.addEventListener("resize", syncSize);
    return () => window.removeEventListener("resize", syncSize);
  }, [redraw]);

  // WebSocket connection
  useEffect(() => {
    let closed = false;
    const url = getBoardWsUrl(roomId, "pad");
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!closed) {
        setConnected(true);
        setWsError(null);
      }
    };
    ws.onerror = () => {
      if (!closed) {
        setWsError(`Cannot reach ${url}`);
      }
    };
    ws.onclose = () => {
      if (!closed) {
        setConnected(false);
        setStudioCount(0);
      }
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "state") {
          strokesRef.current = Array.isArray(msg.strokes) ? msg.strokes : [];
          setStudioCount(Number(msg.studio_count || 0));
          setActiveCue(msg.active_cue || null);
          redraw();
        } else if (msg.type === "presence") {
          setStudioCount(Number(msg.studio_count || 0));
        } else if (msg.type === "stroke_start") {
          strokesRef.current.push({
            id: msg.stroke_id,
            color: msg.color,
            width: msg.width,
            points: [{ x: msg.x, y: msg.y }],
          });
          redraw();
        } else if (msg.type === "stroke_point") {
          const target = strokesRef.current.find((s) => s.id === msg.stroke_id);
          if (target) {
            target.points.push({ x: msg.x, y: msg.y });
            redraw();
          }
        } else if (msg.type === "undo") {
          strokesRef.current = strokesRef.current.filter((s) => s.id !== msg.stroke_id);
          redraw();
        } else if (msg.type === "redo" && msg.stroke) {
          strokesRef.current.push(msg.stroke);
          redraw();
        } else if (msg.type === "clear") {
          strokesRef.current = [];
          redraw();
        } else if (msg.type === "cue_update") {
          setActiveCue(msg.cue || null);
        }
      } catch {
        // Ignore malformed messages
      }
    };

    return () => {
      closed = true;
      ws.close();
    };
  }, [roomId, redraw]);

  const sendWs = (payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const toNormalized = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = toNormalized(e);
    const strokeId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    drawingStrokeIdRef.current = strokeId;
    strokesRef.current.push({
      id: strokeId,
      color,
      width,
      points: [{ x, y }],
    });
    redraw();

    sendWs({
      type: "stroke_start",
      stroke_id: strokeId,
      color,
      width,
      x,
      y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const strokeId = drawingStrokeIdRef.current;
    if (!strokeId) return;
    e.preventDefault();
    const { x, y } = toNormalized(e);
    const target = strokesRef.current.find((s) => s.id === strokeId);
    if (target) {
      target.points.push({ x, y });
      redraw();
    }
    sendWs({ type: "stroke_point", stroke_id: strokeId, x, y });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const strokeId = drawingStrokeIdRef.current;
    if (!strokeId) return;
    e.preventDefault();
    drawingStrokeIdRef.current = null;
    sendWs({ type: "stroke_end", stroke_id: strokeId });
  };

  return (
    <div className="flex h-dvh w-screen flex-col bg-slate-950 text-slate-100 select-none overflow-hidden">
      {/* Compact Top Control Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/90 px-3 py-2">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
            title="Back to LessonForge"
          >
            <ArrowLeftIcon className="h-4 w-4" />
          </Link>
          <span className="text-xs font-bold tracking-tight text-white">
            Glass Pad
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              connected
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? "bg-emerald-400" : "bg-rose-400"
              }`}
            />
            {connected
              ? studioCount > 0
                ? `Studio Live (${studioCount})`
                : "Waiting for Studio"
              : "Disconnected"}
          </span>
        </div>

        {/* Room Joiner */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setRoomId(roomInput.trim().toUpperCase() || "STUDIO");
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            maxLength={10}
            aria-label="Room code"
            className="w-24 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 font-mono text-xs font-bold uppercase text-white focus:border-forge-400 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-lg bg-forge-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-forge-500"
          >
            Join
          </button>
        </form>
      </header>

      {/* Active Lesson Cue Strip (synced from Studio) */}
      {wsError && (
        <div className="border-b border-rose-500/30 bg-rose-950/60 px-4 py-1.5 text-[11px] text-rose-200 font-mono truncate">
          WS Error: {wsError}
        </div>
      )}
      {activeCue && (
        <div className="border-b border-slate-800 bg-slate-900/60 px-4 py-1.5 text-xs flex items-center justify-between gap-2">
          <div className="truncate">
            <span className="font-bold text-amber-400 mr-2">{activeCue.title}:</span>
            <span className="text-slate-300">{activeCue.body}</span>
          </div>
          {activeCue.total_sections ? (
            <span className="shrink-0 font-mono text-[10px] text-slate-400">
              {(activeCue.section_index ?? 0) + 1}/{activeCue.total_sections}
            </span>
          ) : null}
        </div>
      )}

      {/* 16:9 Writing Canvas Area */}
      <main className="flex flex-1 items-center justify-center p-2 sm:p-4 overflow-hidden">
        <div className="relative aspect-video w-full max-h-full max-w-5xl rounded-2xl border border-slate-700/80 bg-slate-900/90 studio-grid shadow-2xl overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="h-full w-full touch-none cursor-crosshair"
          />
          <div className="pointer-events-none absolute bottom-2 right-3 font-mono text-[10px] text-slate-500">
            16:9 Board · Room {roomId}
          </div>
        </div>
      </main>

      {/* Bottom Floating Ink & Command Toolbar */}
      <footer className="border-t border-slate-800/90 bg-slate-900/95 px-3 py-2.5">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          {/* Ink Colors */}
          <div className="flex items-center gap-2">
            {BOARD_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={c.name}
                onClick={() => setColor(c.value)}
                style={{ backgroundColor: c.value }}
                className={`h-7 w-7 rounded-full transition ${
                  color === c.value
                    ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110"
                    : "opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>

          {/* Stroke Widths */}
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-800 p-1">
            {[3, 6, 10].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWidth(w)}
                className={`flex h-7 w-8 items-center justify-center rounded-lg transition ${
                  width === w ? "bg-slate-600" : "hover:bg-slate-700"
                }`}
                title={`Stroke width ${w}`}
              >
                <span
                  className="rounded-full bg-white"
                  style={{ width: w + 3, height: w + 3 }}
                />
              </button>
            ))}
          </div>

          {/* Undo / Redo / Clear */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => sendWs({ type: "undo" })}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <UndoIcon className="h-4 w-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={() => sendWs({ type: "redo" })}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <RedoIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => sendWs({ type: "clear" })}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
            >
              <TrashIcon className="h-4 w-4" />
              Clear
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function PadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-400 text-sm">
          Loading Glass Pad…
        </div>
      }
    >
      <PadInner />
    </Suspense>
  );
}
