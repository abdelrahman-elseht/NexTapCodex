import { describe, expect, it } from "vitest";
import { clampDrag, cropRectangle, imagePlacement, pinchZoom } from "../../apps/owner/screens/live-editor/editors/photo-crop-screen";

describe("owner photo crop rectangle", () => {
  it("uses the centered cover rectangle at minimum zoom", () => {
    expect(cropRectangle(1600, 900, 2, 1, 0, 0)).toEqual({ x: 0, y: 0.05555555555555558, w: 1, h: 0.8888888888888888 });
  });

  it("keeps the requested aspect when zoomed", () => {
    const rect = cropRectangle(1600, 900, 2, 2, -1, 1);
    expect(rect.w).toBeCloseTo(0.5);
    expect(rect.h).toBeCloseTo(0.444444);
    expect(rect.w / rect.h).toBeCloseTo(1.125);
    expect(rect.x).toBe(0);
    expect(rect.y + rect.h).toBeCloseTo(1);
  });

  it("places the preview image from the same source rectangle", () => {
    const placement = imagePlacement({ x: 0.1, y: 0.05, w: 0.8, h: 0.9 }, 400, 200);
    expect(placement.width).toBeCloseTo(500, 4);
    expect(placement.height).toBeCloseTo(222.2222, 4);
    expect(placement.left).toBeCloseTo(-50, 4);
    expect(placement.top).toBeCloseTo(-11.1111, 4);
    expect(placement.left + placement.width * 0.1).toBe(0);
  });

  it("clamps drag movement at the covered image edges", () => {
    const rect = { x: 0.2, y: 0.1, w: 0.6, h: 0.8 };
    expect(clampDrag(rect, -1000, 1000, 200, 100)).toEqual({ x: 0.4, y: 0, w: 0.6, h: 0.8 });
  });

  it("zooms around the pinch centre", () => {
    expect(pinchZoom({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, 2, 0.25, 0.75, 0.25, 0.25))
      .toEqual({ x: 0.3125, y: 0.4375, w: 0.25, h: 0.25 });
  });

  it("stops zooming out at the cover rectangle", () => {
    const rect = cropRectangle(1600, 900, 2, 1, 0, 0);
    expect(pinchZoom(rect, 1 / 2, 0.5, 0.5, rect.w, rect.h)).toEqual(rect);
  });
});
