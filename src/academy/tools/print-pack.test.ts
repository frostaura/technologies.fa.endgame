// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BIG_HOLE_FLOOR, HOLE_FLOOR, contentBox, fill, SHRINK_FLOOR, SLACK, type Placed } from "./print-pack.ts";

const box = { top: 53, bottom: 1070 };

describe("filling the print version's pages (round five: 42)", () => {
  it("draws a moved block's picture a little smaller so it stays on the page it left a hole on", () => {
    // The block before ends at 700: a hole of 370 (less the 16 between them). The block is 380 tall with a 360 picture.
    const blocks: Placed[] = [{ page: 3, top: 300, height: 400, after: 0 }, { page: 4, top: 53, height: 380, picture: 360, after: 16 }];
    const scale = fill(blocks, box).shrink[1];
    expect(scale).toBeDefined();
    expect(scale).toBeGreaterThanOrEqual(SHRINK_FLOOR);
    // Drawn small enough to fit the hole with the slack to spare.
    expect(380 - 360 * (1 - (scale ?? 1))).toBeLessThanOrEqual(1070 - 700 - 16 - SLACK + 1);
  });

  it("leaves a block whole on the next page when its picture would have to shrink past the floor", () => {
    const blocks: Placed[] = [{ page: 3, top: 300, height: 500, after: 0 }, { page: 4, top: 53, height: 500, picture: 300, after: 16 }];
    expect(fill(blocks, box).shrink).toEqual({});
  });

  it("judges only a block moved straight after the one before: not one that starts lower, one with content between, or one without a picture", () => {
    const prev: Placed = { page: 3, top: 300, height: 450, after: 0 };
    expect(fill([prev, { page: 4, top: 200, height: 360, picture: 300, after: 16 }], box).shrink).toEqual({});
    expect(fill([prev, { page: 4, top: 53, height: 360, picture: 300, after: 200 }], box).shrink).toEqual({});
    expect(fill([prev, { page: 4, top: 53, height: 360, after: 16 }], box).shrink).toEqual({});
  });

  it("lets a block of code run on across a page rather than leave a big hole, and moves it whole when the hole is small (43)", () => {
    const code = (after: number): Placed => ({ page: 4, top: 53, height: 600, code: true, after });
    expect(fill([{ page: 3, top: 300, height: 300, after: 0 }, code(16)], box).runOn).toEqual([1]);
    expect(fill([{ page: 3, top: 300, height: 600, after: 0 }, code(16)], box).runOn).toEqual([]);
  });

  it("draws a picture down to the big-hole floor rather than leave a third of a page empty, and no further", () => {
    // The block before ends at 680: a hole of 374, over a third of the page and under 40%. A 460-tall block with a 500 picture needs 0.80: fine; one that needs 0.48 is not.
    const prev: Placed = { page: 3, top: 380, height: 300, after: 0 };
    expect(fill([prev, { page: 4, top: 53, height: 460, picture: 500, after: 16 }], box).shrink[1]).toBeGreaterThanOrEqual(BIG_HOLE_FLOOR);
    expect(fill([prev, { page: 4, top: 53, height: 620, picture: 500, after: 16 }], box).shrink).toEqual({});
  });

  it("draws a picture smaller still rather than leave a page under 60% full, never under the hole floor (round seven, academy 37)", () => {
    // The block before ends at 600: a hole of 454, over 40% of the page.
    const prev: Placed = { page: 3, top: 300, height: 300, after: 0 };
    const scale = fill([prev, { page: 4, top: 53, height: 620, picture: 500, after: 16 }], box).shrink[1] ?? 0;
    expect(scale).toBeGreaterThanOrEqual(HOLE_FLOOR);
    expect(scale).toBeLessThan(BIG_HOLE_FLOOR);
    expect(fill([prev, { page: 4, top: 53, height: 900, picture: 500, after: 16 }], box).shrink).toEqual({});
  });
});

describe("the page's content box: its top read off where the blocks landed, its foot the content height below (round nine: page 58, NOTE-03)", () => {
  // A4 less 14 mm top and bottom, in CSS pixels; this printer writes a page's first block at its content's top (about -1).
  const content = { top: 52.9, height: 1016.7 };
  const page = (n: number, top: number, height: number, code = false): Placed => ({ page: n, top, height, after: 16, ...(code ? { code } : {}) });
  const ordinary = [2, 3, 4, 5, 6, 7].flatMap((n) => [page(n, -1, 400), page(n, 415, 600)]);

  it("starts where the pages' first blocks start, and ends the content height below", () => {
    const b = contentBox(ordinary, content);
    expect(b.top).toBe(0);
    expect(b.bottom).toBeCloseTo(1016.7, 1);
  });

  it("ends there in a short document whose pages all end short of the foot (the operator handbook)", () => {
    const short = [2, 3, 4, 5, 6].flatMap((n) => [page(n, -1, 400), page(n, 415, 480)]);
    expect(contentBox(short, content).bottom).toBeCloseTo(1016.7, 1);
  });

  it("is not moved by blocks of code that run on to the next page, nor by a block taller than a page", () => {
    const runOn = [8, 9, 10, 11, 12, 13].map((n) => page(n, 650, 600, true));
    const b = contentBox([...ordinary, ...runOn, page(14, 24, 1038)], content);
    expect(b.bottom).toBeCloseTo(1016.7, 1);
  });

  it("lets a block that would end past that foot leave its picture to be drawn smaller: the hole is the real one", () => {
    // NOTE-03 as printed: its step's picture ends at 527 on page 58; the last step (508 tall, a 287 picture) went to page 59.
    const runOn = [8, 9, 10, 11, 12, 13].map((n) => page(n, 650, 600, true));
    const blocks: Placed[] = [...ordinary, ...runOn, { page: 58, top: 423, height: 104, picture: 104, after: 8 }, { page: 59, top: -1, height: 508, picture: 287, after: 16 }];
    const scale = fill(blocks, contentBox(blocks, content)).shrink[blocks.length - 1];
    expect(scale).toBeDefined();
    expect(527 + 16 + 508 - 287 * (1 - (scale ?? 1))).toBeLessThanOrEqual(1016.7 - SLACK + 1);
  });
});
