import { describe, expect, it } from "vitest";
import { sceneFromJSON, sceneToJSON, sceneToSVG } from "../src/core/export";
import { DEFAULT_STROKE, type ShapeElement } from "../src/core/protocol";
import { SceneStore } from "../src/core/scene/store";

const rect: ShapeElement = {
  id: "s1",
  type: "shape",
  kind: "rect",
  x: 20,
  y: 40,
  w: 140,
  h: 80,
  rotation: 0,
  z: 1,
  stroke: DEFAULT_STROKE,
  fill: "#ffffff",
  label: "Service",
  updatedAt: 100,
};

describe("SceneStore & export", () => {
  it("applies server messages and tracks state", () => {
    const store = new SceneStore();
    store.applyServerMessage({
      type: "state",
      protocol: 2,
      room_id: "ABC",
      elements: [rect],
      viewport: { x: -10, y: 20, zoom: 1.2 },
      can_undo: true,
      can_redo: false,
      participants: [{ role: "studio" }],
      counts: { studio: 1 },
      pad_count: 0,
      studio_count: 1,
      viewer_count: 0,
    });
    expect(store.elements.size).toBe(1);
    expect(store.viewport.zoom).toBe(1.2);

    store.applyServerMessage({ type: "elements_delete", ids: ["s1"] });
    expect(store.elements.size).toBe(0);
  });

  it("round-trips JSON and generates SVG", () => {
    const json = sceneToJSON([rect]);
    const parsed = sceneFromJSON(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe("s1");

    const svg = sceneToSVG([rect]);
    expect(svg).toContain("<svg");
    expect(svg).toContain('id="s1"');
    expect(svg).toContain("Service");
  });
});
