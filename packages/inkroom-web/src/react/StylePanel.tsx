import React from "react";
import type { BoardController } from "../core/controller";
import type { DashStyle } from "../core/protocol";

const STROKE_COLORS = [
  "#0f172a",
  "#ffffff",
  "#2563eb",
  "#dc2626",
  "#059669",
  "#d97706",
  "#9333ea",
  "#38bdf8",
];

const FILL_COLORS: (string | null)[] = [
  null,
  "#ffffff",
  "#eff6ff",
  "#f0fdf4",
  "#fef3c7",
  "#fee2e2",
  "#f3e8ff",
];

export function StylePanel({
  controller,
  position = "top",
}: {
  controller: BoardController;
  position?: "top" | "bottom";
}) {
  return (
    <div
      className={`gb-panel gb-style-panel ${position === "bottom" ? "gb-style-panel--bottom" : ""}`}
      aria-label="Style options"
    >
      <div>
        <div className="gb-section-label">Stroke</div>
        <div className="gb-swatch-row">
          {STROKE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className="gb-swatch"
              style={{ background: c }}
              aria-label={`Stroke ${c}`}
              aria-pressed={controller.style.color === c}
              onClick={() => controller.setStyle({ color: c })}
            />
          ))}
        </div>
      </div>

      <div>
        <div className="gb-section-label">Fill</div>
        <div className="gb-swatch-row">
          {FILL_COLORS.map((c, idx) => (
            <button
              key={idx}
              type="button"
              className="gb-swatch"
              style={{
                background: c ?? "transparent",
                backgroundImage:
                  c === null
                    ? "linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)"
                    : undefined,
              }}
              aria-label={c ?? "No fill"}
              aria-pressed={controller.fill === c}
              onClick={() => controller.setStyle({ fill: c })}
            />
          ))}
        </div>
      </div>

      <div>
        <div className="gb-section-label">Width</div>
        <div className="gb-swatch-row">
          {[2, 4, 7].map((w) => (
            <button
              key={w}
              type="button"
              className="gb-btn"
              aria-pressed={controller.style.width === w}
              onClick={() => controller.setStyle({ width: w })}
            >
              {w}px
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="gb-section-label">Dash</div>
        <div className="gb-swatch-row">
          {(["solid", "dashed", "dotted"] as DashStyle[]).map((d) => (
            <button
              key={d}
              type="button"
              className="gb-btn"
              aria-pressed={controller.style.dash === d}
              onClick={() => controller.setStyle({ dash: d })}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {controller.selectedIds.size > 0 && (
        <div style={{ display: "flex", gap: 4 }}>
          <button
            type="button"
            className="gb-btn"
            onClick={() => controller.bringForward()}
          >
            Front
          </button>
          <button
            type="button"
            className="gb-btn"
            onClick={() => controller.sendBackward()}
          >
            Back
          </button>
          <button
            type="button"
            className="gb-btn gb-btn--danger"
            onClick={() => controller.deleteSelected()}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
