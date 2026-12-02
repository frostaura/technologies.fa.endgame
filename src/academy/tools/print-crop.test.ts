// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CROP, MAX, contains, cropFor, cutLines, repeatOf, ringBands, printedPoints, type Box, type Crop, type Line, type Scene } from "./print-crop.ts";

const viewport = { width: 1180, height: 760 };
const b = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });
const line = (x: number, y: number, width: number, font = 14): Line => ({ x, y, width, height: font * 1.4, font });
const scene = (over: Partial<Scene>): Scene => ({ viewport, target: null, ring: null, ancestors: [], dialog: null, main: null, lines: [], ...over });
const padded = (x: Box) => b(x.x - CROP.pad, x.y - CROP.pad, x.width + 2 * CROP.pad, x.height + 2 * CROP.pad);
const crop = (s: Scene): Crop => {
  const c = cropFor(s);
  if (!c) throw new Error("no crop");
  return c;
};

describe("a step's print picture is one element, alone (round seven, academy 35)", () => {
  it("pictures the innermost card of a real size round the ringed control, with even padding", () => {
    const card = b(300, 200, 520, 300);
    const c = crop(scene({ target: b(320, 420, 120, 36), ring: b(318, 418, 124, 40), ancestors: [{ box: b(320, 420, 120, 36), card: true }, { box: card, card: true }, { box: b(0, 0, 1180, 760), card: false }] }));
    expect(c.alone).toBe(1);
    expect(c.box).toEqual(padded(card));
  });

  it("passes over a control-sized box (a bordered button) to the card around it", () => {
    const card = b(100, 100, 600, 200);
    const c = crop(scene({ target: b(120, 250, 90, 32), ancestors: [{ box: b(120, 250, 90, 32), card: true }, { box: card, card: true }] }));
    expect(c.box).toEqual(padded(card));
  });

  it("with no card that fits, pictures the row round a control (the header's own cluster), never a window of the screen", () => {
    // "Sign out" in a header 1,180 wide: the header does not print legibly; its right-hand cluster does.
    const cluster = b(880, 20, 280, 40);
    const c = crop(scene({ target: b(1060, 22, 90, 36), ancestors: [{ box: b(1060, 22, 90, 36), card: true }, { box: cluster, card: false }, { box: b(0, 0, 1180, 64), card: true }] }));
    expect(c.alone).toBe(1);
    expect(c.box).toEqual(padded(cluster));
    // No empty band of page under it (round seven: the "Sign out" picture's empty lower half).
    expect(c.box.height).toBe(cluster.height + 2 * CROP.pad);
  });

  it("pictures a bar wider than prints legibly whole, never sliced to a window (the God-mode bar)", () => {
    const bar = b(0, 0, 1180, 36);
    const c = crop(scene({ target: bar, ring: b(-2, -2, 1184, 40), ancestors: [{ box: bar, card: true }, { box: b(0, 0, 1180, 760), card: false }], lines: [line(40, 8, 1100, 12)] }));
    expect(c.alone).toBe(0);
    expect(contains(c.box, bar)).toBe(true);
    expect(c.box.width).toBeGreaterThan(MAX.width);
  });

  it("never pictures an element a scroller or the screen's edge cuts: the next one in that is whole", () => {
    const row = b(320, 600, 400, 60);
    const c = crop(scene({ target: b(330, 610, 100, 30), ancestors: [{ box: b(330, 610, 100, 30), card: false }, { box: row, card: true }, { box: b(300, 400, 500, 500), card: true }] }));
    expect(c.box).toEqual(padded(row));
    const clipped = crop(scene({ target: b(330, 610, 100, 30), ancestors: [{ box: b(330, 610, 100, 30), card: false }, { box: b(320, 600, 400, 120), card: true, clipped: true }, { box: b(300, 590, 440, 140), card: true }] }));
    expect(clipped.alone).toBe(2);
  });

  it("pictures an open dialog alone, never the page dimmed behind it, its ring whole", () => {
    const dialog = b(270, 248, 640, 264);
    const ring = b(250, 230, 680, 300);
    const c = crop(scene({ target: b(300, 300, 120, 36), ring, ancestors: [{ box: b(300, 300, 120, 36), card: true }], dialog, lines: [line(10, 100, 900, 16), line(300, 310, 100, 13)] }));
    expect(c.alone).toBe("dialog");
    expect(contains(c.box, ring)).toBe(true);
    // The backdrop's words are not the picture's: its smallest text is the dialog's own.
    expect(c.font).toBe(13);
  });

  it("takes a dialog open over the ringed control, not the control under it", () => {
    const dialog = b(270, 248, 640, 264);
    const c = crop(scene({ target: b(73, 624, 234, 48), ancestors: [{ box: b(73, 288, 444, 384), card: true }], dialog }));
    expect(c.alone).toBe("dialog");
    expect(c.box).toEqual(padded(dialog));
  });

  it("pictures the element that holds the whole ring when the ring takes in more than the control (a heading and its words)", () => {
    const words = b(32, 184, 720, 40);
    const block = b(32, 139, 720, 86);
    const c = crop(scene({ target: words, ring: b(20, 126, 744, 110), ancestors: [{ box: words, card: false }, { box: block, card: false }, { box: b(0, 99, 1224, 701), card: false }] }));
    expect(c.alone).toBe(1);
  });

  it("pictures a card's ring whole, reaching past the card", () => {
    const card = b(200, 200, 400, 200);
    const ring = b(190, 190, 420, 250);
    const c = crop(scene({ target: b(220, 380, 200, 40), ring, ancestors: [{ box: b(220, 380, 200, 40), card: false }, { box: card, card: true }] }));
    expect(contains(c.box, ring)).toBe(true);
  });

  it("with no ring and no dialog, pictures nothing: the step's words stand alone rather than beside a guess", () => {
    expect(cropFor(scene({ main: b(0, 60, 1180, 700), lines: [line(40, 100, 300)] }))).toBeNull();
  });

  it("reports the smallest text inside, and what it prints at", () => {
    const c = crop(scene({ target: b(320, 320, 100, 30), ancestors: [{ box: b(300, 300, 500, 200), card: true }], lines: [line(320, 330, 100, 12), line(320, 380, 100, 16)] }));
    expect(c.font).toBe(12);
    expect(printedPoints(12, c.box.width)).toBeGreaterThanOrEqual(7);
    expect(printedPoints(12, MAX.width)).toBeGreaterThanOrEqual(6.95);
  });
});

describe("the lines a picture's edge runs through", () => {
  it("counts a line that starts inside and runs on past an edge, and none wholly inside or outside", () => {
    const box = b(100, 100, 300, 200);
    expect(cutLines(box, [line(120, 120, 100), line(500, 120, 100)])).toBe(0);
    expect(cutLines(box, [line(120, 120, 400)])).toBe(1);
    expect(cutLines(box, [line(120, 290, 100)])).toBe(1);
  });

  it("reads words set as separate pieces on one line as one line", () => {
    expect(cutLines(b(100, 100, 300, 200), [line(300, 120, 90), line(394, 120, 60)])).toBe(1);
  });
});

describe("a step that repeats the step before's picture (round five: 40)", () => {
  it("is a candidate when its crop is the same rectangle or inside the one before", () => {
    expect(repeatOf(b(100, 100, 400, 300), b(102, 99, 397, 302))).toBe("same");
    expect(repeatOf(b(100, 100, 400, 300), b(150, 150, 200, 100))).toBe("inside");
    expect(repeatOf(b(100, 100, 400, 300), b(450, 150, 200, 100))).toBeNull();
  });

  it("leaves out only a band round each ring, so a change inside a ring still counts", () => {
    const [band] = ringBands([b(150, 150, 100, 60)], b(100, 100, 400, 300));
    expect(band?.outer).toEqual(b(42, 42, 116, 76));
    expect(band?.inner).toEqual(b(58, 58, 84, 44));
    expect(ringBands([null], b(0, 0, 10, 10))).toEqual([]);
  });
});
