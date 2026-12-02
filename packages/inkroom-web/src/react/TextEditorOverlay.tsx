import React, { useEffect, useRef, useState } from "react";
import type { BoardController, TextEditRequest } from "../core/controller";
import { worldScale, worldToScreen } from "../core/viewport";

interface Props {
  controller: BoardController;
  request: TextEditRequest;
  canvasWidthPx: number;
  onClose: () => void;
}

export function TextEditorOverlay({ controller, request, canvasWidthPx, onClose }: Props) {
  const [value, setValue] = useState(request.text);
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const vp = controller.store.viewport;
  const s = worldScale(vp, canvasWidthPx);
  const pos = worldToScreen({ x: request.worldX, y: request.worldY }, vp, canvasWidthPx);

  const commit = () => {
    controller.updateTextElement(request.elementId, value.trimEnd());
    onClose();
  };

  return (
    <textarea
      ref={ref}
      className="gb-text-overlay"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onClose();
        } else if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          commit();
        }
      }}
      style={{
        left: pos.x,
        top: pos.y,
        width: Math.max(120, request.w * s),
        height: Math.max(38, request.h * s),
        fontSize: Math.max(12, request.fontSize * s),
      }}
    />
  );
}
