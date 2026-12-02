import { inflateSync } from "node:zlib";
import path from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { serve } from "./serve.ts";
import { pack } from "./pdf-pack.ts";
import { CODE_HOLE, fill, type Filling, type Placed } from "./print-pack.ts";
import { checkPrint, dpiOf, pageFill, type CheckedBlock, type PrintedPicture } from "./print-check.ts";
import { roles } from "../../frontend/src/lib/tokens.ts";

/**
 * Renders the print version to `academy.pdf` and `operator-handbook.pdf` inside the assembled
 * site, with headless Chromium, so both download from the cover. Every page past the cover carries
 * a running header (the document's name) and its page number; the contents give each flow's page.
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

/**
 * The running header and the page number, set in the console's muted ink (Chromium draws them
 * outside the page's own CSS) and in the static print face, carried in the template itself: the
 * system's own face is a variable one on a Mac, which would reach the PDF as Type 3 pictures.
 */
const muted = roles.ink.muted;
const face = `data:font/woff;base64,${readFileSync(path.resolve(import.meta.dirname, "../src/theme/print-fonts/inter-400.woff")).toString("base64")}`;
const FACE = `<style>@font-face{font-family:"Inter Print";src:url(${face}) format("woff")}</style>`;
const HEADER = (title: string) => `${FACE}<div style="width:100%;font:11px 'Inter Print','Helvetica Neue',Arial,sans-serif;color:${muted};padding:0 12mm">${title}</div>`;
const FOOTER = `${FACE}<div style="width:100%;font:11px 'Inter Print','Helvetica Neue',Arial,sans-serif;color:${muted};padding:0 12mm;text-align:right"><span class="pageNumber"></span> / <span class="totalPages"></span></div>`;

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
}

async function prepare(page: Page, filling: Filling, links: boolean): Promise<Measured[]> {
  return page.evaluate(
    ([shrinkBy, runOn, withLinks, pageContent, codeHole]) => {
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
      // A block of code longer than a page, or one let run on rather than leave a hole, is cut by the printer between its lines: it says so first.
      for (const i of runOn) {
        const pre = els[i];
        if (pre?.matches("pre[data-pack=code]")) pre.setAttribute("data-run-on", "");
      }
      for (const pre of doc.querySelectorAll<HTMLElement>("pre[data-pack=code]")) {
        // A block of code taller than a quarter page may run on across a page (round seven, academy 37: moved whole, one left a page 38% full).
        if (pre.hasAttribute("data-run-on") || pre.getBoundingClientRect().height > pageContent * codeHole) pre.style.breakInside = "auto";
        if (pre.style.breakInside === "auto" && !pre.previousElementSibling?.matches("[data-cue]")) {
          const cue = document.createElement("p");
          cue.setAttribute("data-cue", "");
          cue.className = "mt-2 text-xs italic text-ink-muted";
          cue.textContent = "This block runs on to the next page.";
          pre.before(cue);
        }
      }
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
          .map((i) => ({ src: i.getAttribute("src") ?? "", step: i.dataset.printStep ?? "", pixels: Number(i.dataset.pixels) || i.naturalWidth, width: i.getBoundingClientRect().width, cuts: Number(i.dataset.cuts ?? 0) }));
        return { height: r.height, ...(imgs.length === 1 && img ? { picture: img.getBoundingClientRect().height } : {}), ...(el.matches("pre[data-pack=code]") ? { code: true } : {}), after: prev ? r.top - prev.bottom : 0, ...(flow ? { flow } : {}), pictures };
      });
      if (list) {
        // On the first page, under everything else and too faint to see: only the throwaway first render carries it.
        list.setAttribute("style", "position:absolute;left:0;top:0;width:4px;height:4px;overflow:hidden;opacity:0.01;font-size:1px");
        doc.appendChild(list);
      }
      return out;
    },
    [filling.shrink, filling.runOn, links, CONTENT.bottom - CONTENT.top, CODE_HOLE] as const,
  );
}

async function render(page: Page, route: string, title: string, filling: Filling, links: boolean): Promise<{ pdf: Buffer; blocks: (Measured & { id: string })[] }> {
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
  const measured = await prepare(page, filling, links);
  const ids = await page.evaluate(() => [...document.querySelectorAll("[data-pk]")].map((el) => el.id));
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    margin: { top: "16mm", bottom: "16mm" },
    displayHeaderFooter: true,
    headerTemplate: HEADER(title),
    footerTemplate: FOOTER,
    outline: true,
    tagged: true,
  });
  return { pdf, blocks: measured.map((m, i) => ({ id: ids[i] ?? "", ...m })) };
}

async function main() {
  const server = await serve(dir, port, "/academy/");
  const browser = await chromium.launch();
  try {
    for (const [route, file, title] of [
      ["#/print", "academy.pdf", "The Endgame Academy"],
      ["#/print/operator", "operator-handbook.pdf", "The Endgame operator handbook · FrostAura only"],
    ] as const) {
      const errors: string[] = [];
      const fresh = async (pages?: Record<string, number>) => {
        const p = await browser.newPage();
        p.on("pageerror", (e) => errors.push(e.message));
        if (pages) await p.addInitScript((n) => ((window as unknown as { __pages?: Record<string, number> }).__pages = n), pages);
        return p;
      };
      // 1. Where every block lands as it stands: each is a link target, so the PDF says its page and place.
      const one = await fresh();
      const first = await render(one, route, title, { shrink: {}, runOn: [] }, true);
      await one.close();
      const at = targets(first.pdf);
      const placed: Placed[] = first.blocks.map((b) => ({ ...b, page: at[b.id]?.page ?? 0, top: at[b.id]?.top ?? 0 }));
      // The foot of a page's content as this printer sets it (its footer takes a little of the margin): the lowest
      // a block ended on any page, among the five lowest so one odd block cannot move it.
      const ends = placed.filter((p) => p.page > 0).map((p) => p.top + p.height).sort((x, y) => y - x);
      // Its top likewise: the highest a block started on any page (the cover aside), among the five highest.
      const starts = placed.filter((p) => p.page > 1).map((p) => p.top).sort((x, y) => x - y);
      const box = { top: Math.max(0, Math.min(CONTENT.top, (starts[4] ?? CONTENT.top) - 2)), bottom: Math.min(CONTENT.bottom, (ends[4] ?? CONTENT.bottom) + 2) };
      const filling = fill(placed, box);
      if (process.env.PRINT_DEBUG) writeFileSync(path.join(process.env.PRINT_DEBUG, `${file}.placed.json`), JSON.stringify({ box, placed, filling }));
      // 2. The pictures that leave a hole drawn smaller; where each flow now starts. Each block a link
      // target again, so where the printer put it is read back and the layout checked (it is the final
      // layout: the contents' page numbers, added next, move nothing).
      const two = await fresh();
      const second = await render(two, route, title, filling, true);
      await two.close();
      const pages = flowPages(second.pdf);
      const landed = targets(second.pdf);
      const checked: CheckedBlock[] = second.blocks.map((b) => ({ page: landed[b.id]?.page ?? 0, top: landed[b.id]?.top ?? 0, height: b.height, ...(b.flow ? { flow: b.flow } : {}), pictures: b.pictures }));
      const problems = checkPrint(checked, box);
      // 3. The same, with the contents' page numbers in place. Its small objects packed into compressed
      // object streams: the structure a screen reader reads costs a fraction of the bytes (tools/pdf-pack.ts).
      const three = await fresh(pages);
      const final = await render(three, route, title, filling, false);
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
      process.stdout.write(`Rendered ${path.join(path.relative(process.cwd(), dir), file)}: ${(pdf.length / 1e6).toFixed(1)} MB, ${count} pages (${summary(first.pdf).pages} before filling), ${bookmarks} bookmarks, ${Object.keys(pages).length} flows with page numbers; ${Object.keys(filling.shrink).length} pictures drawn smaller to fill a page, ${filling.runOn.length} blocks of code run on rather than leave a hole; ${pictures.length} pictures, at least ${pictures.length ? Math.round(Math.min(...pictures.map(dpiOf))) : 0} dpi; ${fills.filter((f) => f < 0.6).length} pages under 60% full; fonts ${embedded.join(", ")}\n`);
      // What a reader sees, held as a rule (tools/print-check.ts): sharp pictures, none cut, none twice, no page left half empty mid-flow.
      if (problems.length) throw new Error(`${file}: ${problems.length} print problem${problems.length === 1 ? "" : "s"}:\n  ${problems.slice(0, 40).join("\n  ")}${problems.length > 40 ? `\n  … and ${problems.length - 40} more` : ""}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

if (import.meta.main) await main();
