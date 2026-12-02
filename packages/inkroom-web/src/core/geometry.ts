import type {
  AnchorSide,
  BoardElement,
  FreehandElement,
  LinearElement,
  ShapeElement,
  StickyElement,
  TextElement,
} from "./protocol";
import type { Point2D, Rect } from "./viewport";

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.w &&
    a.x + a.w >= b.x &&
    a.y <= b.y + b.h &&
    a.y + a.h >= b.y
  );
}

export function pointInRect(pt: Point2D, r: Rect, padding = 0): boolean {
  return (
    pt.x >= r.x - padding &&
    pt.x <= r.x + r.w + padding &&
    pt.y >= r.y - padding &&
    pt.y <= r.y + r.h + padding
  );
}

export function distancePointToSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function getElementBounds(el: BoardElement): Rect {
  switch (el.type) {
    case "shape":
      return { x: el.x, y: el.y, w: el.w, h: el.h };
    case "sticky":
      return { x: el.x, y: el.y, w: el.w, h: el.h };
    case "text": {
      const lines = (el.text || "Text").split("\n");
      const maxLen = Math.max(1, ...lines.map((l) => l.length));
      const w = Math.max(40, maxLen * el.fontSize * 0.62);
      const h = Math.max(el.fontSize * 1.3, lines.length * el.fontSize * 1.35);
      return { x: el.x, y: el.y, w, h };
    }
    case "line":
    case "arrow": {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [px, py] of el.points) {
        const wx = el.x + px;
        const wy = el.y + py;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
      }
      if (!Number.isFinite(minX)) return { x: el.x, y: el.y, w: 1, h: 1 };
      return {
        x: minX,
        y: minY,
        w: Math.max(1, maxX - minX),
        h: Math.max(1, maxY - minY),
      };
    }
    case "freehand": {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of el.points) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] > maxY) maxY = pt[1];
      }
      if (!Number.isFinite(minX)) return { x: el.x, y: el.y, w: 1, h: 1 };
      return {
        x: minX,
        y: minY,
        w: Math.max(1, maxX - minX),
        h: Math.max(1, maxY - minY),
      };
    }
  }
}

export function getCombinedBounds(elements: BoardElement[]): Rect | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = getElementBounds(el);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function hitTestElement(
  el: BoardElement,
  pt: Point2D,
  tolerance = 8
): boolean {
  switch (el.type) {
    case "shape":
      return hitTestShape(el, pt, tolerance);
    case "sticky":
    case "text":
      return pointInRect(pt, getElementBounds(el), tolerance);
    case "line":
    case "arrow":
      return hitTestLinear(el, pt, tolerance);
    case "freehand":
      return hitTestFreehand(el, pt, tolerance);
  }
}

function hitTestShape(el: ShapeElement, pt: Point2D, tolerance: number): boolean {
  const b = { x: el.x, y: el.y, w: el.w, h: el.h };
  if (!pointInRect(pt, b, tolerance)) return false;

  if (el.kind === "ellipse") {
    const rx = el.w / 2 + tolerance;
    const ry = el.h / 2 + tolerance;
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const nx = (pt.x - cx) / rx;
    const ny = (pt.y - cy) / ry;
    return nx * nx + ny * ny <= 1;
  }
  if (el.kind === "diamond") {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const rx = el.w / 2 + tolerance;
    const ry = el.h / 2 + tolerance;
    return Math.abs(pt.x - cx) / rx + Math.abs(pt.y - cy) / ry <= 1;
  }
  return true;
}

function hitTestLinear(el: LinearElement, pt: Point2D, tolerance: number): boolean {
  const hitDist = Math.max(tolerance, (el.stroke.width || 2) / 2 + 6);
  for (let i = 0; i < el.points.length - 1; i++) {
    const a = { x: el.x + el.points[i][0], y: el.y + el.points[i][1] };
    const b = { x: el.x + el.points[i + 1][0], y: el.y + el.points[i + 1][1] };
    if (distancePointToSegment(pt, a, b) <= hitDist) return true;
  }
  return false;
}

function hitTestFreehand(el: FreehandElement, pt: Point2D, tolerance: number): boolean {
  const b = getElementBounds(el);
  if (!pointInRect(pt, b, tolerance + 8)) return false;
  const hitDist = Math.max(tolerance, (el.stroke.width || 2) / 2 + 6);
  if (el.points.length === 1) {
    return Math.hypot(pt.x - el.points[0][0], pt.y - el.points[0][1]) <= hitDist;
  }
  for (let i = 0; i < el.points.length - 1; i++) {
    const a = { x: el.points[i][0], y: el.points[i][1] };
    const bPt = { x: el.points[i + 1][0], y: el.points[i + 1][1] };
    if (distancePointToSegment(pt, a, bPt) <= hitDist) return true;
  }
  return false;
}

export function getAnchorPoint(
  el: ShapeElement | StickyElement | TextElement,
  anchor: AnchorSide,
  toward?: Point2D
): Point2D {
  const b = getElementBounds(el);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;

  let side = anchor;
  if (side === "auto" && toward) {
    const dx = (toward.x - cx) / Math.max(1, b.w / 2);
    const dy = (toward.y - cy) / Math.max(1, b.h / 2);
    if (Math.abs(dx) >= Math.abs(dy)) {
      side = dx >= 0 ? "e" : "w";
    } else {
      side = dy >= 0 ? "s" : "n";
    }
  }

  switch (side) {
    case "n":
      return { x: cx, y: b.y };
    case "s":
      return { x: cx, y: b.y + b.h };
    case "w":
      return { x: b.x, y: cy };
    case "e":
      return { x: b.x + b.w, y: cy };
    default:
      return { x: cx, y: cy };
  }
}

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export function getResizeHandles(b: Rect): { handle: ResizeHandle; x: number; y: number }[] {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return [
    { handle: "nw", x: b.x, y: b.y },
    { handle: "n", x: cx, y: b.y },
    { handle: "ne", x: b.x + b.w, y: b.y },
    { handle: "e", x: b.x + b.w, y: cy },
    { handle: "se", x: b.x + b.w, y: b.y + b.h },
    { handle: "s", x: cx, y: b.y + b.h },
    { handle: "sw", x: b.x, y: b.y + b.h },
    { handle: "w", x: b.x, y: cy },
  ];
}
