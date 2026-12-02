import type {
  BoardElement,
  FreehandElement,
  LessonCue,
  Participant,
  ServerMessage,
  Viewport,
} from "../protocol";
import { clampViewport } from "../viewport";

export type SceneListener = () => void;

export class SceneStore {
  elements = new Map<string, BoardElement>();
  inProgress = new Map<string, BoardElement>();
  viewport: Viewport = { x: 0, y: 0, zoom: 1 };
  canUndo = false;
  canRedo = false;
  activeCue: LessonCue | null = null;
  participants: Participant[] = [];
  counts: Record<string, number> = {};
  private listeners = new Set<SceneListener>();

  subscribe(fn: SceneListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  orderedElements(): BoardElement[] {
    return Array.from(this.elements.values()).sort((a, b) =>
      a.z !== b.z ? a.z - b.z : a.id.localeCompare(b.id)
    );
  }

  orderedWithPreviews(): BoardElement[] {
    const map = new Map<string, BoardElement>(this.elements);
    for (const [id, el] of this.inProgress) {
      map.set(id, el);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.z !== b.z ? a.z - b.z : a.id.localeCompare(b.id)
    );
  }

  nextZ(): number {
    let maxZ = 0;
    for (const el of this.elements.values()) {
      if (el.z > maxZ) maxZ = el.z;
    }
    return maxZ + 1;
  }

  minZ(): number {
    let minZ = 0;
    for (const el of this.elements.values()) {
      if (el.z < minZ) minZ = el.z;
    }
    return minZ - 1;
  }

  upsertLocal(items: BoardElement[]): void {
    for (const el of items) {
      this.inProgress.delete(el.id);
      this.elements.set(el.id, el);
    }
    this.emit();
  }

  deleteLocal(ids: string[]): void {
    for (const id of ids) {
      this.inProgress.delete(id);
      this.elements.delete(id);
    }
    this.emit();
  }

  beginLocal(el: BoardElement): void {
    this.inProgress.set(el.id, el);
    this.emit();
  }

  patchLocal(
    id: string,
    patch?: Partial<BoardElement>,
    append?: [number, number, number?][]
  ): void {
    const cur = this.inProgress.get(id) ?? this.elements.get(id);
    if (!cur) return;
    let next = { ...cur, ...patch } as BoardElement;
    if (append && next.type === "freehand") {
      next = {
        ...(next as FreehandElement),
        points: [...(next as FreehandElement).points, ...append],
      };
    }
    if (this.inProgress.has(id)) {
      this.inProgress.set(id, next);
    } else {
      this.elements.set(id, next);
    }
    this.emit();
  }

  commitLocal(id: string): BoardElement | undefined {
    const draft = this.inProgress.get(id);
    if (!draft) return this.elements.get(id);
    this.inProgress.delete(id);
    this.elements.set(id, draft);
    this.emit();
    return draft;
  }

  clearLocal(): void {
    this.elements.clear();
    this.inProgress.clear();
    this.emit();
  }

  applyServerMessage(msg: ServerMessage, options: { followViewport?: boolean } = {}): void {
    const follow = options.followViewport ?? true;
    switch (msg.type) {
      case "state":
        this.elements.clear();
        this.inProgress.clear();
        for (const el of msg.elements) {
          this.elements.set(el.id, el);
        }
        if (follow && msg.viewport) {
          this.viewport = clampViewport(msg.viewport);
        }
        this.canUndo = msg.can_undo;
        this.canRedo = msg.can_redo;
        this.activeCue = msg.active_cue ?? null;
        this.participants = msg.participants ?? [];
        this.counts = msg.counts ?? {};
        this.emit();
        break;

      case "element_begin":
        this.inProgress.set(msg.element.id, msg.element);
        this.emit();
        break;

      case "element_patch":
        this.patchLocal(msg.id, msg.patch, msg.append);
        break;

      case "element_commit": {
        this.inProgress.delete(msg.id);
        if (msg.element) {
          this.elements.set(msg.element.id, msg.element);
        }
        this.canUndo = true;
        this.emit();
        break;
      }

      case "elements_upsert":
        for (const el of msg.elements) {
          this.inProgress.delete(el.id);
          this.elements.set(el.id, el);
        }
        this.emit();
        break;

      case "elements_delete":
        for (const id of msg.ids) {
          this.inProgress.delete(id);
          this.elements.delete(id);
        }
        this.emit();
        break;

      case "clear":
        this.elements.clear();
        this.inProgress.clear();
        if (follow) {
          this.viewport = { x: 0, y: 0, zoom: 1 };
        }
        this.emit();
        break;

      case "viewport_update":
        if (follow) {
          this.viewport = clampViewport({ x: msg.x, y: msg.y, zoom: msg.zoom });
          this.emit();
        }
        break;

      case "cue_update":
        this.activeCue = msg.cue ?? null;
        this.emit();
        break;

      case "presence":
        this.participants = msg.participants ?? [];
        this.counts = msg.counts ?? {};
        this.emit();
        break;
    }
  }
}
