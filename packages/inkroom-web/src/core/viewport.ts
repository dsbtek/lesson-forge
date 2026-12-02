import type { Viewport } from "./protocol";

export const REFERENCE_WIDTH = 1280;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8.0;
export const MAX_COORD = 1_000_000;

export interface Point2D {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function clampCoord(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-MAX_COORD, Math.min(MAX_COORD, v));
}

export function clampViewport(vp: Viewport): Viewport {
  return {
    x: clampCoord(vp.x),
    y: clampCoord(vp.y),
    zoom: clampZoom(vp.zoom),
  };
}

/** Scale factor converting world units to CSS pixels on a canvas of width `canvasWidthPx`. */
export function worldScale(vp: Viewport, canvasWidthPx: number): number {
  const w = Math.max(1, canvasWidthPx);
  return vp.zoom * (w / REFERENCE_WIDTH);
}

export function worldToScreen(
  pt: Point2D,
  vp: Viewport,
  canvasWidthPx: number
): Point2D {
  const s = worldScale(vp, canvasWidthPx);
  return {
    x: (pt.x - vp.x) * s,
    y: (pt.y - vp.y) * s,
  };
}

export function screenToWorld(
  pt: Point2D,
  vp: Viewport,
  canvasWidthPx: number
): Point2D {
  const s = worldScale(vp, canvasWidthPx);
  return {
    x: vp.x + pt.x / s,
    y: vp.y + pt.y / s,
  };
}

export function panByScreenDelta(
  vp: Viewport,
  dxPx: number,
  dyPx: number,
  canvasWidthPx: number
): Viewport {
  const s = worldScale(vp, canvasWidthPx);
  return clampViewport({
    x: vp.x - dxPx / s,
    y: vp.y - dyPx / s,
    zoom: vp.zoom,
  });
}

/** Zoom around a fixed screen-space anchor (in CSS pixels relative to canvas top-left). */
export function zoomAtScreenPoint(
  vp: Viewport,
  anchorPx: Point2D,
  nextZoom: number,
  canvasWidthPx: number
): Viewport {
  const clampedZoom = clampZoom(nextZoom);
  const worldBefore = screenToWorld(anchorPx, vp, canvasWidthPx);
  const nextScale = clampedZoom * (Math.max(1, canvasWidthPx) / REFERENCE_WIDTH);
  return clampViewport({
    x: worldBefore.x - anchorPx.x / nextScale,
    y: worldBefore.y - anchorPx.y / nextScale,
    zoom: clampedZoom,
  });
}

/** Compute a viewport that fits `bounds` inside `(canvasWidthPx, canvasHeightPx)` with `paddingPx`. */
export function fitBoundsToViewport(
  bounds: Rect,
  canvasWidthPx: number,
  canvasHeightPx: number,
  paddingPx = 48
): Viewport {
  const cw = Math.max(1, canvasWidthPx);
  const ch = Math.max(1, canvasHeightPx);
  const availW = Math.max(40, cw - paddingPx * 2);
  const availH = Math.max(40, ch - paddingPx * 2);

  const bw = Math.max(10, bounds.w);
  const bh = Math.max(10, bounds.h);

  const scaleX = availW / bw;
  const scaleY = availH / bh;
  const targetScale = Math.min(scaleX, scaleY);
  const zoom = clampZoom(targetScale / (cw / REFERENCE_WIDTH));
  const actualScale = zoom * (cw / REFERENCE_WIDTH);

  const worldCenterX = bounds.x + bw / 2;
  const worldCenterY = bounds.y + bh / 2;

  return clampViewport({
    x: worldCenterX - cw / (2 * actualScale),
    y: worldCenterY - ch / (2 * actualScale),
    zoom,
  });
}

export function getVisibleWorldRect(
  vp: Viewport,
  canvasWidthPx: number,
  canvasHeightPx: number
): Rect {
  const s = worldScale(vp, canvasWidthPx);
  return {
    x: vp.x,
    y: vp.y,
    w: canvasWidthPx / s,
    h: canvasHeightPx / s,
  };
}
