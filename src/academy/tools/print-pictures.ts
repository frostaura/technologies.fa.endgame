import { inflateSync } from "node:zlib";

/**
 * What a print copy's pixels say (round eight, academy 29–31): whether it shows anything, and whether
 * it shows what the picture before it already showed. Three rounds of crop rules still left frames on
 * the page that hold one short line in an empty ring, and the same chart, list or form twice in a row,
 * because a crop's rectangle cannot tell either: its pixels can. `tools/build-content.ts` reads every
 * print copy through these before the print version sees it (`choosePrints`), and `tools/render-pdf.ts`
 * holds the printed PDF to the same rules (`tools/print-check.ts`), so a copy that slips through fails
 * the build rather than reaching a reader.
 */

export interface Gray {
  width: number;
  height: number;
  /** One luminance byte per pixel. */
  pixels: Uint8Array;
  /**
   * How much of each pixel is the accent (0–255): the ring a step draws, its tint and a link. Two
   * pictures of one screen with the ring on another part of it differ there and nowhere else.
   */
  accent: Uint8Array;
}

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** A PNG of 8 bits per channel — palette (the print copies, `tools/palette.ts`), grey, RGB or RGBA, not interlaced — as luminance. */
export function decodeGray(png: Buffer): Gray {
  let at = 8;
  let width = 0;
  let height = 0;
  let type = 0;
  let palette: Buffer | null = null;
  const idat: Buffer[] = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at);
    const kind = png.toString("latin1", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + len);
    if (kind === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error("decodeGray reads 8-bit, non-interlaced PNGs only");
      type = data[9] ?? 0;
    } else if (kind === "PLTE") palette = data;
    else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    at += 12 + len;
  }
  const channels = type === 3 || type === 0 ? 1 : type === 2 ? 3 : type === 6 ? 4 : type === 4 ? 2 : 0;
  if (!channels) throw new Error(`decodeGray: colour type ${type} is not read`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x] ?? 0;
      const a = x >= channels ? (rows[y * stride + x - channels] ?? 0) : 0;
      const b = y ? (rows[(y - 1) * stride + x] ?? 0) : 0;
      const c = y && x >= channels ? (rows[(y - 1) * stride + x - channels] ?? 0) : 0;
      const p = filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0;
      rows[y * stride + x] = (v + p) & 255;
    }
  }
  const out = new Uint8Array(width * height);
  const accent = new Uint8Array(width * height);
  const lum = (r: number, g: number, b: number) => Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
  for (let i = 0; i < width * height; i++) {
    let rgb: [number, number, number];
    if (type === 3) {
      const e = (rows[i] ?? 0) * 3;
      rgb = [palette?.[e] ?? 0, palette?.[e + 1] ?? 0, palette?.[e + 2] ?? 0];
    } else if (channels === 1 || channels === 2) rgb = [rows[i * channels] ?? 0, rows[i * channels] ?? 0, rows[i * channels] ?? 0];
    else rgb = [rows[i * channels] ?? 0, rows[i * channels + 1] ?? 0, rows[i * channels + 2] ?? 0];
    out[i] = lum(...rgb);
    // Blue far over red: the accent itself — the ring's line, a link, a primary button — never its pale tint, which a ring fills and words sit on.
    accent[i] = rgb[2] - rgb[0] > 80 ? 255 : 0;
  }
  return { width, height, pixels: out, accent: thin(accent, width, height, Math.max(2, Math.round(width / 400))) };
}

/**
 * Of the accent, only its lines: a pixel within `r` of whose square less than half is accent. The
 * ring is a line round what it marks; a primary button or a selected chip is a filled shape, and a
 * change to one ("Pause" becoming "Resume") is a change the picture shows.
 */
function thin(mask: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const sum = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    sum[(y + 1) * (width + 1) + x + 1] = (mask[y * width + x] ? 1 : 0) + (sum[y * (width + 1) + x + 1] ?? 0) + (sum[(y + 1) * (width + 1) + x] ?? 0) - (sum[y * (width + 1) + x] ?? 0);
  }
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!mask[y * width + x]) continue;
    const x0 = Math.max(0, x - r);
    const y0 = Math.max(0, y - r);
    const x1 = Math.min(width, x + r + 1);
    const y1 = Math.min(height, y + r + 1);
    const n = (sum[y1 * (width + 1) + x1] ?? 0) - (sum[y0 * (width + 1) + x1] ?? 0) - (sum[y1 * (width + 1) + x0] ?? 0) + (sum[y0 * (width + 1) + x0] ?? 0);
    if (n < 0.5 * (x1 - x0) * (y1 - y0)) out[y * width + x] = 255;
  }
  return out;
}

/** Area-averaged to `w` × `h` (smaller). */
export function resample(img: Gray, w: number, h: number): Gray {
  const out = new Uint8Array(Math.max(1, w) * Math.max(1, h));
  const accent = new Uint8Array(out.length);
  const sx = img.width / w;
  const sy = img.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let sum = 0;
      let blue = 0;
      let n = 0;
      for (let yy = y0; yy < Math.min(img.height, y1); yy++) for (let xx = x0; xx < Math.min(img.width, x1); xx++) {
        sum += img.pixels[yy * img.width + xx] ?? 0;
        blue = Math.max(blue, img.accent[yy * img.width + xx] ?? 0);
        n++;
      }
      out[y * w + x] = n ? Math.round(sum / n) : 255;
      accent[y * w + x] = blue;
    }
  }
  return { width: w, height: h, pixels: out, accent };
}

/** What a picture carries, read in square cells of about a line's height (`contentOf`). */
export interface Content {
  /** The share of the cells that carry something. */
  share: number;
  /** Runs of cell rows, top to bottom, that carry anything: one line of words is one band. */
  bands: number;
  /** The tallest band, in cells. */
  tallest: number;
  /** The most of any one cell row that carries something. */
  rowFill: number;
}

/**
 * How much of a picture carries something — words, a control, a figure — rather than plain ground,
 * read in cells of about a line's height (`cell` pixels): a cell carries something when its pixels
 * vary across a fifth of its rows and of its columns. Ground of any shade is flat (the paper, a card's
 * fill, a ring's tint), and so is a cell crossed only by a hairline (a border, the ring's own line),
 * which varies along one row or one column only.
 */
export function contentOf(img: Gray, cell: number): Content {
  const c = Math.max(4, Math.round(cell));
  const across = Math.floor(img.width / c);
  const down = Math.floor(img.height / c);
  const perRow: number[] = [];
  let busy = 0;
  for (let cy = 0; cy < down; cy++) {
    let inRow = 0;
    for (let cx = 0; cx < across; cx++) {
      const x0 = cx * c;
      const y0 = cy * c;
      const counts = new Map<number, number>();
      for (let y = y0; y < y0 + c; y++) for (let x = x0; x < x0 + c; x++) {
        const v = (img.pixels[y * img.width + x] ?? 0) >> 3;
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      let ground = 0;
      let most = -1;
      for (const [v, n] of counts) if (n > most) {
        most = n;
        ground = v;
      }
      const rows = new Set<number>();
      const cols = new Set<number>();
      for (let y = y0; y < y0 + c; y++) for (let x = x0; x < x0 + c; x++) {
        if (Math.abs(((img.pixels[y * img.width + x] ?? 0) >> 3) - ground) > 3) {
          rows.add(y);
          cols.add(x);
        }
      }
      if (rows.size >= c * 0.2 && cols.size >= c * 0.2) inRow++;
    }
    busy += inRow;
    perRow.push(inRow);
  }
  let bands = 0;
  let tallest = 0;
  let run = 0;
  for (const n of [...perRow, 0]) {
    if (n) run++;
    else if (run) {
      bands++;
      tallest = Math.max(tallest, run);
      run = 0;
    }
  }
  return { share: across * down ? busy / (across * down) : 0, bands, tallest, rowFill: across ? Math.max(0, ...perRow) / across : 0 };
}

/**
 * A frame that shows almost nothing (round eight, academy 29): under `EMPTY_SHARE` of it carries
 * anything (an empty bar, a skeleton, a card round one line at its foot), or all it carries is one
 * short line across a frame much wider than it ("The organisations" in a full-width ring). The step's
 * words already say what such a picture would.
 */
export const EMPTY_SHARE = 0.05;
export function isEmpty(c: Content): boolean {
  return c.share < EMPTY_SHARE || (c.share < 0.1 && c.bands <= 1 && c.tallest <= 4 && c.rowFill < 0.3);
}

/** Cells of about a line's height: 16 of the console's CSS pixels, in the copy's own pixels. */
export const cellOf = (pixels: number, cssWidth: number) => (pixels / cssWidth) * 16;

/**
 * A picture at one sample per `per` CSS pixels, so two print copies drawn at different scales
 * compare like for like. `cssWidth` is the width the copy pictures, in the console's CSS pixels.
 */
export function atCss(img: Gray, cssWidth: number, per = 4): Gray {
  const k = cssWidth / per / img.width;
  return resample(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
}

/** A sample this far from its counterpart (0–255) shows something the other does not: a word, a line, a value. */
const DIFFERENT = 32;

/**
 * Whether `small` matches `big` at an offset: under `limit` of its samples differ, leaving out any
 * sample either picture draws in the accent (the ring, which moves from step to step). Gives up as
 * soon as it cannot match.
 */
function matchesAt(big: Gray, small: Gray, ox: number, oy: number, limit: number): boolean {
  const most = limit * small.width * small.height;
  let off = 0;
  for (let y = 0; y < small.height; y++) {
    for (let x = 0; x < small.width; x++) {
      const i = (y + oy) * big.width + x + ox;
      const j = y * small.width + x;
      if (big.accent[i] || small.accent[j]) continue;
      if (Math.abs((big.pixels[i] ?? 0) - (small.pixels[j] ?? 0)) > DIFFERENT) off++;
    }
    if (off > most) return false;
  }
  // Few samples differ in all; but a word changed ("Technologies" to "Learning", "Pause" to "Resume") is a few samples close
  // together. A cell of 4 × 4 samples (16 CSS pixels: about a word's height) mostly different is a change the picture shows.
  for (let cy = 0; cy + 4 <= small.height; cy += 2) for (let cx = 0; cx + 4 <= small.width; cx += 2) {
    let n = 0;
    for (let y = cy; y < cy + 4; y++) for (let x = cx; x < cx + 4; x++) {
      const i = (y + oy) * big.width + x + ox;
      const j = y * small.width + x;
      if (!big.accent[i] && !small.accent[j] && Math.abs((big.pixels[i] ?? 0) - (small.pixels[j] ?? 0)) > DIFFERENT) n++;
    }
    if (n >= CHANGED_CELL) return false;
  }
  return true;
}

/** Of a cell's 16 samples, this many different is a word or a control that changed. */
const CHANGED_CELL = 10;

/** The most of a later picture that may differ from an earlier one for it to show nothing new: a clock's minute, a cursor. */
export const SAME_SHARE = 0.03;

/** Under this share of an earlier picture's area, a later one inside it is a detail brought close, never a repeat. */
export const DETAIL = 0.35;

/**
 * Whether a picture shows nothing an earlier one did not (round eight, academy 30: the same chart,
 * list or form printed twice in a row): `later`, at the same scale, matches some place inside
 * `earlier` (or all of it, give or take `slack` samples at its edges), the ring aside. Both at
 * `atCss` samples. A later picture that shows more than the earlier one, or a small part of it (`DETAIL`), is never
 * a repeat.
 */
export function shownIn(earlier: Gray, later: Gray, slack = 2): boolean {
  if (later.width > earlier.width + slack || later.height > earlier.height + slack) return false;
  // A small part brought close (a field, one line) is a detail worth its own picture; most of the earlier picture again is not.
  if (later.width * later.height < DETAIL * earlier.width * earlier.height) return false;
  const w = Math.min(later.width, earlier.width);
  const h = Math.min(later.height, earlier.height);
  const pick = (src: Uint8Array) => Uint8Array.from({ length: w * h }, (_, i) => src[Math.floor(i / w) * later.width + (i % w)] ?? 0);
  const inner = w === later.width && h === later.height ? later : { width: w, height: h, pixels: pick(later.pixels), accent: pick(later.accent) };
  for (let oy = 0; oy <= earlier.height - h; oy++) for (let ox = 0; ox <= earlier.width - w; ox++) if (matchesAt(earlier, inner, ox, oy, SAME_SHARE)) return true;
  return false;
}

/** The smallest a picture's smallest words may print, in points (round eight, academy 31: a bar across the screen printed its words at 5.6 pt). */
export const MIN_POINTS = 7;

/** A print copy as `make academy-shots` names it in `public/shots/index.json`. */
export interface PrintEntry {
  file: string;
  whole: boolean;
  width?: number;
  height?: number;
  font?: number;
  pixels?: number;
  cuts?: number;
}

/** What the pixels of one print copy, or of one following another, were found to be: kept by file name, as the files are named by their bytes. */
export interface PictureMemo {
  empty: Record<string, boolean>;
  /** `<earlier file>|<later file>` → whether the later shows nothing the earlier did not. */
  repeats: Record<string, boolean>;
}

/** Why a print copy is not printed: it shows almost nothing, its words would print too small, or an earlier step's picture already shows it. */
export type Left = { key: string; why: "empty" | "small" } | { key: string; why: "repeat"; of: string };

/**
 * The print copies the print version prints (round eight, academy 29–31). Read flow by flow in step
 * order (the steps, then the branches): a copy that shows almost nothing (`isEmpty`), or whose
 * smallest words would print under `MIN_POINTS`, is left out — the step prints its words alone; a
 * copy an earlier picture of the same flow already shows (`shownIn`) is pointed at that picture, so
 * the step prints its caption under its words and no second copy. `points` is how large a copy's
 * smallest words print (`printedPoints` in print-crop.ts); `read` gives a copy's pixels.
 */
export function choosePrints(prints: Record<string, PrintEntry>, read: (file: string) => Buffer, points: (font: number, width: number) => number, memo: PictureMemo = { empty: {}, repeats: {} }): { kept: Record<string, PrintEntry>; left: Left[] } {
  const kept: Record<string, PrintEntry> = {};
  const left: Left[] = [];
  const order = (k: string) => {
    const [, step = ""] = k.split("/");
    return step.startsWith("v") ? 1000 + Number(step.slice(1)) : Number(step);
  };
  const byFlow = new Map<string, string[]>();
  for (const k of Object.keys(prints)) {
    const flow = k.split("/")[0] ?? k;
    byFlow.set(flow, [...(byFlow.get(flow) ?? []), k]);
  }
  const gray = new Map<string, Gray>();
  const pixels = (p: PrintEntry) => {
    const g = gray.get(p.file) ?? decodeGray(read(p.file));
    gray.set(p.file, g);
    return g;
  };
  for (const keys of byFlow.values()) {
    const shown: { key: string; entry: PrintEntry; css?: Gray }[] = [];
    for (const key of keys.sort((a, b) => order(a) - order(b))) {
      const p = prints[key];
      if (!p) continue;
      // The same file as an earlier step: the print version already prints it once.
      if (shown.some((s) => s.entry.file === p.file)) {
        kept[key] = p;
        continue;
      }
      const width = p.width ?? 0;
      if (p.font && width && points(p.font, width) < MIN_POINTS) {
        left.push({ key, why: "small" });
        continue;
      }
      const empty = (memo.empty[p.file] ??= width ? isEmpty(contentOf(pixels(p), cellOf(pixels(p).width, width))) : false);
      if (empty) {
        left.push({ key, why: "empty" });
        continue;
      }
      let later: Gray | undefined;
      const css = () => (later ??= atCss(pixels(p), width));
      let of: { key: string; entry: PrintEntry } | undefined;
      for (const s of shown) {
        const id = `${s.entry.file}|${p.file}`;
        if (!width || !s.entry.width) continue;
        s.css ??= atCss(pixels(s.entry), s.entry.width);
        const same = (memo.repeats[id] ??= shownIn(s.css, css()));
        if (same) {
          of = s;
          break;
        }
      }
      if (of) {
        left.push({ key, why: "repeat", of: of.key });
        kept[key] = of.entry;
        continue;
      }
      kept[key] = p;
      shown.push({ key, entry: p, ...(later ? { css: later } : {}) });
    }
  }
  return { kept, left };
}
