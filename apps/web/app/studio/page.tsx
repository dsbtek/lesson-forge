"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  getLessonVersions,
  listLessons,
  type LessonContent,
  type LessonSummary,
} from "@/lib/api";
import {
  BOARD_COLORS,
  createBoardRoom,
  drawStrokesOnCanvas,
  getBoardWsUrl,
  type BoardRect,
  type BoardStroke,
  type LessonCue,
} from "@/lib/board";
import { qrToSvgDataUrl } from "@/lib/qr";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  DevicePhoneMobileIcon,
  DocumentDuplicateIcon,
  RedoIcon,
  TrashIcon,
  UndoIcon,
  VideoCameraIcon,
} from "@/components/Icons";

const TOKEN_STORAGE_KEY = "lessonforge_token";

function StudioInner() {
  const searchParams = useSearchParams();
  const initialLessonId = searchParams.get("lessonId");
  const initialRoom = (searchParams.get("room") || "").trim().toUpperCase();

  const [roomId, setRoomId] = useState<string>(initialRoom || "STUDIO");
  const [roomInput, setRoomInput] = useState<string>(initialRoom || "STUDIO");
  const [wsConnected, setWsConnected] = useState(false);
  const [padCount, setPadCount] = useState(0);
  const [scrollPage, setScrollPage] = useState(1);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [envPadUrl, setEnvPadUrl] = useState<string>("");

  // Camera & Compositor state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mirrorVideo, setMirrorVideo] = useState(true);
  const [glassTint, setGlassTint] = useState(true);
  const [calibrateMode, setCalibrateMode] = useState(false);
  const [boardRect, setBoardRect] = useState<BoardRect>({
    x: 0.06,
    y: 0.08,
    w: 0.88,
    h: 0.84,
  });

  // Recording state
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Studio-side quick drawing
  const [studioColor, setStudioColor] = useState(BOARD_COLORS[1].value);
  const drawingIdRef = useRef<string | null>(null);

  // LessonForge Cue Integration
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string>(initialLessonId || "");
  const [lessonContent, setLessonContent] = useState<LessonContent | null>(null);
  const [cues, setCues] = useState<LessonCue[]>([]);
  const [activeCueIdx, setActiveCueIdx] = useState<number>(-1);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const strokesRef = useRef<BoardStroke[]>([]);
  const scrollYRef = useRef<number>(0);

  // Fetch NEXT_MOBILE_PAD_URL from server runtime config
  useEffect(() => {
    fetch("/api/pad-config")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.mobilePadUrl) {
          setEnvPadUrl(String(data.mobilePadUrl).trim());
        }
      })
      .catch(() => {});
  }, []);

  // Sync roomId to URL query string so refreshes keep the same room
  useEffect(() => {
    if (!roomId || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("room") !== roomId) {
      url.searchParams.set("room", roomId);
      window.history.replaceState({}, "", url.toString());
    }
  }, [roomId]);

  const handleNewRandomRoom = async () => {
    try {
      const info = await createBoardRoom();
      setRoomId(info.room_id);
      setRoomInput(info.room_id);
    } catch {
      const fallback = Math.random().toString(36).slice(2, 8).toUpperCase();
      setRoomId(fallback);
      setRoomInput(fallback);
    }
  };

  // Load saved lessons for the Cue Drawer
  useEffect(() => {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    listLessons(token)
      .then((list) => {
        setLessons(list);
        if (!selectedLessonId && list.length > 0 && initialLessonId) {
          setSelectedLessonId(initialLessonId);
        }
      })
      .catch(() => {});
  }, [initialLessonId, selectedLessonId]);

  // Load selected lesson content and build cue list
  useEffect(() => {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token || !selectedLessonId) {
      setLessonContent(null);
      setCues([]);
      setActiveCueIdx(-1);
      return;
    }
    getLessonVersions(token, selectedLessonId)
      .then((versions) => {
        if (versions.length === 0) return;
        const content = versions[0].content;
        setLessonContent(content);
        const built: LessonCue[] = [];
        if (content.objectives?.length) {
          built.push({
            title: "Learning Objectives",
            body: content.objectives.map((o) => o.text).join(" • "),
          });
        }
        content.sections?.forEach((sec, idx) => {
          const summary =
            sec.teacher_actions?.[0] || sec.student_actions?.[0] || `${sec.duration_minutes} min`;
          built.push({
            title: `${idx + 1}. ${sec.title} (${sec.duration_minutes}m)`,
            body: summary,
            section_index: idx,
            total_sections: content.sections.length,
          });
        });
        setCues(built);
        setActiveCueIdx(built.length > 0 ? 0 : -1);
      })
      .catch(() => {});
  }, [selectedLessonId]);

  // Start laptop webcam
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Webcam API unavailable in this browser context.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        setCameraError(null);
      } catch (err) {
        setCameraError(
          err instanceof Error ? err.message : "Camera permission denied or unavailable.",
        );
        setCameraActive(false);
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Connect WebSocket once roomId is ready
  useEffect(() => {
    if (!roomId) return;
    let closed = false;
    const ws = new WebSocket(getBoardWsUrl(roomId, "studio"));
    wsRef.current = ws;

    ws.onopen = () => {
      if (!closed) setWsConnected(true);
    };
    ws.onclose = () => {
      if (!closed) {
        setWsConnected(false);
        setPadCount(0);
      }
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "state") {
          strokesRef.current = Array.isArray(msg.strokes) ? msg.strokes : [];
          const sy = Number(msg.scroll_y || 0);
          scrollYRef.current = sy;
          setScrollPage(Number((sy + 1).toFixed(1)));
          setPadCount(Number(msg.pad_count || 0));
        } else if (msg.type === "presence") {
          setPadCount(Number(msg.pad_count || 0));
        } else if (msg.type === "scroll_update") {
          const sy = Number(msg.scroll_y || 0);
          scrollYRef.current = sy;
          setScrollPage(Number((sy + 1).toFixed(1)));
        } else if (msg.type === "stroke_start") {
          strokesRef.current.push({
            id: msg.stroke_id,
            color: msg.color,
            width: msg.width,
            points: [{ x: msg.x, y: msg.y }],
          });
        } else if (msg.type === "stroke_point") {
          const target = strokesRef.current.find((s) => s.id === msg.stroke_id);
          if (target) target.points.push({ x: msg.x, y: msg.y });
        } else if (msg.type === "undo") {
          strokesRef.current = strokesRef.current.filter((s) => s.id !== msg.stroke_id);
        } else if (msg.type === "redo" && msg.stroke) {
          strokesRef.current.push(msg.stroke);
        } else if (msg.type === "clear") {
          strokesRef.current = [];
          scrollYRef.current = 0;
          setScrollPage(1);
        }
      } catch {
        // Ignore malformed packets
      }
    };

    return () => {
      closed = true;
      ws.close();
    };
  }, [roomId]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // Sync active cue to Pad whenever it changes
  useEffect(() => {
    const cue = activeCueIdx >= 0 ? cues[activeCueIdx] || null : null;
    sendWs({ type: "cue_update", cue });
  }, [activeCueIdx, cues, sendWs]);

  // 60fps Canvas Compositor Loop
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;

          // 1. Background / Webcam
          const video = videoRef.current;
          if (cameraActive && video && video.readyState >= 2) {
            ctx.save();
            if (mirrorVideo) {
              ctx.translate(W, 0);
              ctx.scale(-1, 1);
            }
            ctx.drawImage(video, 0, 0, W, H);
            ctx.restore();
          } else {
            const grad = ctx.createLinearGradient(0, 0, W, H);
            grad.addColorStop(0, "#0f172a");
            grad.addColorStop(1, "#1e1b4b");
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, W, H);
          }

          // 2. Calibrated Virtual Glass Board Region
          const bx = boardRect.x * W;
          const by = boardRect.y * H;
          const bw = boardRect.w * W;
          const bh = boardRect.h * H;

          if (glassTint) {
            ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
            ctx.fillRect(bx, by, bw, bh);
          }

          if (calibrateMode) {
            ctx.save();
            ctx.strokeStyle = "#38BDF8";
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.strokeRect(bx, by, bw, bh);
            ctx.restore();
          }

          // 3. Render Strokes inside Board Region
          drawStrokesOnCanvas(
            ctx,
            strokesRef.current,
            { x: bx, y: by, w: bw, h: bh },
            { glow: true, scaleWidth: 1.2, scrollY: scrollYRef.current },
          );

          // 4. Render Pinned Lesson Cue Overlay (top-left of board)
          const cue = activeCueIdx >= 0 ? cues[activeCueIdx] : null;
          if (cue) {
            ctx.save();
            const pad = 16;
            const boxW = Math.min(440, bw - 32);
            const boxX = bx + pad;
            const boxY = by + pad;
            ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
            ctx.strokeStyle = "rgba(99, 102, 241, 0.55)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(boxX, boxY, boxW, 74, 12);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#FBBF24";
            ctx.font = "bold 13px sans-serif";
            ctx.fillText(cue.title.slice(0, 56), boxX + 14, boxY + 24);

            ctx.fillStyle = "#E2E8F0";
            ctx.font = "12px sans-serif";
            const line = cue.body.length > 68 ? `${cue.body.slice(0, 68)}…` : cue.body;
            ctx.fillText(line, boxX + 14, boxY + 48);
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, mirrorVideo, glassTint, calibrateMode, boardRect, cues, activeCueIdx]);

  // Keyboard shortcuts (C = clear, U = undo, R = redo, M = mirror, Space = next cue)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "c") sendWs({ type: "clear" });
      else if (key === "u") sendWs({ type: "undo" });
      else if (key === "r") sendWs({ type: "redo" });
      else if (key === "m") setMirrorVideo((v) => !v);
      else if (e.code === "Space" && cues.length > 0) {
        e.preventDefault();
        setActiveCueIdx((i) => (i + 1) % cues.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sendWs, cues.length]);

  const toBoardNormalized = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const bx = Math.max(0, Math.min(1, (nx - boardRect.x) / boardRect.w));
    const by = Math.max(0, (ny - boardRect.y) / boardRect.h + scrollYRef.current);
    return { x: bx, y: by };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = toBoardNormalized(e);
    const id = `studio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    drawingIdRef.current = id;
    strokesRef.current.push({ id, color: studioColor, width: 4, points: [{ x, y }] });
    sendWs({ type: "stroke_start", stroke_id: id, color: studioColor, width: 4, x, y });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const id = drawingIdRef.current;
    if (!id) return;
    const { x, y } = toBoardNormalized(e);
    const target = strokesRef.current.find((s) => s.id === id);
    if (target) target.points.push({ x, y });
    sendWs({ type: "stroke_point", stroke_id: id, x, y });
  };

  const handleCanvasPointerUp = () => {
    const id = drawingIdRef.current;
    if (!id) return;
    drawingIdRef.current = null;
    sendWs({ type: "stroke_end", stroke_id: id });
  };

  const padBaseUrl =
    envPadUrl ||
    (typeof window !== "undefined" ? `${window.location.origin}/pad` : "/pad");
  const cleanPadBase = padBaseUrl.split("?")[0].replace(/\/$/, "");
  const padUrl = roomId ? `${cleanPadBase}?room=${roomId}` : cleanPadBase;
  const qrSrc = qrToSvgDataUrl(padUrl);

  const copyPadUrl = () => {
    navigator.clipboard.writeText(padUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const toggleRecording = () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined") return;
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    recordedChunksRef.current = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lessonforge-glassboard-${roomId || "recording"}.webm`;
      a.click();
      URL.revokeObjectURL(url);
    };
    recorder.start();
    mediaRecorderRef.current = recorder;
    setRecording(true);
  };

  const downloadSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `glassboard-${roomId || "snapshot"}.png`;
    a.click();
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Hidden video element feeding the canvas compositor */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" />
              Lesson Studio
            </Link>

            <div className="flex items-center gap-2">
              <VideoCameraIcon className="h-5 w-5 text-forge-400" />
              <span className="font-bold text-sm text-white">Virtual Glass Board Studio</span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                padCount > 0
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : wsConnected
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  padCount > 0
                    ? "bg-emerald-400 animate-pulse"
                    : wsConnected
                    ? "bg-amber-400"
                    : "bg-rose-400"
                }`}
              />
              {padCount > 0
                ? `Phone Pad Connected (${padCount})`
                : wsConnected
                ? "Waiting for Phone Pad"
                : "Connecting WS…"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-300">
              Page {scrollPage}
            </span>
            <button
              type="button"
              onClick={downloadSnapshot}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              Snapshot PNG
            </button>
            <button
              type="button"
              onClick={toggleRecording}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                recording
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-forge-600 text-white hover:bg-forge-500"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-white" />
              {recording ? "Stop Recording" : "Record WebM"}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 p-4 lg:grid-cols-12">
        {/* Left: Compositor Canvas & Board Controls */}
        <div className="lg:col-span-8 space-y-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className="h-full w-full touch-none cursor-crosshair"
            />
            {cameraError && (
              <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-900/80 border border-slate-700 px-3 py-1.5 text-[11px] text-slate-300">
                Camera: {cameraError} (Using studio backdrop)
              </div>
            )}
          </div>

          {/* Board Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3">
            <div className="flex flex-wrap items-center gap-2">
              {BOARD_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setStudioColor(c.value)}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                  className={`h-6 w-6 rounded-full transition ${
                    studioColor === c.value
                      ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110"
                      : "opacity-75 hover:opacity-100"
                  }`}
                />
              ))}

              <div className="h-5 w-px bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={() => sendWs({ type: "undo" })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                title="Undo (U)"
              >
                <UndoIcon className="h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => sendWs({ type: "redo" })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                title="Redo (R)"
              >
                <RedoIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sendWs({ type: "clear" })}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                title="Clear (C)"
              >
                <TrashIcon className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMirrorVideo((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  mirrorVideo
                    ? "border-forge-500/50 bg-forge-500/20 text-forge-200"
                    : "border-slate-700 bg-slate-800 text-slate-300"
                }`}
              >
                Mirror (M)
              </button>
              <button
                type="button"
                onClick={() => setGlassTint((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  glassTint
                    ? "border-forge-500/50 bg-forge-500/20 text-forge-200"
                    : "border-slate-700 bg-slate-800 text-slate-300"
                }`}
              >
                Glass Tint
              </button>
              <button
                type="button"
                onClick={() => setCalibrateMode((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  calibrateMode
                    ? "border-sky-400 bg-sky-500/20 text-sky-200"
                    : "border-slate-700 bg-slate-800 text-slate-300"
                }`}
              >
                Calibrate Frame
              </button>
            </div>
          </div>

          {calibrateMode && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-2xl border border-sky-500/30 bg-slate-900 p-4 text-xs">
              {(["x", "y", "w", "h"] as const).map((key) => (
                <label key={key} className="space-y-1">
                  <div className="flex justify-between font-mono text-slate-400">
                    <span>{key.toUpperCase()}</span>
                    <span>{Math.round(boardRect[key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={key === "x" || key === "y" ? 0.5 : 1}
                    step={0.02}
                    value={boardRect[key]}
                    onChange={(e) =>
                      setBoardRect((prev) => ({
                        ...prev,
                        [key]: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-sky-400"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Right: Phone Pairing & LessonForge Cue Drawer */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Phone Pairing Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <DevicePhoneMobileIcon className="h-4 w-4 text-emerald-400" />
                Pair Phone Pad
              </div>
              <button
                type="button"
                onClick={handleNewRandomRoom}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
              >
                New Code
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = roomInput.trim().toUpperCase() || "STUDIO";
                setRoomInput(clean);
                setRoomId(clean);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                maxLength={10}
                aria-label="Studio room code"
                className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm font-extrabold tracking-widest uppercase text-white focus:border-forge-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-forge-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-forge-500"
              >
                Set Room
              </button>
            </form>

            <p className="text-xs text-slate-400 leading-relaxed">
              Scan with your phone camera or open the URL on the same Wi-Fi:
            </p>

            <div className="flex justify-center rounded-xl bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrSrc}
                alt={`QR code for ${padUrl}`}
                className="h-40 w-40"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={padUrl}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-300"
              />
              <button
                type="button"
                onClick={copyPadUrl}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
              >
                <DocumentDuplicateIcon className="h-3.5 w-3.5" />
                {copiedUrl ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {/* LessonForge Cue Drawer */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <BookOpenIcon className="h-4 w-4 text-forge-400" />
                LessonForge Cues
              </div>
              {cues.length > 0 && (
                <span className="font-mono text-[11px] text-slate-500">Space = Next</span>
              )}
            </div>

            <select
              value={selectedLessonId}
              onChange={(e) => setSelectedLessonId(e.target.value)}
              aria-label="Select saved lesson"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-forge-500 focus:outline-none"
            >
              <option value="">
                {lessons.length > 0
                  ? "Select a LessonForge lesson…"
                  : "Sign in on Lesson Studio to load lessons"}
              </option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} (Gr {l.grade})
                </option>
              ))}
            </select>

            {lessonContent && cues.length > 0 && (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {cues.map((cue, idx) => {
                  const active = idx === activeCueIdx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveCueIdx(active ? -1 : idx)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-forge-500 bg-forge-500/15"
                          : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-xs font-bold text-amber-300">{cue.title}</div>
                      <p className="mt-1 text-[11px] text-slate-300 line-clamp-2">{cue.body}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {activeCueIdx >= 0 && (
              <button
                type="button"
                onClick={() => setActiveCueIdx(-1)}
                className="w-full rounded-lg border border-slate-700 py-1.5 text-xs font-semibold text-slate-400 hover:bg-slate-800"
              >
                Hide Pinned Cue
              </button>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function StudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-400 text-sm">
          Loading Virtual Glass Board Studio…
        </div>
      }
    >
      <StudioInner />
    </Suspense>
  );
}
