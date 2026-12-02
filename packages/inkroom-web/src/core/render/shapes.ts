import type {
  LinearElement,
  ShapeElement,
  StencilId,
  StickyElement,
  TextElement,
} from "../protocol";
import { drawStencilIcon } from "./stencils";

function applyDash(ctx: CanvasRenderingContext2D, dash: string, width: number): void {
  if (dash === "dashed") ctx.setLineDash([Math.max(6, width * 3), Math.max(4, width * 2)]);
  else if (dash === "dotted") ctx.setLineDash([Math.max(1.5, width), Math.max(4, width * 2)]);
  else ctx.setLineDash([]);
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  fontSize: number,
  color: string,
  align: CanvasTextAlign = "center"
): void {
  if (!text) return;
  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";

  const rawLines = text.split("\n");
  const lines: string[] = [];
  for (const raw of rawLines) {
    const words = raw.split(" ");
    let line = "";
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    lines.push(line);
  }

  const lh = fontSize * 1.3;
  const startY = cy - ((lines.length - 1) * lh) / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], cx, startY + i * lh);
  }
  ctx.restore();
}

export function drawShapeElement(
  ctx: CanvasRenderingContext2D,
  el: ShapeElement
): void {
  ctx.save();
  ctx.globalAlpha = el.stroke.opacity;
  ctx.strokeStyle = el.stroke.color;
  ctx.lineWidth = el.stroke.width;
  applyDash(ctx, el.stroke.dash, el.stroke.width);

  const { x, y, w, h, kind } = el;
  const isStencil = kind.startsWith("stencil:");

  ctx.beginPath();
  if (kind === "ellipse") {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (kind === "diamond") {
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w / 2, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else if (kind === "parallelogram") {
    const skew = Math.min(24, w * 0.2);
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w - skew, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
  } else if (kind === "hexagon") {
    const inset = Math.min(24, w * 0.2);
    ctx.moveTo(x + inset, y);
    ctx.lineTo(x + w - inset, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - inset, y + h);
    ctx.lineTo(x + inset, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
  } else if (kind === "cylinder" || kind === "stencil:database") {
    const ry = Math.min(16, h * 0.18);
    ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, Math.PI, 0);
    ctx.lineTo(x + w, y + h - ry);
    ctx.ellipse(x + w / 2, y + h - ry, w / 2, ry, 0, 0, Math.PI);
    ctx.closePath();
  } else {
    const r = Math.min(el.radius ?? 10, w / 2, h / 2);
    ctx.roundRect(x, y, w, h, r);
  }

  if (el.fill && el.fill !== "transparent") {
    ctx.fillStyle = el.fill;
    ctx.fill();
  }
  ctx.stroke();

  if (kind === "cylinder" || kind === "stencil:database") {
    const ry = Math.min(16, h * 0.18);
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI);
    ctx.stroke();
  }

  if (isStencil) {
    const stencilId = kind.slice("stencil:".length) as StencilId;
    const iconSize = Math.min(34, h * 0.38, w * 0.35);
    const hasLabel = Boolean(el.label);
    const iconCy = hasLabel ? y + h * 0.36 : y + h * 0.5;
    drawStencilIcon(ctx, stencilId, x + w / 2, iconCy, iconSize, el.stroke.color);
    if (el.label) {
      drawWrappedText(
        ctx,
        el.label,
        x + w / 2,
        y + h * 0.74,
        w - 16,
        el.fontSize ?? 13,
        el.stroke.color
      );
    }
  } else if (el.label) {
    drawWrappedText(
      ctx,
      el.label,
      x + w / 2,
      y + h / 2,
      w - 16,
      el.fontSize ?? 14,
      el.stroke.color
    );
  }

  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  angle: number,
  head: string,
  size: number,
  color: string
): void {
  if (head === "none") return;
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.setLineDash([]);

  if (head === "dot") {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (head === "triangle") {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size * 1.4, -size * 0.65);
    ctx.lineTo(-size * 1.4, size * 0.65);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(-size * 1.3, -size * 0.65);
    ctx.lineTo(0, 0);
    ctx.lineTo(-size * 1.3, size * 0.65);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLinearElement(
  ctx: CanvasRenderingContext2D,
  el: LinearElement
): void {
  if (el.points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = el.stroke.opacity;
  ctx.strokeStyle = el.stroke.color;
  ctx.lineWidth = el.stroke.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  applyDash(ctx, el.stroke.dash, el.stroke.width);

  ctx.beginPath();
  ctx.moveTo(el.x + el.points[0][0], el.y + el.points[0][1]);
  for (let i = 1; i < el.points.length; i++) {
    ctx.lineTo(el.x + el.points[i][0], el.y + el.points[i][1]);
  }
  ctx.stroke();

  const headSize = Math.max(7, el.stroke.width * 3.2);
  if (el.startHead !== "none") {
    const p0 = el.points[0];
    const p1 = el.points[1];
    const ang = Math.atan2(p0[1] - p1[1], p0[0] - p1[0]);
    drawArrowHead(ctx, el.x + p0[0], el.y + p0[1], ang, el.startHead, headSize, el.stroke.color);
  }
  if (el.endHead !== "none") {
    const n = el.points.length;
    const pn = el.points[n - 1];
    const prev = el.points[n - 2];
    const ang = Math.atan2(pn[1] - prev[1], pn[0] - prev[0]);
    drawArrowHead(ctx, el.x + pn[0], el.y + pn[1], ang, el.endHead, headSize, el.stroke.color);
  }

  if (el.label) {
    const midIdx = Math.floor(el.points.length / 2);
    const a = el.points[midIdx - 1];
    const b = el.points[midIdx];
    const mx = el.x + (a[0] + b[0]) / 2;
    const my = el.y + (a[1] + b[1]) / 2;
    ctx.font = "600 12px system-ui, sans-serif";
    const tw = ctx.measureText(el.label).width + 12;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(mx - tw / 2, my - 11, tw, 22);
    ctx.fillStyle = el.stroke.color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(el.label, mx, my);
  }
  ctx.restore();
}

export function drawTextElement(
  ctx: CanvasRenderingContext2D,
  el: TextElement
): void {
  if (!el.text) return;
  ctx.save();
  ctx.globalAlpha = el.stroke.opacity;
  ctx.font = `600 ${el.fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = el.stroke.color;
  ctx.textAlign = el.align;
  ctx.textBaseline = "top";
  const lines = el.text.split("\n");
  const lh = el.fontSize * 1.35;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], el.x, el.y + i * lh);
  }
  ctx.restore();
}

export function drawStickyElement(
  ctx: CanvasRenderingContext2D,
  el: StickyElement
): void {
  ctx.save();
  ctx.globalAlpha = el.stroke.opacity;
  ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = el.fill || "#fef08a";
  ctx.beginPath();
  ctx.roundRect(el.x, el.y, el.w, el.h, 8);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = el.stroke.color || "#eab308";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (el.text) {
    drawWrappedText(
      ctx,
      el.text,
      el.x + el.w / 2,
      el.y + el.h / 2,
      el.w - 20,
      14,
      "#1e293b"
    );
  }
  ctx.restore();
}
