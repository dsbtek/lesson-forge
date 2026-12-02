import { describe, expect, it } from "vitest";
import { hitTestElement } from "../src/core/geometry";
import { recomputeBoundConnectors } from "../src/core/scene/bindings";
import {
  DEFAULT_STROKE,
  type BoardElement,
  type LinearElement,
  type ShapeElement,
} from "../src/core/protocol";

function makeRect(id: string, x: number, y: number): ShapeElement {
  return {
    id,
    type: "shape",
    kind: "rect",
    x,
    y,
    w: 100,
    h: 60,
    rotation: 0,
    z: 1,
    stroke: DEFAULT_STROKE,
    fill: "#fff",
    updatedAt: 1,
  };
}

describe("geometry & bindings", () => {
  it("hit-tests shapes and ellipses accurately", () => {
    const r = makeRect("r1", 100, 100);
    expect(hitTestElement(r, { x: 150, y: 130 })).toBe(true);
    expect(hitTestElement(r, { x: 300, y: 300 })).toBe(false);

    const ell: ShapeElement = { ...r, id: "e1", kind: "ellipse" };
    expect(hitTestElement(ell, { x: 150, y: 130 })).toBe(true);
    expect(hitTestElement(ell, { x: 100, y: 100 }, 0)).toBe(false);
  });

  it("re-routes bound arrows when a shape moves and unbinds when deleted", () => {
    const a = makeRect("a", 0, 0);
    const b = makeRect("b", 300, 0);
    const arrow: LinearElement = {
      id: "arr1",
      type: "arrow",
      x: 100,
      y: 30,
      points: [
        [0, 0],
        [200, 0],
      ],
      rotation: 0,
      z: 2,
      stroke: DEFAULT_STROKE,
      fill: null,
      startHead: "none",
      endHead: "triangle",
      startBinding: { elementId: "a", anchor: "e" },
      endBinding: { elementId: "b", anchor: "w" },
      updatedAt: 1,
    };

    const map = new Map<string, BoardElement>([
      ["a", a],
      ["b", { ...b, x: 500, y: 100 }],
      ["arr1", arrow],
    ]);

    const updated = recomputeBoundConnectors(map, new Set(["b"]));
    expect(updated).toHaveLength(1);
    expect(updated[0].x + updated[0].points[1][0]).toBe(500);
    expect(updated[0].y + updated[0].points[1][1]).toBe(130);

    // Deleting b unbinds endBinding
    map.delete("b");
    const unbound = recomputeBoundConnectors(map, new Set(["b"]));
    expect(unbound).toHaveLength(1);
    expect(unbound[0].endBinding).toBeNull();
  });
});
