import type { BoardClient } from "./client";
import { sceneFromJSON, sceneToJSON, sceneToPNGDataUrl, sceneToSVG } from "./export";
import {
  getAnchorPoint,
  getCombinedBounds,
  getElementBounds,
  getResizeHandles,
  hitTestElement,
  rectsIntersect,
  type ResizeHandle,
} from "./geometry";
import { LocalHistory } from "./history-local";
import {
  DEFAULT_STROKE,
  createElementId,
  type ArrowHead,
  type Binding,
  type BoardElement,
  type FreehandElement,
  type LessonCue,
  type LinearElement,
  type ShapeElement,
  type ShapeKind,
  type StencilId,
  type StickyElement,
  type StrokeStyle,
  type TextElement,
  type Viewport,
} from "./protocol";
import type { BackgroundStyle } from "./render/background";
import { renderScene, type LaserPoint } from "./render/renderer";
import { getStencilDef } from "./render/stencils";
import { isBindable, recomputeBoundConnectors } from "./scene/bindings";
import { SceneStore } from "./scene/store";
import {
  clampViewport,
  fitBoundsToViewport,
  panByScreenDelta,
  screenToWorld,
  worldScale,
  zoomAtScreenPoint,
  type Point2D,
  type Rect,
} from "./viewport";

export type ToolId =
  | "select"
  | "hand"
  | "pen"
  | "highlighter"
  | "eraser"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "diamond"
  | "text"
  | "sticky"
  | "stencil"
  | "laser";

export type ThemeId = "light" | "dark" | "paper" | "glass";

export interface BoardControllerOptions {
  client?: BoardClient;
  background?: BackgroundStyle;
  theme?: ThemeId;
  readOnly?: boolean;
  followViewport?: boolean;
  canDriveViewport?: boolean;
  initialElements?: BoardElement[];
  glow?: boolean;
}

export interface TextEditRequest {
  elementId: string;
  worldX: number;
  worldY: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  kind: "text" | "sticky" | "shape" | "linear";
}

type ControllerListener = () => void;

export class BoardController {
  readonly store = new SceneStore();
  readonly localHistory = new LocalHistory();
  readonly client?: BoardClient;

  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;

  tool: ToolId = "pen";
  activeStencil: StencilId = "server";
  style: StrokeStyle = { ...DEFAULT_STROKE };
  fill: string | null = "#ffffff";
  startHead: ArrowHead = "none";
  endHead: ArrowHead = "triangle";
  background: BackgroundStyle;
  theme: ThemeId;
  readOnly: boolean;
  followViewport: boolean;
  canDriveViewport: boolean;
  glow: boolean;

  selectedIds = new Set<string>();
  hoveredId: string | null = null;
  connected = false;

  private activePointers = new Map<number, Point2D>();
  private pinchStartDist: number | null = null;
  private pinchStartZoom = 1;
  private spacePanning = false;
  private isPanning = false;
  private panLastPx: Point2D | null = null;

  // Tool interaction state
  private activeDraftId: string | null = null;
  private draftOriginWorld: Point2D | null = null;
  private dragMode: "none" | "move" | "resize" | "marquee" = "none";
  private dragStartWorld: Point2D | null = null;
  private dragInitialSnapshots = new Map<string, BoardElement>();
  private activeResizeHandle: ResizeHandle | null = null;
  private dragInitialBounds: Rect | null = null;
  private marqueeRect: Rect | null = null;
  private snapGuides: { x?: number; y?: number } = {};
  private laserPoints: LaserPoint[] = [];
  private clipboard: BoardElement[] = [];

  private listeners = new Set<ControllerListener>();
  private textEditHandler?: (req: TextEditRequest) => void;
  private sessionEndedHandler?: (reason?: string) => void;
  private changeHandler?: (elements: BoardElement[]) => void;

  constructor(canvas?: HTMLCanvasElement | null, options: BoardControllerOptions = {}) {
    this.client = options.client;
    this.background = options.background ?? "dots";
    this.theme = options.theme ?? "light";
    this.readOnly = options.readOnly ?? false;
    this.followViewport = options.followViewport ?? true;
    this.canDriveViewport = options.canDriveViewport ?? !this.readOnly;
    this.glow = options.glow ?? this.theme === "glass";

    if (options.initialElements) {
      this.store.upsertLocal(options.initialElements);
    }

    if (this.client) {
      this.client.on("open", () => {
        this.connected = true;
        this.emit();
      });
      this.client.on("close", () => {
        this.connected = false;
        this.emit();
      });
      this.client.on("message", (msg) => {
        if (msg.type === "laser") {
          if (msg.end) {
            this.laserPoints = [];
          } else if (typeof msg.x === "number" && typeof msg.y === "number") {
            this.laserPoints.push({ x: msg.x, y: msg.y, ts: Date.now() });
          }
          return;
        }
        if (msg.type === "session_ended") {
          this.sessionEndedHandler?.(msg.reason);
          return;
        }
        this.store.applyServerMessage(msg, { followViewport: this.followViewport });
        this.changeHandler?.(this.store.orderedElements());
        this.emit();
      });
    }

    this.store.subscribe(() => this.emit());
    if (canvas) this.attach(canvas);
  }

  subscribe(fn: ControllerListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  onTextEdit(fn: (req: TextEditRequest) => void): void {
    this.textEditHandler = fn;
  }

  onSessionEnded(fn: (reason?: string) => void): void {
    this.sessionEndedHandler = fn;
  }

  onChange(fn: (elements: BoardElement[]) => void): void {
    this.changeHandler = fn;
  }

  attach(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    const syncSize = () => {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (this.canvas.width !== nextW || this.canvas.height !== nextH) {
        this.canvas.width = nextW;
        this.canvas.height = nextH;
      }
    };
    syncSize();
    this.resizeObserver = new ResizeObserver(syncSize);
    this.resizeObserver.observe(canvas);

    const onDown = (e: PointerEvent) => this.handlePointerDown(e);
    const onMove = (e: PointerEvent) => this.handlePointerMove(e);
    const onUp = (e: PointerEvent) => this.handlePointerUp(e);
    const onWheel = (e: WheelEvent) => this.handleWheel(e);
    const onDblClick = (e: MouseEvent) => this.handleDoubleClick(e);

    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDblClick);

    const loop = () => {
      this.drawFrame();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);

    return () => {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.resizeObserver?.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDblClick);
      this.canvas = null;
    };
  }

  private canvasCssSize(): { w: number; h: number } {
    if (!this.canvas) return { w: 1280, h: 720 };
    const rect = this.canvas.getBoundingClientRect();
    return { w: Math.max(1, rect.width), h: Math.max(1, rect.height) };
  }

  drawFrame(): void {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.width / dpr;
    const cssH = this.canvas.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Prune expired laser points
    const now = Date.now();
    if (this.laserPoints.length > 0) {
      this.laserPoints = this.laserPoints.filter((p) => now - p.ts < 950);
    }

    renderScene(ctx, this.store.orderedWithPreviews(), this.store.viewport, cssW, cssH, {
      background: this.background,
      theme: this.theme,
      glow: this.glow,
      selectedIds: this.selectedIds,
      hoveredId: this.hoveredId,
      marquee: this.marqueeRect,
      snapGuides: this.snapGuides,
      laserPoints: this.laserPoints,
    });
    ctx.restore();
  }

  setTool(tool: ToolId): void {
    this.tool = tool;
    if (tool !== "select") this.selectedIds.clear();
    this.emit();
  }

  setActiveStencil(stencil: StencilId): void {
    this.activeStencil = stencil;
    this.tool = "stencil";
    this.emit();
  }

  setStyle(patch: Partial<StrokeStyle> & { fill?: string | null; startHead?: ArrowHead; endHead?: ArrowHead }): void {
    if (patch.fill !== undefined) this.fill = patch.fill;
    if (patch.startHead !== undefined) this.startHead = patch.startHead;
    if (patch.endHead !== undefined) this.endHead = patch.endHead;
    const strokePatch: Partial<StrokeStyle> = {};
    if (patch.color !== undefined) strokePatch.color = patch.color;
    if (patch.width !== undefined) strokePatch.width = patch.width;
    if (patch.dash !== undefined) strokePatch.dash = patch.dash;
    if (patch.opacity !== undefined) strokePatch.opacity = patch.opacity;
    this.style = { ...this.style, ...strokePatch };

    if (!this.readOnly && this.selectedIds.size > 0) {
      const updates: BoardElement[] = [];
      const before: Record<string, BoardElement | null> = {};
      const after: Record<string, BoardElement | null> = {};
      for (const id of this.selectedIds) {
        const cur = this.store.elements.get(id);
        if (!cur) continue;
        before[id] = cur;
        const next: BoardElement = {
          ...cur,
          stroke: { ...cur.stroke, ...strokePatch },
          fill: patch.fill !== undefined ? patch.fill : cur.fill,
          ...(cur.type === "line" || cur.type === "arrow"
            ? {
                startHead: patch.startHead ?? cur.startHead,
                endHead: patch.endHead ?? cur.endHead,
              }
            : {}),
          updatedAt: Date.now(),
        } as BoardElement;
        after[id] = next;
        updates.push(next);
      }
      if (updates.length > 0) {
        this.commitUpsert(updates, before, after);
      }
    }
    this.emit();
  }

  setBackground(bg: BackgroundStyle): void {
    this.background = bg;
    this.emit();
  }

  setTheme(theme: ThemeId): void {
    this.theme = theme;
    this.glow = theme === "glass";
    this.emit();
  }

  setFollowViewport(follow: boolean): void {
    this.followViewport = follow;
    this.emit();
  }

  setSpacePanning(active: boolean): void {
    this.spacePanning = active;
    this.emit();
  }

  get canUndo(): boolean {
    return this.client ? this.store.canUndo : this.localHistory.canUndo;
  }

  get canRedo(): boolean {
    return this.client ? this.store.canRedo : this.localHistory.canRedo;
  }

  undo(): void {
    if (this.readOnly) return;
    if (this.client?.isConnected) {
      this.client.send({ type: "undo" });
    } else {
      const op = this.localHistory.popUndo();
      if (!op) return;
      this.applyLocalSnapshot(op.before);
    }
  }

  redo(): void {
    if (this.readOnly) return;
    if (this.client?.isConnected) {
      this.client.send({ type: "redo" });
    } else {
      const op = this.localHistory.popRedo();
      if (!op) return;
      this.applyLocalSnapshot(op.after);
    }
  }

  clear(): void {
    if (this.readOnly) return;
    if (this.client?.isConnected) {
      this.client.send({ type: "clear" });
    } else {
      const before: Record<string, BoardElement | null> = {};
      const after: Record<string, BoardElement | null> = {};
      for (const [id, el] of this.store.elements) {
        before[id] = el;
        after[id] = null;
      }
      this.localHistory.push({ before, after });
      this.store.clearLocal();
      this.store.viewport = { x: 0, y: 0, zoom: 1 };
    }
    this.selectedIds.clear();
    this.emit();
  }

  deleteSelected(): void {
    if (this.readOnly || this.selectedIds.size === 0) return;
    const ids = Array.from(this.selectedIds);
    const before: Record<string, BoardElement | null> = {};
    const after: Record<string, BoardElement | null> = {};
    for (const id of ids) {
      before[id] = this.store.elements.get(id) ?? null;
      after[id] = null;
    }
    this.store.deleteLocal(ids);
    if (this.client?.isConnected) {
      this.client.send({ type: "elements_delete", ids });
    } else {
      this.localHistory.push({ before, after });
    }
    this.selectedIds.clear();
    this.changeHandler?.(this.store.orderedElements());
    this.emit();
  }

  duplicateSelected(): void {
    if (this.readOnly || this.selectedIds.size === 0) return;
    const clones: BoardElement[] = [];
    const before: Record<string, BoardElement | null> = {};
    const after: Record<string, BoardElement | null> = {};
    let z = this.store.nextZ();
    for (const id of this.selectedIds) {
      const src = this.store.elements.get(id);
      if (!src) continue;
      const cloneId = createElementId(src.type);
      const clone: BoardElement = {
        ...JSON.parse(JSON.stringify(src)),
        id: cloneId,
        x: src.x + 28,
        y: src.y + 28,
        z: z++,
        updatedAt: Date.now(),
      };
      clones.push(clone);
      before[cloneId] = null;
      after[cloneId] = clone;
    }
    if (clones.length > 0) {
      this.commitUpsert(clones, before, after);
      this.selectedIds = new Set(clones.map((c) => c.id));
      this.emit();
    }
  }

  copySelected(): void {
    this.clipboard = Array.from(this.selectedIds)
      .map((id) => this.store.elements.get(id))
      .filter((e): e is BoardElement => Boolean(e))
      .map((e) => JSON.parse(JSON.stringify(e)) as BoardElement);
  }

  pasteClipboard(): void {
    if (this.readOnly || this.clipboard.length === 0) return;
    const clones: BoardElement[] = [];
    const before: Record<string, BoardElement | null> = {};
    const after: Record<string, BoardElement | null> = {};
    let z = this.store.nextZ();
    for (const src of this.clipboard) {
      const cloneId = createElementId(src.type);
      const clone: BoardElement = {
        ...JSON.parse(JSON.stringify(src)),
        id: cloneId,
        x: src.x + 36,
        y: src.y + 36,
        z: z++,
        updatedAt: Date.now(),
      };
      clones.push(clone);
      before[cloneId] = null;
      after[cloneId] = clone;
    }
    this.commitUpsert(clones, before, after);
    this.selectedIds = new Set(clones.map((c) => c.id));
    this.emit();
  }

  bringForward(): void {
    if (this.readOnly || this.selectedIds.size === 0) return;
    let z = this.store.nextZ();
    const updates: BoardElement[] = [];
    const before: Record<string, BoardElement | null> = {};
    const after: Record<string, BoardElement | null> = {};
    for (const id of this.selectedIds) {
      const el = this.store.elements.get(id);
      if (!el) continue;
      before[id] = el;
      const next = { ...el, z: z++, updatedAt: Date.now() };
      after[id] = next;
      updates.push(next);
    }
    this.commitUpsert(updates, before, after);
  }

  sendBackward(): void {
    if (this.readOnly || this.selectedIds.size === 0) return;
    let z = this.store.minZ();
    const updates: BoardElement[] = [];
    const before: Record<string, BoardElement | null> = {};
    const after: Record<string, BoardElement | null> = {};
    for (const id of this.selectedIds) {
      const el = this.store.elements.get(id);
      if (!el) continue;
      before[id] = el;
      const next = { ...el, z: z--, updatedAt: Date.now() };
      after[id] = next;
      updates.push(next);
    }
    this.commitUpsert(updates, before, after);
  }

  zoomTo(nextZoom: number, anchorPx?: Point2D): void {
    const { w, h } = this.canvasCssSize();
    const anchor = anchorPx ?? { x: w / 2, y: h / 2 };
    const nextVp = zoomAtScreenPoint(this.store.viewport, anchor, nextZoom, w);
    this.updateViewport(nextVp);
  }

  zoomBy(factor: number, anchorPx?: Point2D): void {
    this.zoomTo(this.store.viewport.zoom * factor, anchorPx);
  }

  zoomToFit(): void {
    const { w, h } = this.canvasCssSize();
    const bounds = getCombinedBounds(this.store.orderedElements());
    if (!bounds) {
      this.updateViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    this.updateViewport(fitBoundsToViewport(bounds, w, h, 48));
  }

  isContentOffScreen(): boolean {
    const els = this.store.orderedElements();
    if (els.length === 0) return false;
    const bounds = getCombinedBounds(els);
    if (!bounds) return false;
    const { w, h } = this.canvasCssSize();
    const scale = worldScale(this.store.viewport, w);
    const vis: Rect = {
      x: this.store.viewport.x,
      y: this.store.viewport.y,
      w: w / scale,
      h: h / scale,
    };
    return !rectsIntersect(vis, bounds);
  }

  updateTextElement(id: string, text: string): void {
    if (this.readOnly) return;
    const cur = this.store.elements.get(id);
    if (!cur) return;
    const next = { ...cur, updatedAt: Date.now() } as BoardElement;
    if (next.type === "text" || next.type === "sticky") {
      next.text = text;
    } else if (next.type === "shape" || next.type === "line" || next.type === "arrow") {
      next.label = text;
    }
    this.commitUpsert([next], { [id]: cur }, { [id]: next });
  }

  sendCue(cue: LessonCue | null): void {
    this.store.activeCue = cue;
    this.client?.send({ type: "cue_update", cue });
    this.emit();
  }

  exportJSON(): string {
    return sceneToJSON(this.store.orderedElements());
  }

  importJSON(raw: string): void {
    if (this.readOnly) return;
    const elements = sceneFromJSON(raw);
    const before: Record<string, BoardElement | null> = {};
    const after: Record<string, BoardElement | null> = {};
    for (const el of elements) {
      before[el.id] = this.store.elements.get(el.id) ?? null;
      after[el.id] = el;
    }
    this.commitUpsert(elements, before, after);
  }

  exportPNG(): string | null {
    return sceneToPNGDataUrl(this.store.orderedElements());
  }

  exportSVG(): string {
    return sceneToSVG(this.store.orderedElements());
  }

  private updateViewport(vp: Viewport): void {
    this.store.viewport = clampViewport(vp);
    if (this.canDriveViewport && this.client?.isConnected) {
      this.client.send({
        type: "viewport_update",
        x: this.store.viewport.x,
        y: this.store.viewport.y,
        zoom: this.store.viewport.zoom,
      });
    }
    this.emit();
  }

  private commitUpsert(
    elements: BoardElement[],
    before: Record<string, BoardElement | null>,
    after: Record<string, BoardElement | null>
  ): void {
    if (elements.length === 0) return;
    this.store.upsertLocal(elements);
    if (this.client?.isConnected) {
      this.client.send({ type: "elements_upsert", elements });
    } else {
      this.localHistory.push({ before, after });
    }
    this.changeHandler?.(this.store.orderedElements());
    this.emit();
  }

  private applyLocalSnapshot(snap: Record<string, BoardElement | null>): void {
    const upserts: BoardElement[] = [];
    const deletes: string[] = [];
    for (const [id, el] of Object.entries(snap)) {
      if (el) upserts.push(el);
      else deletes.push(id);
    }
    if (upserts.length) this.store.upsertLocal(upserts);
    if (deletes.length) this.store.deleteLocal(deletes);
    this.changeHandler?.(this.store.orderedElements());
    this.emit();
  }

  private pointerCssPos(e: { clientX: number; clientY: number }): Point2D {
    if (!this.canvas) return { x: 0, y: 0 };
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private findTopElementAt(worldPt: Point2D): BoardElement | undefined {
    const ordered = this.store.orderedElements();
    const tol = 8 / worldScale(this.store.viewport, this.canvasCssSize().w);
    for (let i = ordered.length - 1; i >= 0; i--) {
      if (hitTestElement(ordered[i], worldPt, tol)) {
        return ordered[i];
      }
    }
    return undefined;
  }

  private findBindableAt(worldPt: Point2D): { element: BoardElement; anchorPt: Point2D; binding: Binding } | null {
    const ordered = this.store.orderedElements();
    for (let i = ordered.length - 1; i >= 0; i--) {
      const el = ordered[i];
      if (!isBindable(el)) continue;
      if (hitTestElement(el, worldPt, 14)) {
        const anchorPt = getAnchorPoint(el, "auto", worldPt);
        return {
          element: el,
          anchorPt,
          binding: { elementId: el.id, anchor: "auto" },
        };
      }
    }
    return null;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvas) return;
    const cssPt = this.pointerCssPos(e);
    this.activePointers.set(e.pointerId, cssPt);

    // Two-finger pinch/pan
    if (this.activePointers.size >= 2) {
      this.cancelActiveDraft();
      const pts = Array.from(this.activePointers.values());
      this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.pinchStartZoom = this.store.viewport.zoom;
      this.panLastPx = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      return;
    }

    if (e.button === 1 || this.tool === "hand" || this.spacePanning || this.readOnly) {
      this.isPanning = true;
      this.panLastPx = cssPt;
      return;
    }

    const { w } = this.canvasCssSize();
    const worldPt = screenToWorld(cssPt, this.store.viewport, w);

    if (this.tool === "laser") {
      this.laserPoints.push({ x: worldPt.x, y: worldPt.y, ts: Date.now() });
      this.client?.send({ type: "laser", x: worldPt.x, y: worldPt.y });
      this.activeDraftId = "__laser__";
      return;
    }

    if (this.tool === "eraser") {
      this.activeDraftId = "__eraser__";
      const hit = this.findTopElementAt(worldPt);
      if (hit) {
        this.selectedIds = new Set([hit.id]);
        this.deleteSelected();
      }
      return;
    }

    if (this.tool === "select") {
      // Check resize handle on current selection first
      if (this.selectedIds.size > 0) {
        const selEls = Array.from(this.selectedIds)
          .map((id) => this.store.elements.get(id))
          .filter((el): el is BoardElement => Boolean(el));
        const b = getCombinedBounds(selEls);
        if (b) {
          const tol = 10 / worldScale(this.store.viewport, w);
          for (const h of getResizeHandles(b)) {
            if (Math.hypot(worldPt.x - h.x, worldPt.y - h.y) <= tol) {
              this.dragMode = "resize";
              this.activeResizeHandle = h.handle;
              this.dragStartWorld = worldPt;
              this.dragInitialBounds = b;
              this.dragInitialSnapshots.clear();
              for (const el of selEls) {
                this.dragInitialSnapshots.set(el.id, JSON.parse(JSON.stringify(el)));
              }
              return;
            }
          }
        }
      }

      const hit = this.findTopElementAt(worldPt);
      if (hit) {
        if (e.shiftKey) {
          if (this.selectedIds.has(hit.id)) this.selectedIds.delete(hit.id);
          else this.selectedIds.add(hit.id);
        } else if (!this.selectedIds.has(hit.id)) {
          this.selectedIds = new Set([hit.id]);
        }
        this.dragMode = "move";
        this.dragStartWorld = worldPt;
        this.dragInitialSnapshots.clear();
        for (const id of this.selectedIds) {
          const el = this.store.elements.get(id);
          if (el) this.dragInitialSnapshots.set(id, JSON.parse(JSON.stringify(el)));
        }
        this.emit();
      } else {
        if (!e.shiftKey) this.selectedIds.clear();
        this.dragMode = "marquee";
        this.dragStartWorld = worldPt;
        this.marqueeRect = { x: worldPt.x, y: worldPt.y, w: 0, h: 0 };
        this.emit();
      }
      return;
    }

    if (this.tool === "text") {
      const id = createElementId("txt");
      const el: TextElement = {
        id,
        type: "text",
        x: worldPt.x,
        y: worldPt.y,
        rotation: 0,
        z: this.store.nextZ(),
        stroke: { ...this.style },
        fill: null,
        text: "",
        fontSize: 20,
        align: "left",
        updatedAt: Date.now(),
      };
      this.commitUpsert([el], { [id]: null }, { [id]: el });
      this.selectedIds = new Set([id]);
      this.textEditHandler?.({
        elementId: id,
        worldX: el.x,
        worldY: el.y,
        w: 220,
        h: 40,
        text: "",
        fontSize: el.fontSize,
        kind: "text",
      });
      return;
    }

    if (this.tool === "sticky") {
      const id = createElementId("stk");
      const el: StickyElement = {
        id,
        type: "sticky",
        x: worldPt.x - 80,
        y: worldPt.y - 60,
        w: 160,
        h: 120,
        rotation: 0,
        z: this.store.nextZ(),
        stroke: { color: "#ca8a04", width: 1.5, dash: "solid", opacity: 1 },
        fill: "#fef08a",
        text: "",
        updatedAt: Date.now(),
      };
      this.commitUpsert([el], { [id]: null }, { [id]: el });
      this.selectedIds = new Set([id]);
      this.textEditHandler?.({
        elementId: id,
        worldX: el.x,
        worldY: el.y,
        w: el.w,
        h: el.h,
        text: "",
        fontSize: 14,
        kind: "sticky",
      });
      return;
    }

    if (this.tool === "pen" || this.tool === "highlighter") {
      const id = createElementId("ink");
      const isHi = this.tool === "highlighter";
      const el: FreehandElement = {
        id,
        type: "freehand",
        x: worldPt.x,
        y: worldPt.y,
        rotation: 0,
        z: this.store.nextZ(),
        stroke: {
          ...this.style,
          width: isHi ? Math.max(14, this.style.width * 4) : this.style.width,
        },
        fill: null,
        points: [[worldPt.x, worldPt.y, e.pressure || 0.5]],
        highlighter: isHi,
        updatedAt: Date.now(),
      };
      this.activeDraftId = id;
      this.store.beginLocal(el);
      this.client?.send({ type: "element_begin", element: el });
      return;
    }

    if (this.tool === "line" || this.tool === "arrow") {
      const id = createElementId(this.tool);
      const bound = this.findBindableAt(worldPt);
      const startPt = bound ? bound.anchorPt : worldPt;
      const el: LinearElement = {
        id,
        type: this.tool,
        x: startPt.x,
        y: startPt.y,
        points: [
          [0, 0],
          [1, 0],
        ],
        rotation: 0,
        z: this.store.nextZ(),
        stroke: { ...this.style },
        fill: null,
        startHead: this.tool === "arrow" ? this.startHead : "none",
        endHead: this.tool === "arrow" ? this.endHead : "none",
        startBinding: bound ? bound.binding : null,
        endBinding: null,
        updatedAt: Date.now(),
      };
      this.activeDraftId = id;
      this.draftOriginWorld = startPt;
      this.store.beginLocal(el);
      this.client?.send({ type: "element_begin", element: el });
      return;
    }

    if (
      this.tool === "rect" ||
      this.tool === "ellipse" ||
      this.tool === "diamond" ||
      this.tool === "stencil"
    ) {
      const id = createElementId("shp");
      const stencilDef = this.tool === "stencil" ? getStencilDef(this.activeStencil) : undefined;
      const kind: ShapeKind =
        this.tool === "stencil" ? `stencil:${this.activeStencil}` : this.tool;
      const el: ShapeElement = {
        id,
        type: "shape",
        kind,
        x: worldPt.x,
        y: worldPt.y,
        w: 4,
        h: 4,
        rotation: 0,
        z: this.store.nextZ(),
        stroke: stencilDef
          ? { ...this.style, color: stencilDef.defaultStroke }
          : { ...this.style },
        fill: stencilDef ? stencilDef.defaultFill : this.fill,
        label: stencilDef ? stencilDef.label : null,
        updatedAt: Date.now(),
      };
      this.activeDraftId = id;
      this.draftOriginWorld = worldPt;
      this.store.beginLocal(el);
      this.client?.send({ type: "element_begin", element: el });
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.canvas) return;
    const cssPt = this.pointerCssPos(e);
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, cssPt);
    }

    const { w } = this.canvasCssSize();

    // Two-finger pinch + pan
    if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      let nextVp = this.store.viewport;
      if (this.panLastPx) {
        nextVp = panByScreenDelta(
          nextVp,
          center.x - this.panLastPx.x,
          center.y - this.panLastPx.y,
          w
        );
      }
      if (this.pinchStartDist && this.pinchStartDist > 4) {
        const nextZoom = this.pinchStartZoom * (dist / this.pinchStartDist);
        nextVp = zoomAtScreenPoint(nextVp, center, nextZoom, w);
      }
      this.panLastPx = center;
      this.updateViewport(nextVp);
      return;
    }

    if (this.isPanning && this.panLastPx) {
      const dx = cssPt.x - this.panLastPx.x;
      const dy = cssPt.y - this.panLastPx.y;
      this.panLastPx = cssPt;
      this.updateViewport(panByScreenDelta(this.store.viewport, dx, dy, w));
      return;
    }

    const worldPt = screenToWorld(cssPt, this.store.viewport, w);

    // Hover highlight when idle
    if (!this.activeDraftId && this.dragMode === "none" && this.tool === "select") {
      const hit = this.findTopElementAt(worldPt);
      this.hoveredId = hit?.id ?? null;
    }

    if (this.activeDraftId === "__laser__") {
      this.laserPoints.push({ x: worldPt.x, y: worldPt.y, ts: Date.now() });
      this.client?.send({ type: "laser", x: worldPt.x, y: worldPt.y });
      return;
    }

    if (this.activeDraftId === "__eraser__") {
      const hit = this.findTopElementAt(worldPt);
      if (hit) {
        this.selectedIds = new Set([hit.id]);
        this.deleteSelected();
      }
      return;
    }

    if (this.dragMode === "move" && this.dragStartWorld) {
      let dx = worldPt.x - this.dragStartWorld.x;
      let dy = worldPt.y - this.dragStartWorld.y;

      // Simple alignment snap to other elements' centers
      this.snapGuides = {};
      if (this.dragInitialSnapshots.size === 1) {
        const [movedId, snapEl] = Array.from(this.dragInitialSnapshots.entries())[0];
        const b = getElementBounds(snapEl);
        const cx = b.x + b.w / 2 + dx;
        const cy = b.y + b.h / 2 + dy;
        for (const other of this.store.elements.values()) {
          if (other.id === movedId) continue;
          const ob = getElementBounds(other);
          const ocx = ob.x + ob.w / 2;
          const ocy = ob.y + ob.h / 2;
          if (Math.abs(cx - ocx) < 8) {
            dx += ocx - cx;
            this.snapGuides.x = ocx;
          }
          if (Math.abs(cy - ocy) < 8) {
            dy += ocy - cy;
            this.snapGuides.y = ocy;
          }
        }
      }

      const movedIds = new Set<string>();
      for (const [id, initEl] of this.dragInitialSnapshots) {
        movedIds.add(id);
        let moved: BoardElement;
        if (initEl.type === "freehand") {
          moved = {
            ...initEl,
            x: initEl.x + dx,
            y: initEl.y + dy,
            points: initEl.points.map((p) =>
              p.length === 3 ? [p[0] + dx, p[1] + dy, p[2]] : [p[0] + dx, p[1] + dy]
            ),
            updatedAt: Date.now(),
          };
        } else {
          moved = {
            ...initEl,
            x: initEl.x + dx,
            y: initEl.y + dy,
            updatedAt: Date.now(),
          };
        }
        this.store.elements.set(id, moved);
      }
      const rerouted = recomputeBoundConnectors(this.store.elements, movedIds);
      for (const conn of rerouted) {
        this.store.elements.set(conn.id, conn);
      }
      return;
    }

    if (
      this.dragMode === "resize" &&
      this.dragStartWorld &&
      this.dragInitialBounds &&
      this.activeResizeHandle
    ) {
      const b = this.dragInitialBounds;
      const dx = worldPt.x - this.dragStartWorld.x;
      const dy = worldPt.y - this.dragStartWorld.y;
      let nx = b.x;
      let ny = b.y;
      let nw = b.w;
      let nh = b.h;
      const h = this.activeResizeHandle;
      if (h.includes("e")) nw = Math.max(16, b.w + dx);
      if (h.includes("s")) nh = Math.max(16, b.h + dy);
      if (h.includes("w")) {
        nw = Math.max(16, b.w - dx);
        nx = b.x + (b.w - nw);
      }
      if (h.includes("n")) {
        nh = Math.max(16, b.h - dy);
        ny = b.y + (b.h - nh);
      }
      const sx = nw / Math.max(1, b.w);
      const sy = nh / Math.max(1, b.h);
      const movedIds = new Set<string>();
      for (const [id, initEl] of this.dragInitialSnapshots) {
        movedIds.add(id);
        if (initEl.type === "shape" || initEl.type === "sticky") {
          const next = {
            ...initEl,
            x: nx + (initEl.x - b.x) * sx,
            y: ny + (initEl.y - b.y) * sy,
            w: Math.max(16, initEl.w * sx),
            h: Math.max(16, initEl.h * sy),
            updatedAt: Date.now(),
          };
          this.store.elements.set(id, next);
        }
      }
      for (const conn of recomputeBoundConnectors(this.store.elements, movedIds)) {
        this.store.elements.set(conn.id, conn);
      }
      return;
    }

    if (this.dragMode === "marquee" && this.dragStartWorld) {
      const x = Math.min(this.dragStartWorld.x, worldPt.x);
      const y = Math.min(this.dragStartWorld.y, worldPt.y);
      const mw = Math.abs(worldPt.x - this.dragStartWorld.x);
      const mh = Math.abs(worldPt.y - this.dragStartWorld.y);
      this.marqueeRect = { x, y, w: mw, h: mh };
      return;
    }

    if (!this.activeDraftId) return;
    const draft = this.store.inProgress.get(this.activeDraftId);
    if (!draft) return;

    if (draft.type === "freehand") {
      const pt: [number, number, number?] = [worldPt.x, worldPt.y, e.pressure || 0.5];
      this.store.patchLocal(draft.id, undefined, [pt]);
      this.client?.queueFreehandPoints(draft.id, [pt]);
    } else if ((draft.type === "line" || draft.type === "arrow") && this.draftOriginWorld) {
      const bound = this.findBindableAt(worldPt);
      const endPt = bound ? bound.anchorPt : worldPt;
      const patch = {
        points: [
          [0, 0],
          [endPt.x - this.draftOriginWorld.x, endPt.y - this.draftOriginWorld.y],
        ] as [number, number][],
        endBinding: bound ? bound.binding : null,
      };
      this.store.patchLocal(draft.id, patch);
      this.client?.send({ type: "element_patch", id: draft.id, patch });
    } else if (draft.type === "shape" && this.draftOriginWorld) {
      let x = Math.min(this.draftOriginWorld.x, worldPt.x);
      let y = Math.min(this.draftOriginWorld.y, worldPt.y);
      let sw = Math.abs(worldPt.x - this.draftOriginWorld.x);
      let sh = Math.abs(worldPt.y - this.draftOriginWorld.y);
      if (e.shiftKey) {
        const side = Math.max(sw, sh);
        sw = side;
        sh = side;
        if (worldPt.x < this.draftOriginWorld.x) x = this.draftOriginWorld.x - side;
        if (worldPt.y < this.draftOriginWorld.y) y = this.draftOriginWorld.y - side;
      }
      const patch = { x, y, w: Math.max(4, sw), h: Math.max(4, sh) };
      this.store.patchLocal(draft.id, patch);
      this.client?.send({ type: "element_patch", id: draft.id, patch });
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.pinchStartDist = null;
    }

    if (this.isPanning) {
      this.isPanning = false;
      this.panLastPx = null;
      return;
    }

    if (this.dragMode === "move" || this.dragMode === "resize") {
      this.snapGuides = {};
      const before: Record<string, BoardElement | null> = {};
      const after: Record<string, BoardElement | null> = {};
      const upserts: BoardElement[] = [];
      for (const [id, initEl] of this.dragInitialSnapshots) {
        const cur = this.store.elements.get(id);
        if (cur) {
          before[id] = initEl;
          after[id] = cur;
          upserts.push(cur);
        }
      }
      // Include any re-routed connectors
      for (const conn of recomputeBoundConnectors(
        this.store.elements,
        new Set(this.dragInitialSnapshots.keys())
      )) {
        before[conn.id] = this.store.elements.get(conn.id) ?? null;
        after[conn.id] = conn;
        upserts.push(conn);
      }
      if (upserts.length > 0) {
        this.commitUpsert(upserts, before, after);
      }
      this.dragMode = "none";
      this.dragInitialSnapshots.clear();
      this.activeResizeHandle = null;
      this.dragInitialBounds = null;
      return;
    }

    if (this.dragMode === "marquee") {
      if (this.marqueeRect && (this.marqueeRect.w > 4 || this.marqueeRect.h > 4)) {
        for (const el of this.store.elements.values()) {
          if (rectsIntersect(this.marqueeRect, getElementBounds(el))) {
            this.selectedIds.add(el.id);
          }
        }
      }
      this.marqueeRect = null;
      this.dragMode = "none";
      this.emit();
      return;
    }

    if (this.activeDraftId === "__laser__") {
      this.activeDraftId = null;
      this.client?.send({ type: "laser", end: true });
      return;
    }

    if (this.activeDraftId === "__eraser__") {
      this.activeDraftId = null;
      return;
    }

    if (this.activeDraftId) {
      const id = this.activeDraftId;
      this.activeDraftId = null;
      this.draftOriginWorld = null;
      this.client?.flushFreehandPoints();

      const draft = this.store.inProgress.get(id);
      // Click-to-drop default size for shapes/stencils when dragged < 10px
      if (draft && draft.type === "shape" && draft.w < 12 && draft.h < 12) {
        const stencilDef = draft.kind.startsWith("stencil:")
          ? getStencilDef(draft.kind)
          : undefined;
        const dw = stencilDef?.defaultW ?? 140;
        const dh = stencilDef?.defaultH ?? 90;
        const patch = { x: draft.x - dw / 2, y: draft.y - dh / 2, w: dw, h: dh };
        this.store.patchLocal(id, patch);
        this.client?.send({ type: "element_patch", id, patch });
      }

      const committed = this.store.commitLocal(id);
      if (committed) {
        if (this.client?.isConnected) {
          this.client.send({ type: "element_commit", id });
        } else {
          this.localHistory.push({ before: { [id]: null }, after: { [id]: committed } });
        }
        this.changeHandler?.(this.store.orderedElements());
        this.emit();
      }
    }
  }

  private cancelActiveDraft(): void {
    if (this.activeDraftId && !this.activeDraftId.startsWith("__")) {
      this.store.inProgress.delete(this.activeDraftId);
    }
    this.activeDraftId = null;
    this.dragMode = "none";
    this.marqueeRect = null;
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const { w } = this.canvasCssSize();
    const cssPt = this.pointerCssPos(e);

    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-e.deltaY * 0.004);
      this.zoomBy(factor, cssPt);
      return;
    }

    const dx = e.shiftKey ? -e.deltaY : -e.deltaX;
    const dy = e.shiftKey ? 0 : -e.deltaY;
    this.updateViewport(panByScreenDelta(this.store.viewport, dx, dy, w));
  }

  private handleDoubleClick(e: MouseEvent): void {
    if (this.readOnly) return;
    const { w } = this.canvasCssSize();
    const worldPt = screenToWorld(this.pointerCssPos(e), this.store.viewport, w);
    const hit = this.findTopElementAt(worldPt);
    if (!hit) return;

    if (hit.type === "shape" || hit.type === "sticky" || hit.type === "text") {
      const b = getElementBounds(hit);
      this.textEditHandler?.({
        elementId: hit.id,
        worldX: b.x,
        worldY: b.y,
        w: b.w,
        h: b.h,
        text: hit.type === "shape" ? hit.label || "" : hit.text,
        fontSize: hit.type === "text" ? hit.fontSize : hit.type === "shape" ? hit.fontSize ?? 14 : 14,
        kind: hit.type,
      });
    } else if (hit.type === "line" || hit.type === "arrow") {
      const b = getElementBounds(hit);
      this.textEditHandler?.({
        elementId: hit.id,
        worldX: b.x + b.w / 2 - 70,
        worldY: b.y + b.h / 2 - 16,
        w: 140,
        h: 32,
        text: hit.label || "",
        fontSize: 13,
        kind: "linear",
      });
    }
  }
}
