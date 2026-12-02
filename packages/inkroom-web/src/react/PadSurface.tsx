import React, { useEffect, useState } from "react";
import { Whiteboard, type WhiteboardProps } from "./Whiteboard";

export interface PadSurfaceProps
  extends Omit<WhiteboardProps, "role" | "toolbarPosition"> {
  roomId?: string;
}

export function PadSurface({
  wsUrl,
  roomId,
  theme = "paper",
  background = "ruled",
  headerStart,
  headerEnd,
  ...rest
}: PadSurfaceProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen not supported
    }
  };

  return (
    <div style={{ width: "100%", height: "100dvh" }}>
      <Whiteboard
        wsUrl={wsUrl}
        role="pad"
        theme={theme}
        background={background}
        toolbarPosition="bottom"
        toolbarMode="drawer"
        headerStart={headerStart}
        headerEnd={
          <>
            {headerEnd}
            {roomId && <span className="gb-badge">Room {roomId}</span>}
            <button
              type="button"
              className="gb-btn"
              onClick={toggleFullscreen}
              style={{
                background: "var(--gb-toolbar-bg)",
                border: "1px solid var(--gb-border)",
              }}
              title="Toggle fullscreen"
            >
              {isFullscreen ? "Exit Full" : "Fullscreen"}
            </button>
          </>
        }
        {...rest}
      />
    </div>
  );
}
