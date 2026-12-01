// @vitest-environment node
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { flowPages, fonts, summary, targets } from "./render-pdf.ts";

/** A small PDF as Chromium writes one: plain objects, and more of them packed in a deflated object stream. */
function pdf(): Buffer {
  const packed = ["10 0", "11 0"];
  const bodies = ["<< /Title (Core) /Parent 9 0 R /Dest [4 0 R /XYZ 0 0 0] >>", "<< /Title <FEFF0049> /Parent 10 0 R /Dest [5 0 R /XYZ 0 0 0] >>"];
  let offsets = "";
  let data = "";
  bodies.forEach((b, i) => {
    offsets += `${packed[i]?.split(" ")[0]} ${data.length} `;
    data += `${b}\n`;
  });
  const stream = deflateSync(Buffer.from(offsets + data, "latin1"));
  const head = [
    "%PDF-1.7",
    "1 0 obj << /Type /Catalog /Pages 2 0 R /Outlines 9 0 R /Dests 6 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R >> endobj",
    "4 0 obj << /Type /Page /Parent 2 0 R >> endobj",
    "5 0 obj << /Type /Page /Parent 2 0 R >> endobj",
    "6 0 obj << /flow-ID-01 [4 0 R /XYZ 0 0 0] /flow-APP-12 7 0 R /pk-3 [5 0 R /XYZ 0 801.89 0] /pk-4 8 0 R >> endobj",
    "8 0 obj [4 0 R /XYZ 0 441.89 0] endobj",
    "7 0 obj [5 0 R /XYZ 0 0 0] endobj",
    "9 0 obj << /Type /Outlines /First 10 0 R /Count 2 >> endobj",
    `12 0 obj << /Type /ObjStm /N 2 /First ${offsets.length} /Filter /FlateDecode /Length ${stream.length} >>\nstream\n`,
  ].join("\n");
  return Buffer.concat([Buffer.from(head, "latin1"), stream, Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1")]);
}

describe("reading a rendered PDF", () => {
  it("counts its pages and its bookmarks, packed or not", () => {
    expect(summary(pdf())).toEqual({ pages: 3, bookmarks: 2 });
  });

  it("finds the page each flow's anchor landed on", () => {
    expect(flowPages(pdf())).toEqual({ "ID-01": 2, "APP-12": 3 });
  });

  it("reads where each block's link target landed: its page and its top on the page, in CSS pixels (round five: 42)", () => {
    const at = targets(pdf());
    // 841.89 pt tall: 40 pt from the top is 53.3 px; 400 pt is 533.3 px.
    expect(at["pk-3"]?.page).toBe(3);
    expect(at["pk-3"]?.top).toBeCloseTo(53.33, 1);
    expect(at["pk-4"]?.page).toBe(2);
    expect(at["pk-4"]?.top).toBeCloseTo(533.33, 1);
  });

  it("tells real fonts from Type 3 pictures of letters, packed or not", () => {
    const real = Buffer.from(
      ["%PDF-1.7", "20 0 obj << /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+Inter-Regular /ToUnicode 21 0 R >> endobj", "22 0 obj << /Type /Font /Subtype /Type0 /BaseFont /BAAAAA+Menlo-Regular >> endobj", "%%EOF"].join("\n"),
      "latin1",
    );
    expect(fonts(real)).toEqual({ type3: 0, embedded: ["Inter-Regular", "Menlo-Regular"] });
    // What Chromium writes for a variable face: a Type 3 font with no name, its glyphs drawn as paths.
    const variable = Buffer.from(["%PDF-1.7", "30 0 obj << /Type /Font /Subtype /Type3 /FontMatrix [1 0 0 1 0 0] /CharProcs 31 0 R >> endobj", "%%EOF"].join("\n"), "latin1");
    expect(fonts(variable).type3).toBe(1);
    expect(fonts(pdf())).toEqual({ type3: 0, embedded: [] });
  });
});
