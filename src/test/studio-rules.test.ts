import { describe, expect, it } from "vitest";
import { BRUSH_FAMILIES, BRUSHES } from "@/studio/brushes";
import { floodFill } from "@/studio/fill";
import { isGiftCode } from "@/studio/gift";
import { hasRealPressure, simulatedPressure, taperFactor, useSimulatedPressure } from "@/studio/pressure";
import { detectShape } from "@/studio/quickshape";
import { normalizeSettings } from "@/studio/settings";

describe("pressure for generic styluses and mouse", () => {
  it("treats a constant 0.5 hardware pressure as no real pressure and simulates it", () => {
    expect(hasRealPressure("pen", 0.5)).toBe(false);
    expect(hasRealPressure("mouse", 0.5)).toBe(false);
    expect(hasRealPressure("touch", 0)).toBe(false);
    expect(useSimulatedPressure("auto", false)).toBe(true);
  });

  it("uses real pressure once an Apple Pencil reports it", () => {
    expect(hasRealPressure("pen", 0.31)).toBe(true);
    expect(useSimulatedPressure("auto", true)).toBe(false);
  });

  it("thins fast strokes and tapers the entry and exit tips", () => {
    expect(simulatedPressure(3, 0.6)).toBeLessThan(simulatedPressure(0.1, 0.6));
    const start = taperFactor(0, 400, 60, 60, true);
    const middle = taperFactor(200, 400, 60, 60, true);
    const end = taperFactor(400, 400, 60, 60, true);
    expect(middle).toBe(1);
    expect(start).toBeLessThan(0.1);
    expect(end).toBeLessThan(0.1);
  });
});

describe("brush catalogue", () => {
  it("keeps unique tools and at least three real options in every family", () => {
    expect(new Set(BRUSHES.map((b) => b.id)).size).toBe(BRUSHES.length);
    for (const family of BRUSH_FAMILIES) {
      expect(BRUSHES.filter((b) => b.kind === "paint" && b.family === family).length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("MiYunzu gift code", () => {
  it("accepts the exact word without regard to case or surrounding spaces", () => {
    expect(isGiftCode("MiYunzu")).toBe(true);
    expect(isGiftCode("  miyunzu  ")).toBe(true);
    expect(isGiftCode("MIYUNZU")).toBe(true);
  });

  it("rejects empty, partial and different codes", () => {
    expect(isGiftCode("")).toBe(false);
    expect(isGiftCode("MiYun")).toBe(false);
    expect(isGiftCode("MiYunzu!")).toBe(false);
  });
});

describe("MiYunzu wallpaper unlock", () => {
  it("keeps the special wallpaper hidden before redemption", () => {
    const settings = normalizeSettings({ wallpaperSource: "miyunzu", miyunzuUnlocked: false });
    expect(settings.miyunzuUnlocked).toBe(false);
    expect(settings.wallpaperSource).toBe("none");
  });

  it("allows the special wallpaper after redemption", () => {
    const settings = normalizeSettings({ wallpaperSource: "miyunzu", miyunzuUnlocked: true });
    expect(settings.wallpaperSource).toBe("miyunzu");
  });
});

describe("QuickShape", () => {
  const wobble = (i: number) => Math.sin(i * 1.7) * 2;

  it("snaps a wobbly straight stroke to a line", () => {
    const pts = Array.from({ length: 40 }, (_, i) => ({ x: i * 10, y: 100 + wobble(i) }));
    expect(detectShape(pts)?.type).toBe("line");
  });

  it("snaps a hand-drawn loop to a circle and a stretched one to an oval", () => {
    const loop = (rx: number, ry: number) =>
      Array.from({ length: 60 }, (_, i) => {
        const a = (i / 59) * Math.PI * 2;
        return { x: 300 + Math.cos(a) * (rx + wobble(i)), y: 300 + Math.sin(a) * (ry + wobble(i)) };
      });
    const circle = detectShape(loop(120, 120));
    expect(circle).toMatchObject({ type: "ellipse", circle: true });
    const oval = detectShape(loop(200, 90));
    expect(oval).toMatchObject({ type: "ellipse", circle: false });
  });

  it("snaps a boxy loop to a rectangle", () => {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= 20; i++) pts.push({ x: 100 + i * 10, y: 100 + wobble(i) });
    for (let i = 0; i <= 12; i++) pts.push({ x: 300 + wobble(i), y: 100 + i * 10 });
    for (let i = 0; i <= 20; i++) pts.push({ x: 300 - i * 10, y: 220 + wobble(i) });
    for (let i = 0; i <= 12; i++) pts.push({ x: 100 + wobble(i), y: 220 - i * 10 });
    expect(detectShape(pts)?.type).toBe("rect");
  });

  it("leaves an ordinary scribble alone", () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: i * 8, y: 100 + Math.sin(i / 3) * 60 }));
    expect(detectShape(pts)).toBeNull();
  });
});

describe("ColorDrop flood fill", () => {
  // 7x7 white image with a black square outline from (1,1) to (5,5).
  const W = 7;
  const data = new Uint8ClampedArray(W * W * 4).fill(255);
  for (let y = 1; y <= 5; y++) {
    for (let x = 1; x <= 5; x++) {
      if (x === 1 || x === 5 || y === 1 || y === 5) data.set([0, 0, 0, 255], (y * W + x) * 4);
    }
  }

  it("fills the enclosed region and stops at the outline", () => {
    const res = floodFill(data, W, W, 3, 3, 0.2)!;
    expect(res.mask[3 * W + 3]).toBe(1);
    expect(res.mask[0]).toBe(0); // outside stays untouched
  });

  it("grows one pixel under the outline so no light gap is left", () => {
    const res = floodFill(data, W, W, 3, 3, 0.2)!;
    expect(res.mask[2 * W + 1]).toBe(2);
  });
});
