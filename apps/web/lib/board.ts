import { getApiBase, getApiV1 } from "./api";

export interface BoardPoint {
  x: number;
  y: number;
}

export interface BoardStroke {
  id: string;
  color: string;
  width: number;
  points: BoardPoint[];
}

export interface LessonCue {
  title: string;
  body: string;
  section_index?: number;
  total_sections?: number;
}

export interface BoardRoomInfo {
  room_id: string;
  strokes_count: number;
  pad_count: number;
  studio_count: number;
}

export interface BoardRect {
  x: number; // normalized [0, 1]
  y: number; // normalized [0, 1]
  w: number; // normalized [0, 1]
  h: number; // normalized [0, 1]
}

export const BOARD_COLORS = [
  { name: "Chalk White", value: "#FFFFFF" },
  { name: "Electric Cyan", value: "#38BDF8" },
  { name: "Warm Amber", value: "#FBBF24" },
  { name: "Neon Emerald", value: "#34D399" },
  { name: "Coral Rose", value: "#FB7185" },
];

export async function createBoardRoom(): Promise<BoardRoomInfo> {
  const res = await fetch(`${getApiV1()}/board/rooms`, { method: "POST" });
  if (!res.ok) throw new Error(`Failed to create board room (${res.status})`);
  return (await res.json()) as BoardRoomInfo;
}

export function getBoardWsUrl(roomId: string, role: "pad" | "studio"): string {
  const base = getApiBase();
  const wsBase = base.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  const cleanRoom = encodeURIComponent(roomId.trim().toUpperCase() || "DEFAULT");
  return `${wsBase}/api/v1/board/ws/${cleanRoom}?role=${role}`;
}

export function drawStrokesOnCanvas(
  ctx: CanvasRenderingContext2D,
  strokes: BoardStroke[],
  rectPx: { x: number; y: number; w: number; h: number },
  options: { glow?: boolean; scaleWidth?: number; scrollY?: number } = {},
): void {
  const { glow = true, scaleWidth = 1, scrollY = 0 } = options;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rectPx.x, rectPx.y, rectPx.w, rectPx.h);
  ctx.clip();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const stroke of strokes) {
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;

    ctx.strokeStyle = stroke.color || "#FFFFFF";
    ctx.fillStyle = stroke.color || "#FFFFFF";
    ctx.lineWidth = (stroke.width || 4) * scaleWidth;

    if (glow) {
      ctx.shadowColor = stroke.color || "#FFFFFF";
      ctx.shadowBlur = 8;
    } else {
      ctx.shadowBlur = 0;
    }

    if (pts.length === 1) {
      const px = rectPx.x + pts[0].x * rectPx.w;
      const py = rectPx.y + (pts[0].y - scrollY) * rectPx.h;
      ctx.beginPath();
      ctx.arc(px, py, (ctx.lineWidth || 4) / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.beginPath();
    const x0 = rectPx.x + pts[0].x * rectPx.w;
    const y0 = rectPx.y + (pts[0].y - scrollY) * rectPx.h;
    ctx.moveTo(x0, y0);

    for (let i = 1; i < pts.length - 1; i++) {
      const xc = rectPx.x + ((pts[i].x + pts[i + 1].x) / 2) * rectPx.w;
      const yc =
        rectPx.y + (((pts[i].y + pts[i + 1].y) / 2) - scrollY) * rectPx.h;
      const xi = rectPx.x + pts[i].x * rectPx.w;
      const yi = rectPx.y + (pts[i].y - scrollY) * rectPx.h;
      ctx.quadraticCurveTo(xi, yi, xc, yc);
    }

    const last = pts[pts.length - 1];
    ctx.lineTo(
      rectPx.x + last.x * rectPx.w,
      rectPx.y + (last.y - scrollY) * rectPx.h,
    );
    ctx.stroke();
  }

  ctx.restore();
}
