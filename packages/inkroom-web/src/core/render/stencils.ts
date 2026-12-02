import type { StencilId } from "../protocol";

export interface StencilDef {
  id: StencilId;
  label: string;
  defaultW: number;
  defaultH: number;
  defaultFill: string;
  defaultStroke: string;
  badge: string;
}

export const SYSTEM_DESIGN_STENCILS: StencilDef[] = [
  { id: "user", label: "User / Client", defaultW: 110, defaultH: 90, defaultFill: "#eff6ff", defaultStroke: "#2563eb", badge: "USR" },
  { id: "mobile", label: "Mobile App", defaultW: 90, defaultH: 120, defaultFill: "#f0fdf4", defaultStroke: "#16a34a", badge: "MOB" },
  { id: "browser", label: "Browser", defaultW: 150, defaultH: 100, defaultFill: "#eff6ff", defaultStroke: "#0284c7", badge: "WEB" },
  { id: "server", label: "Server", defaultW: 140, defaultH: 90, defaultFill: "#f8fafc", defaultStroke: "#334155", badge: "SRV" },
  { id: "database", label: "Database", defaultW: 120, defaultH: 100, defaultFill: "#fef3c7", defaultStroke: "#d97706", badge: "DB" },
  { id: "cache", label: "Cache", defaultW: 120, defaultH: 85, defaultFill: "#fee2e2", defaultStroke: "#dc2626", badge: "CACHE" },
  { id: "queue", label: "Queue / Topic", defaultW: 150, defaultH: 75, defaultFill: "#f3e8ff", defaultStroke: "#9333ea", badge: "MQ" },
  { id: "load-balancer", label: "Load Balancer", defaultW: 150, defaultH: 85, defaultFill: "#e0e7ff", defaultStroke: "#4f46e5", badge: "LB" },
  { id: "api-gateway", label: "API Gateway", defaultW: 150, defaultH: 85, defaultFill: "#cffafe", defaultStroke: "#0891b2", badge: "GW" },
  { id: "cloud", label: "CDN / Cloud", defaultW: 160, defaultH: 100, defaultFill: "#f0f9ff", defaultStroke: "#0284c7", badge: "CDN" },
  { id: "storage", label: "Object Storage", defaultW: 130, defaultH: 95, defaultFill: "#ecfdf5", defaultStroke: "#059669", badge: "S3" },
  { id: "function", label: "Function / Lambda", defaultW: 130, defaultH: 85, defaultFill: "#fff7ed", defaultStroke: "#ea580c", badge: "fn()" },
];

export function getStencilDef(id: string): StencilDef | undefined {
  const clean = id.startsWith("stencil:") ? id.slice("stencil:".length) : id;
  return SYSTEM_DESIGN_STENCILS.find((s) => s.id === clean);
}

export function drawStencilIcon(
  ctx: CanvasRenderingContext2D,
  stencilId: StencilId,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.4, size * 0.08);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const r = size * 0.42;

  switch (stencilId) {
    case "user": {
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.35, r * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.8, r * 0.65, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      break;
    }
    case "mobile": {
      ctx.strokeRect(cx - r * 0.48, cy - r * 0.85, r * 0.96, r * 1.7);
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.6, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "browser": {
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.65, r * 1.8, r * 1.3);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.9, cy - r * 0.25);
      ctx.lineTo(cx + r * 0.9, cy - r * 0.25);
      ctx.stroke();
      break;
    }
    case "server": {
      for (const dy of [-r * 0.42, r * 0.12]) {
        ctx.strokeRect(cx - r * 0.85, cy + dy, r * 1.7, r * 0.42);
      }
      break;
    }
    case "database": {
      ctx.beginPath();
      ctx.ellipse(cx, cy - r * 0.5, r * 0.72, r * 0.26, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.72, cy - r * 0.5);
      ctx.lineTo(cx - r * 0.72, cy + r * 0.5);
      ctx.ellipse(cx, cy + r * 0.5, r * 0.72, r * 0.26, 0, Math.PI, 0, true);
      ctx.lineTo(cx + r * 0.72, cy - r * 0.5);
      ctx.stroke();
      break;
    }
    case "cache": {
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.1, cy - r * 0.85);
      ctx.lineTo(cx - r * 0.45, cy + r * 0.05);
      ctx.lineTo(cx + r * 0.05, cy + r * 0.05);
      ctx.lineTo(cx - r * 0.15, cy + r * 0.85);
      ctx.lineTo(cx + r * 0.48, cy - r * 0.1);
      ctx.lineTo(cx - r * 0.02, cy - r * 0.1);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "queue": {
      ctx.strokeRect(cx - r * 0.9, cy - r * 0.42, r * 1.8, r * 0.84);
      for (const dx of [-r * 0.3, r * 0.3]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx, cy - r * 0.42);
        ctx.lineTo(cx + dx, cy + r * 0.42);
        ctx.stroke();
      }
      break;
    }
    case "load-balancer": {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.85, cy);
      ctx.lineTo(cx - r * 0.1, cy);
      ctx.lineTo(cx + r * 0.75, cy - r * 0.55);
      ctx.moveTo(cx - r * 0.1, cy);
      ctx.lineTo(cx + r * 0.75, cy + r * 0.55);
      ctx.moveTo(cx - r * 0.1, cy);
      ctx.lineTo(cx + r * 0.75, cy);
      ctx.stroke();
      break;
    }
    case "api-gateway": {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + Math.cos(a) * r * 0.82;
        const py = cy + Math.sin(a) * r * 0.82;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "cloud": {
      ctx.beginPath();
      ctx.arc(cx - r * 0.35, cy + r * 0.1, r * 0.42, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(cx + r * 0.05, cy - r * 0.2, r * 0.45, Math.PI, Math.PI * 2);
      ctx.arc(cx + r * 0.45, cy + r * 0.1, r * 0.38, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "storage": {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.65, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.65, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.5, cy + r * 0.65);
      ctx.lineTo(cx - r * 0.5, cy + r * 0.65);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "function": {
      ctx.font = `700 ${Math.round(size * 0.52)}px ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("λ", cx, cy + 1);
      break;
    }
  }
  ctx.restore();
}
