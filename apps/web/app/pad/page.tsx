"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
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

// On paper (/pad) we render dark ink; over the dark glass studio (/studio)
// primary ink ("#FFFFFF") renders as luminous white chalk.
const PAPER_INKS = [
  { name: "Ink Black (Chalk White on Glass)", wsColor: "#FFFFFF", paperColor: "#0F172A" },
  { name: "Royal Blue", wsColor: "#38BDF8", paperColor: "#1D4ED8" },
  { name: "Forest Green", wsColor: "#34D399", paperColor: "#047857" },
  { name: "Warm Amber", wsColor: "#FBBF24", paperColor: "#D97706" },
  { name: "Crimson Red", wsColor: "#FB7185", paperColor: "#E11D48" },
];

function toPaperStrokes(strokes: BoardStroke[]): BoardStroke[] {
  return strokes.map((s) => {
    const match = PAPER_INKS.find(
      (ink) => ink.wsColor.toLowerCase() === (s.color || "").toLowerCase(),
    );
    return match ? { ...s, color: match.paperColor } : s;
  });
}

function PadInner() {
  const searchParams = useSearchParams();
  const initialRoom = (searchParams.get("room") || "").trim().toUpperCase();

  const [roomInput, setRoomInput] = useState(initialRoom || "STUDIO");
  const [roomId, setRoomId] = useState(initialRoom || "STUDIO");
  const [connected, setConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [studioCount, setStudioCount] = useState(0);

  const [selectedInkIdx, setSelectedInkIdx] = useState(0);
  const [width, setWidth] = useState(4);
  const [toolMode, setToolMode] = useState<"draw" | "pan">("draw");
  const [scrollY, setScrollY] = useState(0);
  const [canvasCssHeight, setCanvasCssHeight] = useState(600);

  const [activeCue, setActiveCue] = useState<LessonCue | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const [hideRotateHint, setHideRotateHint] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const strokesRef = useRef<BoardStroke[]>([]);
  const scrollYRef = useRef<number>(0);
  const drawingStrokeIdRef = useRef<string | null>(null);

  // Multi-touch / pan tracking
  const activePointersRef = useRef<Map<number, { y: number }>>(new Map());
  const panLastYRef = useRef<number | null>(null);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokesOnCanvas(
      ctx,
      toPaperStrokes(strokesRef.current),
      { x: 0, y: 0, w: canvas.width, h: canvas.height },
      {
        glow: false,
        scaleWidth: canvas.width / 1280,
        scrollY: scrollYRef.current,
      },
    );
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const updateScroll = useCallback(
    (nextScroll: number) => {
      const clamped = Math.max(0, Math.min(100, nextScroll));
      scrollYRef.current = clamped;
      setScrollY(clamped);
      redraw();
      sendWs({ type: "scroll_update", scroll_y: clamped });
    },
    [redraw, sendWs],
  );

  // Track portrait vs landscape orientation
  useEffect(() => {
    const checkOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    checkOrientation();
    window.addEventListener("resize", checkOrientation);
    document.addEventListener("fullscreenchange", checkOrientation);
    return () => {
      window.removeEventListener("resize", checkOrientation);
      document.removeEventListener("fullscreenchange", checkOrientation);
    };
  }, []);

  // Resize canvas to crisp device pixel ratio
  useEffect(() => {
    const syncSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      setCanvasCssHeight(Math.max(1, rect.height));
      redraw();
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    if (canvasRef.current) ro.observe(canvasRef.current);
    window.addEventListener("resize", syncSize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncSize);
    };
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
          const sy = Number(msg.scroll_y || 0);
          scrollYRef.current = sy;
          setScrollY(sy);
          setStudioCount(Number(msg.studio_count || 0));
          setActiveCue(msg.active_cue || null);
          redraw();
        } else if (msg.type === "presence") {
          setStudioCount(Number(msg.studio_count || 0));
        } else if (msg.type === "scroll_update") {
          const sy = Number(msg.scroll_y || 0);
          scrollYRef.current = sy;
          setScrollY(sy);
          redraw();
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
          scrollYRef.current = 0;
          setScrollY(0);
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

  const toggleLandscapeFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        const orient = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
        if (orient?.lock) {
          await orient.lock("landscape").catch(() => {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Orientation lock not supported on all mobile browsers
    }
  };

  const toDocNormalized = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const screenY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y: scrollYRef.current + screenY };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { y: e.clientY });

    // Two-finger touch OR Pan tool mode -> drag paper vertically
    if (toolMode === "pan" || activePointersRef.current.size >= 2) {
      drawingStrokeIdRef.current = null;
      panLastYRef.current = e.clientY;
      return;
    }

    const { x, y } = toDocNormalized(e);
    const strokeId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const wsColor = PAPER_INKS[selectedInkIdx]?.wsColor || "#FFFFFF";
    drawingStrokeIdRef.current = strokeId;
    strokesRef.current.push({
      id: strokeId,
      color: wsColor,
      width,
      points: [{ x, y }],
    });
    redraw();

    sendWs({
      type: "stroke_start",
      stroke_id: strokeId,
      color: wsColor,
      width,
      x,
      y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    e.preventDefault();

    // Pan mode or 2-finger drag: drag page up to reveal fresh paper below
    if (toolMode === "pan" || activePointersRef.current.size >= 2) {
      const prevY =
        panLastYRef.current ??
        activePointersRef.current.get(e.pointerId)?.y ??
        e.clientY;
      const dy = prevY - e.clientY; // dragging finger UP -> positive dy -> scroll down
      panLastYRef.current = e.clientY;
      activePointersRef.current.set(e.pointerId, { y: e.clientY });
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.height > 0 && Math.abs(dy) > 0.5) {
        updateScroll(scrollYRef.current + dy / rect.height);
      }
      return;
    }

    const strokeId = drawingStrokeIdRef.current;
    if (!strokeId) return;
    const { x, y } = toDocNormalized(e);
    const target = strokesRef.current.find((s) => s.id === strokeId);
    if (target) {
      target.points.push({ x, y });
      redraw();
    }
    sendWs({ type: "stroke_point", stroke_id: strokeId, x, y });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      panLastYRef.current = null;
    }
    const strokeId = drawingStrokeIdRef.current;
    if (!strokeId) return;
    e.preventDefault();
    drawingStrokeIdRef.current = null;
    sendWs({ type: "stroke_end", stroke_id: strokeId });
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.height > 0) {
      updateScroll(scrollYRef.current + e.deltaY / rect.height);
    }
  };

  const lineOffsetPx = -((scrollY * canvasCssHeight) % 32);

  return (
    <div
      ref={containerRef}
      className="flex h-dvh w-screen flex-col bg-stone-200 text-slate-900 select-none overflow-hidden"
    >
      {/* Ultra-slim Top Bar */}
      <header className="flex items-center justify-between gap-2 border-b border-stone-300/80 bg-stone-100/95 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Link
            href="/"
            className="rounded-lg border border-stone-300 bg-white p-1 text-slate-700 hover:bg-stone-50"
            title="Back to LessonForge"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
          </Link>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              connected
                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                : "bg-rose-100 text-rose-800 border border-rose-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? "bg-emerald-600" : "bg-rose-600"
              }`}
            />
            {connected
              ? studioCount > 0
                ? `Live (${studioCount})`
                : "Ready"
              : "Offline"}
          </span>

          {activeCue && (
            <span className="hidden sm:inline truncate max-w-xs text-[11px] font-medium text-slate-600 ml-1">
              <strong className="text-amber-700">{activeCue.title}:</strong> {activeCue.body}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setRoomId(roomInput.trim().toUpperCase() || "STUDIO");
            }}
            className="flex items-center gap-1"
          >
            <input
              type="text"
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
              maxLength={10}
              aria-label="Room code"
              className="w-20 rounded-md border border-stone-300 bg-white px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-slate-900 focus:border-forge-500 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-forge-700"
            >
              Join
            </button>
          </form>

          <button
            type="button"
            onClick={toggleLandscapeFullscreen}
            className="rounded-md border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-stone-50"
            title="Toggle Landscape Fullscreen"
          >
            {isFullscreen ? "Exit Full" : "Fullscreen"}
          </button>
        </div>
      </header>

      {wsError && (
        <div className="border-b border-rose-300 bg-rose-50 px-3 py-1 text-[10px] text-rose-800 font-mono truncate">
          WS Error: {wsError}
        </div>
      )}

      {isPortrait && !hideRotateHint && (
        <div className="flex items-center justify-between bg-amber-50 border-b border-amber-200 px-3 py-1 text-[11px] text-amber-900">
          <span>
            Rotate phone to <strong>landscape</strong> for full paper view.
          </span>
          <button
            type="button"
            onClick={() => setHideRotateHint(true)}
            className="ml-2 font-bold text-amber-700"
          >
            ✕
          </button>
        </div>
      )}

      {/* Full-Screen Infinite-Scroll Ruled Paper Canvas */}
      <main className="relative flex flex-1 p-0.5 overflow-hidden">
        <div
          className="relative h-full w-full rounded-lg border border-stone-300 bg-[#FCFBF7] shadow-md overflow-hidden"
          style={{
            backgroundImage:
              "repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(148, 163, 184, 0.35) 31px, rgba(148, 163, 184, 0.35) 32px)",
            backgroundPosition: `0px ${lineOffsetPx}px`,
          }}
        >
          {/* Subtle notebook margin line */}
          <div className="pointer-events-none absolute inset-y-0 left-9 w-px bg-rose-300/75" />

          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className={`h-full w-full touch-none ${
              toolMode === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"
            }`}
          />

          <div className="pointer-events-none absolute bottom-1.5 right-2.5 rounded bg-[#FCFBF7]/85 px-1.5 py-0.5 font-mono text-[10px] text-stone-500">
            Page {(scrollY + 1).toFixed(1)} · {roomId}
          </div>
        </div>
      </main>

      {/* Slim Floating Pen, Scroll & Paper Controls */}
      <footer className="border-t border-stone-300/80 bg-stone-100/95 px-2.5 py-1.5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          {/* Pen vs Drag/Scroll Mode */}
          <div className="flex items-center gap-1 rounded-lg bg-stone-200/90 p-0.5">
            <button
              type="button"
              onClick={() => setToolMode("draw")}
              className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                toolMode === "draw"
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-700 hover:bg-stone-300/60"
              }`}
            >
              Write
            </button>
            <button
              type="button"
              onClick={() => setToolMode("pan")}
              className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                toolMode === "pan"
                  ? "bg-forge-600 text-white shadow-2xs"
                  : "text-slate-700 hover:bg-stone-300/60"
              }`}
              title="Drag paper up/down (or use 2 fingers anytime)"
            >
              Drag Page
            </button>
            <button
              type="button"
              onClick={() => updateScroll(scrollYRef.current + 0.65)}
              className="rounded-md bg-white/90 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white"
              title="Scroll down for fresh paper"
            >
              + Space
            </button>
          </div>

          {/* Ink Colors */}
          <div className="flex items-center gap-1.5">
            {PAPER_INKS.map((ink, idx) => (
              <button
                key={ink.name}
                type="button"
                aria-label={ink.name}
                onClick={() => {
                  setSelectedInkIdx(idx);
                  setToolMode("draw");
                }}
                style={{ backgroundColor: ink.paperColor }}
                className={`h-6 w-6 rounded-full transition ${
                  selectedInkIdx === idx && toolMode === "draw"
                    ? "ring-2 ring-slate-900 ring-offset-2 ring-offset-stone-100 scale-110"
                    : "opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>

          {/* Pen Widths */}
          <div className="hidden sm:flex items-center gap-1 rounded-lg bg-stone-200/80 p-0.5">
            {[3, 6, 10].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWidth(w)}
                className={`flex h-6 w-7 items-center justify-center rounded-md transition ${
                  width === w ? "bg-white shadow-2xs" : "hover:bg-stone-300/60"
                }`}
                title={`Pen width ${w}`}
              >
                <span
                  className="rounded-full bg-slate-900"
                  style={{ width: w + 2, height: w + 2 }}
                />
              </button>
            ))}
          </div>

          {/* Undo / Redo / Clear */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => sendWs({ type: "undo" })}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-stone-50"
              aria-label="Undo"
            >
              <UndoIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => sendWs({ type: "redo" })}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-stone-50"
              aria-label="Redo"
            >
              <RedoIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => sendWs({ type: "clear" })}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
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
        <div className="flex h-screen items-center justify-center bg-stone-100 text-slate-500 text-sm">
          Loading Paper Pad…
        </div>
      }
    >
      <PadInner />
    </Suspense>
  );
}
