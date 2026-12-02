import {
  PROTOCOL_VERSION,
  isServerMessage,
  type ClientMessage,
  type ServerMessage,
} from "./protocol";

export interface BoardClientOptions {
  url: string;
  clientName?: string;
  clientVersion?: string;
  reconnect?: boolean;
  maxReconnectDelayMs?: number;
}

type EventHandler<T = any> = (payload: T) => void;

export class BoardClient {
  private url: string;
  private clientName: string;
  private clientVersion: string;
  private reconnectEnabled: boolean;
  private maxDelay: number;

  private ws: WebSocket | null = null;
  private closedByUser = false;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connected = false;
  private listeners = new Map<string, Set<EventHandler>>();

  // Batching queue for freehand points
  private pendingPoints = new Map<string, [number, number, number?][]>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: BoardClientOptions) {
    this.url = options.url;
    this.clientName = options.clientName ?? "inkroom-web";
    this.clientVersion = options.clientVersion ?? "0.1.0";
    this.reconnectEnabled = options.reconnect ?? true;
    this.maxDelay = options.maxReconnectDelayMs ?? 8000;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  on(event: "open" | "close" | "message" | "error" | string, fn: EventHandler): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return () => {
      set?.delete(fn);
    };
  }

  private emit(event: string, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) fn(payload);
  }

  connect(): void {
    this.closedByUser = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      this.attempt = 0;
      this.connected = true;
      this.send({
        type: "hello",
        protocol: PROTOCOL_VERSION,
        client: { name: this.clientName, version: this.clientVersion },
      });
      this.emit("open", undefined);
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data));
        if (!isServerMessage(parsed)) return;
        this.emit("message", parsed);
        this.emit(parsed.type, parsed);
      } catch {
        // Ignore malformed JSON
      }
    };

    ws.onerror = (err) => {
      this.emit("error", err);
    };

    ws.onclose = (ev) => {
      this.connected = false;
      this.emit("close", { code: ev.code, reason: ev.reason });
      if (!this.closedByUser && this.reconnectEnabled && ev.code !== 4403 && ev.code !== 1000) {
        const delay = Math.min(this.maxDelay, 400 * Math.pow(2, this.attempt));
        this.attempt += 1;
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      }
    };
  }

  disconnect(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.ws?.close(1000);
    this.ws = null;
    this.connected = false;
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  queueFreehandPoints(id: string, pts: [number, number, number?][]): void {
    const existing = this.pendingPoints.get(id) ?? [];
    existing.push(...pts);
    this.pendingPoints.set(id, existing);
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flushFreehandPoints(), 30);
    }
  }

  flushFreehandPoints(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    for (const [id, pts] of this.pendingPoints) {
      if (pts.length > 0) {
        this.send({ type: "element_patch", id, append: pts });
      }
    }
    this.pendingPoints.clear();
  }
}

export type { ServerMessage };
