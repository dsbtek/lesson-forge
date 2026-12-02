import type { FreehandElement } from "../protocol";

export function drawFreehandElement(
  ctx: CanvasRenderingContext2D,
  el: FreehandElement,
  scale: number,
  glow = false
): void {
  const pts = el.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  const baseColor = el.stroke.color || "#1e293b";
  ctx.strokeStyle = baseColor;
  ctx.fillStyle = baseColor;
  ctx.lineWidth = Math.max(1, (el.stroke.width || 3) * scale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = el.highlighter
    ? Math.min(0.45, el.stroke.opacity * 0.42)
    : el.stroke.opacity;

  if (glow && !el.highlighter) {
    ctx.shadowColor = baseColor;
    ctx.shadowBlur = 8;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], (el.stroke.width || 3) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = (pts[i][0] + pts[i + 1][0]) / 2;
    const yc = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.stroke();
  ctx.restore();
}
