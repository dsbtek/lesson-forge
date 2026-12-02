import type { BoardElement } from "./protocol";

export interface LocalHistoryOp {
  before: Record<string, BoardElement | null>;
  after: Record<string, BoardElement | null>;
}

export class LocalHistory {
  private undoStack: LocalHistoryOp[] = [];
  private redoStack: LocalHistoryOp[] = [];
  private maxEntries: number;

  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  push(op: LocalHistoryOp): void {
    if (
      Object.keys(op.before).length === 0 &&
      Object.keys(op.after).length === 0
    ) {
      return;
    }
    this.undoStack.push(op);
    if (this.undoStack.length > this.maxEntries) this.undoStack.shift();
    this.redoStack = [];
  }

  popUndo(): LocalHistoryOp | null {
    const op = this.undoStack.pop() ?? null;
    if (op) this.redoStack.push(op);
    return op;
  }

  popRedo(): LocalHistoryOp | null {
    const op = this.redoStack.pop() ?? null;
    if (op) this.undoStack.push(op);
    return op;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
