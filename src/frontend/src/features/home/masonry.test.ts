import { describe, expect, it } from "vitest";
import { balancedCount, evenTwoColumns, placeInColumns, stack } from "./masonry";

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

describe("balancedCount (desktop 1, real-stack 20)", () => {
  // A short division, a long one and a middling one: on three columns two sit 700+ px short of the long one.
  const heights: Record<string, number> = { tech: 380, learning: 1150, ops: 750 };
  const at = (k: string) => heights[k] ?? 0;
  it("takes fewer columns when they leave far less empty under the short ones", () => {
    expect(balancedCount(Object.keys(heights), 3, 1200, 24, at)).toBe(2);
    const cols = placeInColumns(Object.keys(heights), 2, at, 24).map((c) => c.reduce((n, k) => n + at(k) + 24, 0));
    expect(Math.max(...cols) - Math.min(...cols)).toBeLessThan(100);
  });
  it("keeps the width's own count when the columns already end together", () => {
    expect(balancedCount(["a", "b", "c"], 3, 1200, 24, () => 400)).toBe(3);
  });
});

describe("evenTwoColumns (real-stack 42, desktop 15)", () => {
  it("opens each column with the first two, then ends the two as close together as the items allow", () => {
    const heights: Record<string, number> = { change: 350, ask: 170, running: 710, history: 600, sharing: 300, secrets: 140, spend: 380, uses: 260, itself: 400 };
    const at = (k: string) => heights[k] ?? 0;
    const cols = evenTwoColumns(Object.keys(heights), 2, at, 24);
    expect(cols[0]?.[0]).toBe("change");
    expect(cols[1]?.[0]).toBe("ask");
    const ends = cols.map((c) => c.reduce((n, k) => n + at(k) + 24, 0));
    const greedy = placeInColumns(Object.keys(heights), 2, at, 24).map((c) => c.reduce((n, k) => n + at(k) + 24, 0));
    expect(Math.abs((ends[0] ?? 0) - (ends[1] ?? 0))).toBeLessThanOrEqual(Math.abs((greedy[0] ?? 0) - (greedy[1] ?? 0)));
    expect(Math.abs((ends[0] ?? 0) - (ends[1] ?? 0))).toBeLessThan(60);
    // Each column keeps the items' order.
    for (const c of cols) expect(c).toEqual([...c].sort((a, b) => Object.keys(heights).indexOf(a) - Object.keys(heights).indexOf(b)));
  });
});
