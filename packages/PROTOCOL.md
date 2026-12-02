# Inkroom Wire Protocol v2

`PROTOCOL_VERSION = 2`

## Coordinate System

- World coordinates are unbounded floats (`|x|, |y| <= 1_000_000`) with a uniform 1:1 aspect ratio.
- `REFERENCE_WIDTH = 1280` world units fill the viewport width at `zoom = 1.0`.
- `viewport = { x: number, y: number, zoom: number }` where `(x, y)` is the world coordinate at the top-left of the viewport and `zoom` is clamped to `[0.1, 8.0]`.
- Screen transform:
  `sx = (wx - vx) * zoom * (canvasWidthPx / 1280)`
  `sy = (wy - vy) * zoom * (canvasWidthPx / 1280)`

## Element Model

All elements share:
- `id`: string (unique within room)
- `type`: `"freehand" | "line" | "arrow" | "shape" | "text" | "sticky"`
- `x`, `y`: number (world origin)
- `rotation`: number (radians, default `0`)
- `z`: number (stacking order)
- `stroke`: `{ color: string, width: number, dash: "solid" | "dashed" | "dotted", opacity: number }`
- `fill`: `string | null`
- `locked`: boolean (optional)
- `groupId`: `string | null` (optional)
- `updatedAt`: number (epoch ms)
- `updatedBy`: `string | null` (optional)

Type-specific fields:
- `freehand`: `points: [number, number, number?][]` (world coords + optional pressure), `highlighter?: boolean`
- `line` | `arrow`: `points: [number, number][]` (relative to `x, y`), `startHead`, `endHead` (`"none" | "arrow" | "triangle" | "dot"`), `startBinding?`, `endBinding?` (`{ elementId, anchor: "auto" | "n" | "e" | "s" | "w" }`), `label?: string`
- `shape`: `kind` (`"rect" | "ellipse" | "diamond" | "cylinder" | "parallelogram" | "hexagon" | "cloud" | "document" | "stencil:<id>"`), `w`, `h`, `radius?`, `label?`, `fontSize?`
- `text`: `text`, `fontSize`, `align` (`"left" | "center" | "right"`)
- `sticky`: `w`, `h`, `text`

## Client -> Server Messages

1. `hello`: `{ type: "hello", protocol: 2, client?: { name?: string, version?: string } }`
2. `element_begin`: `{ type: "element_begin", element: BoardElement }`
3. `element_patch`: `{ type: "element_patch", id: string, patch?: object, append?: [number, number, number?][] }`
4. `element_commit`: `{ type: "element_commit", id: string }`
5. `elements_upsert`: `{ type: "elements_upsert", elements: BoardElement[] }`
6. `elements_delete`: `{ type: "elements_delete", ids: string[] }`
7. `undo`: `{ type: "undo" }`
8. `redo`: `{ type: "redo" }`
9. `clear`: `{ type: "clear" }`
10. `viewport_update`: `{ type: "viewport_update", x: number, y: number, zoom: number }`
11. `laser`: `{ type: "laser", x?: number, y?: number, end?: boolean }`
12. `cue_update`: `{ type: "cue_update", cue: object | null }`

## Server -> Client Messages

1. `state`: `{ type: "state", protocol: 2, room_id: string, elements: BoardElement[], viewport: { x, y, zoom }, can_undo: boolean, can_redo: boolean, active_cue: object | null, participants: Participant[], counts: Record<string, number>, pad_count: number, studio_count: number, viewer_count: number }`
2. Relayed edits: `element_begin`, `element_patch`, `element_commit`, `elements_upsert`, `elements_delete`, `clear`, `viewport_update`, `laser`, `cue_update`
3. `presence`: `{ type: "presence", room_id: string, participants: Participant[], counts: Record<string, number>, pad_count: number, studio_count: number, viewer_count: number }`
4. `session_ended`: `{ type: "session_ended", reason?: string }`
5. `error`: `{ type: "error", message: string, code?: string }`
