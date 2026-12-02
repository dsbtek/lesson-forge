export const PROTOCOL_VERSION = 2;

export type ElementType =
  | "freehand"
  | "line"
  | "arrow"
  | "shape"
  | "text"
  | "sticky";

export type StencilId =
  | "user"
  | "mobile"
  | "browser"
  | "server"
  | "database"
  | "cache"
  | "queue"
  | "load-balancer"
  | "api-gateway"
  | "cloud"
  | "storage"
  | "function";

export type ShapeKind =
  | "rect"
  | "ellipse"
  | "diamond"
  | "cylinder"
  | "parallelogram"
  | "hexagon"
  | "cloud"
  | "document"
  | `stencil:${StencilId}`;

export type DashStyle = "solid" | "dashed" | "dotted";
export type ArrowHead = "none" | "arrow" | "triangle" | "dot";
export type AnchorSide = "auto" | "n" | "e" | "s" | "w";

export interface StrokeStyle {
  color: string;
  width: number;
  dash: DashStyle;
  opacity: number;
}

export interface BaseElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  rotation: number;
  z: number;
  stroke: StrokeStyle;
  fill: string | null;
  locked?: boolean;
  groupId?: string | null;
  updatedAt: number;
  updatedBy?: string | null;
}

export interface FreehandElement extends BaseElement {
  type: "freehand";
  points: [number, number, number?][];
  highlighter?: boolean;
}

export interface Binding {
  elementId: string;
  anchor: AnchorSide;
}

export interface LinearElement extends BaseElement {
  type: "line" | "arrow";
  points: [number, number][];
  startHead: ArrowHead;
  endHead: ArrowHead;
  startBinding?: Binding | null;
  endBinding?: Binding | null;
  label?: string | null;
}

export interface ShapeElement extends BaseElement {
  type: "shape";
  kind: ShapeKind;
  w: number;
  h: number;
  radius?: number | null;
  label?: string | null;
  fontSize?: number | null;
}

export interface TextElement extends BaseElement {
  type: "text";
  text: string;
  fontSize: number;
  align: "left" | "center" | "right";
}

export interface StickyElement extends BaseElement {
  type: "sticky";
  w: number;
  h: number;
  text: string;
}

export type BoardElement =
  | FreehandElement
  | LinearElement
  | ShapeElement
  | TextElement
  | StickyElement;

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface LessonCue {
  title: string;
  body: string;
  section_index?: number;
  total_sections?: number;
}

export interface Participant {
  role: string;
  user_id?: string | null;
  display_name?: string | null;
}

export type ClientMessage =
  | { type: "hello"; protocol: number; client?: { name?: string; version?: string } }
  | { type: "element_begin"; element: BoardElement }
  | {
      type: "element_patch";
      id: string;
      patch?: Partial<BoardElement>;
      append?: [number, number, number?][];
    }
  | { type: "element_commit"; id: string }
  | { type: "elements_upsert"; elements: BoardElement[] }
  | { type: "elements_delete"; ids: string[] }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "clear" }
  | { type: "viewport_update"; x: number; y: number; zoom: number }
  | { type: "laser"; x?: number; y?: number; end?: boolean }
  | { type: "cue_update"; cue: LessonCue | Record<string, unknown> | null };

export type ServerMessage =
  | {
      type: "state";
      protocol: number;
      room_id: string;
      elements: BoardElement[];
      viewport: Viewport;
      can_undo: boolean;
      can_redo: boolean;
      active_cue?: LessonCue | null;
      participants: Participant[];
      counts: Record<string, number>;
      pad_count: number;
      studio_count: number;
      viewer_count: number;
    }
  | { type: "element_begin"; element: BoardElement }
  | {
      type: "element_patch";
      id: string;
      patch?: Partial<BoardElement>;
      append?: [number, number, number?][];
    }
  | { type: "element_commit"; id: string; element?: BoardElement }
  | { type: "elements_upsert"; elements: BoardElement[] }
  | { type: "elements_delete"; ids: string[] }
  | { type: "clear" }
  | { type: "viewport_update"; x: number; y: number; zoom: number }
  | { type: "laser"; x?: number; y?: number; end?: boolean }
  | { type: "cue_update"; cue: LessonCue | null }
  | {
      type: "presence";
      room_id: string;
      participants: Participant[];
      counts: Record<string, number>;
      pad_count: number;
      studio_count: number;
      viewer_count: number;
    }
  | { type: "session_ended"; reason?: string }
  | { type: "error"; message: string; code?: string };

export const DEFAULT_STROKE: StrokeStyle = {
  color: "#1e293b",
  width: 2,
  dash: "solid",
  opacity: 1,
};

export function createElementId(prefix = "el"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isServerMessage(raw: unknown): raw is ServerMessage {
  return (
    typeof raw === "object" &&
    raw !== null &&
    "type" in raw &&
    typeof (raw as { type: unknown }).type === "string"
  );
}
