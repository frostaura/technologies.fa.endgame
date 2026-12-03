// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkPrint, dpiOf, pageFill, type CheckedBlock, type PrintedPicture } from "./print-check.ts";

const box = { top: 53, bottom: 1070 };
const span = box.bottom - box.top;
const pic = (over: Partial<PrintedPicture> = {}): PrintedPicture => ({ src: "./shots/print/a.png", step: "ID-01/1", pixels: 1200, width: 400, cuts: 0, ...over });
const block = (page: number, share: number, flow?: string, pictures: PrintedPicture[] = []): CheckedBlock => ({ page, top: box.top, height: share * span, ...(flow ? { flow } : {}), pictures });

describe("the print check (round seven, academy 34–37)", () => {
  it("reads a picture's density from its pixels and its printed width", () => {
    expect(dpiOf({ pixels: 1200, width: 400 })).toBeCloseTo(288);
    expect(checkPrint([block(3, 0.9, "ID-01", [pic()])], box)).toEqual([]);
  });

  it("fails a picture under 200 dpi", () => {
    const [problem] = checkPrint([block(3, 0.9, "ID-01", [pic({ pixels: 700, width: 400 })])], box);
    expect(problem).toMatch(/ID-01\/1 .*168 dpi, under 200/);
  });

  it("fails a picture whose edge cuts a line of words", () => {
    expect(checkPrint([block(3, 0.9, "ID-01", [pic({ cuts: 2 })])], box).join()).toMatch(/cuts 2 lines of words/);
  });

  it("fails one picture printed for two steps, and passes it printed once", () => {
    const twice = [block(3, 0.5, "ID-01", [pic()]), block(3, 0.9, "ID-02", [pic({ step: "ID-02/3" })])];
    expect(checkPrint(twice, box).join()).toMatch(/ID-02\/3 .*already printed/);
    expect(checkPrint([block(3, 0.5, "ID-01", [pic()]), block(3, 0.9, "ID-02", [pic({ src: "./shots/print/b.png", step: "ID-02/3" })])], box)).toEqual([]);
  });

  it("fails a page under 60% full whose flow runs on to the next page", () => {
    expect(checkPrint([block(4, 0.41, "OPS-21"), block(5, 0.8, "OPS-21")], box)).toEqual(["page 4 is 41% full in the middle of OPS-21"]);
  });

  it("passes a short page where its flow, or its path, truly ends", () => {
    expect(checkPrint([block(4, 0.3, "OPS-21"), block(5, 0.8, "OPS-22")], box)).toEqual([]);
    expect(checkPrint([block(9, 0.19, "TALK-15"), block(10, 0.2)], box)).toEqual([]);
  });

  it("measures a page by its lowest block, never past the foot of the page", () => {
    const fill = pageFill([{ page: 2, top: 400, height: 2000, pictures: [] }, block(2, 0.1)], box);
    expect(fill.get(2)).toBe(1);
  });

  it("counts a long step's words that run on from a page as filling it to its foot (round nine: RUN-01)", () => {
    // RUN-01 as printed: step 3 ends at 479 on page 68; step 4's 636 px of words (not a block) fill the rest and end
    // on page 69, where the mark after them stands at 99.
    const before: CheckedBlock = { page: 68, top: box.top + 399, height: 80, flow: "RUN-01", pictures: [] };
    const after: CheckedBlock = { page: 69, top: box.top + 99, height: 0, flow: "RUN-01", pictures: [], after: 636 };
    expect(pageFill([before, after], box).get(68)).toBeGreaterThan(0.99);
    expect(checkPrint([before, after, { page: 69, top: box.top + 115, height: 100, flow: "RUN-01", pictures: [], after: 16 }], box)).toEqual([]);
    // Only words between them: blocks set straight after each other leave the hole they leave.
    const next: CheckedBlock = { ...after, top: box.top, height: 0.8 * span, after: 16 };
    expect(checkPrint([before, next], box)).toEqual([`page 68 is ${Math.round((100 * 479) / span)}% full in the middle of RUN-01`]);
  });
});

describe("the print check (round eight, academy 29–33)", () => {
  it("fails a picture that shows almost nothing, one whose words print under 7 pt, and one an earlier picture already shows", () => {
    const out = checkPrint([block(3, 0.9, "ORG-18", [pic({ step: "ORG-18/4", empty: true }), pic({ src: "./shots/print/b.png", step: "ORG-18/2", points: 5.7 }), pic({ src: "./shots/print/c.png", step: "ORG-18/3", repeats: "ORG-18/1" })])], box);
    expect(out).toEqual([
      "ORG-18/4 (page 3): its picture shows almost nothing",
      "ORG-18/2 (page 3): its picture's words print at 5.7 pt, under 7",
      "ORG-18/3 (page 3): its picture shows nothing the picture of ORG-18/1 did not",
    ]);
    expect(checkPrint([block(3, 0.9, "ORG-18", [pic({ empty: false, points: 7.5 })])], box)).toEqual([]);
  });

  it("holds a block of code to what it says: it runs on only when it says so, with six of its lines before the cut", () => {
    const code = (c: { crosses: boolean; linesBefore: number; cue: boolean }): CheckedBlock => ({ ...block(7, 0.9, "ORG-18"), code: c });
    expect(checkPrint([code({ crosses: false, linesBefore: 12, cue: true })], box).join()).toMatch(/says it runs on to the next page, and ends on this one/);
    expect(checkPrint([code({ crosses: true, linesBefore: 12, cue: false })], box).join()).toMatch(/runs on to the next page without saying so/);
    expect(checkPrint([code({ crosses: true, linesBefore: 3, cue: true })], box).join()).toMatch(/leaves 3 of its lines at the foot of the page, under 6/);
    expect(checkPrint([code({ crosses: true, linesBefore: 6, cue: true }), code({ crosses: false, linesBefore: 9, cue: false })], box)).toEqual([]);
  });
});
