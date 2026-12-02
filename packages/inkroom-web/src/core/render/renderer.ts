import { getCombinedBounds, getElementBounds, getResizeHandles, rectsIntersect } from "../geometry";
import type { BoardElement, Viewport } from "../protocol";
import { getVisibleWorldRect, worldScale, type Rect } from "../viewport";
import { drawBackground, type BackgroundStyle } from "./background";
import { drawFreehandElement } from "./freehand";
import {
  drawLinearElement,
  drawShapeElement,
  drawStickyElement,
  drawTextElement,
} from "./shapes";

export interface LaserPoint {
  x: number;
  y: number;
  ts: number;
}

export interface RenderOptions {
  background?: BackgroundStyle;
  theme?: "light" | "dark" | "paper" | "glass";
  glow?: boolean;
  selectedIds?: Set<string>;
  hoveredId?: string | null;
  marquee?: Rect | null;
  snapGuides?: { x?: number; y?: number };
  laserPoints?: LaserPoint[];
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  elements: BoardElement[],
  vp: Viewport,
  canvasWidthPx: number,
  canvasHeightPx: number,
  options: RenderOptions = {}
): void {
  const {
    background = "dots",
    theme = "light",
    glow = false,
    selectedIds,
    hoveredId,
    marquee,
    snapGuides,
    laserPoints,
  } = options;

  drawBackground(ctx, vp, canvasWidthPx, canvasHeightPx, background, theme);

  const scale = worldScale(vp, canvasWidthPx);
  const visible = getVisibleWorldRect(vp, canvasWidthPx, canvasHeightPx);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-vp.x, -vp.y);

  for (const el of elements) {
    const b = getElementBounds(el);
    if (!rectsIntersect(visible, { x: b.x - 20, y: b.y - 20, w: b.w + 40, h: b.h + 40 })) {
      continue;
    }

    switch (el.type) {
      case "freehand":
        drawFreehandElement(ctx, el, 1, glow);
        break;
      case "shape":
        drawShapeElement(ctx, el);
        break;
      case "line":
      case "arrow":
        drawLinearElement(ctx, el);
        break;
      case "text":
        drawTextElement(ctx, el);
        break;
      case "sticky":
        drawStickyElement(ctx, el);
        break;
    }

    if (hoveredId === el.id && !selectedIds?.has(el.id)) {
      ctx.save();
      ctx.strokeStyle = "rgba(59, 130, 246, 0.5)";
      ctx.lineWidth = 1.5 / scale;
      ctx.strokeRect(b.x - 4 / scale, b.y - 4 / scale, b.w + 8 / scale, b.h + 8 / scale);
      ctx.restore();
    }
  }

  // Selection bounding box + 8 resize handles
  if (selectedIds && selectedIds.size > 0) {
    const selectedEls = elements.filter((e) => selectedIds.has(e.id));
    const selBounds = getCombinedBounds(selectedEls);
    if (selBounds) {
      ctx.save();
      ctx.strokeStyle = "#4f46e5";
      ctx.lineWidth = 1.5 / scale;
      ctx.strokeRect(selBounds.x, selBounds.y, selBounds.w, selBounds.h);

      const handleSize = 8 / scale;
      ctx.fillStyle = "#ffffff";
      for (const h of getResizeHandles(selBounds)) {
        ctx.fillRect(
          h.x - handleSize / 2,
          h.y - handleSize / 2,
          handleSize,
          handleSize
        );
        ctx.strokeRect(
          h.x - handleSize / 2,
          h.y - handleSize / 2,
          handleSize,
          handleSize
        );
      }
      ctx.restore();
    }
  }

  // Marquee selection rectangle
  if (marquee) {
    ctx.save();
    ctx.fillStyle = "rgba(79, 70, 229, 0.08)";
    ctx.strokeStyle = "#4f46e5";
    ctx.lineWidth = 1 / scale;
    ctx.fillRect(marquee.x, marquee.y, marquee.w, marquee.h);
    ctx.strokeRect(marquee.x, marquee.y, marquee.w, marquee.h);
    ctx.restore();
  }

  // Alignment snap guides
  if (snapGuides) {
    ctx.save();
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 1 / scale;
    ctx.setLineDash([4 / scale, 4 / scale]);
    if (snapGuides.x !== undefined) {
      ctx.beginPath();
      ctx.moveTo(snapGuides.x, visible.y);
      ctx.lineTo(snapGuides.x, visible.y + visible.h);
      ctx.stroke();
    }
    if (snapGuides.y !== undefined) {
      ctx.beginPath();
      ctx.moveTo(visible.x, snapGuides.y);
      ctx.lineTo(visible.x + visible.w, snapGuides.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Ephemeral laser pointer trail
  if (laserPoints && laserPoints.length > 0) {
    const now = Date.now();
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 1; i < laserPoints.length; i++) {
      const p0 = laserPoints[i - 1];
      const p1 = laserPoints[i];
      const age = now - p1.ts;
      if (age > 900) continue;
      const alpha = Math.max(0, 1 - age / 900);
      ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
      ctx.lineWidth = (4 * alpha) / scale;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    const last = laserPoints[laserPoints.length - 1];
    if (now - last.ts < 900) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(last.x, last.y, 5 / scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}
