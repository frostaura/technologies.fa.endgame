// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The PDFs' text layer depends on the print version being set in static faces: Chromium draws a
 * variable font's glyphs as Type 3 pictures, which read back in fragments ("Talk t / o a projec / t").
 * `tools/render-pdf.ts` refuses a PDF with a Type 3 font; this holds the cause in place at unit speed.
 */

const root = path.resolve(import.meta.dirname, "..");
const css = readFileSync(path.join(root, "src/index.css"), "utf8");

/** The table tags of a WOFF file: a static face has no `fvar`. */
function tables(file: string): string[] {
  const b = readFileSync(file);
  expect(b.subarray(0, 4).toString("latin1")).toBe("wOFF");
  const n = b.readUInt16BE(12);
  return Array.from({ length: n }, (_, i) => b.subarray(44 + i * 20, 48 + i * 20).toString("latin1"));
}

describe("the print faces", () => {
  const faces = [...css.matchAll(/url\("\.\/(theme\/print-fonts\/[^"]+\.woff)"\)/g)].map((m) => m[1] ?? "");

  it("are declared, exist, and are static (no variation table)", () => {
    expect(faces.length).toBeGreaterThanOrEqual(8);
    for (const f of faces) {
      const file = path.join(root, "src", f);
      expect(existsSync(file), f).toBe(true);
      expect(tables(file), f).not.toContain("fvar");
      expect(tables(file), f).not.toContain("gvar");
    }
  });

  it("carry the italic semibold that a placeholder inside bold words needs (a synthetic one is a Type 3 picture)", () => {
    expect(faces).toContain("theme/print-fonts/inter-italic-600.woff");
  });

  it("set the whole print version, falling back only to static system faces, never a variable one", () => {
    const print = css.slice(css.indexOf("@media print"));
    const families = [...print.matchAll(/font-family:\s*([^;]+);/g)].map((m) => m[1] ?? "");
    // The body and the display face (a placeholder keeps the code's static monospace face on paper).
    expect(families.length).toBeGreaterThanOrEqual(2);
    for (const f of families) {
      expect(f).toMatch(/^"(Inter|Space Grotesk) Print"/);
      // The site's own faces are variable, and so is the system UI face on a Mac.
      expect(f).not.toMatch(/Variable|system-ui|ui-sans-serif|theme\(/);
    }
  });
});
