# inkroom

Plug-and-play infinite-canvas collaborative diagramming & virtual glass board (`core` + `react` components + plain CSS).

- **Wire Protocol:** v2 (`PROTOCOL_VERSION = 2`)
- **Zero runtime dependencies** (built-in QR encoder, quadratic ink smoothing, PNG/SVG/JSON export).
- **No Tailwind required** — ships `inkroom/styles.css` themed via `--gb-*` CSS variables.

## Installation

```bash
npm install inkroom
```

## Quick Start (React)

```tsx
import "inkroom/styles.css";
import { Whiteboard } from "inkroom/react";

export function App() {
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <Whiteboard
        wsUrl="wss://your-api.example.com/board/ws/ROOM1?role=editor" // omit for local-only mode
        theme="light" // "light" | "dark" | "paper" | "glass"
        background="dots" // "dots" | "grid" | "ruled" | "blank"
        stencils="system-design"
      />
    </div>
  );
}
```

## Vanilla JS / Any Framework (`BoardController`)

```ts
import "inkroom/styles.css";
import { BoardController, BoardClient } from "inkroom";

const board = new BoardController(canvasEl, {
  client: new BoardClient({ url: "wss://your-api.example.com/board/ws/ROOM1?role=editor" }),
  background: "dots",
});
board.setTool("arrow");
board.zoomToFit();
```

## Components

- `<Whiteboard />`: Full diagramming editor (Select, Pan, Pen, Highlighter, Eraser, Line, Arrow with shape binding, Rectangle, Ellipse, Diamond, Text, Sticky Note, 12 System-Design Stencils, Laser Pointer).
- `<PadSurface />`: Mobile/tablet touch preset with bottom toolbar, ruled paper, and fullscreen toggle.
- `<StudioCompositor />`: Webcam + glowing glass-board compositor with calibration, WebM recording, PNG snapshot, QR pairing, and cue overlay.
- `<BoardViewer />`: Read-only live viewer with follow/detach toggle and zoom.

## Theming (`--gb-*` CSS Variables)

Override any variable on `.gb-root`:
`--gb-bg`, `--gb-surface`, `--gb-surface-alt`, `--gb-border`, `--gb-ink`, `--gb-ink-muted`, `--gb-accent`, `--gb-accent-ink`, `--gb-accent-soft`, `--gb-toolbar-bg`, `--gb-shadow`, `--gb-radius`, `--gb-font`.

## Keyboard Shortcuts

- `V` Select · `H` Hand/Pan · `P` Pen · `I` Highlighter · `E` Eraser · `L` Line · `A` Arrow · `R` Rect · `O` Ellipse · `D` Diamond · `T` Text · `N` Sticky · `S` Stencils · `K` Laser
- `Space` + drag: Pan · `Ctrl/Cmd` + wheel or pinch: Zoom (`10%–800%`)
- `Ctrl/Cmd + Z` / `Shift + Z`: Undo / Redo · `Ctrl/Cmd + D`: Duplicate · `Ctrl/Cmd + C / V`: Copy / Paste
