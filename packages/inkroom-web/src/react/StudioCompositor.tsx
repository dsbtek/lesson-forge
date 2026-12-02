import React, { useCallback, useEffect, useRef, useState } from "react";
import { BoardClient } from "../core/client";
import type { LessonCue, Participant } from "../core/protocol";
import { qrToSvgDataUrl } from "../core/qr";
import { renderScene, type LaserPoint } from "../core/render/renderer";
import { SceneStore } from "../core/scene/store";
import { ConnectionBadge } from "./ConnectionBadge";

export interface BoardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StudioCompositorProps {
  wsUrl: string;
  roomId: string;
  onRoomChange?: (nextRoom: string) => void;
  onNewRoom?: () => void;
  roomLocked?: boolean;
  padUrl?: string;
  cues?: LessonCue[];
  activeCueIndex?: number;
  onActiveCueIndexChange?: (idx: number) => void;
  headerStart?: React.ReactNode;
  sidePanel?: React.ReactNode;
  recordingFileName?: (roomId: string) => string;
}

export function StudioCompositor({
  wsUrl,
  roomId,
  onRoomChange,
  onNewRoom,
  roomLocked = false,
  padUrl,
  cues = [],
  activeCueIndex = -1,
  onActiveCueIndexChange,
  headerStart,
  sidePanel,
  recordingFileName = (r) => `inkroom-studio-${r || "recording"}.webm`,
}: StudioCompositorProps) {
  const [roomInput, setRoomInput] = useState(roomId);
  const [connected, setConnected] = useState(false);
  const [padCount, setPadCount] = useState(0);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [following, setFollowing] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);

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

  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const storeRef = useRef(new SceneStore());
  const clientRef = useRef<BoardClient | null>(null);
  const laserRef = useRef<LaserPoint[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraReqRef = useRef(0);

  useEffect(() => {
    setRoomInput(roomId);
  }, [roomId]);

  useEffect(() => {
    const client = new BoardClient({ url: wsUrl });
    clientRef.current = client;
    const store = storeRef.current;

    client.on("open", () => setConnected(true));
    client.on("close", () => {
      setConnected(false);
      setPadCount(0);
    });
    client.on("message", (msg) => {
      if (msg.type === "laser") {
        if (msg.end) laserRef.current = [];
        else if (typeof msg.x === "number" && typeof msg.y === "number") {
          laserRef.current.push({ x: msg.x, y: msg.y, ts: Date.now() });
        }
        return;
      }
      store.applyServerMessage(msg, { followViewport: following });
      setPadCount(store.counts.pad ?? 0);
      setParticipants(store.participants);
    });
    client.connect();
    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, [wsUrl, following]);

  // Sync active cue to room
  useEffect(() => {
    const cue = activeCueIndex >= 0 ? cues[activeCueIndex] ?? null : null;
    clientRef.current?.send({ type: "cue_update", cue });
  }, [activeCueIndex, cues]);

  const startCamera = useCallback(async () => {
    const reqId = ++cameraReqRef.current;
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Webcam API unavailable in this browser context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      if (reqId !== cameraReqRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch (playErr) {
          if (reqId !== cameraReqRef.current) return;
          throw playErr;
        }
      }
      if (reqId === cameraReqRef.current) {
        setCameraActive(true);
      }
    } catch (err) {
      if (reqId === cameraReqRef.current) {
        setCameraError(err instanceof Error ? err.message : "Unable to access camera");
      }
    }
  }, []);

  const stopCamera = useCallback(() => {
    cameraReqRef.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    void startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  // Compositor render loop
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const cw = canvas.width;
          const ch = canvas.height;
          ctx.clearRect(0, 0, cw, ch);

          if (cameraActive && video && video.readyState >= 2) {
            ctx.save();
            if (mirrorVideo) {
              ctx.translate(cw, 0);
              ctx.scale(-1, 1);
            }
            ctx.drawImage(video, 0, 0, cw, ch);
            ctx.restore();
          } else {
            const grad = ctx.createLinearGradient(0, 0, cw, ch);
            grad.addColorStop(0, "#0f172a");
            grad.addColorStop(1, "#1e1b4b");
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, cw, ch);
          }

          const rx = boardRect.x * cw;
          const ry = boardRect.y * ch;
          const rw = boardRect.w * cw;
          const rh = boardRect.h * ch;

          if (glassTint) {
            ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
            ctx.fillRect(rx, ry, rw, rh);
          }

          if (calibrateMode) {
            ctx.save();
            ctx.strokeStyle = "#38bdf8";
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.restore();
          }

          // Clip & render vector scene inside calibrated rectangle
          ctx.save();
          ctx.beginPath();
          ctx.rect(rx, ry, rw, rh);
          ctx.clip();
          ctx.translate(rx, ry);
          const now = Date.now();
          laserRef.current = laserRef.current.filter((p) => now - p.ts < 950);
          renderScene(
            ctx,
            storeRef.current.orderedWithPreviews(),
            storeRef.current.viewport,
            rw,
            rh,
            {
              background: "blank",
              theme: "glass",
              glow: true,
              laserPoints: laserRef.current,
            }
          );
          ctx.restore();

          // Pinned lesson cue overlay
          const cue = activeCueIndex >= 0 ? cues[activeCueIndex] : null;
          if (cue) {
            ctx.save();
            const boxW = Math.min(440, rw - 24);
            ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
            ctx.beginPath();
            ctx.roundRect(rx + 12, ry + 12, boxW, 64, 10);
            ctx.fill();
            ctx.fillStyle = "#38bdf8";
            ctx.font = "700 13px system-ui, sans-serif";
            ctx.fillText(cue.title.slice(0, 56), rx + 24, ry + 34);
            ctx.fillStyle = "#e2e8f0";
            ctx.font = "500 12px system-ui, sans-serif";
            const line = cue.body.length > 68 ? `${cue.body.slice(0, 68)}…` : cue.body;
            ctx.fillText(line, rx + 24, ry + 56);
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, mirrorVideo, glassTint, calibrateMode, boardRect, cues, activeCueIndex]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (k === "c") clientRef.current?.send({ type: "clear" });
      else if (k === "u") clientRef.current?.send({ type: "undo" });
      else if (k === "r") clientRef.current?.send({ type: "redo" });
      else if (k === "m") setMirrorVideo((m) => !m);
      else if (e.code === "Space" && cues.length > 0 && onActiveCueIndexChange) {
        e.preventDefault();
        onActiveCueIndexChange((activeCueIndex + 1) % cues.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cues.length, activeCueIndex, onActiveCueIndexChange]);

  const toggleRecording = () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];
    const audioTrack = streamRef.current?.getAudioTracks()[0];
    if (audioTrack) tracks.push(audioTrack);
    const combined = new MediaStream(tracks);
    recordedChunksRef.current = [];
    const mr = new MediaRecorder(combined, { mimeType: "video/webm" });
    mr.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    mr.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      setRecordedUrl(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = recordingFileName(roomId);
      a.click();
    };
    mediaRecorderRef.current = mr;
    mr.start(250);
    setRecording(true);
  };

  const downloadSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `inkroom-${roomId || "snapshot"}.png`;
    a.click();
  };

  const qrUrl = padUrl ? qrToSvgDataUrl(padUrl) : null;

  return (
    <div className="gb-studio-shell">
      <header className="gb-studio-header">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {headerStart}
          <strong>Glass Board Studio</strong>
          <ConnectionBadge connected={connected} />
          <span className="gb-badge">Pads: {padCount}</span>
          <span className="gb-badge">Participants: {participants.length}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {!roomLocked && (
            <>
              <input
                className="gb-input"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                aria-label="Studio room code"
                style={{ width: 96 }}
              />
              <button
                type="button"
                className="gb-btn"
                style={{ color: "#e2e8f0", border: "1px solid #334155" }}
                onClick={() => onRoomChange?.(roomInput.trim().toUpperCase() || "STUDIO")}
              >
                Set Room
              </button>
              {onNewRoom && (
                <button
                  type="button"
                  className="gb-btn"
                  style={{ color: "#e2e8f0", border: "1px solid #334155" }}
                  onClick={onNewRoom}
                >
                  New Room
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="gb-btn"
            aria-pressed={following}
            style={{ color: "#e2e8f0", border: "1px solid #334155" }}
            onClick={() => setFollowing((f) => !f)}
          >
            {following ? "Follow Pad" : "Detached"}
          </button>
        </div>
      </header>

      <div className="gb-studio-main">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
          <div className="gb-studio-stage">
            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                opacity: 0,
                pointerEvents: "none",
              }}
            />
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              style={{ width: "100%", height: "100%", display: "block" }}
            />
          </div>

          {cameraError && (
            <div style={{ color: "#fda4af", fontSize: 12 }}>{cameraError}</div>
          )}

          <div className="gb-studio-controls">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`gb-btn ${cameraActive ? "gb-btn--danger" : "gb-btn--primary"}`}
                onClick={cameraActive ? stopCamera : startCamera}
              >
                {cameraActive ? "Stop Camera" : "Start Camera"}
              </button>
              <button
                type="button"
                className="gb-btn"
                aria-pressed={mirrorVideo}
                style={{ color: "#e2e8f0" }}
                onClick={() => setMirrorVideo((m) => !m)}
              >
                Mirror
              </button>
              <button
                type="button"
                className="gb-btn"
                aria-pressed={glassTint}
                style={{ color: "#e2e8f0" }}
                onClick={() => setGlassTint((t) => !t)}
              >
                Glass Tint
              </button>
              <button
                type="button"
                className="gb-btn"
                aria-pressed={calibrateMode}
                style={{ color: "#e2e8f0" }}
                onClick={() => setCalibrateMode((c) => !c)}
              >
                Calibrate
              </button>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="gb-btn"
                style={{ color: "#e2e8f0" }}
                onClick={() => clientRef.current?.send({ type: "undo" })}
              >
                Undo
              </button>
              <button
                type="button"
                className="gb-btn"
                style={{ color: "#e2e8f0" }}
                onClick={() => clientRef.current?.send({ type: "redo" })}
              >
                Redo
              </button>
              <button
                type="button"
                className="gb-btn gb-btn--danger"
                onClick={() => clientRef.current?.send({ type: "clear" })}
              >
                Clear
              </button>
              <button
                type="button"
                className="gb-btn"
                style={{ color: "#e2e8f0" }}
                onClick={downloadSnapshot}
              >
                Snapshot
              </button>
              <button
                type="button"
                className={`gb-btn ${recording ? "gb-btn--danger" : "gb-btn--primary"}`}
                onClick={toggleRecording}
              >
                {recording ? "Stop Rec" : "Record WebM"}
              </button>
              {recordedUrl && (
                <a
                  href={recordedUrl}
                  download={recordingFileName(roomId)}
                  className="gb-btn"
                  style={{ color: "#38bdf8" }}
                >
                  Save Video
                </a>
              )}
            </div>
          </div>

          {calibrateMode && (
            <div className="gb-card" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {(["x", "y", "w", "h"] as const).map((k) => (
                <label key={k} style={{ fontSize: 11, color: "#94a3b8" }}>
                  {k.toUpperCase()} ({Math.round(boardRect[k] * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={boardRect[k]}
                    onChange={(e) =>
                      setBoardRect((r) => ({ ...r, [k]: Number(e.target.value) }))
                    }
                    style={{ width: "100%" }}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <aside className="gb-studio-sidebar">
          {padUrl && qrUrl && (
            <div className="gb-card" style={{ textAlign: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                Pair Phone Pad ({roomId})
              </div>
              <img
                src={qrUrl}
                alt="Phone pad pairing QR code"
                style={{ width: 156, height: 156, margin: "0 auto", borderRadius: 8 }}
              />
              <div style={{ marginTop: 8, display: "flex", gap: 6, justifyContent: "center" }}>
                <button
                  type="button"
                  className="gb-btn"
                  style={{ color: "#e2e8f0", border: "1px solid #334155" }}
                  onClick={() => {
                    navigator.clipboard?.writeText(padUrl);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 1800);
                  }}
                >
                  {copiedUrl ? "Copied!" : "Copy Pad URL"}
                </button>
              </div>
            </div>
          )}

          {sidePanel}
        </aside>
      </div>
    </div>
  );
}
