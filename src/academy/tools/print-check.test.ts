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
});
