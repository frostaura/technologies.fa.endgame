// @vitest-environment node
import { deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pack, paletteImage, readObjects } from "./pdf-pack.ts";
import { encodePng, quantize } from "./palette.ts";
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

describe("a picture of few colours (round seven, academy 34)", () => {
  const image = (rgb: Buffer, w: number, h: number) => {
    const data = deflateSync(rgb);
    return Buffer.concat([Buffer.from(`\n<</Type /XObject\n/Subtype /Image\n/Width ${w}\n/Height ${h}\n/ColorSpace [/ICCBased 5 0 R]\n/BitsPerComponent 8\n/Filter /FlateDecode\n/Length ${data.length}>> stream\n`, "latin1"), data, Buffer.from("\nendstream\n", "latin1")]);
  };

  it("is stored as a palette, predicted row by row, every pixel the same colour as before", () => {
    const w = 64;
    const h = 48;
    const rgb = Buffer.alloc(w * h * 3);
    // Words on a page: runs of ground broken by strokes, irregular enough that the RGB does not pack better.
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let y = 0; y < h; y++) {
      // Most rows repeat the one above (a stroke runs down), as a screen's do.
      const fresh = y === 0 || next() < 0.3;
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!fresh) rgb.copyWithin(i * 3, (i - w) * 3, (i - w) * 3 + 3);
        else if (x % 6 === 0) {
          const r = next();
          rgb.set(r < 0.15 ? [37, 99, 235] : r < 0.35 ? [15, 23, 42] : [255, 255, 255], i * 3);
        } else rgb.copyWithin(i * 3, (i - 1) * 3, i * 3);
      }
    }
    const out = paletteImage(image(rgb, w, h)).toString("latin1");
    expect(out).toMatch(/\/ColorSpace \[\/Indexed \[\/ICCBased 5 0 R\] 2 <[0-9a-f]{18}>\]/);
    expect(out).toContain("/Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 64");
    const length = Number(/\/Length (\d+)/.exec(out)?.[1]);
    const from = out.indexOf("stream\n") + 7;
    const rows = inflateSync(Buffer.from(out.slice(from, from + length), "latin1"));
    const palette = (/<([0-9a-f]+)>/.exec(out)?.[1] ?? "").match(/.{6}/g) ?? [];
    // Undo the "up" filter and read each pixel's colour back.
    const prev = Buffer.alloc(w);
    for (let y = 0; y < h; y++) {
      expect(rows[y * (w + 1)]).toBe(2);
      for (let x = 0; x < w; x++) {
        const v = ((rows[y * (w + 1) + 1 + x] ?? 0) + (prev[x] ?? 0)) & 255;
        prev[x] = v;
        const i = y * w + x;
        expect(palette[v]).toBe([...rgb.subarray(i * 3, i * 3 + 3)].map((c) => c.toString(16).padStart(2, "0")).join(""));
      }
    }
  });

  it("leaves a photograph of more than 256 colours as it was", () => {
    const w = 32;
    const rgb = Buffer.alloc(w * w * 3);
    for (let i = 0; i < w * w; i++) rgb.set([i & 255, (i >> 2) & 255, (i * 7) & 255], i * 3);
    const before = image(rgb, w, w);
    expect(paletteImage(before)).toBe(before);
  });

  it("quantizes a capture to at most 32 colours and writes it as a palette PNG", () => {
    const rgba = new Uint8Array(40 * 10 * 4);
    for (let i = 0; i < 400; i++) rgba.set([(i * 3) & 255, (i * 5) & 255, (i * 11) & 255, 255], i * 4);
    const q = quantize(rgba, 40, 10);
    expect(q.palette.length / 3).toBeLessThanOrEqual(32);
    const png = encodePng(q);
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect(png.readUInt8(25)).toBe(3);
  });
});
