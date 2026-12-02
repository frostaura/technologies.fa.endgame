import { deflateSync, inflateSync } from "node:zlib";

/**
 * Packs a PDF's small objects into compressed object streams (PDF 1.5), as Chromium does not.
 *
 * A tagged PDF of the academy carries some twenty thousand structure elements — the reading order
 * a screen reader follows — each written as plain text, about 2 MB of the download. Packed, they
 * deflate to a fraction of that, which the 15 MB budget spends on sharper step pictures instead.
 * Nothing is changed but where the objects sit: every object keeps its number and its content,
 * streams (pages' content, pictures, fonts) are copied byte for byte, and a cross-reference stream
 * replaces the table.
 */

interface Obj {
  num: number;
  gen: number;
  /** The object's own bytes, between "N G obj" and "endobj". */
  body: Buffer;
  stream: boolean;
}

const latin = (b: Buffer) => b.toString("latin1");

/**
 * A picture Chromium stored as plain RGB that holds no more than 256 colours — every print copy,
 * which `tools/palette.ts` captured as a palette PNG — stored as a palette again: one byte a pixel
 * instead of three, each row predicted from the one above (PNG "up"), the colours the same exactly.
 * Chromium decodes every PNG it prints and deflates its RGB bytes, so a 30 KB palette picture reached
 * the PDF at 47 KB; this gives the PDF back the picture's own size. Anything else is left byte for byte.
 */
export function paletteImage(body: Buffer): Buffer {
  const text = latin(body);
  const at = text.indexOf("stream");
  if (at < 0) return body;
  const dict = text.slice(0, at);
  if (!/\/Subtype\s*\/Image\b/.test(dict) || !/\/Filter\s*\/FlateDecode\b/.test(dict) || /\/DecodeParms|\/SMask|\/Mask|\/Decode\b/.test(dict)) return body;
  if (!/\/BitsPerComponent 8\b/.test(dict)) return body;
  const space = /\/ColorSpace\s*(\/DeviceRGB|\[\s*\/ICCBased \d+ 0 R\s*\])/.exec(dict)?.[1];
  const width = Number(/\/Width (\d+)/.exec(dict)?.[1] ?? 0);
  const height = Number(/\/Height (\d+)/.exec(dict)?.[1] ?? 0);
  const length = Number(/\/Length (\d+)(?! \d+ R)/.exec(dict)?.[1] ?? -1);
  if (!space || !width || !height || length < 0) return body;
  let from = at + "stream".length;
  if (text[from] === "\r") from++;
  if (text[from] === "\n") from++;
  let raw: Buffer;
  try {
    raw = inflateSync(body.subarray(from, from + length));
  } catch {
    return body;
  }
  if (raw.length !== width * height * 3) return body;
  const entry = new Map<number, number>();
  const pixels = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i++) {
    const c = ((raw[i * 3] ?? 0) << 16) | ((raw[i * 3 + 1] ?? 0) << 8) | (raw[i * 3 + 2] ?? 0);
    let e = entry.get(c);
    if (e === undefined) {
      if (entry.size === 256) return body;
      e = entry.size;
      entry.set(c, e);
    }
    pixels[i] = e;
  }
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width + 1)] = 2;
    for (let x = 0; x < width; x++) rows[y * (width + 1) + 1 + x] = ((pixels[y * width + x] ?? 0) - (y ? (pixels[(y - 1) * width + x] ?? 0) : 0)) & 255;
  }
  const data = deflateSync(rows, { level: 9 });
  if (data.length >= length) return body;
  const palette = [...entry.keys()].map((c) => c.toString(16).padStart(6, "0")).join("");
  const head = `\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace [/Indexed ${space} ${entry.size - 1} <${palette}>] /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns ${width} >> /Length ${data.length} >>\nstream\n`;
  return Buffer.concat([Buffer.from(head, "latin1"), data, Buffer.from("\nendstream\n", "latin1")]);
}

/** Every indirect object in the file, in order, read by walking the file rather than its table. */
export function readObjects(pdf: Buffer): Obj[] {
  const text = latin(pdf);
  const out: Obj[] = [];
  const head = /(?:^|[\r\n])(\d+) (\d+) obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = head.exec(text))) {
    const start = m.index + m[0].length;
    // A stream's bytes may hold anything, "endobj" included: skip them by their length.
    const dictEnd = text.indexOf("stream", start);
    const nextEndobj = text.indexOf("endobj", start);
    let end = nextEndobj;
    let stream = false;
    // A stream follows its dictionary directly: "<< … >> stream".
    if (dictEnd >= 0 && dictEnd < nextEndobj && text.slice(start, dictEnd).trimEnd().endsWith(">>")) {
      stream = true;
      const dict = text.slice(start, dictEnd);
      const len = /\/Length (\d+)(?! \d+ R)/.exec(dict);
      let from = dictEnd + "stream".length;
      if (text[from] === "\r") from++;
      if (text[from] === "\n") from++;
      const endstream = len ? from + Number(len[1]) : text.indexOf("endstream", from);
      end = text.indexOf("endobj", endstream);
    }
    if (end < 0) break;
    out.push({ num: Number(m[1]), gen: Number(m[2]), body: pdf.subarray(start, end), stream });
    head.lastIndex = end + "endobj".length;
  }
  return out;
}

/** The trailer's entries a cross-reference stream must carry over. */
function trailerOf(text: string): string {
  const at = text.lastIndexOf("trailer");
  const dict = at >= 0 ? text.slice(at, text.indexOf("startxref", at)) : "";
  const pick = (key: string) => new RegExp(`/${key}\\s*(\\d+ \\d+ R|\\[[^\\]]*\\])`).exec(dict)?.[0] ?? "";
  return ["Root", "Info", "ID"].map(pick).filter(Boolean).join(" ");
}

export function pack(pdf: Buffer, perStream = 200): Buffer {
  const text = latin(pdf);
  if (!text.startsWith("%PDF-") || /\/Type\s*\/ObjStm/.test(text) || !text.includes("trailer")) return pdf;
  const objs = readObjects(pdf);
  const trailer = trailerOf(text);
  if (!/\/Root/.test(trailer)) return pdf;
  // The latest definition of each number wins, as a reader would take it.
  const byNum = new Map<number, Obj>();
  for (const o of objs) byNum.set(o.num, o);
  const all = [...byNum.values()].sort((a, b) => a.num - b.num);
  const loose = all.filter((o) => o.stream || o.gen !== 0);
  const packable = all.filter((o) => !o.stream && o.gen === 0);
  let next = (all.at(-1)?.num ?? 0) + 1;

  const parts: Buffer[] = [];
  let offset = 0;
  const write = (b: Buffer | string) => {
    const buf = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    parts.push(buf);
    offset += buf.length;
  };
  const version = /^%PDF-(\d\.\d)/.exec(text)?.[1] ?? "1.7";
  write(`%PDF-${Number(version) < 1.5 ? "1.7" : version}\n%\xe2\xe3\xcf\xd3\n`);

  // type 1: [offset, gen]; type 2: [stream number, index]
  const entries = new Map<number, [1, number, number] | [2, number, number]>();
  for (const o of loose) {
    entries.set(o.num, [1, offset, o.gen]);
    write(`${o.num} ${o.gen} obj`);
    write(o.stream ? paletteImage(o.body) : o.body);
    write("endobj\n");
  }
  for (let i = 0; i < packable.length; i += perStream) {
    const group = packable.slice(i, i + perStream);
    const num = next++;
    const bodies = group.map((o) => latin(o.body).trim());
    let at = 0;
    const index: string[] = [];
    group.forEach((o, k) => {
      index.push(`${o.num} ${at}`);
      at += Buffer.byteLength(bodies[k] ?? "", "latin1") + 1;
      entries.set(o.num, [2, num, k]);
    });
    const header = `${index.join(" ")}\n`;
    const data = deflateSync(Buffer.from(header + bodies.join("\n") + "\n", "latin1"), { level: 9 });
    entries.set(num, [1, offset, 0]);
    write(`${num} 0 obj\n<< /Type /ObjStm /N ${group.length} /First ${Buffer.byteLength(header, "latin1")} /Filter /FlateDecode /Length ${data.length} >>\nstream\n`);
    write(data);
    write("\nendstream\nendobj\n");
  }

  const xref = next++;
  const size = next;
  const xrefAt = offset;
  entries.set(xref, [1, xrefAt, 0]);
  const rows = Buffer.alloc(size * 7);
  for (let n = 0; n < size; n++) {
    const e = entries.get(n);
    const row = n * 7;
    if (!e) {
      // Free: object 0 heads the free list with generation 65535.
      rows.writeUInt8(0, row);
      rows.writeUInt32BE(0, row + 1);
      rows.writeUInt16BE(n === 0 ? 65535 : 0, row + 5);
      continue;
    }
    rows.writeUInt8(e[0], row);
    rows.writeUInt32BE(e[1], row + 1);
    rows.writeUInt16BE(e[2], row + 5);
  }
  const data = deflateSync(rows, { level: 9 });
  write(`${xref} 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] ${trailer} /Filter /FlateDecode /Length ${data.length} >>\nstream\n`);
  write(data);
  write(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`);
  return Buffer.concat(parts);
}
