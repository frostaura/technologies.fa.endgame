import { describe, expect, it } from "vitest";
import { placeInColumns, stack } from "./masonry";

describe("placeInColumns", () => {
  it("puts each item under the shortest column so far, so a short division leaves no hole", () => {
    // Heights: a tall first division, then short ones. Fixed rows would leave a hole under each short one.
    const heights: Record<string, number> = { tech: 900, learning: 300, ops: 300, events: 200, studio: 100 };
    const cols = placeInColumns(Object.keys(heights), 3, (k) => heights[k] ?? 0);
    expect(cols).toEqual([["tech"], ["learning", "events"], ["ops", "studio"]]);
  });

  it("fills the first row left to right, and never makes an empty column", () => {
    expect(placeInColumns(["a", "b"], 2, () => 10)).toEqual([["a"], ["b"]]);
    expect(placeInColumns(["a"], 0, () => 10)).toEqual([["a"]]);
  });
});

describe("reading order (console-desktop 3)", () => {
  it("keeps the first row in the organisation's order at every column count", () => {
    const heights: Record<string, number> = { tech: 300, learning: 880, ops: 560, events: 200 };
    for (const count of [2, 3, 4]) {
      const firsts = placeInColumns(Object.keys(heights), count, (k) => heights[k] ?? 0, 24).map((c) => c[0]);
      expect(firsts).toEqual(Object.keys(heights).slice(0, count));
    }
  });
});

describe("stack", () => {
  it("gives each item its column and a top under the one before, gap between", () => {
    const h: Record<string, number> = { a: 100, b: 50, c: 30 };
    expect(stack([["a", "c"], ["b"]], (k) => h[k] ?? 0, 24)).toEqual([
      { item: "a", column: 0, top: 0, height: 100 },
      { item: "c", column: 0, top: 124, height: 30 },
      { item: "b", column: 1, top: 0, height: 50 },
    ]);
  });
});
