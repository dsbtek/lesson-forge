import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  fitBoundsToViewport,
  panByScreenDelta,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from "../src/core/viewport";

describe("viewport", () => {
  it("round-trips world <-> screen coordinates at arbitrary pan and zoom", () => {
    const vp = { x: -320, y: 180, zoom: 1.75 };
    const world = { x: 450, y: 310 };
    const screen = worldToScreen(world, vp, 1024);
    const back = screenToWorld(screen, vp, 1024);
    expect(back.x).toBeCloseTo(world.x, 6);
    expect(back.y).toBeCloseTo(world.y, 6);
  });

  it("keeps the anchor world point fixed when zooming", () => {
    const vp = { x: 100, y: -50, zoom: 1.0 };
    const anchorPx = { x: 400, y: 300 };
    const worldBefore = screenToWorld(anchorPx, vp, 1280);
    const nextVp = zoomAtScreenPoint(vp, anchorPx, 2.5, 1280);
    const worldAfter = screenToWorld(anchorPx, nextVp, 1280);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);
  });

  it("clamps zoom to [0.1, 8.0] and pans infinitely in both directions", () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(25)).toBe(MAX_ZOOM);

    const p1 = panByScreenDelta({ x: 0, y: 0, zoom: 1 }, -5000, -4000, 1280);
    expect(p1.x).toBe(5000);
    expect(p1.y).toBe(4000);

    const p2 = panByScreenDelta({ x: 0, y: 0, zoom: 1 }, 5000, 4000, 1280);
    expect(p2.x).toBe(-5000);
    expect(p2.y).toBe(-4000);
  });

  it("fits bounds into viewport", () => {
    const vp = fitBoundsToViewport({ x: 200, y: 100, w: 600, h: 400 }, 1280, 720, 40);
    expect(vp.zoom).toBeGreaterThan(0.1);
    expect(vp.zoom).toBeLessThanOrEqual(8);
  });
});
