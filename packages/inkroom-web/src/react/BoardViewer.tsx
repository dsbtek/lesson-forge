import React, { useState } from "react";
import { Whiteboard, type WhiteboardProps } from "./Whiteboard";

export interface BoardViewerProps
  extends Pick<WhiteboardProps, "wsUrl" | "theme" | "background" | "headerStart" | "onSessionEnded" | "className"> {
  showCue?: boolean;
}

export function BoardViewer({
  wsUrl,
  theme = "light",
  background = "dots",
  headerStart,
  onSessionEnded,
  className = "",
}: BoardViewerProps) {
  const [following, setFollowing] = useState(true);

  return (
    <Whiteboard
      wsUrl={wsUrl}
      role="viewer"
      theme={theme}
      background={background}
      onSessionEnded={onSessionEnded}
      className={className}
      headerStart={headerStart}
      headerEnd={
        <button
          type="button"
          className="gb-btn"
          aria-pressed={following}
          onClick={() => setFollowing((f) => !f)}
          style={{
            background: "var(--gb-toolbar-bg)",
            border: "1px solid var(--gb-border)",
          }}
        >
          {following ? "Following presenter" : "Detached (click to follow)"}
        </button>
      }
    />
  );
}
