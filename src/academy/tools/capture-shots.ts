import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { serve } from "./serve.ts";
import { CROP, cropFor, cutLines, printedPoints, repeatOf, ringBands, type Box, type Line, type Scene } from "./print-crop.ts";
import { PRINT_DPI, encodePng, quantize, shrink } from "./palette.ts";
import { PRINT_SHOT, printMmPerPx, printedWidthMm } from "../src/theme/tokens.ts";
import type { DemoStep, ScriptStep, StepScript } from "../src/content/scripts.ts";

/**
 * `make academy-shots`: plays every step script against the built demo, as the academy plays it,
 * and saves one image per demo step — and one for where each variation ends — under
 * `public/shots/<FLOW-ID>/<step>.webp` (`v<n>.webp` for a variation), a print copy of each under
 * `public/shots/print/`, and `public/shots/index.json` naming both. The print version
 * (academy.pdf, operator-handbook.pdf) sets each print copy beside or under its step, and the stage
 * falls back to the WebP when the live console cannot load.
 *
 * Deterministic: a fixed clock for dates, a fixed viewport, reduced motion, each act played as the
 * academy plays the step being shown and awaited to its end, the page settled — nothing loading,
 * no animation running — before the picture. A step whose picture is the same as the one before it
 * names that image rather than saving another, and a file whose bytes have not changed is not
 * written again.
 *
 * The print copy is the one element the step rings, pictured alone with even padding
 * (`tools/print-crop.ts`), captured at 2× and kept at `PRINT_DPI` (202) at the size it prints — over
 * the 200 the print check asks for — as a palette PNG (`tools/palette.ts`) that `tools/pdf-pack.ts` keeps a palette inside the PDF. Print
 * copies are named by their bytes, so the same picture in two steps or two flows is one file, which
 * the print version prints once (`src/pages/PrintPage.tsx`). A print copy all but identical to an
 * earlier step's is that picture.
 *
 *   node tools/capture-shots.ts [demoDir]     ACADEMY_FLOWS=APP,ASK limits it to those flows;
 *   SHOTS_OUT=<dir> writes elsewhere;
 *   PRINT_DEBUG=<dir> writes each print crop's screen reading there, and the picture before it is encoded, to see why a crop fell where it did.
 */

const root = path.resolve(import.meta.dirname, "..");
const demoDir = path.resolve(process.argv[2] ?? path.join(root, "../demo/dist"));
const scriptsDir = path.join(root, "scripts");
/** Where the pictures go: `public/shots/`, or `SHOTS_OUT` (a scratch copy to try a change on). */
const out = path.resolve(process.env.SHOTS_OUT ?? path.join(root, "public/shots"));
const port = Number(process.env.SHOTS_PORT ?? 5691);
/** The laptop's console (`CONSOLE.desk`): every script is checked at it, and a picture stands in for it in its frame. Under 1,200 px the console's conversation pane is a drawer, so a narrower picture would not show what the lesson plays. */
const VIEWPORT = { width: 1280, height: 800 };
/** A flow taught on the phone's console at every size (`device: "phone"`, SHL-07) is pictured on it too. */
const PHONE = { width: 390, height: 640 };
const QUALITY = Number(process.env.SHOTS_QUALITY ?? 0.72);
/** The demo's clock for anything it dates: one fixed moment, so "3 days ago" never drifts between runs. */
const NOW = new Date("2026-11-25T10:00:00Z");
/**
 * The print copies' shape: the crop rules, how the screen is read, the print scale and the encoding. When any of them
 * changes, every print copy is captured again rather than reused.
 */
const printFormat = () => sha(Buffer.from([readFileSync(path.join(import.meta.dirname, "print-crop.ts"), "utf8"), readFileSync(path.join(import.meta.dirname, "palette.ts"), "utf8"), JSON.stringify(PRINT_SHOT), String(pixelsOf), String(PRINT_DPI), String(printedWidthMm), PAPER_HIDES, String(readScene), String(textLines), String(isolate), String(unisolate), String(paintedBounds), String(paperShot)].join("\n"))).slice(0, 12);
/**
 * What a print copy never shows: the caption bubble, the soft cursor and the ring's number — on
 * paper the step's own words sit beside it; whatever `isolate` set aside; and the ground of what
 * holds a card pictured alone, so it sits on plain paper.
 */
const PAPER_HIDES = [
  "[data-demo-note], [data-demo-cursor], [data-demo-marker], [data-paper-out] { visibility: hidden !important; }",
  "dialog::backdrop { background: transparent !important; }",
  // A card pictured alone sits on plain paper: the page's own ground goes with everything else.
  "html:has([data-paper-ancestor]), html:has([data-paper-ancestor]) body { background: Canvas !important; }",
  "[data-paper-ancestor] { background: transparent !important; box-shadow: none !important; border-color: transparent !important; backdrop-filter: none !important; outline: none !important; }",
].join("\n");

/**
 * Sets the screen aside for a print copy (run in the page, `tools/print-crop.ts`): every element but
 * the one the crop pictures, the ring, and a menu or list open over it is hidden, and what holds them
 * loses its ground — the rest of the page, a dialog's dimmed backdrop and any bar that sticks over the
 * page are not in the picture, so nothing outside the element can be cut by the picture's edge.
 */
function isolate([alone, hides]: ["dialog" | number, string]) {
  // The element may be inside a frame (a hosted app's page): it is set aside in its own document, and the frame in the page.
  const docs = [document, ...[...document.querySelectorAll("iframe")].flatMap((f) => {
    try {
      return f.contentDocument ? [f.contentDocument] : [];
    } catch {
      return [];
    }
  })];
  const selector = alone === "dialog" ? "[data-paper-dialog]" : `[data-paper-a="${alone}"]`;
  const subjectDoc = docs.find((d) => d.querySelector(selector));
  const subject = subjectDoc?.querySelector(selector);
  if (!subjectDoc || !subject) return;
  const mark = (doc: Document, keep: Element[]) => {
    for (const el of doc.body.querySelectorAll("*")) {
      // The icon sprite's symbols are drawn wherever an icon uses them: a symbol hidden here hides every icon.
      if (el.closest("symbol, defs")) continue;
      if (keep.some((k) => k === el || k.contains(el))) continue;
      el.setAttribute(keep.some((k) => el.contains(k)) ? "data-paper-ancestor" : "data-paper-out", "");
    }
  };
  const ring = document.querySelector("[data-demo-spotlight]");
  const over = [...document.querySelectorAll("[role=menu], [role=listbox], [role=tooltip]")].filter((el) => !subject.contains(el));
  if (subjectDoc === document) {
    mark(document, [subject, ring, ...over].filter((k): k is Element => !!k));
    return;
  }
  const style = subjectDoc.createElement("style");
  style.setAttribute("data-paper-style", "");
  style.textContent = hides;
  subjectDoc.head.appendChild(style);
  mark(subjectDoc, [subject]);
  const frame = subjectDoc.defaultView?.frameElement;
  mark(document, [frame, ring, ...over].filter((k): k is Element => !!k));
}

/** Puts the screen back after a print copy: every mark `isolate` made, in the page and its frames. */
function unisolate() {
  const docs = [document, ...[...document.querySelectorAll("iframe")].flatMap((f) => {
    try {
      return f.contentDocument ? [f.contentDocument] : [];
    } catch {
      return [];
    }
  })];
  for (const doc of docs) {
    for (const el of doc.querySelectorAll("[data-paper-out], [data-paper-ancestor]")) {
      el.removeAttribute("data-paper-out");
      el.removeAttribute("data-paper-ancestor");
    }
    for (const el of doc.querySelectorAll("[data-paper-style]")) el.remove();
  }
}

/**
 * Every line of words the screen shows (run in the page), in the page's coordinates — a frame's
 * contents offset by the frame — each cut to the box that clips it (an ellipsis, a scroller). With
 * the screen set aside for paper it is what a print copy shows; `cutLines` holds its edges off them.
 */
function textLines(): { x: number; y: number; width: number; height: number; font: number }[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const docs: { doc: Document; dx: number; dy: number }[] = [{ doc: document, dx: 0, dy: 0 }];
  for (const f of document.querySelectorAll("iframe")) {
    try {
      const r = f.getBoundingClientRect();
      // A frame set aside for paper shows nothing of its page.
      if (f.contentDocument && r.width > 0 && f.checkVisibility({ visibilityProperty: true })) docs.push({ doc: f.contentDocument, dx: r.left + f.clientLeft, dy: r.top + f.clientTop });
    } catch {
      // Another origin's frame: its text is not read.
    }
  }
  const MARKS = "[data-demo-spotlight], [data-demo-note], [data-demo-cursor], [data-demo-marker]";
  const shown = (el: Element) => !el.closest(MARKS) && (el as HTMLElement).checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false;
  const lines: { x: number; y: number; width: number; height: number; font: number }[] = [];
  for (const { doc, dx, dy } of docs) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue?.trim() && n.parentElement && !n.parentElement.closest("script, style, title") && shown(n.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    const range = doc.createRange();
    const clips = new Map<Element, DOMRect | null>();
    const clipOf = (el: Element): DOMRect | null => {
      if (clips.has(el)) return clips.get(el) ?? null;
      const cs = getComputedStyle(el);
      const own = cs.overflowX !== "visible" || cs.overflowY !== "visible" ? el.getBoundingClientRect() : null;
      const up = el.parentElement ? clipOf(el.parentElement) : null;
      const clip = own && up ? new DOMRect(Math.max(own.left, up.left), Math.max(own.top, up.top), Math.max(0, Math.min(own.right, up.right) - Math.max(own.left, up.left)), Math.max(0, Math.min(own.bottom, up.bottom) - Math.max(own.top, up.top))) : (own ?? up);
      clips.set(el, clip);
      return clip;
    };
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const font = parseFloat(getComputedStyle(n.parentElement as Element).fontSize) || 0;
      const clip = clipOf(n.parentElement as Element);
      range.selectNodeContents(n);
      for (const raw of range.getClientRects()) {
        const r = clip ? new DOMRect(Math.max(raw.left, clip.left), Math.max(raw.top, clip.top), Math.min(raw.right, clip.right) - Math.max(raw.left, clip.left), Math.min(raw.bottom, clip.bottom) - Math.max(raw.top, clip.top)) : raw;
        const box = { x: r.left + dx, y: r.top + dy, width: r.width, height: r.height };
        if (box.width < 1 || box.height < 1 || box.x >= vw || box.y >= vh || box.x + box.width <= 0 || box.y + box.height <= 0) continue;
        lines.push({ ...box, font });
      }
    }
  }
  return lines;
}

const SCALE = 2;
const WORKERS = Number(process.env.SHOTS_WORKERS ?? 4);

interface Play {
  key: string;
  flow: string;
  persona: string;
  scenario: string;
  start: string;
  steps: ScriptStep[];
  /** The console the flow is taught on: the phone's for a flow about the phone itself. */
  device?: "phone";
  /** Which steps get a picture: every demo step, or (a variation) only where it ends. */
  shoot: (step: DemoStep, last: boolean) => string | null;
}

export interface ShotIndex {
  format: 1;
  printFormat?: number | string;
  viewport: { width: number; height: number };
  shots: Record<string, string>;
  /** Each picture's print copy: its palette PNG under print/, whether it goes under the step's words (wider than sits beside them), its size in CSS pixels and its smallest text. A step with nothing to picture has none. */
  print?: Record<string, PrintCopy>;
  hashes: Record<string, string>;
}

export interface PrintCopy {
  file: string;
  whole: boolean;
  width: number;
  height: number;
  font: number;
  /** Its pixels (2 to the CSS pixel). */
  pixels: number;
  /** Lines of words its edge runs through, read off the screen as pictured (`cutLines`): always 0, held by `tools/print-check.ts`. */
  cuts?: number;
}

function plays(): Play[] {
  const only = (process.env.ACADEMY_FLOWS ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const wanted = (id: string) => !only.length || only.some((p) => id === p || id.startsWith(`${p}-`));
  const scripts = readdirSync(scriptsDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(scriptsDir, f), "utf8")) as StepScript)
    .filter((s) => wanted(s.flow));
  return scripts.flatMap((s) => [
    { key: s.flow, flow: s.flow, persona: s.persona, scenario: s.scenario, start: s.start, steps: s.steps, device: s.device, shoot: (st: DemoStep) => `${s.flow}/${st.step}` },
    ...(s.variations ?? []).map((v, i) => ({ key: `${s.flow} variation ${i + 1}`, flow: s.flow, persona: v.persona, scenario: v.scenario, start: v.start, steps: v.steps, device: s.device, shoot: (_st: DemoStep, last: boolean) => (last ? `${s.flow}/v${i + 1}` : null) })),
  ]).filter((p) => p.steps.some((st) => st.kind === "demo"));
}

const sha = (b: Buffer) => createHash("sha1").update(b).digest("hex");

/** Encodes a WebP for the site in the browser itself, so no image library is needed. */
async function encode(encoder: Page, png: Buffer, quality: number): Promise<Buffer> {
  const b64 = await encoder.evaluate(async ([data, q]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d")?.drawImage(img, 0, 0);
    return c.toDataURL("image/webp", q).split(",")[1] ?? "";
  }, [png.toString("base64"), quality] as const);
  return Buffer.from(b64, "base64");
}

/** A screenshot's pixels, as captured (2 to the CSS pixel, never resampled), decoded in the browser. */
async function pixelsOf(encoder: Page, png: Buffer): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  const { width, height, b64 } = await encoder.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g?.drawImage(img, 0, 0);
    const d = g?.getImageData(0, 0, c.width, c.height).data ?? new Uint8ClampedArray();
    let s = "";
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
    return { width: c.width, height: c.height, b64: btoa(s) };
  }, png.toString("base64"));
  return { width, height, rgba: new Uint8Array(Buffer.from(b64, "base64")) };
}

/** True when two print copies of one size differ in no more than a few stray pixels: the same picture, captured twice. */
async function nearlySame(encoder: Page, a: Buffer, b: Buffer): Promise<boolean> {
  return encoder.evaluate(async ([x, y]) => {
    const load = async (data: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      return img;
    };
    const [p, q] = await Promise.all([load(x), load(y)]);
    if (p.naturalWidth !== q.naturalWidth || p.naturalHeight !== q.naturalHeight) return false;
    const pixels = (img: HTMLImageElement) => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d");
      g?.drawImage(img, 0, 0);
      return g?.getImageData(0, 0, c.width, c.height).data;
    };
    const [d, e] = [pixels(p), pixels(q)];
    if (!d || !e) return false;
    let differ = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.max(Math.abs((d[i] ?? 0) - (e[i] ?? 0)), Math.abs((d[i + 1] ?? 0) - (e[i + 1] ?? 0)), Math.abs((d[i + 2] ?? 0) - (e[i + 2] ?? 0))) > 24) differ++;
    }
    return differ / (d.length / 4) < 0.0005;
  }, [a.toString("base64"), b.toString("base64")] as const);
}

/**
 * True when two pictures of one rectangle (device pixels, `scale` to the CSS pixel) show the same
 * screen once the bands round the rings are left out: a step that only moved the ring.
 */
async function sameBesideRings(encoder: Page, a: Buffer, b: Buffer, bands: { outer: Box; inner: Box }[], scale: number): Promise<boolean> {
  return encoder.evaluate(
    async ([x, y, zones, k]) => {
      const load = async (data: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        return img;
      };
      const [p, q] = await Promise.all([load(x), load(y)]);
      const w = Math.min(p.naturalWidth, q.naturalWidth);
      const h = Math.min(p.naturalHeight, q.naturalHeight);
      if (Math.abs(p.naturalWidth - q.naturalWidth) > 3 * k || Math.abs(p.naturalHeight - q.naturalHeight) > 3 * k) return false;
      const pixels = (img: HTMLImageElement) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d");
        g?.drawImage(img, 0, 0);
        return g?.getImageData(0, 0, w, h).data;
      };
      const [d, e] = [pixels(p), pixels(q)];
      if (!d || !e) return false;
      const inside = (bx: { x: number; y: number; width: number; height: number }, px: number, py: number) => px >= bx.x * k && px < (bx.x + bx.width) * k && py >= bx.y * k && py < (bx.y + bx.height) * k;
      let differ = 0;
      let counted = 0;
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          if (zones.some((z) => inside(z.outer, px, py) && !inside(z.inner, px, py))) continue;
          counted++;
          const i = (py * w + px) * 4;
          if (Math.max(Math.abs((d[i] ?? 0) - (e[i] ?? 0)), Math.abs((d[i + 1] ?? 0) - (e[i + 1] ?? 0)), Math.abs((d[i + 2] ?? 0) - (e[i + 2] ?? 0))) > 24) differ++;
        }
      }
      return counted > 0 && differ / counted < 0.002;
    },
    [a.toString("base64"), b.toString("base64"), bands, scale] as const,
  );
}

/**
 * Waits until the console has stopped loading — no skeleton shimmering, no busy region — and has
 * been quiet for a moment, so a picture never shows a half-drawn screen. A busy region the step
 * itself rings (a wake in progress) is what the picture is of, and is not waited out. Then until no
 * animation is still running (a dialog fading in or out, a sheet sliding), in the page or its
 * frames; one that repeats forever (a spinner) is part of the screen.
 */
async function settle(page: Page) {
  await page
    .evaluate(() => (window as unknown as { endgameDemo?: { settled?: (ms: number) => Promise<void> } }).endgameDemo?.settled?.(4000))
    .catch(() => undefined);
  await page
    .waitForFunction(() => ![...document.querySelectorAll('.animate-shimmer, [aria-busy="true"], [role="status"][aria-label^="Loading"]')].some((el) => !el.closest("[data-demo-chrome]") && el.getClientRects().length > 0 && !el.matches("[data-demo-ringed]") && !el.querySelector("[data-demo-ringed]")), null, { timeout: 8000, polling: 100 })
    .catch(() => undefined);
  await page.waitForTimeout(300);
  await page
    .waitForFunction(
      () => {
        const docs: Document[] = [document];
        for (const f of document.querySelectorAll("iframe")) {
          try {
            if (f.contentDocument) docs.push(f.contentDocument);
          } catch {
            // Another origin's frame: not ours to wait on.
          }
        }
        return docs.every((d) => d.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity));
      },
      null,
      { timeout: 5000, polling: 50 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(150);
}

/**
 * Reads the screen for `cropFor`: the ringed control and the ring, the control's ancestors (and
 * whether each reads as a card: a border, a shadow, its own ground, or a list item, section, form,
 * group, region or dialog, and whether a scroller or its frame clips it), the open dialog, the main
 * region, and every line of text, in the page's coordinates (a frame's contents offset by the frame).
 */
async function readScene(page: Page): Promise<Scene> {
  const scene: Scene = await page.evaluate(() => {
    type B = { x: number; y: number; width: number; height: number };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rectOf = (r: DOMRect, dx: number, dy: number): B => ({ x: r.left + dx, y: r.top + dy, width: r.width, height: r.height });
    const docs: { doc: Document; dx: number; dy: number }[] = [{ doc: document, dx: 0, dy: 0 }];
    for (const f of document.querySelectorAll("iframe")) {
      try {
        const r = f.getBoundingClientRect();
        if (f.contentDocument && r.width > 0) docs.push({ doc: f.contentDocument, dx: r.left + f.clientLeft, dy: r.top + f.clientTop });
      } catch {
        // Another origin's frame: its text is not read.
      }
    }
    // The demo's own marks are never part of the picture; its other chrome (the device's passkey sheet) is.
    const MARKS = "[data-demo-spotlight], [data-demo-note], [data-demo-cursor], [data-demo-marker]";
    const shown = (el: Element) => !el.closest(MARKS) && (el as HTMLElement).checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false;
    const INTERACTIVE = "button, a, input, textarea, select, label, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio]";
    const SEMANTIC = new Set(["li", "article", "section", "form", "dialog", "fieldset", "table", "aside"]);
    const ROLES = new Set(["group", "region", "dialog", "alertdialog"]);
    const clear = (c: string) => c === "transparent" || /^rgba\(\d+, \d+, \d+, 0\)$/.test(c);
    const card = (el: Element) => {
      if (el.matches(INTERACTIVE)) return false;
      const cs = getComputedStyle(el);
      const sides = (["Top", "Right", "Bottom", "Left"] as const).filter((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== "none").length;
      const shadow = cs.boxShadow !== "none" && cs.boxShadow.split(/,(?![^(]*\))/).some((part) => !/rgba\(\d+, \d+, \d+, 0\)/.test(part) && !/^\s*0px 0px 0px 0px/.test(part.replace(/rgba?\([^)]*\)/, "").trim()));
      const parent = el.parentElement ? getComputedStyle(el.parentElement).backgroundColor : "";
      const ground = !clear(cs.backgroundColor) && cs.backgroundColor !== parent;
      return sides >= 3 || shadow || ground || SEMANTIC.has(el.tagName.toLowerCase()) || ROLES.has(el.getAttribute("role") ?? "");
    };
    let target: B | null = null;
    const ancestors: { box: B; card: boolean; clipped: boolean }[] = [];
    // Shown only in part: a scroller round it, or its own frame's window, cuts it.
    const clipped = (el: Element) => {
      const r = el.getBoundingClientRect();
      const win = el.ownerDocument.defaultView;
      if (win && (r.left < -1 || r.top < -1 || r.right > win.innerWidth + 1 || r.bottom > win.innerHeight + 1)) return true;
      for (let up = el.parentElement; up && up !== el.ownerDocument.body && up !== el.ownerDocument.documentElement; up = up.parentElement) {
        const cs = getComputedStyle(up);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const u = up.getBoundingClientRect();
        if (r.left < u.left - 1 || r.top < u.top - 1 || r.right > u.right + 1 || r.bottom > u.bottom + 1) return true;
      }
      return false;
    };
    // Each ancestor and the open dialog are named, so the crop that pictures one alone can find it again.
    for (const { doc } of docs) for (const el of doc.querySelectorAll("[data-paper-a], [data-paper-dialog]")) el.removeAttribute(el.hasAttribute("data-paper-a") ? "data-paper-a" : "data-paper-dialog");
    for (const { doc, dx, dy } of docs) {
      const ringed = doc.querySelector("[data-demo-ringed]");
      if (!ringed) continue;
      target = rectOf(ringed.getBoundingClientRect(), dx, dy);
      // Up through the control's own document, then on through the frame that holds it.
      let offset = { dx, dy };
      let el: Element | null = ringed;
      while (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          el.setAttribute("data-paper-a", String(ancestors.length));
          ancestors.push({ box: rectOf(r, offset.dx, offset.dy), card: card(el), clipped: clipped(el) });
        }
        const up: Element | null = el.parentElement ?? (el.ownerDocument.defaultView?.frameElement ?? null);
        if (!el.parentElement && up) offset = { dx: 0, dy: 0 };
        el = up;
      }
      break;
    }
    const ringEl = document.querySelector("[data-demo-spotlight]:not([hidden])");
    const rr = ringEl?.getBoundingClientRect();
    const ring = rr && rr.width > 0 ? rectOf(rr, 0, 0) : null;
    let dialog: B | null = null;
    let main: B | null = null;
    for (const { doc, dx, dy } of docs) {
      const open = [...doc.querySelectorAll("[role=dialog], [role=alertdialog], dialog[open]")].filter((d) => shown(d) && d.getBoundingClientRect().width > 0);
      const top = open[open.length - 1];
      // A dialog drawn as a full-screen layer: its panel is the largest card inside it that is not the whole screen.
      const panel = top ? [top, ...top.querySelectorAll("*")].filter((el) => shown(el) && card(el) && el.getBoundingClientRect().width < vw * 0.9 && el.getBoundingClientRect().height < vh * 0.95).sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0] : undefined;
      if (top) {
        dialog = rectOf((panel ?? top).getBoundingClientRect(), dx, dy);
        (panel ?? top).setAttribute("data-paper-dialog", "");
      }
      const m = doc.querySelector("main");
      if (m && shown(m) && m.getBoundingClientRect().width > 0) main = rectOf(m.getBoundingClientRect(), dx, dy);
    }
    // Every bordered or shadowed box, and every control: a crop's edge never runs through one.
    const boxes: B[] = [];
    for (const { doc, dx, dy } of docs) {
      for (const el of doc.body.querySelectorAll("*")) {
        if (el.closest(MARKS)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 16 || r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) continue;
        const cs = getComputedStyle(el);
        const sides = (["Top", "Right", "Bottom", "Left"] as const).filter((side) => parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== "none").length;
        // A picture (a logo, an icon, an avatar) is a box too: an edge never slices one into a stray bar.
        if (sides >= 3 || cs.boxShadow !== "none" || el.matches(INTERACTIVE) || el.matches("img, svg, canvas, video")) {
          if (shown(el)) boxes.push(rectOf(r, dx, dy));
        }
      }
    }
    return { viewport: { width: vw, height: vh }, target, ring, ancestors, dialog, main, lines: [], boxes };
  });
  return { ...scene, lines: await page.evaluate(textLines) };
}

/**
 * What the screen, set aside for paper, actually paints (run in the page): every element still shown
 * that draws something — words, a border, a ground, a shadow, a picture, a field — and the ring, as
 * one rectangle. An element pictured alone whose box is larger than what it draws (a heading's
 * padding, a row's empty end) is pictured to this, so a picture never carries a blank band.
 */
function paintedBounds(): { x: number; y: number; width: number; height: number } | null {
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  const clear = (c: string) => c === "transparent" || /^rgba\(\d+, \d+, \d+, 0\)$/.test(c);
  // The page and its frames (a hosted app's page), each frame's contents offset by the frame.
  const docs: { doc: Document; dx: number; dy: number }[] = [{ doc: document, dx: 0, dy: 0 }];
  for (const f of document.querySelectorAll("iframe")) {
    try {
      const fr = f.getBoundingClientRect();
      if (f.contentDocument && fr.width > 0) docs.push({ doc: f.contentDocument, dx: fr.left + f.clientLeft, dy: fr.top + f.clientTop });
    } catch {
      // Another origin's frame: not read.
    }
  }
  const all = docs.flatMap(({ doc, dx, dy }) => [...doc.body.querySelectorAll("*")].map((el) => ({ el, dx, dy })));
  for (const { el, dx, dy } of all) {
    // A frame is a window onto its own page, read with it: its box is not what it paints.
    if (el.hasAttribute("data-paper-ancestor") || el.matches("iframe") || el.closest("symbol, defs, [data-demo-note], [data-demo-cursor], [data-demo-marker]")) continue;
    if ((el as HTMLElement).checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === false) continue;
    const own = el.getBoundingClientRect();
    const rect = new DOMRect(own.left + dx, own.top + dy, own.width, own.height);
    if (rect.width < 1 || rect.height < 1) continue;
    const cs = getComputedStyle(el);
    const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue?.trim());
    const border = (["Top", "Right", "Bottom", "Left"] as const).some((side) => parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== "none" && !clear(cs[`border${side}Color`]));
    const paints = words || border || !clear(cs.backgroundColor) || cs.boxShadow !== "none" || el.matches("img, svg, canvas, video, input, textarea, select, [data-demo-spotlight]");
    if (!paints) continue;
    l = Math.min(l, rect.left);
    t = Math.min(t, rect.top);
    r = Math.max(r, rect.right);
    b = Math.max(b, rect.bottom);
  }
  return Number.isFinite(l) ? { x: l, y: t, width: r - l, height: b - t } : null;
}

/** How many times a print copy whose edge cut a line is read and taken again before it is kept (and `print-check` refuses it). */
const CUT_RETRIES = 3;

/**
 * A print copy's pixels: the screen set aside for paper (`isolate`), the crop brought in to what it
 * paints (with the same padding), then pictured at the capture's full 2×, and how many lines of words
 * its edge runs through as pictured (always 0 by the rules of `tools/print-crop.ts`;
 * `tools/print-check.ts` holds every copy to it).
 */
async function paperShot(page: Page, alone: "dialog" | number, crop: Box, trim = true): Promise<{ paper: Buffer; cuts: number; box: Box }> {
  // The ring and the page held where the crop was read: laid out again on the screen set aside for paper, the ring read
  // the hidden header as gone and moved the page under the crop (SEC-03 step 5, a line cut at the picture's top).
  await page.evaluate(() => (window as unknown as { endgameDemo?: { still?: (on: boolean) => void } }).endgameDemo?.still?.(true));
  const hide = await page.addStyleTag({ content: PAPER_HIDES });
  await page.evaluate(isolate, [alone, PAPER_HIDES] as ["dialog" | number, string]);
  let clip = crop;
  const painted = trim ? await page.evaluate(paintedBounds) : null;
  if (painted) {
    const pad = CROP.pad;
    const x = Math.max(crop.x, Math.floor(painted.x - pad));
    const y = Math.max(crop.y, Math.floor(painted.y - pad));
    const r = Math.min(crop.x + crop.width, Math.ceil(painted.x + painted.width + pad));
    const b = Math.min(crop.y + crop.height, Math.ceil(painted.y + painted.height + pad));
    if (r - x > 8 && b - y > 8) clip = { x, y, width: r - x, height: b - y };
  }
  const paper = await page.screenshot({ type: "png", animations: "disabled", caret: "hide", scale: "device", clip });
  const shown = (await page.evaluate(textLines)) as Line[];
  const cuts = cutLines(clip, shown);
  if (cuts && process.env.PRINT_DEBUG) writeFileSync(path.join(process.env.PRINT_DEBUG, `cut-${Date.now()}.json`), JSON.stringify({ clip, lines: shown }));
  await page.evaluate(unisolate);
  await hide.evaluate((el) => (el as Element).remove());
  await page.evaluate(() => (window as unknown as { endgameDemo?: { still?: (on: boolean) => void } }).endgameDemo?.still?.(false));
  return { paper, cuts, box: clip };
}

async function capture(browser: Browser, play: Play, base: string, index: ShotIndex, encoder: Page, earlier: Record<string, PrintCopy>): Promise<string[]> {
  const context = await browser.newContext({ viewport: play.device === "phone" ? PHONE : VIEWPORT, deviceScaleFactor: SCALE, reducedMotion: "reduce", colorScheme: "light", locale: "en-GB", timezoneId: "UTC" });
  const page = await context.newPage();
  const problems: string[] = [];
  try {
    await page.clock.setFixedTime(NOW);
    await page.goto(`${base}index.html?embed=1`);
    await page.waitForFunction(() => "endgameDemo" in window);
    const call = (op: string, ...args: unknown[]) =>
      page.evaluate(async ([o, a]) => (window as unknown as { endgameDemo: Record<string, (...x: unknown[]) => unknown> }).endgameDemo[o as string]?.(...(a as unknown[])), [op, args] as const);
    await call("goto", { route: play.start, persona: play.persona, scenario: play.scenario });
    await settle(page);
    const demo = play.steps.filter((s): s is DemoStep => s.kind === "demo");
    let previous: { hash: string; file: string; print: PrintCopy | undefined; paper?: Buffer } | null = null;
    // Every print copy this play has printed, as captured: its rectangle, what it pictured alone, its ring and its pixels.
    // Round six (academy 36): a step is held against every one of them, not the step before's alone, so
    // a screen the lesson comes back to (step 2, then step 5) prints once.
    const copies: { box: Box; alone: "dialog" | number; ring: Box | null; paper: Buffer; print: PrintCopy }[] = [];
    // Every print copy this play has made: a later step that pictures the same thing again names it, rather than another file.
    const papers: { paper: Buffer; print: PrintCopy }[] = [];
    for (const [i, step] of demo.entries()) {
      try {
        // A step may hand the same world to someone else (the operator acts, the Owner reads), as the flow page plays it.
        if (step.goto) await call("goto", { route: step.goto, ...(step.persona ? { persona: step.persona } : {}), ...(step.scenario ? { scenario: step.scenario } : {}) });
        if (step.clock) await call("clock", step.clock);
        // Played as the learner's console plays it, not caught up: the picture is the step's own
        // moment ("Inviting…" while the server works, the device sheet waiting), the same moment
        // a link straight to the step shows (ARCH-010).
        if (step.act) await call("act", step.act, false);
        await settle(page);
        if (step.highlight) await call("highlight", step.highlight);
      } catch (e) {
        problems.push(`${play.key} step ${step.step}: ${(e instanceof Error ? e.message : String(e)).split("\n")[0] ?? ""}`);
      }
      const key = play.shoot(step, i === demo.length - 1);
      if (!key) continue;
      // Whatever the step started (a send, a sign-in, a refresh) has drawn its result, then the picture.
      await settle(page);
      const png = await page.screenshot({ type: "png", animations: "disabled", caret: "hide", scale: "css" });
      const hash = sha(png);
      if (previous && previous.hash === hash) {
        index.shots[key] = previous.file;
        if (previous.print) (index.print ??= {})[key] = previous.print;
        continue;
      }
      const file = `${key}.webp`;
      const target = path.join(out, file);
      const known: boolean = index.hashes[file] === hash && existsSync(target);
      if (!known) {
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, await encode(encoder, png, QUALITY));
        index.hashes[file] = hash;
      }
      const before = earlier[key];
      let print: PrintCopy | undefined = known && before && existsSync(path.join(out, before.file)) ? before : undefined;
      let paper: Buffer | undefined;
      // Where a branch of "What else can happen" ends is printed as its words alone: it plays live in the
      // online academy, and the 15 MB the PDF may weigh goes to the steps' own pictures, every one sharp
      // (round seven, academy 34: 200 pictures fewer is what lets 674 print at 200 dpi or more).
      const branch = /\/v\d+$/.test(key);
      if (!print && !branch) {
        let scene = await readScene(page);
        let crop = cropFor(scene);
        if (process.env.PRINT_DEBUG) writeFileSync(path.join(process.env.PRINT_DEBUG, `${key.replace("/", "_")}.json`), JSON.stringify({ scene, crop }));
        // With no ring and no dialog the step pictures nothing on paper: its words stand alone.
        if (crop) {
          let shot = await paperShot(page, crop.alone, crop.box);
          // A line cut because the screen changed between the crop's reading and its picture is taken again, read
          // afresh: a list drawing in under load, or a run still posting its steps live (the run page's "Step by step"
          // grew a row under VERD-07 step 3 and IDEA-02 step 5, and a retry with the old crop cut the same row again).
          for (let tries = 0; shot.cuts && tries < CUT_RETRIES; tries++) {
            await settle(page);
            scene = await readScene(page);
            const again = cropFor(scene);
            if (!again) break;
            crop = again;
            shot = await paperShot(page, crop.alone, crop.box);
          }
          paper = shot.paper;
          crop.box = shot.box;
          if (process.env.PRINT_DEBUG) writeFileSync(path.join(process.env.PRINT_DEBUG, `${key.replace("/", "_")}.png`), paper);
          for (const earlier of papers) {
            if (await nearlySame(encoder, earlier.paper, paper)) {
              print = earlier.print;
              break;
            }
          }
          // Round five (40): a step that only moves the ring within an earlier step's picture shows nothing new:
          // its words point at that picture rather than print it again. The most recent such picture is named.
          if (!print && !/\/v\d+$/.test(key)) {
            const scale = (await page.evaluate(() => window.devicePixelRatio)) || 1;
            for (const copy of [...copies].reverse()) {
              if (copy.alone !== crop.alone) continue;
              const repeat = repeatOf(copy.box, crop.box);
              if (!repeat) continue;
              // That step's rectangle on this screen, set aside for paper the same way.
              const mine = repeat === "inside" ? (await paperShot(page, crop.alone, copy.box, false)).paper : paper;
              if (await sameBesideRings(encoder, copy.paper, mine, ringBands([copy.ring, scene.ring], copy.box), scale)) {
                print = copy.print;
                break;
              }
            }
          }
          if (!print) {
            const cap = await pixelsOf(encoder, paper);
            // As sharp as it prints at PRINT_DPI, never sharper (the capture's 2× is about 250 dpi at the most a picture prints).
            const want = Math.ceil((printedWidthMm(crop.box.width, crop.box.height, crop.font) / 25.4) * PRINT_DPI);
            const width = Math.min(cap.width, want);
            const height = width === cap.width ? cap.height : Math.max(1, Math.round((cap.height * width) / cap.width));
            const rgba = width === cap.width ? cap.rgba : shrink(cap.rgba, cap.width, cap.height, width, height);
            const png = encodePng(quantize(rgba, width, height));
            const name = `print/${sha(png).slice(0, 16)}.png`;
            mkdirSync(path.join(out, "print"), { recursive: true });
            if (!existsSync(path.join(out, name))) writeFileSync(path.join(out, name), png);
            print = { file: name, whole: crop.box.width * printMmPerPx(crop.box.width, crop.font) > PRINT_SHOT.besideMm, width: crop.box.width, height: crop.box.height, font: crop.font, pixels: width, ...(shot.cuts ? { cuts: shot.cuts } : {}) };
            papers.push({ paper, print });
            copies.push({ box: crop.box, alone: crop.alone, ring: scene.ring, paper, print });
          }
        }
      }
      index.shots[key] = file;
      if (print) (index.print ??= {})[key] = print;
      previous = { hash, file, print, ...(paper ? { paper } : {}) };
    }
  } finally {
    await context.close();
  }
  return problems;
}

function sizeOf(dir: string, ext: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const s = sizeOf(p, ext);
      files += s.files;
      bytes += s.bytes;
    } else if (entry.name.endsWith(ext)) {
      files += 1;
      bytes += statSync(p).size;
    }
  }
  return { files, bytes };
}

async function main() {
  if (!existsSync(path.join(demoDir, "index.html"))) throw new Error(`academy-shots: no demo build at ${demoDir}; run \`make demo-build\` first`);
  const list = plays();
  const indexFile = path.join(out, "index.json");
  const filtered = !!process.env.ACADEMY_FLOWS;
  const old: ShotIndex | null = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, "utf8")) as ShotIndex) : null;
  const sameShape = old?.viewport.width === VIEWPORT.width && old.viewport.height === VIEWPORT.height;
  // Print copies of an older shape are captured again; the current shape's are reused while their screen has not changed.
  const samePrint = old?.printFormat === printFormat();
  const earlier: Record<string, PrintCopy> = sameShape && samePrint ? (old.print ?? {}) : {};
  const index: ShotIndex = { format: 1, printFormat: printFormat(), viewport: VIEWPORT, shots: filtered && sameShape ? { ...old.shots } : {}, print: filtered && sameShape ? { ...(old.print ?? {}) } : {}, hashes: sameShape && samePrint && old ? { ...old.hashes } : {} };
  if (filtered) {
    index.shots = Object.fromEntries(Object.entries(index.shots).filter(([k]) => !list.some((p) => k.startsWith(`${p.flow}/`))));
    index.print = Object.fromEntries(Object.entries(index.print ?? {}).filter(([k]) => !list.some((p) => k.startsWith(`${p.flow}/`))));
  }
  mkdirSync(out, { recursive: true });

  const server = await serve(demoDir, port, "/demo/");
  const browser = await chromium.launch();
  const encoder = await browser.newPage();
  const problems: string[] = [];
  const started = Date.now();
  try {
    const queue = [...list];
    await Promise.all(
      Array.from({ length: Math.max(1, WORKERS) }, async () => {
        for (let play = queue.shift(); play; play = queue.shift()) problems.push(...(await capture(browser, play, `http://127.0.0.1:${port}/demo/`, index, encoder, earlier)));
      }),
    );
  } finally {
    await browser.close();
    server.close();
  }

  // Images no step names any more are removed, so the set never grows stale: a flow's WebPs, and
  // the print copies under print/ (shared between steps and flows, so only after a full run).
  const named = new Set([...Object.values(index.shots), ...Object.values(index.print ?? {}).map((p) => p.file)]);
  if (!filtered) {
    for (const dir of readdirSync(out, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      for (const f of readdirSync(path.join(out, dir.name))) {
        const rel = `${dir.name}/${f}`;
        if (!named.has(rel)) {
          rmSync(path.join(out, rel));
          index.hashes = Object.fromEntries(Object.entries(index.hashes).filter(([k]) => k !== rel));
        }
      }
      if (readdirSync(path.join(out, dir.name)).length === 0) rmSync(path.join(out, dir.name), { recursive: true });
    }
  }
  const sorted = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
  const sortedPrint = Object.fromEntries(Object.entries(index.print ?? {}).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
  writeFileSync(indexFile, `${JSON.stringify({ ...index, shots: sorted(index.shots), print: sortedPrint, hashes: sorted(index.hashes) }, null, 2)}\n`);
  const { files, bytes } = sizeOf(out, ".webp");
  const paper = sizeOf(out, ".png");
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
  // The smallest console text any print copy carries, at the size it prints in the PDFs.
  const sizes = Object.values(index.print ?? {}).filter((p) => p.font > 0).map((p) => printedPoints(p.font, p.width));
  const smallest = sizes.length ? Math.min(...sizes) : 0;
  const under = sizes.filter((pt) => pt < 7).length;
  // How sharp each prints, at its print size (src/pages/PrintPage.tsx), and how many cut a line of words.
  const dpis = Object.values(index.print ?? {}).map((p) => p.pixels / (printedWidthMm(p.width, p.height, p.font) / 25.4));
  const cut = Object.values(index.print ?? {}).filter((p) => p.cuts).length;
  process.stdout.write(
    `Captured ${Object.keys(index.shots).length} steps from ${list.length} plays in ${Math.round((Date.now() - started) / 1000)} s: ${files} images, ${mb(bytes)} MB (${files ? Math.round(bytes / files / 1024) : 0} KB each on average), and ${paper.files} print copies, ${mb(paper.bytes)} MB (smallest text ${smallest.toFixed(1)} pt, ${under} under 7 pt; at least ${dpis.length ? Math.round(Math.min(...dpis)) : 0} dpi; ${cut} cutting a line), in ${path.relative(process.cwd(), out)}/\n`,
  );
  if (problems.length) {
    for (const p of problems) process.stdout.write(`  ${p}\n`);
    throw new Error(`academy-shots: ${problems.length} step(s) did not play; make demo-e2e names them`);
  }
}

if (import.meta.main) {
  try {
    await main();
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    process.exit(1);
  }
}
