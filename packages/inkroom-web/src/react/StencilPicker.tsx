import React from "react";
import type { BoardController } from "../core/controller";
import { SYSTEM_DESIGN_STENCILS, type StencilDef } from "../core/render/stencils";

interface Props {
  controller: BoardController;
  position?: "top" | "bottom";
  stencils?: StencilDef[];
  onPicked?: () => void;
}

export function StencilPicker({
  controller,
  position = "top",
  stencils = SYSTEM_DESIGN_STENCILS,
  onPicked,
}: Props) {
  return (
    <div
      className={`gb-panel gb-stencil-picker ${position === "bottom" ? "gb-stencil-picker--bottom" : ""}`}
      role="dialog"
      aria-label="System design stencils"
    >
      {stencils.map((st) => (
        <button
          key={st.id}
          type="button"
          className="gb-stencil-item"
          aria-pressed={controller.tool === "stencil" && controller.activeStencil === st.id}
          onClick={() => {
            controller.setActiveStencil(st.id);
            onPicked?.();
          }}
        >
          <span
            className="gb-stencil-badge"
            style={{
              background: st.defaultFill,
              color: st.defaultStroke,
              border: `1px solid ${st.defaultStroke}`,
            }}
          >
            {st.badge}
          </span>
          <span>{st.label}</span>
        </button>
      ))}
    </div>
  );
}
