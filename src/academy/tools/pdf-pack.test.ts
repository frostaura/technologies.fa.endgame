// @vitest-environment node
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pack, readObjects } from "./pdf-pack.ts";
import { flowPages, fonts, summary } from "./render-pdf.ts";

/** A small PDF as Chromium writes one: plain objects, a stream whose bytes hold "endobj", a classic table and trailer. */
function pdf(): Buffer {
  const content = "BT (endobj 9 0 obj) Tj ET";
  const objs = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Outlines 9 0 R /Dests 6 0 R /StructTreeRoot 20 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\n",
    `5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`,
    "6 0 obj\n<< /flow-ID-01 [4 0 R /XYZ 0 0 0] >>\nendobj\n",
    "9 0 obj\n<< /Type /Outlines /First 10 0 R /Count 1 >>\nendobj\n",
    "10 0 obj\n<< /Title (Core) /Parent 9 0 R /Dest [4 0 R /XYZ 0 0 0] >>\nendobj\n",
    "11 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+Inter-Regular >>\nendobj\n",
    "20 0 obj\n<< /Type /StructTreeRoot /K 21 0 R >>\nendobj\n",
    "21 0 obj\n<< /Type /StructElem /S /P /P 20 0 R /Pg 3 0 R /K 0 >>\nendobj\n",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const o of objs) {
    offsets.push(body.length);
    body += o;
  }
  return Buffer.from(`${body}xref\n0 22\ntrailer\n<< /Size 22 /Root 1 0 R /ID [<ab> <ab>] >>\nstartxref\n${offsets.at(-1)}\n%%EOF\n`, "latin1");
}

describe("packing a PDF's small objects into object streams", () => {
  it("keeps every object's number and content, and every stream byte for byte", () => {
    const before = readObjects(pdf());
    const packed = pack(pdf(), 4);
    expect(packed.toString("latin1")).toMatch(/^%PDF-1\.7/);
    expect(packed.toString("latin1")).toContain("/Type /ObjStm");
    expect(packed.toString("latin1")).toContain("/Type /XRef");
    // The stream (whose bytes hold "endobj") is copied whole.
    expect(packed.toString("latin1")).toContain("BT (endobj 9 0 obj) Tj ET");
    // Unpack each object stream and find every small object in one of them.
    const text = packed.toString("latin1");
    const inside: string[] = [];
    for (const m of text.matchAll(/\/Type \/ObjStm \/N (\d+) \/First (\d+) \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const from = (m.index ?? 0) + m[0].length;
      inside.push(inflateSync(packed.subarray(from, from + Number(m[3]))).toString("latin1"));
    }
    for (const o of before.filter((x) => !x.stream)) expect(inside.join("\n")).toContain(o.body.toString("latin1").trim());
  });

  it("reads back the same pages, bookmarks, destinations and fonts", () => {
    const packed = pack(pdf(), 4);
    expect(summary(packed)).toEqual(summary(pdf()));
    expect(summary(packed)).toEqual({ pages: 2, bookmarks: 1 });
    expect(flowPages(packed)).toEqual({ "ID-01": 2 });
    expect(fonts(packed)).toEqual(fonts(pdf()));
  });

  it("carries the trailer's root and id into the cross-reference stream, and leaves an already packed file alone", () => {
    const packed = pack(pdf());
    expect(packed.toString("latin1")).toMatch(/\/Type \/XRef \/Size \d+ \/W \[1 4 2\] \/Root 1 0 R \/ID \[<ab> <ab>\]/);
    expect(pack(packed)).toBe(packed);
  });
});
