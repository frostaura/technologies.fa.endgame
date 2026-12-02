import { crc32, deflateSync } from "node:zlib";

/**
 * A print copy's pixels as a palette picture (round seven, academy 34): the console is flat ground,
 * hairlines, one accent and anti-aliased words, so a few dozen colours hold it exactly enough that no
 * reader can tell — and a palette picture at the capture's full 2× (about 250 dpi on paper) weighs less
 * than the soft quarter-quality JPEG it replaces. `tools/pdf-pack.ts` keeps it a palette inside the PDF.
 *
 * Median cut over the picture's own colours, weighted by how many pixels carry each, then every pixel
 * mapped to its nearest palette entry. No dithering: dither is noise, and noise is what makes text
 * look soft and what a compressor cannot pack.
 */

export interface Indexed {
  width: number;
  height: number;
  /** One byte per pixel: its entry in `palette`. */
  pixels: Uint8Array;
  /** Red, green, blue, three bytes per entry. */
  palette: Uint8Array;
}

/**
 * The most colours a print copy keeps. 20 holds a console's greys and its accent with no visible
 * shift (16 turned muted grey text blue); 32 cost the PDF a fifth more for no difference on paper,
 * and 24 put academy.pdf 0.12 MB over its 15 MB.
 */
export const COLOURS = 20;

/**
 * Pixels to the inch a print copy keeps at the size it prints: over the 200 the print check asks for,
 * so a picture never sits on the line. A capture sharper than this on paper (a wide crop set to the
 * column, a tall one held under its height cap) is brought down to it — area-averaged, which keeps
 * text edges clean where a sharper filter rings — and the bytes go to pictures that need them.
 */
export const PRINT_DPI = 202;

/** Area-averaged resampling of RGBA pixels to `nw` × `nh` (smaller): each new pixel the mean of what it covers. */
export function shrink(rgba: Uint8Array, w: number, h: number, nw: number, nh: number): Uint8Array {
  const out = new Uint8Array(nw * nh * 4);
  const sx = w / nw;
  const sy = h / nh;
  const acc = new Float64Array(nw * 4);
  for (let y = 0; y < nh; y++) {
    acc.fill(0);
    const y0 = y * sy;
    const y1 = y0 + sy;
    for (let yy = Math.floor(y0); yy < Math.min(h, Math.ceil(y1)); yy++) {
      const wy = Math.min(y1, yy + 1) - Math.max(y0, yy);
      for (let x = 0; x < nw; x++) {
        const x0 = x * sx;
        const x1 = x0 + sx;
        for (let xx = Math.floor(x0); xx < Math.min(w, Math.ceil(x1)); xx++) {
          const wgt = wy * (Math.min(x1, xx + 1) - Math.max(x0, xx));
          const i = (yy * w + xx) * 4;
          for (let c = 0; c < 4; c++) acc[x * 4 + c] = (acc[x * 4 + c] ?? 0) + (rgba[i + c] ?? 0) * wgt;
        }
      }
    }
    const area = sx * sy;
    for (let i = 0; i < nw * 4; i++) out[y * nw * 4 + i] = Math.round((acc[i] ?? 0) / area);
  }
  return out;
}

interface Bucket {
  colours: number[];
  count: number;
}

/** Reduces RGBA pixels (alpha ignored: a screenshot is opaque) to at most `colours` entries. */
export function quantize(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, colours = COLOURS): Indexed {
  const n = width * height;
  // Each distinct colour once, with how many pixels carry it.
  const counts = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const c = ((rgba[i * 4] ?? 0) << 16) | ((rgba[i * 4 + 1] ?? 0) << 8) | (rgba[i * 4 + 2] ?? 0);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const channel = (c: number, k: number) => (c >> (16 - 8 * k)) & 255;
  let buckets: Bucket[] = [{ colours: [...counts.keys()], count: n }];
  // Split the bucket with the widest channel span, weighted by its pixels, at its weighted median, until there are enough.
  while (buckets.length < colours) {
    let best = -1;
    let score = 0;
    let axis = 0;
    buckets.forEach((b, i) => {
      if (b.colours.length < 2) return;
      for (let k = 0; k < 3; k++) {
        let lo = 255;
        let hi = 0;
        for (const c of b.colours) {
          const v = channel(c, k);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        const s = (hi - lo) * Math.sqrt(b.count);
        if (s > score) {
          score = s;
          best = i;
          axis = k;
        }
      }
    });
    if (best < 0) break;
    const b = buckets[best] as Bucket;
    const sorted = [...b.colours].sort((x, y) => channel(x, axis) - channel(y, axis));
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < sorted.length - 1; i++) {
      acc += counts.get(sorted[i] as number) ?? 0;
      if (acc >= b.count / 2) {
        cut = i + 1;
        break;
      }
      cut = i + 1;
    }
    const left = sorted.slice(0, cut);
    const right = sorted.slice(cut);
    const weight = (cs: number[]) => cs.reduce((s, c) => s + (counts.get(c) ?? 0), 0);
    buckets = [...buckets.slice(0, best), { colours: left, count: weight(left) }, { colours: right, count: weight(right) }, ...buckets.slice(best + 1)];
  }
  // Each bucket's colour: its pixels' mean.
  const palette = new Uint8Array(buckets.length * 3);
  buckets.forEach((b, i) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    for (const c of b.colours) {
      const w = counts.get(c) ?? 0;
      r += channel(c, 0) * w;
      g += channel(c, 1) * w;
      bl += channel(c, 2) * w;
    }
    palette[i * 3] = Math.round(r / b.count);
    palette[i * 3 + 1] = Math.round(g / b.count);
    palette[i * 3 + 2] = Math.round(bl / b.count);
  });
  // Every distinct colour to its nearest entry, once.
  const nearest = new Map<number, number>();
  for (const c of counts.keys()) {
    let at = 0;
    let d = Infinity;
    for (let i = 0; i < buckets.length; i++) {
      const dr = channel(c, 0) - (palette[i * 3] ?? 0);
      const dg = channel(c, 1) - (palette[i * 3 + 1] ?? 0);
      const db = channel(c, 2) - (palette[i * 3 + 2] ?? 0);
      // Weighted toward green as the eye is, so greys stay grey.
      const e = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (e < d) {
        d = e;
        at = i;
      }
    }
    nearest.set(c, at);
  }
  const pixels = new Uint8Array(n);
  for (let i = 0; i < n; i++) pixels[i] = nearest.get(((rgba[i * 4] ?? 0) << 16) | ((rgba[i * 4 + 1] ?? 0) << 8) | (rgba[i * 4 + 2] ?? 0)) ?? 0;
  return { width, height, pixels, palette };
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A palette PNG (colour type 3, 8 bits), each row filtered "up" — the filter flat screens pack best with. */
export function encodePng(img: Indexed): Buffer {
  const { width, height, pixels, palette } = img;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8);
  ihdr.writeUInt8(3, 9);
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width + 1)] = y ? 2 : 0;
    for (let x = 0; x < width; x++) {
      const v = pixels[y * width + x] ?? 0;
      rows[y * (width + 1) + 1 + x] = y ? (v - (pixels[(y - 1) * width + x] ?? 0)) & 255 : v;
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", palette), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", new Uint8Array())]);
}

/** Its width and height, read from a PNG's header. */
export function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
