import type { Viewport } from "../protocol";
import { getVisibleWorldRect, worldScale } from "../viewport";

export type BackgroundStyle = "dots" | "grid" | "ruled" | "blank";

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  canvasWidthPx: number,
  canvasHeightPx: number,
  style: BackgroundStyle,
  theme: "light" | "dark" | "paper" | "glass" = "light"
): void {
  if (style === "blank" || theme === "glass") return;

  const s = worldScale(vp, canvasWidthPx);
  const visible = getVisibleWorldRect(vp, canvasWidthPx, canvasHeightPx);

  // Pick a world step that keeps visual spacing comfortable across zoom levels
  let step = 40;
  while (step * s < 16) step *= 2;
  while (step * s > 96) step /= 2;

  const startX = Math.floor(visible.x / step) * step;
  const endX = visible.x + visible.w + step;
  const startY = Math.floor(visible.y / step) * step;
  const endY = visible.y + visible.h + step;

  const isDark = theme === "dark";
  ctx.save();

  if (style === "dots") {
    ctx.fillStyle = isDark ? "rgba(148, 163, 184, 0.25)" : "rgba(100, 116, 139, 0.28)";
    const r = Math.max(1, Math.min(2.2, 1.3 * Math.sqrt(s)));
    for (let x = startX; x <= endX; x += step) {
      const sx = (x - vp.x) * s;
      for (let y = startY; y <= endY; y += step) {
        const sy = (y - vp.y) * s;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style === "grid") {
    ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.14)" : "rgba(148, 163, 184, 0.24)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const sx = (x - vp.x) * s;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, canvasHeightPx);
    }
    for (let y = startY; y <= endY; y += step) {
      const sy = (y - vp.y) * s;
      ctx.moveTo(0, sy);
      ctx.lineTo(canvasWidthPx, sy);
    }
    ctx.stroke();
  } else if (style === "ruled") {
    ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(148, 163, 184, 0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = startY; y <= endY; y += step) {
      const sy = (y - vp.y) * s;
      ctx.moveTo(0, sy);
      ctx.lineTo(canvasWidthPx, sy);
    }
    ctx.stroke();
  }

  ctx.restore();
}
