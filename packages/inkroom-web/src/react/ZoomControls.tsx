import React from "react";
import type { BoardController } from "../core/controller";

export function ZoomControls({ controller }: { controller: BoardController }) {
  const pct = Math.round(controller.store.viewport.zoom * 100);
  const offScreen = controller.isContentOffScreen();

  return (
    <div className="gb-zoom-controls" role="group" aria-label="Zoom controls">
      {offScreen && (
        <button
          type="button"
          className="gb-btn gb-btn--primary"
          onClick={() => controller.zoomToFit()}
          title="Back to content"
        >
          Back to content
        </button>
      )}
      <button
        type="button"
        className="gb-btn"
        onClick={() => controller.zoomBy(1 / 1.25)}
        aria-label="Zoom out"
        title="Zoom out (Ctrl+-)"
      >
        −
      </button>
      <button
        type="button"
        className="gb-btn"
        onClick={() => controller.zoomTo(1)}
        aria-label="Reset zoom to 100%"
        title="Reset zoom (Ctrl+0)"
      >
        {pct}%
      </button>
      <button
        type="button"
        className="gb-btn"
        onClick={() => controller.zoomBy(1.25)}
        aria-label="Zoom in"
        title="Zoom in (Ctrl++)"
      >
        +
      </button>
      <button
        type="button"
        className="gb-btn"
        onClick={() => controller.zoomToFit()}
        aria-label="Zoom to fit"
        title="Fit to screen (Shift+1)"
      >
        Fit
      </button>
    </div>
  );
}
