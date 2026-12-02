import { getAnchorPoint, getElementBounds } from "../geometry";
import type {
  Binding,
  BoardElement,
  LinearElement,
  ShapeElement,
  StickyElement,
  TextElement,
} from "../protocol";

type BindableElement = ShapeElement | StickyElement | TextElement;

export function isBindable(el: BoardElement | undefined): el is BindableElement {
  return (
    el !== undefined &&
    (el.type === "shape" || el.type === "sticky" || el.type === "text")
  );
}

/**
 * Recompute endpoints of any `line` or `arrow` elements bound to any id in `movedIds`.
 * Returns the list of updated LinearElements (only those that actually changed).
 */
export function recomputeBoundConnectors(
  elements: Map<string, BoardElement>,
  movedIds: Set<string>
): LinearElement[] {
  const updated: LinearElement[] = [];

  for (const el of elements.values()) {
    if (el.type !== "line" && el.type !== "arrow") continue;
    const startHit = el.startBinding && movedIds.has(el.startBinding.elementId);
    const endHit = el.endBinding && movedIds.has(el.endBinding.elementId);
    if (!startHit && !endHit) continue;

    const next = rerouteLinearElement(el, elements);
    if (next) updated.push(next);
  }

  return updated;
}

export function rerouteLinearElement(
  el: LinearElement,
  elements: Map<string, BoardElement>
): LinearElement | null {
  const pts = el.points.map((p) => [el.x + p[0], el.y + p[1]] as [number, number]);
  if (pts.length < 2) return null;

  let changed = false;

  const startTarget = el.startBinding
    ? elements.get(el.startBinding.elementId)
    : undefined;
  const endTarget = el.endBinding
    ? elements.get(el.endBinding.elementId)
    : undefined;

  let startBinding: Binding | null | undefined = el.startBinding;
  let endBinding: Binding | null | undefined = el.endBinding;

  if (el.startBinding && !isBindable(startTarget)) {
    startBinding = null;
    changed = true;
  }
  if (el.endBinding && !isBindable(endTarget)) {
    endBinding = null;
    changed = true;
  }

  if (isBindable(startTarget) && el.startBinding) {
    const toward =
      isBindable(endTarget)
        ? (() => {
            const b = getElementBounds(endTarget);
            return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
          })()
        : { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
    const anchorPt = getAnchorPoint(startTarget, el.startBinding.anchor, toward);
    if (anchorPt.x !== pts[0][0] || anchorPt.y !== pts[0][1]) {
      pts[0] = [anchorPt.x, anchorPt.y];
      changed = true;
    }
  }

  if (isBindable(endTarget) && el.endBinding) {
    const toward =
      isBindable(startTarget)
        ? (() => {
            const b = getElementBounds(startTarget);
            return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
          })()
        : { x: pts[0][0], y: pts[0][1] };
    const anchorPt = getAnchorPoint(endTarget, el.endBinding.anchor, toward);
    const lastIdx = pts.length - 1;
    if (anchorPt.x !== pts[lastIdx][0] || anchorPt.y !== pts[lastIdx][1]) {
      pts[lastIdx] = [anchorPt.x, anchorPt.y];
      changed = true;
    }
  }

  if (!changed) return null;

  const originX = pts[0][0];
  const originY = pts[0][1];
  const relPts: [number, number][] = pts.map(([wx, wy]) => [wx - originX, wy - originY]);

  return {
    ...el,
    x: originX,
    y: originY,
    points: relPts,
    startBinding: startBinding ?? null,
    endBinding: endBinding ?? null,
    updatedAt: Date.now(),
  };
}
