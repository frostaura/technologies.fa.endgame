import { inflateSync } from "node:zlib";
import path from "node:path";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { serve } from "./serve.ts";
import { pack } from "./pdf-pack.ts";
import { CODE_HOLE, contentBox, fill, type Filling, type Placed } from "./print-pack.ts";
import { MIN_CODE_LINES, checkPrint, dpiOf, pageFill, type CheckedBlock, type PrintedCode, type PrintedPicture } from "./print-check.ts";
import { atCss, cellOf, contentOf, decodeGray, isEmpty, shownIn, type Gray, type PictureMemo } from "./print-pictures.ts";
import { printedPoints } from "./print-crop.ts";

/**
 * Renders the print version to `academy.pdf` and `operator-handbook.pdf` inside the assembled
 * site, with headless Chromium, so both download from the cover. Every page past the cover carries
 * a running header (the document's name) and its page number, drawn in the page's own margin boxes
 * (src/index.css), so the covers carry neither; the contents give each flow's page.
 * Those page numbers come from a first pass: Chromium writes each flow's anchor (`#flow-<ID>`) as a
 * named destination on the page it landed on, which `flowPages` reads back; the second pass prints
 * them. The numbers sit at the end of contents lines that already exist, so they move nothing.
 * Both carry bookmarks (the outline Chromium builds from the print route's headings: each path and
 * each flow) and are tagged, and each step picture is embedded once however often it appears.
 *
 *   node tools/render-pdf.ts [siteDir]
 */

const dir = path.resolve(process.argv[2] ?? path.resolve(import.meta.dirname, "../../../site"));
const port = Number(process.env.PDF_PORT ?? 5690);
/** The most either PDF may weigh, in bytes. */
export const PDF_BUDGET = 15_000_000;

/** The PDF's objects, inflated where they are compressed object streams, as text: enough to read its page tree and named destinations. */
function objects(pdf: Buffer): Map<number, string> {
  const out = new Map<number, string>();
  const text = pdf.toString("latin1");
  const plain = /(\d+) 0 obj([\s\S]*?)endobj/g;
  for (const m of text.matchAll(plain)) {
    const body = m[2] ?? "";
    out.set(Number(m[1]), body);
    // An object stream holds further objects, deflated.
    if (/\/Type\s*\/ObjStm/.test(body)) {
      const start = text.indexOf("stream", m.index ?? 0) + "stream".length;
      const from = text[start] === "\r" ? start + 2 : start + 1;
      const end = text.indexOf("endstream", from);
      try {
        const raw = inflateSync(pdf.subarray(from, end)).toString("latin1");
        const n = Number(/\/N (\d+)/.exec(body)?.[1] ?? 0);
        const first = Number(/\/First (\d+)/.exec(body)?.[1] ?? 0);
        const head = raw.slice(0, first).trim().split(/\s+/).map(Number);
        for (let i = 0; i < n; i++) {
          const num = head[i * 2] ?? 0;
          const off = first + (head[i * 2 + 1] ?? 0);
          const next = i + 1 < n ? first + (head[(i + 1) * 2 + 1] ?? 0) : raw.length;
          out.set(num, raw.slice(off, next));
        }
      } catch {
        // Not a stream this reader understands: its objects are simply not consulted.
      }
    }
  }
  return out;
}

/** The page objects, in order: the page tree walked from its root. */
function pageList(objs: Map<number, string>): number[] {
  const pages: number[] = [];
  const rootRef = [...objs.values()].map((b) => /\/Type\s*\/Catalog[\s\S]*?\/Pages (\d+) 0 R/.exec(b)?.[1]).find(Boolean);
  const walk = (n: number) => {
    const body = objs.get(n) ?? "";
    if (/\/Type\s*\/Pages\b/.test(body)) {
      const kids = /\/Kids\s*\[([^\]]*)\]/.exec(body)?.[1] ?? "";
      for (const k of kids.matchAll(/(\d+) 0 R/g)) walk(Number(k[1]));
    } else pages.push(n);
  };
  if (rootRef) walk(Number(rootRef));
  return pages;
}

/** How many pages, and how many bookmarks (outline items: each has a title and a parent). */
export function summary(pdf: Buffer): { pages: number; bookmarks: number } {
  const objs = objects(pdf);
  const bookmarks = [...objs.values()].filter((b) => /\/Title\s*[(<]/.test(b) && /\/Parent \d+ 0 R/.test(b)).length;
  return { pages: pageList(objs).length, bookmarks };
}

/**
 * The fonts a PDF embeds, by kind. Text must be set in real fonts (Type0 or TrueType), whose glyphs
 * map back to their characters: Chromium draws a variable font's glyphs as Type 3 pictures, and a
 * reader then reads that text back in fragments ("Talk t / o a projec / t"), so search, copy and
 * screen readers get broken words. The print version is set in static faces (src/index.css).
 */
export function fonts(pdf: Buffer): { type3: number; embedded: string[] } {
  let type3 = 0;
  const embedded = new Set<string>();
  for (const body of objects(pdf).values()) {
    if (!/\/Type\s*\/Font\b/.test(body)) continue;
    const subtype = /\/Subtype\s*\/(\w+)/.exec(body)?.[1];
    if (subtype === "Type3") type3++;
    else if (subtype === "Type0") {
      const base = /\/BaseFont\s*\/[A-Z]{6}\+([\w-]+)/.exec(body)?.[1];
      if (base) embedded.add(base);
    }
  }
  return { type3, embedded: [...embedded].sort() };
}

/** Each flow's page, 1-based, from the named destinations Chromium writes for `#flow-<ID>` anchors. */
export function flowPages(pdf: Buffer): Record<string, number> {
  const objs = objects(pdf);
  const pages = pageList(objs);
  const index = new Map(pages.map((p, i) => [p, i + 1]));
  const out: Record<string, number> = {};
  for (const body of objs.values()) {
    // A /Dests dictionary (/flow-ID-01 [12 0 R /XYZ ...]) or a names array ((flow-ID-01) [12 0 R ...]);
    // either may point at an array object instead (… 40 0 R).
    for (const m of body.matchAll(/(?:\/|\()flow-([A-Z]+-\d+)\)?\s*(?:\[\s*(\d+) 0 R|(\d+) 0 R)/g)) {
      let page = m[2] ? Number(m[2]) : undefined;
      if (!page && m[3]) page = Number(/\[\s*(\d+) 0 R/.exec(objs.get(Number(m[3])) ?? "")?.[1] ?? 0);
      const at = page ? index.get(page) : undefined;
      if (at && m[1]) out[m[1]] = at;
    }
  }
  return out;
}

/** A4's height and width in CSS pixels, and its content box: the `@page` margins of src/index.css (14 mm top and bottom), which Chromium honours over the PDF's own. */
const PAGE = { width: Math.round((210 * 96) / 25.4), height: (297 * 96) / 25.4 };
export const CONTENT = { top: (14 * 96) / 25.4, bottom: ((297 - 14) * 96) / 25.4 };

/**
 * Where Chromium put each target of a link: `pk-<n>` → its page (1-based) and its top on that page,
 * in CSS pixels from the page's top edge, read from the named destinations it writes
 * (`/pk-12 [40 0 R /XYZ 0 812.5 0]`, the height in points from the page's foot).
 */
export function targets(pdf: Buffer): Record<string, { page: number; top: number }> {
  const objs = objects(pdf);
  const index = new Map(pageList(objs).map((p, i) => [p, i + 1]));
  const out: Record<string, { page: number; top: number }> = {};
  const pageHeightPt = 841.89;
  for (const body of objs.values()) {
    for (const m of body.matchAll(/(?:\/|\()(pk-\d+)\)?\s*(?:\[\s*(\d+) 0 R\s*\/XYZ\s+[-\d.]+\s+([-\d.]+)|(\d+) 0 R)/g)) {
      let ref = m[2];
      let y = m[3];
      if (!ref && m[4]) {
        const arr = /\[\s*(\d+) 0 R\s*\/XYZ\s+[-\d.]+\s+([-\d.]+)/.exec(objs.get(Number(m[4])) ?? "");
        ref = arr?.[1];
        y = arr?.[2];
      }
      const page = ref ? index.get(Number(ref)) : undefined;
      if (page && m[1] && y !== undefined) out[m[1]] = { page, top: ((pageHeightPt - Number(y)) * 96) / 72 };
    }
  }
  return out;
}

/**
 * Prepares the print version for paper, the same way on every render so the page numbers read on
 * one are the pages of the next: names every block that must not split `pk-<n>` (and, with
 * `links`, adds a link to each, out of sight, so Chromium writes where each landed), draws the
 * pictures `shrink` says smaller, and puts the cue on a block of code too tall for any page.
 * Returns each block's height, its picture's height and its gap after the one before.
 */
interface Measured {
  height: number;
  picture?: number;
  code?: boolean;
  after: number;
  /** The flow it belongs to (its article's), and the step pictures in it, as `tools/print-check.ts` reads them. */
  flow?: string;
  pictures: PrintedPicture[];
  /** A block of code: where each of its lines ends, from its top, and whether it says it runs on to the next page. */
  lines?: number[];
  cue?: boolean;
}

/** How a render sets the blocks of code: which say they run on (`cues`) and which start a page (`pushed`), by block index. */
interface CodeSetting {
  cues: number[];
  pushed: number[];
}

async function prepare(page: Page, filling: Filling, code: CodeSetting, links: boolean): Promise<Measured[]> {
  return page.evaluate(
    ([shrinkBy, runOn, cues, pushed, withLinks, pageContent, codeHole]) => {
      const doc = document.querySelector(".print-doc");
      if (!doc) return [];
      const avoid = (el: Element) => getComputedStyle(el).breakInside === "avoid";
      const els = [...doc.querySelectorAll<HTMLElement>("*")].filter((el) => {
        if (!avoid(el)) return false;
        for (let up = el.parentElement; up && up !== doc; up = up.parentElement) if (avoid(up)) return false;
        return true;
      });
      for (const [i, scale] of Object.entries(shrinkBy)) {
        const img = els[Number(i)]?.querySelector("img");
        if (img) img.style.width = `${(img.getBoundingClientRect().width * scale).toFixed(2)}px`;
      }
      // A block of code longer than a page, one taller than a quarter page (round seven, academy 37: moved whole, one left a page
      // 38% full), or one let run on rather than leave a hole, may be cut by the printer between its lines. It says so first only
      // where the printer did cut it (`cues`, read off the render before: round eight, academy 33), and one that would leave
      // fewer than six of its lines at the foot of a page starts the next page instead (`pushed`, round eight, academy 32).
      const pres = new Set(els.filter((el) => el.matches("pre[data-pack=code]")));
      els.forEach((pre, i) => {
        if (!pres.has(pre)) return;
        if (runOn.includes(i) || pre.getBoundingClientRect().height > pageContent * codeHole) pre.style.breakInside = "auto";
        if (pushed.includes(i)) pre.style.breakBefore = "page";
        // Its line is set in the head of every block the printer may cut, inside its ground, and shown only in one it did: whether a
        // block says so then moves nothing, so what each says settles in one more render rather than shifting the blocks after it
        // back and forth; a block that does not run on keeps only a little more ground at its head, never a blank line over it.
        if (pre.style.breakInside === "auto") {
          let cue = pre.querySelector<HTMLElement>(":scope > [data-cue]");
          if (!cue) {
            cue = document.createElement("span");
            cue.setAttribute("data-cue", "");
            cue.setAttribute("aria-hidden", "true");
            // The classes are the site's own (each drawn somewhere in src/, so the built CSS has them); its place is set here.
            cue.className = "font-sans text-xs italic text-ink-muted";
            Object.assign(cue.style, { position: "absolute", right: "0.75rem", top: "0.5rem" });
            cue.textContent = "Runs on to the next page";
            pre.style.position = "relative";
            pre.style.paddingTop = "2rem";
            pre.prepend(cue);
          }
          cue.style.visibility = cues.includes(i) ? "visible" : "hidden";
        }
      });
      const list = withLinks ? document.createElement("div") : null;
      const out = els.map((el, i) => {
        el.setAttribute("data-pk", String(i));
        if (!el.id) el.id = `pk-${i}`;
        if (list) {
          const a = document.createElement("a");
          a.href = `#${el.id}`;
          a.textContent = ".";
          list.appendChild(a);
        }
        const r = el.getBoundingClientRect();
        const prev = els[i - 1]?.getBoundingClientRect();
        const imgs = el.querySelectorAll("img");
        const img = imgs[0];
        const flow = el.closest<HTMLElement>("article[data-flow]")?.dataset.flow;
        const pictures = [...imgs]
          .filter((i) => i.dataset.printStep)
          .map((i) => ({ src: i.getAttribute("src") ?? "", step: i.dataset.printStep ?? "", pixels: Number(i.dataset.pixels) || i.naturalWidth, width: i.getBoundingClientRect().width, cuts: Number(i.dataset.cuts ?? 0), font: Number(i.dataset.font ?? 0), cssWidth: Number(i.dataset.cssWidth ?? 0) }));
        const isCode = el.matches("pre[data-pack=code]");
        // Where each PRINTED line ends: a line of the terminal that wraps prints as several, and is cut between them. Counted
        // by the terminal's own lines, a block of three long wrapped lines could never keep six before a cut, and moving it
        // to the next page and back again never settled (the operator handbook's OPS-18, round nine).
        const lines = isCode
          ? [...el.children]
              .filter((c) => !c.matches("[data-cue]"))
              .flatMap((c) => {
                const range = document.createRange();
                range.selectNodeContents(c);
                const boxes = [...range.getClientRects()].filter((x) => x.height > 0).map((x) => x.bottom - r.top);
                return boxes.length ? boxes : [c.getBoundingClientRect().bottom - r.top];
              })
              .sort((x, y) => x - y)
              .filter((l, k, all) => k === 0 || l - (all[k - 1] ?? 0) > 2)
          : undefined;
        return { height: r.height, ...(imgs.length === 1 && img ? { picture: img.getBoundingClientRect().height } : {}), ...(isCode ? { code: true, lines, cue: el.querySelector<HTMLElement>(":scope > [data-cue]")?.style.visibility === "visible" } : {}), after: prev ? r.top - prev.bottom : 0, ...(flow ? { flow } : {}), pictures };
      });
      if (list) {
        // On the first page, under everything else and too faint to see: only the throwaway first render carries it.
        list.setAttribute("style", "position:absolute;left:0;top:0;width:4px;height:4px;overflow:hidden;opacity:0.01;font-size:1px");
        doc.appendChild(list);
      }
      return out;
    },
    [filling.shrink, filling.runOn, code.cues, code.pushed, links, CONTENT.bottom - CONTENT.top, CODE_HOLE] as const,
  );
}

async function render(page: Page, route: string, filling: Filling, code: CodeSetting, links: boolean): Promise<{ pdf: Buffer; blocks: (Measured & { id: string })[] }> {
  // The page's width and height, so the print layout is measured as it prints and a block sized to the screen (the cover) as the page it fills.
  await page.setViewportSize({ width: PAGE.width, height: Math.floor(CONTENT.bottom - CONTENT.top) });
  await page.goto(`http://127.0.0.1:${port}/academy/${route}`);
  await page.waitForSelector("html[data-print=ready]");
  await page.emulateMedia({ media: "print" });
  // The print faces (static, so the PDF carries real text: src/index.css) are fetched only once
  // print styles apply: load every one before printing, or a page could be set in a fallback.
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].filter((f) => f.family.replace(/"/g, "").endsWith(" Print")).map((f) => f.load()));
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? undefined : i.decode().catch(() => undefined))));
  });
  const measured = await prepare(page, filling, code, links);
  const ids = await page.evaluate(() => [...document.querySelectorAll("[data-pk]")].map((el) => el.id));
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    margin: { top: "16mm", bottom: "16mm" },
    outline: true,
    tagged: true,
  });
  return { pdf, blocks: measured.map((m, i) => ({ id: ids[i] ?? "", ...m })) };
}

/**
 * What each printed picture's pixels say (`tools/print-pictures.ts`), for the print check: whether it
 * shows almost nothing, how large its smallest words print, and whether an earlier picture of its
 * flow already shows all it does. What the content build found is reused by file name
 * (`src/generated/print-pictures.json`), so only a copy it never met is read again.
 */
function lookAt(blocks: CheckedBlock[], site: string): void {
  const memoFile = path.resolve(import.meta.dirname, "../src/generated/print-pictures.json");
  const memo: PictureMemo = existsSync(memoFile) ? (JSON.parse(readFileSync(memoFile, "utf8")) as PictureMemo) : { empty: {}, repeats: {} };
  const css = new Map<string, Gray>();
  const raw = new Map<string, Gray>();
  const gray = (file: string) => {
    const g = raw.get(file) ?? decodeGray(readFileSync(path.join(site, "shots", file)));
    raw.set(file, g);
    return g;
  };
  const shown = new Map<string, { file: string; step: string; width: number }[]>();
  for (const b of blocks) {
    for (const p of b.pictures) {
      const file = p.src.replace(/^\.\/shots\//, "");
      const width = p.cssWidth ?? 0;
      if (!/^print\//.test(file) || !width) continue;
      if (p.font) p.points = printedPoints(p.font, width);
      p.empty = memo.empty[file] ??= isEmpty(contentOf(gray(file), cellOf(gray(file).width, width)));
      const flow = p.step.split("/")[0] ?? "";
      const earlier = shown.get(flow) ?? [];
      const at = (f: string, w: number) => {
        const g = css.get(f) ?? atCss(gray(f), w);
        css.set(f, g);
        return g;
      };
      const of = earlier.find((e) => e.file !== file && (memo.repeats[`${e.file}|${file}`] ??= shownIn(at(e.file, e.width), at(file, width))));
      if (of) p.repeats = of.step;
      shown.set(flow, [...earlier, { file, step: p.step, width }]);
    }
  }
}

/** Where the printer cut each block of code: across a page or not, with how many of its lines before the cut. */
function codeAsPrinted(m: Measured, top: number, page: number, box: { top: number; bottom: number }): PrintedCode | undefined {
  if (!m.code || page < 1) return undefined;
  const lines = m.lines ?? [];
  const crosses = top + m.height > box.bottom + 2;
  return { crosses, linesBefore: lines.filter((l) => top + l <= box.bottom + 1).length, cue: !!m.cue };
}

async function main() {
  const server = await serve(dir, port, "/academy/");
  const browser = await chromium.launch();
  try {
    for (const [route, file] of [
      ["#/print", "academy.pdf"],
      ["#/print/operator", "operator-handbook.pdf"],
    ] as const) {
      if (process.env.PDF_ONLY && process.env.PDF_ONLY !== file) continue;
      const errors: string[] = [];
      const fresh = async (pages?: Record<string, number>) => {
        const p = await browser.newPage();
        p.on("pageerror", (e) => errors.push(e.message));
        if (pages) await p.addInitScript((n) => ((window as unknown as { __pages?: Record<string, number> }).__pages = n), pages);
        return p;
      };
      // 1. Where every block lands as it stands: each is a link target, so the PDF says its page and place.
      const one = await fresh();
      const first = await render(one, route, { shrink: {}, runOn: [] }, { cues: [], pushed: [] }, true);
      await one.close();
      const at = targets(first.pdf);
      const placed: Placed[] = first.blocks.map((b) => ({ ...b, page: at[b.id]?.page ?? 0, top: at[b.id]?.top ?? 0 }));
      // The page's content box as this printer set it: its top read off the blocks, its foot the content height below (`contentBox`).
      const box = contentBox(placed, { top: CONTENT.top, height: CONTENT.bottom - CONTENT.top });
      const filling = fill(placed, box);
      if (process.env.PRINT_DEBUG) writeFileSync(path.join(process.env.PRINT_DEBUG, `${file}.placed.json`), JSON.stringify({ box, placed, filling }));
      // 2. The pictures that leave a hole drawn smaller; where each flow now starts. Each block a link
      // target again, so where the printer put it is read back and the layout checked (it is the final
      // layout: the contents' page numbers, added next, move nothing). A block of code says it runs on
      // only where the printer cut it, and one cut with fewer than six of its lines before the cut
      // starts the next page instead: rendered again until what each block says is what the printer did.
      const code: CodeSetting = { cues: [], pushed: [] };
      let second = first;
      let landed = at;
      // Filled again on the layout the filling made, until it leaves no hole it has not planned for: a picture drawn smaller
      // moves every page after it, and a picture that fitted on the first layout could be moved whole onto the next page on
      // the second, leaving a page half empty mid-flow that the first filling never saw (BLD-09, once SEC-03's print copy
      // was held still). Only pictures not yet drawn smaller are added, so a filled page is never undone; four rounds at most.
      for (let filled = 0; ; filled++) {
        for (let round = 0; ; round++) {
          const two = await fresh();
          second = await render(two, route, filling, code, true);
          await two.close();
          landed = targets(second.pdf);
          const cues: number[] = [];
          // A block moved to start a page stays moved only while the page before it still could not take six of its lines: the
          // pictures drawn smaller and the blocks moved before it may have made the room since.
          const pushed = code.pushed.filter((i) => {
            const b = second.blocks[i];
            const prev = second.blocks[i - 1];
            if (!b || !prev) return false;
            const before = landed[prev.id];
            const line = (b.lines?.[1] ?? 0) - (b.lines?.[0] ?? 0) || 16;
            return !before || box.bottom - (before.top + prev.height) < (b.lines?.[0] ?? 0) + MIN_CODE_LINES * line;
          });
          second.blocks.forEach((b, i) => {
            const c = codeAsPrinted(b, landed[b.id]?.top ?? 0, landed[b.id]?.page ?? 0, box);
            if (!c?.crosses) return;
            if (c.linesBefore < MIN_CODE_LINES && !pushed.includes(i) && (landed[b.id]?.top ?? 0) > box.top + 12) pushed.push(i);
            else cues.push(i);
          });
          if (process.env.PRINT_DEBUG) process.stdout.write(`${file} round ${round}: cues ${cues.join(",")} pushed ${pushed.join(",")}\n`);
          const same = cues.length === code.cues.length && cues.every((c) => code.cues.includes(c)) && pushed.length === code.pushed.length && pushed.every((c) => code.pushed.includes(c));
          if (same || round >= 8) break;
          code.cues = cues;
          code.pushed = pushed;
        }
        if (filled >= 3) break;
        const again = fill(second.blocks.map((b) => ({ ...b, page: landed[b.id]?.page ?? 0, top: landed[b.id]?.top ?? 0 })), box);
        const more = Object.entries(again.shrink).filter(([i]) => !(i in filling.shrink));
        const runOnMore = again.runOn.filter((i) => !filling.runOn.includes(i));
        if (process.env.PRINT_DEBUG) process.stdout.write(`${file} filling ${filled}: ${more.length} more pictures drawn smaller, ${runOnMore.length} more blocks run on\n`);
        if (!more.length && !runOnMore.length) break;
        for (const [i, scale] of more) filling.shrink[Number(i)] = scale;
        filling.runOn.push(...runOnMore);
      }
      const pages = flowPages(second.pdf);
      const checked: CheckedBlock[] = second.blocks.map((b) => {
        const top = landed[b.id]?.top ?? 0;
        const page = landed[b.id]?.page ?? 0;
        const c = codeAsPrinted(b, top, page, box);
        return { page, top, height: b.height, after: b.after, ...(b.flow ? { flow: b.flow } : {}), pictures: b.pictures, ...(c ? { code: c } : {}) };
      });
      lookAt(checked, dir);
      const problems = checkPrint(checked, box);
      // 3. The same, with the contents' page numbers in place. Its small objects packed into compressed
      // object streams: the structure a screen reader reads costs a fraction of the bytes (tools/pdf-pack.ts).
      const three = await fresh(pages);
      const final = await render(three, route, filling, code, false);
      await three.close();
      const pdf = pack(final.pdf);
      writeFileSync(path.join(dir, file), pdf);
      if (errors.length) throw new Error(`${file}: ${errors.join("; ")}`);
      // A download, not a payload: the academy holds itself to its budget rather than creeping past it.
      if (pdf.length > PDF_BUDGET) throw new Error(`${file} is ${(pdf.length / 1e6).toFixed(2)} MB, over its ${PDF_BUDGET / 1e6} MB budget: tighten the print copies (tools/capture-shots.ts)`);
      // Real text, never pictures of letters: a Type 3 font is a variable face that reached the PDF.
      const { type3, embedded } = fonts(pdf);
      if (type3) throw new Error(`${file} draws ${type3} font${type3 === 1 ? "" : "s"} as Type 3 pictures, so its text reads back in fragments: set that text in a static print face (src/index.css, tools/print-fonts.py)`);
      const { pages: count, bookmarks } = summary(pdf);
      const pictures = checked.flatMap((b) => b.pictures);
      const fills = [...pageFill(checked, box).values()];
      process.stdout.write(`Rendered ${path.join(path.relative(process.cwd(), dir), file)}: ${(pdf.length / 1e6).toFixed(1)} MB, ${count} pages (${summary(first.pdf).pages} before filling), ${bookmarks} bookmarks, ${Object.keys(pages).length} flows with page numbers; ${Object.keys(filling.shrink).length} pictures drawn smaller to fill a page, ${filling.runOn.length} blocks of code run on rather than leave a hole, ${code.cues.length} cut across a page, ${code.pushed.length} moved to keep six lines; ${pictures.length} pictures, at least ${pictures.length ? Math.round(Math.min(...pictures.map(dpiOf))) : 0} dpi; ${fills.filter((f) => f < 0.6).length} pages under 60% full; fonts ${embedded.join(", ")}\n`);
      // What a reader sees, held as a rule (tools/print-check.ts): sharp pictures, none cut, none twice, no page left half empty mid-flow.
      if (problems.length) throw new Error(`${file}: ${problems.length} print problem${problems.length === 1 ? "" : "s"}:\n  ${problems.slice(0, 40).join("\n  ")}${problems.length > 40 ? `\n  … and ${problems.length - 40} more` : ""}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

if (import.meta.main) await main();
