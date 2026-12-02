import { getCombinedBounds } from "./geometry";
import {
  PROTOCOL_VERSION,
  type BoardElement,
  type LinearElement,
  type ShapeElement,
  type StickyElement,
  type TextElement,
} from "./protocol";
import { renderScene } from "./render/renderer";

export interface InkroomSceneFile {
  format: "inkroom-scene";
  protocol: number;
  exportedAt: string;
  elements: BoardElement[];
}

export function sceneToJSON(elements: BoardElement[]): string {
  const file: InkroomSceneFile = {
    format: "inkroom-scene",
    protocol: PROTOCOL_VERSION,
    exportedAt: new Date().toISOString(),
    elements,
  };
  return JSON.stringify(file, null, 2);
}

export function sceneFromJSON(raw: string): BoardElement[] {
  const parsed = JSON.parse(raw) as Partial<InkroomSceneFile> | BoardElement[];
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.elements)) return parsed.elements;
  throw new Error("Invalid Inkroom scene JSON");
}

export function sceneToPNGDataUrl(
  elements: BoardElement[],
  options: { padding?: number; scale?: number; background?: string } = {}
): string | null {
  if (typeof document === "undefined") return null;
  const bounds = getCombinedBounds(elements) ?? { x: 0, y: 0, w: 800, h: 600 };
  const pad = options.padding ?? 40;
  const scale = options.scale ?? 2;
  const w = Math.max(100, Math.round((bounds.w + pad * 2) * scale));
  const h = Math.max(100, Math.round((bounds.h + pad * 2) * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = options.background ?? "#ffffff";
  ctx.fillRect(0, 0, w, h);

  // Render at 1280 reference width scaled to match `scale`
  const vp = {
    x: bounds.x - pad,
    y: bounds.y - pad,
    zoom: (1280 / w) * scale,
  };
  renderScene(ctx, elements, vp, w, h, { background: "blank" });
  return canvas.toDataURL("image/png");
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function dashAttr(dash: string): string {
  if (dash === "dashed") return ' stroke-dasharray="8 6"';
  if (dash === "dotted") return ' stroke-dasharray="2 5"';
  return "";
}

function elementToSvgNode(el: BoardElement): string {
  const stroke = `stroke="${escapeXml(el.stroke.color)}" stroke-width="${el.stroke.width}" stroke-opacity="${el.stroke.opacity}"${dashAttr(el.stroke.dash)}`;
  const fill = el.fill ? `fill="${escapeXml(el.fill)}"` : 'fill="none"';

  switch (el.type) {
    case "freehand": {
      if (el.points.length === 0) return "";
      const d = el.points
        .map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
        .join(" ");
      const op = el.highlighter ? el.stroke.opacity * 0.4 : el.stroke.opacity;
      return `<path id="${escapeXml(el.id)}" d="${d}" fill="none" stroke="${escapeXml(el.stroke.color)}" stroke-width="${el.stroke.width}" stroke-opacity="${op}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    case "line":
    case "arrow": {
      const l = el as LinearElement;
      const d = l.points
        .map(
          ([px, py], i) =>
            `${i === 0 ? "M" : "L"}${(l.x + px).toFixed(1)} ${(l.y + py).toFixed(1)}`
        )
        .join(" ");
      return `<path id="${escapeXml(l.id)}" d="${d}" fill="none" ${stroke} stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    case "shape": {
      const s = el as ShapeElement;
      const label = s.label
        ? `<text x="${s.x + s.w / 2}" y="${s.y + s.h / 2}" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-size="${s.fontSize ?? 14}" fill="${escapeXml(s.stroke.color)}">${escapeXml(s.label)}</text>`
        : "";
      if (s.kind === "ellipse") {
        return `<g id="${escapeXml(s.id)}"><ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${s.w / 2}" ry="${s.h / 2}" ${fill} ${stroke}/>${label}</g>`;
      }
      if (s.kind === "diamond") {
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        const pts = `${cx},${s.y} ${s.x + s.w},${cy} ${cx},${s.y + s.h} ${s.x},${cy}`;
        return `<g id="${escapeXml(s.id)}"><polygon points="${pts}" ${fill} ${stroke}/>${label}</g>`;
      }
      return `<g id="${escapeXml(s.id)}"><rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.radius ?? 8}" ${fill} ${stroke}/>${label}</g>`;
    }
    case "sticky": {
      const st = el as StickyElement;
      return `<g id="${escapeXml(st.id)}"><rect x="${st.x}" y="${st.y}" width="${st.w}" height="${st.h}" rx="6" fill="${escapeXml(st.fill || "#fef08a")}" ${stroke}/><text x="${st.x + 12}" y="${st.y + 24}" font-family="sans-serif" font-size="14" fill="#1e293b">${escapeXml(st.text)}</text></g>`;
    }
    case "text": {
      const t = el as TextElement;
      return `<text id="${escapeXml(t.id)}" x="${t.x}" y="${t.y + t.fontSize}" font-family="sans-serif" font-size="${t.fontSize}" fill="${escapeXml(t.stroke.color)}">${escapeXml(t.text)}</text>`;
    }
  }
}

export function sceneToSVG(elements: BoardElement[], padding = 32): string {
  const bounds = getCombinedBounds(elements) ?? { x: 0, y: 0, w: 400, h: 300 };
  const vx = bounds.x - padding;
  const vy = bounds.y - padding;
  const vw = bounds.w + padding * 2;
  const vh = bounds.h + padding * 2;
  const body = elements.map(elementToSvgNode).join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}">\n  ${body}\n</svg>`;
}
