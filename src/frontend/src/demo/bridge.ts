import { clock, setClock } from "./server/engine";
import { answering, getSession, getWorld, goto, holdAnswers, holdingAnswers, reset, seekTo } from "./host";
import { approveWhileWaiting, deviceAsking, newScreen, pressed } from "./device";
import { currentAddress } from "@/lib/router";
import { breakpoints } from "@/lib/tokens";
import { currentViewport } from "@/lib/useViewport";
import { clearSpotlight, clipFor, coveringLayer, forgetSteps, hideCursor, holdStill, moveCursor, pageRect, ringState, showSpotlight, subjectOf } from "./overlay";
import { REST_ABOVE, snapScroll, type Box } from "./placement";
import { PERSONAS, SCENARIOS, resolveRoute } from "./world/scenarios";

/**
 * The academy bridge (ARCH-009): a small postMessage protocol through which a parent frame drives
 * the demo — go somewhere as someone, spotlight a control, act a step out with visible motion, move
 * the clock, reset — and the same operations as `window.endgameDemo` for tests.
 *
 * Envelope `{ source: "endgame-academy" | "endgame-demo", id, op, args? }`; every reply echoes
 * the request's `id`. An `act` is acknowledged at once and finished by `step-done { id }`; a
 * failure is an `error { message }` echoing the id. The demo also emits `ready` and `route`.
 */

export const ACADEMY = "endgame-academy";
export const DEMO = "endgame-demo";

export interface Target {
  selector?: string;
  testId?: string;
  text?: string;
  label?: string;
}

export type Action =
  | { click: Target | string }
  | { hover: Target | string }
  | { type: { into: Target | string; text: string } }
  | { select: { into: Target | string; value: string } }
  | { press: string | { key: string } }
  | { wait: number | Target }
  | { clock: ClockArgs }
  /** Files added to the conversation's composer, as a person picking them would (ARCH-012): text, or bytes in base64. */
  | { attach: { files: { name: string; text?: string; base64?: string }[] } };

export interface ClockArgs {
  play?: boolean;
  pause?: boolean;
  /** A named moment (`build:published`) or script milliseconds to move forward by. */
  seek?: string | number;
  speed?: number;
  /** Hold every answer from the control plane, so a passing state stays for its step; `release` lets them go. */
  hold?: boolean;
  release?: boolean;
}

type Envelope = { source: string; id: string; op: string; args?: Record<string, unknown> };

let instantNow = false;

/**
 * The lesson's moment: bumped by `interrupt` (the learner moved to another step) and by a new act or
 * highlight. A step that is still playing when the learner moves on finishes at once, with no
 * motion and no ring of its own: its number never stands under the next step's caption (visual
 * review 7, frame #1). An act or highlight holds the moment it started in; once that has passed it
 * is "hurried".
 */
let moment = 0;
/** The moment the act now playing started in. */
let actingIn = -1;
const hurried = () => actingIn !== -1 && actingIn !== moment;
/** Motion and pauses are skipped: a catch-up (`instant`) or an act the learner has moved on from. */
const quick = () => instantNow || hurried();

/**
 * How long the motion of one action may take, at most. A step's state lands within about a second of
 * Next even when it types a long address and presses a button (frame #1: ID-01 step 3 took 5 s to type
 * and press, CHG-02 step 3 8 s): typing is paced to fit `TYPE_BUDGET`, the pointer travels in
 * `CURSOR_MS`.
 */
const TYPE_BUDGET = 240;
/** A step's `wait` for a time lasts this long at most: the clock runs faster for it, so the work moves as far. */
const WAIT_BUDGET = 450;
/** Inside the academy's frame: the learner's keyboard (← → to walk the steps) stays with the academy. */
let embeddedNow = false;

/** A control the demo acts on takes the focus, as a click would — except embedded, where focus inside the frame would take the academy's keys. */
function focusUnlessEmbedded(el: HTMLElement) {
  if (!embeddedNow) el.focus({ preventScroll: true });
}

function post(message: Omit<Envelope, "source">) {
  const target = window.parent !== window ? window.parent : null;
  target?.postMessage({ source: DEMO, ...message }, "*");
  window.dispatchEvent(new CustomEvent("endgame-demo", { detail: { source: DEMO, ...message } }));
}

// ---------------------------------------------------------------------------------------------
// Finding what a step names: a CSS selector, a test id, or the visible text or accessible name
// ---------------------------------------------------------------------------------------------

const CONTROLS = "button, a[href], [role=button], [role=link], [role=tab], [role=menuitem], [role=radio], [role=checkbox], [role=switch], summary, input[type=submit], input[type=button], label";

function visible(el: Element): boolean {
  if (el.closest("[data-demo-chrome]")) return false;
  const r = (el as HTMLElement).getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const style = (el.ownerDocument.defaultView ?? window).getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none";
}

function norm(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** The words as the page lays them out: a card's title and its line beneath are two runs of words, not one ("unusedcheapest"). */
function shown(el: Element): string {
  const known = laidOut?.get(el);
  if (known !== undefined) return known;
  const text = (el as HTMLElement).innerText ?? el.textContent ?? "";
  laidOut?.set(el, text);
  return text;
}

/** Laid-out words cost a layout read each; one search reads each element once. */
let laidOut: WeakMap<Element, string> | null = null;

/** The words with no spaces at all: a cheap first test before the laid-out words are read. */
const compact = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "").toLowerCase();

function nameOf(el: Element): string {
  const labelled = el.getAttribute("aria-labelledby");
  const byId = labelled ? labelled.split(" ").map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "").join(" ") : "";
  return norm(el.getAttribute("aria-label") || byId || (el as HTMLInputElement).value || shown(el));
}

function controlFor(label: Element): HTMLElement | null {
  const forId = label.getAttribute("for");
  if (forId) return label.ownerDocument.getElementById(forId);
  return label.querySelector("input, textarea, select");
}

/**
 * The documents a step can point into: the console's page, then each of the Edge's own pages drawn
 * in its frame (a hosted app's sign-in and sign-up), which share this origin.
 */
function documents(): Document[] {
  const docs = [document];
  for (const frame of document.querySelectorAll<HTMLIFrameElement>('iframe[data-testid="edge-page"]')) {
    const doc = frame.contentDocument;
    if (doc?.body) docs.push(doc);
  }
  return docs;
}

/** The element a target names, or null; `field` prefers form controls (for typing and selecting), `show` is a spotlight's search. */
export function find(target: Target | string, field = false, strict = false, show = false, exactOnly = false, named = false): HTMLElement | null {
  laidOut = new WeakMap();
  try {
    for (const doc of documents()) {
      const el = findIn(doc, target, field, strict, show, exactOnly, named);
      if (el) return el;
    }
    return null;
  } finally {
    laidOut = null;
  }
}

/** A control whose words undo or end something: a spotlight lands on one only when a step names it outright. */
const DESTRUCTIVE = /^(delete|remove|release|let .+ go|revoke|discard|erase|stop|cancel|forget|archive|leave|sign out)\b/;

function isDestructive(el: Element): boolean {
  return el.matches(CONTROLS) && DESTRUCTIVE.test(nameOf(el));
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The words appear whole in the text, not as part of a longer word ("Mon" is not in "month"). */
export function holdsWhole(text: string, want: string): boolean {
  if (!want) return false;
  // A boundary is asked for only where the words begin or end in a letter or digit ("last event #" ends in neither).
  const before = /^[\p{L}\p{N}]/u.test(want) ? "(^|[^\\p{L}\\p{N}])" : "";
  const after = /[\p{L}\p{N}]$/u.test(want) ? "($|[^\\p{L}\\p{N}])" : "";
  return new RegExp(`${before}${escapeRegExp(want)}${after}`, "u").test(text);
}

/** Headings and labels: what a page calls a thing, before a button that merely mentions it. */
const TITLES = "h1, h2, h3, h4, h5, h6, legend, label, dt, th, caption, figcaption, summary, [role=heading]";
const TEXTS = "h1, h2, h3, h4, h5, h6, p, span, li, dt, dd, th, td, div, strong, em, code, legend, figcaption, label, summary, caption";

const byLength = (name: (el: HTMLElement) => string) => (a: HTMLElement, b: HTMLElement) => Number(isDestructive(a)) - Number(isDestructive(b)) || name(a).length - name(b).length;

/** `strict`: only a control or field that the words name — never a region or a run of text that merely holds them. */
/** `exactOnly`: only what the words name outright — a control, field, heading or run of words that is exactly them. */
/** `namedOnly`: a control the words name or begin, never one whose words merely mention them (a card's sentence that says the place). */
function findIn(document: Document, target: Target | string, field: boolean, strict = false, show = false, exactOnly = false, namedOnly = false): HTMLElement | null {
  const t: Target = typeof target === "string" ? { text: target } : target;
  if (t.selector) return [...document.querySelectorAll<HTMLElement>(t.selector)].find(visible) ?? null;
  if (t.testId) return [...document.querySelectorAll<HTMLElement>(`[data-testid="${CSS.escape(t.testId)}"]`)].find(visible) ?? null;
  const want = norm(t.text ?? t.label);
  if (!want) return null;
  if (field) {
    const fields = [...document.querySelectorAll<HTMLElement>("input, textarea, select")].filter(visible);
    const labels = [...document.querySelectorAll("label")].filter(visible);
    // A field whose label is exactly the words, before one whose label merely starts with them: the
    // invite form's "Role", not a member row's "Role for Lena Fischer" above it (visual review 7,
    // frame #3: PPL-04 chose Builder in Lena's row and left the invite at Viewer).
    const exactLabel = labels.find((label) => norm(label.textContent) === want && controlFor(label));
    if (exactLabel) return controlFor(exactLabel);
    const byAttr = fields.find((f) => norm(f.getAttribute("aria-label")) === want || norm(f.getAttribute("placeholder")) === want || norm(f.getAttribute("name")) === want);
    if (byAttr) return byAttr;
    for (const label of labels) {
      if (norm(label.textContent).startsWith(want)) {
        const c = controlFor(label);
        if (c) return c;
      }
    }
    const near = fields.find((f) => norm(f.getAttribute("placeholder")).includes(want) || norm(f.getAttribute("aria-label")).includes(want));
    if (near) return near;
  }
  const controls = [...document.querySelectorAll<HTMLElement>(CONTROLS)].filter(visible);
  const exact = controls.find((c) => nameOf(c) === want);
  if (exact) return exact.tagName === "LABEL" && field ? (controlFor(exact) ?? exact) : exact;
  // A control that shows the words as its own heading or label (a card named by its title).
  const titled = controls.find((c) => [...c.querySelectorAll("h1, h2, h3, h4, strong, span, p")].some((d) => norm(d.textContent) === want));
  if (titled) return titled;
  const bare = compact(want);
  // Only an element whose raw text holds the words is worth reading laid out.
  const textOf = (el: HTMLElement) => (compact(el.textContent).includes(bare) ? norm(shown(el)) : "");
  const smallest = (els: HTMLElement[]) => els.sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0] ?? null;
  if (show) {
    // A spotlight shows a thing by what the page calls it: its heading or label, then any words that are exactly it.
    const heading = [...document.querySelectorAll<HTMLElement>(TITLES)].find((el) => textOf(el) === want && visible(el));
    if (heading) return heading;
    const words = smallest([...document.body.querySelectorAll<HTMLElement>(TEXTS)].filter((el) => textOf(el) === want && visible(el)));
    if (words) return words;
  }
  if (exactOnly) return null;
  // Controls the words start, or are part of — whole words first, and a control that deletes or ends something last.
  const starts = controls.filter((c) => nameOf(c).startsWith(want) && holdsWhole(nameOf(c), want)).sort(byLength(nameOf))[0];
  if (starts) return starts;
  if (namedOnly) return null;
  const contains = controls.filter((c) => holdsWhole(nameOf(c), want)).sort(byLength(nameOf));
  if (contains[0] && !(show && isDestructive(contains[0]))) return contains[0];
  if (!show) {
    const prefix = controls.filter((c) => nameOf(c).startsWith(want)).sort(byLength(nameOf))[0];
    if (prefix) return prefix;
    const inside = controls.filter((c) => nameOf(c).includes(want)).sort(byLength(nameOf))[0];
    if (inside) return inside;
  }
  if (strict) return null;
  // A region or list named for it (aria-label), such as "Parts of the plan".
  const named = [...document.querySelectorAll<HTMLElement>("[aria-label]")].find((el) => norm(el.getAttribute("aria-label")) === want && visible(el));
  if (named) return named;
  // Any visible element whose own text holds it: the smallest such element, whole words first.
  const all = [...document.body.querySelectorAll<HTMLElement>(TEXTS)].filter((el) => !el.closest("[data-demo-chrome]") && textOf(el).includes(want) && visible(el));
  const whole = smallest(all.filter((el) => holdsWhole(textOf(el), want)));
  if (whole) return whole;
  if (contains[0]) return contains[0];
  return smallest(all);
}

/**
 * What a spotlight would land on, and whether that is what its words name: for the build-time check
 * of the academy's scripts, which refuses a spotlight that took a control deleting or ending
 * something the step did not name, or that matched only part of a word.
 */
export function inspect(target: Target | string): { found: boolean; tag?: string; text?: string; exact?: boolean; wholeWords?: boolean; destructive?: boolean } {
  const t: Target = typeof target === "string" ? { text: target } : target;
  const el = find(t, false, false, true);
  if (!el) return { found: false };
  const want = norm(t.text ?? t.label);
  const names = [nameOf(el), norm(shown(el)), norm(el.getAttribute("aria-label"))];
  return {
    found: true,
    tag: el.tagName.toLowerCase(),
    text: names[0]?.slice(0, 120),
    exact: !want || names.includes(want),
    wholeWords: !want || names.some((n) => holdsWhole(n, want)),
    destructive: isDestructive(el),
  };
}

/**
 * On a phone, a section can be folded away (`[data-fold-body]`) or the conversation can sit in its
 * closed sheet (`[data-talk-target]`): what a step names may be in the page but not on screen. Each
 * such place that holds it is asked to show itself (`endgame:reveal`, which the fold and the shell
 * listen for), so a lesson written at desktop size plays the same in a phone-width frame.
 */
export function revealHidden(target: Target | string, where = "[data-fold-body], [data-talk-target]"): boolean {
  const t: Target = typeof target === "string" ? { text: target } : target;
  const want = compact(t.text ?? t.label);
  let asked = false;
  for (const box of document.querySelectorAll<HTMLElement>(where)) {
    // Shown already (a `display: contents` box has no box of its own; its parent says whether it shows).
    if (box.getClientRects().length > 0 || (box.parentElement?.getClientRects().length ?? 0) > 0 && getComputedStyle(box).display !== "none" && !box.closest("[hidden]")) continue;
    // A field is named by its placeholder or label, which are not among its words.
    const named = () => [...box.querySelectorAll("[placeholder], [aria-label]")].some((el) => compact(el.getAttribute("placeholder")).includes(want) || compact(el.getAttribute("aria-label")).includes(want));
    const holds = t.selector ? !!box.querySelector(t.selector) : t.testId ? !!box.querySelector(`[data-testid="${CSS.escape(t.testId)}"]`) : !!want && (compact(box.textContent).includes(want) || named());
    if (!holds) continue;
    box.dispatchEvent(new CustomEvent("endgame:reveal", { bubbles: true }));
    asked = true;
  }
  return asked;
}

/**
 * `sheetsAfter`: from how many milliseconds a phone's sheets are looked in (`lookInSheets`) — never
 * (Infinity) for a step waiting for something to appear, which must not open a sheet over it.
 */
async function waitFor(target: Target | string, field = false, ms = 6000, preferControls = false, show = false, sheetsAfter = Infinity, stop: () => boolean = () => false): Promise<HTMLElement> {
  const until = performance.now() + ms;
  // What a step acts on is a control: while one may still be loading, plain text that happens to
  // hold the same words ("…replace it.", "Ask it again…") is not taken for it.
  const patient = preferControls ? performance.now() + Math.min(ms, 4000) : 0;
  // What the words name outright, shown, comes first; then a folded section or a closed sheet that
  // holds it is asked to open (on a phone, "Hiring" is a link inside a folded list whose own row
  // merely mentions it); only then a control or text that holds the words is taken.
  const unfoldUntil = performance.now() + Math.min(ms, 2500);
  // On a phone, what a desktop shows in its header or in full on home (the mode, your account, a
  // page's link, what needs you) is in a sheet: once the screen has had a moment, each is looked in.
  const moreFrom = performance.now() + sheetsAfter;
  let triedMore = false;
  for (;;) {
    const exact = find(target, field, true, show, true);
    if (exact) return exact;
    if (performance.now() < unfoldUntil && revealHidden(target)) {
      await sleep(80);
      continue;
    }
    if (!triedMore && performance.now() > moreFrom) {
      triedMore = true;
      const inMore = await lookInSheets(target, field, show);
      if (inMore) return inMore;
    }
    // While patient, a control that merely mentions the words is not taken either: home's "Hire Lark…" card says
    // "Technologies has briefed…", and drawn before the division's own button it was pressed for "Technologies" (TALK-02).
    const waiting = performance.now() < patient;
    const el = find(target, field, waiting, show, false, waiting);
    if (el) return el;
    const asked = revealHidden(target);
    if (performance.now() > until || stop()) throw new Error(`Nothing on the screen matches ${JSON.stringify(target)}.`);
    await sleep(asked ? 60 : 100);
  }
}

/**
 * The sheets a phone keeps a desktop's page in: the bottom bar's More (every page, your account,
 * the mode) and home's "things need you" summary (the list a desktop shows in full).
 */
const SHEETS = ["[data-needs-summary]", "[data-bottom-nav] [aria-label^='More']"];

/** The sheet `lookInSheets` opened to find what a step acts on: closed again once the act is done, as a person would. */
let openedSheet: HTMLElement | null = null;

/** Closes the sheet opened to act in, if what was pressed left it open (the mode switch does). */
async function closeOpenedSheet() {
  const sheet = openedSheet;
  const label = openedSheetClose;
  openedSheet = null;
  openedSheetClose = null;
  if (!sheet) return;
  // What was pressed may have drawn the sheet again (the mode switch re-renders the shell): the sheet
  // is then found again by its own Close.
  const close = sheet.isConnected && visible(sheet)
    ? sheet.querySelector<HTMLElement>("[aria-label^='Close']")
    : label ? [...document.querySelectorAll<HTMLElement>("[role=dialog] [aria-label]")].find((b) => b.getAttribute("aria-label") === label && visible(b)) ?? null : null;
  if (!close) return;
  close.click();
  await sleep(instantNow ? 60 : 250);
}
/** The sheet's own Close, by its name: found again when the sheet is drawn anew. */
let openedSheetClose: string | null = null;
/** The Close of a sheet opened to ring what a step named in it: closed when the next step starts. */
let ringedSheet: string | null = null;

async function closeRingedSheet() {
  const label = ringedSheet;
  ringedSheet = null;
  if (!label) return;
  const close = [...document.querySelectorAll<HTMLElement>("[role=dialog] [aria-label]")].find((b) => b.getAttribute("aria-label") === label && visible(b));
  if (!close) return;
  close.click();
  await sleep(instantNow ? 60 : 300);
}

/** Opens each sheet in turn and finds what the words name outright in it; closes it again when it holds nothing. */
async function lookInSheets(target: Target | string, field: boolean, show: boolean): Promise<HTMLElement | null> {
  const open = () => [...document.querySelectorAll<HTMLElement>("[role=dialog]")].filter(visible);
  // A prompt that asks something (the device, a confirmation) is never closed to look elsewhere; a
  // sheet (the conversation, More) is, as a person closes it to reach the page.
  for (const sheet of open()) {
    const close = sheet.querySelector<HTMLElement>("[aria-label^='Close: ']");
    if (!close) return null;
    close.click();
    await sleep(instantNow ? 120 : 300);
  }
  for (const selector of SHEETS) {
    const opener = [...document.querySelectorAll<HTMLElement>(selector)].find(visible);
    if (!opener) continue;
    opener.click();
    await sleep(instantNow ? 120 : 350);
    // What the words name outright; else, inside the sheet just opened only, a control they begin or hold.
    const sheet = open().at(-1);
    const near = find(target, field, true, show, false);
    const found = find(target, field, true, show, true) ?? (sheet && near && sheet.contains(near) ? near : null);
    if (found) {
      openedSheet = found.closest<HTMLElement>("[role=dialog]");
      openedSheetClose = openedSheet?.querySelector<HTMLElement>("[aria-label^='Close: ']")?.getAttribute("aria-label") ?? null;
      return found;
    }
    // Closed by its own Close, and only it.
    for (const sheet of open()) sheet.querySelector<HTMLElement>("[aria-label^='Close']")?.click();
    await sleep(instantNow ? 60 : 200);
  }
  return null;
}

/** How long a step's `wait` for something on screen waits before the step fails: long enough for a busy machine, never a fixed pause. */
const WAIT_PATIENCE = 15_000;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** A pause in a step's motion: cut short the moment the learner moves on to another step. */
async function pause(ms: number) {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    if (hurried()) return;
    await sleep(Math.min(40, until - performance.now()));
  }
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A sticky bar at the top of a scroll area (a pane's "Talking to …" header): the area's view starts under it. */
function stickyTop(box: Element, el: Element): number {
  let top = box.getBoundingClientRect().top + (box as HTMLElement).clientTop;
  const start = top;
  const near = [...box.children].flatMap((c) => [c, ...c.children]);
  for (const c of near) {
    if (c.contains(el)) continue;
    const s = windowOf(c).getComputedStyle(c);
    if (s.position !== "sticky") continue;
    const r = c.getBoundingClientRect();
    if (r.height > 0 && r.top <= start + 2) top = Math.max(top, r.bottom);
  }
  return top;
}

/** Fixed or sticky bars over the console's page (its header, a phone's bottom bar) that a step's subject must clear. */
function pageBars(el: Element): { top: number; bottom: number } {
  const win = windowOf(el);
  if (win !== window) return { top: 0, bottom: win.innerHeight };
  const clip = clipFor(document.body);
  return { top: clip.top, bottom: clip.bottom };
}

/**
 * A page's own folds (a run's parts): the only places a ring opens again by itself. A phone's conversation sheet is not
 * one — a person who closed it is not handed it back open.
 */
const FOLD = "[data-fold-body]";

/**
 * The folds round what a step rang that hide it now, each asked to open (`endgame:reveal`): the page folded one after the
 * ring was drawn — a run's "Getting ready" folds the moment its first part begins, a second after BLD-05 step 1 rang
 * "Estimated the cost again" in it, and the ring was gone for good while the step still named it. Returns whether any
 * was asked (it opens on the next render: the ring is laid out on it again then). The overlay calls it (`unfold`).
 */
export function unfoldAround(el: Element): boolean {
  if (el.getClientRects().length > 0) return false;
  let asked = false;
  for (let box = el.parentElement; box; box = box.parentElement) {
    if (!box.matches(FOLD) || box.getClientRects().length > 0) continue;
    box.dispatchEvent(new CustomEvent("endgame:reveal", { bubbles: true }));
    asked = true;
  }
  return asked;
}

/**
 * Room added under the end of a page (or a scroll area) so that what a step rings there can still be brought up into the
 * view's upper part, with the page's end under it, rather than left at the console's foot (frame #8, F8: VERD-01 step 1
 * and PPL-03 step 5 rang the last thing on their page, at 85 % of the console's height). Blank, the page's own ground,
 * and taken away again with the screen it was made for (a new screen, a reset, the next step's actions).
 */
const ROOM = "data-demo-room";

function makeRoom(box: Element, by: number, near?: Element) {
  const doc = box.ownerDocument;
  // Under the page's own content (its `main`), never after the whole layout: the docked pane and the rail beside it are
  // stuck within the row that holds the page, and room added after that row let them scroll up off the frame's foot.
  const holder = box === doc.scrollingElement || box === doc.documentElement ? (near?.closest("main") ?? doc.body) : box;
  let room = [...holder.children].find((c) => c.hasAttribute(ROOM)) as HTMLElement | undefined;
  if (!room) {
    room = doc.createElement("div");
    room.setAttribute(ROOM, "");
    room.setAttribute("data-demo-chrome", "");
    room.setAttribute("aria-hidden", "true");
    room.style.pointerEvents = "none";
    room.style.flexShrink = "0";
    // Last in a flex column whose sections are placed with `order` (a run's page on a phone sets its parts `order-1`…
    // `order-4`): at the default order 0 the room was laid out ABOVE them, so the page grew at its top and what the step
    // rang stayed at the foot (F8: RUN-05 step 2 and RUN-10 step 3 on the phone at 468 of 640).
    room.style.order = "9999";
    holder.appendChild(room);
  }
  room.style.height = `${Math.ceil((parseFloat(room.style.height) || 0) + by)}px`;
}

function clearRoom() {
  for (const doc of documents()) for (const r of doc.querySelectorAll(`[${ROOM}]`)) r.remove();
}

/**
 * How far to scroll to bring a subject at the end of what scrolls into the view's upper part, where `by` (what
 * `snapScroll` asked) is more than is left to scroll (`left`): only as far as `REST_ABOVE` of the view, and the room
 * that takes is made under the end. Returns the scroll to make.
 */
function withRoom(box: Element, by: number, left: number, subjectTop: number, view: { top: number; bottom: number }, near?: Element): number {
  if (by <= left + 1) return by;
  const rest = subjectTop - (view.top + REST_ABOVE * (view.bottom - view.top));
  const want = Math.max(left, Math.min(by, rest));
  if (want > left + 1) makeRoom(box, want - left, near);
  return want;
}

/**
 * Brings what a step shows into view in the demo's own page — and in an Edge page's frame, for a
 * control inside one — and never further out. `scrollIntoView` would also scroll the academy's page
 * around the embedded demo (they share an origin), which moves the learner off the step. A subject
 * already in view, with room around it, stays where it is; otherwise it is snapped so its top sits
 * a margin under the top of the view it scrolls in (under a sticky header), so a card is read from
 * its beginning and its actions at its foot show with it; one taller than the view keeps the
 * element it holds in view (`snapScroll`). `subject` is what is shown (the card around a heading);
 * `el` is what the step named.
 */
function reveal(el: Element, smooth: boolean, subject: Element = el, want?: Box) {
  const behavior: ScrollBehavior = smooth ? "smooth" : "auto";
  // `want`: the ring's own box, words it took in and its room included, when it came out bigger than
  // the subject (in the demo's own page only: an Edge page's frame has its own coordinates).
  const extra = want && el.ownerDocument === document ? want : null;
  const box4 = (r: DOMRect) => {
    const b = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    return extra ? { left: Math.min(b.left, extra.left), top: Math.min(b.top, extra.top), right: Math.max(b.right, extra.right), bottom: Math.max(b.bottom, extra.bottom) } : b;
  };
  /** How far the scroll areas already asked have moved the element, for the ones outside them. */
  let moved = 0;
  for (let box = el.parentElement; box && box !== el.ownerDocument.documentElement && box !== el.ownerDocument.body; box = box.parentElement) {
    const style = windowOf(box).getComputedStyle(box);
    if (box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(style.overflowY)) {
      const shown = box.contains(subject) ? subject : el;
      const b = box.getBoundingClientRect();
      const view = { left: b.left, right: b.right, top: stickyTop(box, el), bottom: b.top + box.clientTop + box.clientHeight };
      const s = box4(shown.getBoundingClientRect());
      const n = box4(el.getBoundingClientRect());
      const asked = snapScroll(s, n, view, 16);
      // At the end of the area, room is made under it so the subject still comes up (`withRoom`).
      const left = box.scrollHeight - box.clientHeight - box.scrollTop;
      const by = Math.max(-box.scrollTop, asked > left + 1 && view.bottom - view.top >= 360 ? withRoom(box, asked, left, s.top, view) : Math.min(asked, left));
      if (by) {
        box.scrollBy({ top: by, behavior });
        moved += by;
      }
    }
    // A drawing wider than its frame (the organisation graph) is moved sideways to it, inside the frame only.
    if (box.scrollWidth > box.clientWidth && /(auto|scroll)/.test(style.overflowX)) {
      const r = el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      if (r.left < b.left || r.right > b.right) box.scrollBy({ left: r.left - b.left - Math.max(0, (b.width - r.width) / 2), behavior });
    }
  }
  const win = windowOf(el);
  const bars = pageBars(el);
  const shift = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top - moved, bottom: r.bottom - moved });
  const s0 = shift(subject.getBoundingClientRect());
  const s = extra ? { left: Math.min(s0.left, extra.left), right: Math.max(s0.right, extra.right), top: Math.min(s0.top, extra.top - moved), bottom: Math.max(s0.bottom, extra.bottom - moved) } : s0;
  const n = shift(el.getBoundingClientRect());
  let by = snapScroll(s, n, { left: 0, right: win.innerWidth, top: bars.top, bottom: bars.bottom });
  // A phone's header tucks away while the page is read downward and comes back the moment the page moves up. Tucked, it
  // stands over nothing, so a move down or no move at all keeps the whole view. A move up is the one that brings it back,
  // over the subject just brought into view (BLD-07 step 3 on a phone: the ring left 46% under the header): only then is
  // its room kept for it.
  const tucked = win === window ? document.querySelector<HTMLElement>("header[data-tucked]") : null;
  if (by < 0 && tucked && !tucked.contains(el)) by = snapScroll(s, n, { left: 0, right: win.innerWidth, top: Math.max(bars.top, tucked.offsetHeight), bottom: bars.bottom });
  // What sits in a layer stuck to the window (the docked conversation pane) does not move with the page: the page
  // behind it is left where it is, so a step about the pane never scrolls the page under it.
  // A tab of the phone's bottom bar is always in view: the page under it is left where it is (NOTE-05 step 1 rang the
  // bell's tab and scrolled the notices to their foot, so the row that had just lost "New" went out of view).
  if (by && !inFixedLayer(el) && !el.closest("[data-bottom-nav]")) {
    const page = el.ownerDocument.scrollingElement;
    // In the demo's page, and in a hosted app's own page inside it alike.
    if (by > 0 && page) by = withRoom(page, by, page.scrollHeight - win.innerHeight - page.scrollTop, s.top, bars, el);
    win.scrollBy({ top: by, behavior });
  }
  const frame = win.frameElement;
  if (frame && win !== window) reveal(frame, smooth);
}

/**
 * Whether the element is drawn in a layer the page's scroll does not move: one stuck to the window,
 * nearly the window's height and wholly inside it (the docked conversation pane).
 */
function inFixedLayer(el: Element): boolean {
  const win = windowOf(el);
  for (let box: Element | null = el; box && box !== el.ownerDocument.body; box = box.parentElement) {
    // A fixed layer is not counted: a menu fixed to the window follows its anchor in the page as it scrolls.
    if (win.getComputedStyle(box).position === "sticky") {
      // Stuck whole inside the view: the page scrolls under it. Taller than the view, it scrolls with the page.
      const r = box.getBoundingClientRect();
      if (r.height >= 0.8 * win.innerHeight && r.top >= 0 && r.bottom <= win.innerHeight + 1) return true;
    }
  }
  return false;
}

/** Resolves once the page and every scroll area have stopped moving (a smooth scroll ends), at most `ms`. */
async function scrolledToRest(el: Element, ms = 1500) {
  const until = performance.now() + ms;
  let last = "";
  let still = 0;
  while (performance.now() < until) {
    const r = el.getBoundingClientRect();
    const now = `${Math.round(r.top)},${Math.round(r.left)},${window.scrollY}`;
    still = now === last ? still + 1 : 0;
    last = now;
    if (still >= 3) return;
    await new Promise((res) => requestAnimationFrame(res));
  }
}

/** A region still loading: a skeleton's shimmer, or a region marked busy. */
const LOADING = '.animate-shimmer, [aria-busy="true"]';

/** `subject`: what a step shows; a busy region that is it, or holds it (a wake in progress), is the lesson, not loading. */
function loading(subject: Element | null = null): boolean {
  return documents().some((doc) => [...doc.querySelectorAll(LOADING)].some((el) => !el.closest("[data-demo-chrome]") && visible(el) && !(subject && (el === subject || el.contains(subject)))));
}

/** Waits, up to `ms`, until nothing on the screen is still loading, so a step is shown as it settles, never half-drawn. */
export async function settled(ms = 4000, subject: () => Element | null = () => null, stop: () => boolean = () => false) {
  const until = performance.now() + ms;
  let quietSince = 0;
  let current: Element | null = null;
  let subjectAt = -Infinity;
  for (;;) {
    const now = performance.now();
    if (now - subjectAt > 500) {
      current = subject();
      subjectAt = now;
    }
    if (loading(current)) quietSince = 0;
    else if (!quietSince) quietSince = now;
    else if (now - quietSince >= 150) return;
    if (now > until || stop()) return;
    await sleep(50);
  }
}

/** Waits, up to `ms`, until no device sheet is open and the control plane has answered everything, for a moment. */
async function quiet(ms = 6000) {
  const until = performance.now() + ms;
  let since = 0;
  for (;;) {
    const now = performance.now();
    if (deviceAsking() || answering()) since = 0;
    else if (!since) since = now;
    else if (now - since >= 150) return;
    if (now > until) return;
    await sleep(25);
  }
}

/**
 * Where the demo is, in the terms a lesson teaches: the console's address, who is signed in, whether
 * the device is asking, and the page's heading. The script check compares it between a step played
 * after the one before it and the same step reached by catching up, as a link or a picture reaches it.
 */
export function state() {
  const world = getWorld();
  const sheet = document.querySelector("[data-demo-device] h2")?.textContent ?? null;
  const heading = [...document.querySelectorAll<HTMLElement>("h1")].find((el) => visible(el))?.innerText?.trim() ?? null;
  return { route: currentAddress(), persona: getSession().persona, signedIn: world.sessionUserId, device: sheet, heading, answering: answering() };
}

async function approach(el: HTMLElement) {
  reveal(el, !(quick() || reduced()));
  if (quick()) return;
  await pause(60);
  if (hurried()) return;
  const r = pageRect(el);
  // The pointer's tip rests just inside the control's lower edge, its body below it: never over the label it presses.
  await moveCursor(r.left + Math.min(r.width / 2, 24), r.bottom - Math.min(6, r.height / 4));
}

/** The control to press, still on the page and enabled: found again if the screen redrew it, waited for while disabled (at most `WAIT_PATIENCE`). */
async function pressable(target: Target | string, el: HTMLElement): Promise<HTMLElement> {
  const until = performance.now() + WAIT_PATIENCE;
  let current = el;
  for (;;) {
    if (!current.isConnected) current = (await waitFor(target, false, 6000, true, false, 1200).catch(() => null)) ?? current;
    const disabled = current.matches(":disabled, [aria-disabled=true]");
    if ((current.isConnected && !disabled) || performance.now() > until) return current;
    await sleep(80);
  }
}

/** The window an element lives in: the console's, or an Edge page's frame. */
const windowOf = (el: Element) => (el.ownerDocument.defaultView ?? window) as typeof window;

function setValue(el: HTMLElement, value: string) {
  const win = windowOf(el);
  const proto = el.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : el.tagName === "SELECT" ? win.HTMLSelectElement.prototype : win.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new win.Event("input", { bubbles: true }));
  el.dispatchEvent(new win.Event("change", { bubbles: true }));
}

/** What has the keyboard: inside an Edge page's frame when the frame has it. */
function focused(): HTMLElement {
  let el = (document.activeElement as HTMLElement | null) ?? document.body;
  while (el.tagName === "IFRAME") {
    const inner = (el as HTMLIFrameElement).contentDocument?.activeElement as HTMLElement | null | undefined;
    if (!inner) break;
    el = inner;
  }
  return el;
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/** Tab, as the browser does it: the next control in the page's order takes the keyboard. */
function tabFrom(from: HTMLElement) {
  const doc = from.ownerDocument;
  const all = [...doc.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[data-demo-chrome]"));
  const at = all.indexOf(from);
  all[at + 1]?.focus();
}

async function perform(action: Action) {
  // A step's own press, in the console or in an Edge page's frame: what it starts may ask the device.
  if ("click" in action || "press" in action || "type" in action || "select" in action) pressed();
  if ("click" in action) {
    let el = await waitFor(action.click, false, 6000, true, false, 1200);
    await approach(el);
    // Pressed as it is now: the screen may have drawn the control again while the pointer travelled
    // (VERD-06's "Build it with this change" re-rendered under it, and the press went to a removed
    // node), or kept it disabled while it still loads. The press waits on that state, not on time.
    el = await pressable(action.click, el);
    focusUnlessEmbedded(el);
    el.click();
    if (quick()) await sleep(30);
    else await pause(120);
    await closeOpenedSheet();
  } else if ("hover" in action) {
    // The pointer comes to rest on it, as a mouse would: what the page shows on hover (a line's name) appears.
    const el = await waitFor(action.hover, false, 6000, false, false, 1200);
    await approach(el);
    const win = windowOf(el);
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new win.PointerEvent("pointerover", { ...at, pointerType: "mouse" }));
    el.dispatchEvent(new win.PointerEvent("pointerenter", { ...at, bubbles: false, pointerType: "mouse" }));
    el.dispatchEvent(new win.MouseEvent("mouseover", at));
    el.dispatchEvent(new win.MouseEvent("mouseenter", { ...at, bubbles: false }));
  } else if ("type" in action) {
    const el = await waitFor(action.type.into, true, 6000, true, false, 1200);
    await approach(el);
    focusUnlessEmbedded(el);
    if (quick() || reduced()) setValue(el, action.type.text);
    else {
      // Typed as a person types, paced to land within the budget: a long address takes as long as a name.
      const chars = [...action.type.text];
      const per = Math.max(1, Math.ceil(chars.length / Math.max(1, Math.floor(TYPE_BUDGET / 16))));
      let typed = "";
      for (let i = 0; i < chars.length; i += per) {
        typed += chars.slice(i, i + per).join("");
        setValue(el, typed);
        // Moved on: the rest of the words land at once.
        if (hurried()) break;
        await sleep(16);
      }
      if (typed !== action.type.text) setValue(el, action.type.text);
    }
  } else if ("select" in action) {
    const el = await waitFor(action.select.into, true, 6000, true, false, 1200);
    await approach(el);
    const want = norm(action.select.value);
    if (el.tagName === "SELECT") {
      const list = el as HTMLSelectElement;
      const pick = () => [...list.options].find((o) => norm(o.textContent) === want || norm(o.value) === want) ?? [...list.options].find((o) => norm(o.textContent).startsWith(want));
      // A list filled from the control plane (the levels of the tree) may still be filling in.
      let option = pick();
      for (const until = performance.now() + 3000; !option && performance.now() < until; option = pick()) await sleep(100);
      if (!option) throw new Error(`The list ${JSON.stringify(action.select.into)} has no ${action.select.value}.`);
      setValue(el, option.value);
    } else {
      const choice = await waitFor({ text: action.select.value });
      choice.click();
    }
  } else if ("press" in action) {
    const key = typeof action.press === "string" ? action.press : action.press.key;
    const el = focused();
    const win = windowOf(el);
    el.dispatchEvent(new win.KeyboardEvent("keydown", { key, bubbles: true }));
    if (key === "Enter") {
      const form = el.closest("form");
      if (el.tagName === "BUTTON" || el.tagName === "A") el.click();
      else if (form) form.requestSubmit();
    } else if (key === "Tab") tabFrom(el);
    el.dispatchEvent(new win.KeyboardEvent("keyup", { key, bubbles: true }));
  } else if ("attach" in action) {
    const pick = (): HTMLInputElement | null => {
      for (const doc of documents()) {
        const inputs = [...doc.querySelectorAll<HTMLInputElement>("section[aria-label='Conversation'] input[type=file]")];
        const shown = inputs.filter((i) => visible(i.closest("section") as Element));
        const input = shown[shown.length - 1] ?? inputs[inputs.length - 1];
        if (input) return input;
      }
      return null;
    };
    const input = pick();
    if (!input) throw new Error("No conversation is open to attach files to.");
    const win = windowOf(input);
    const files = new win.DataTransfer();
    for (const f of action.attach.files) {
      const bytes = f.base64 !== undefined ? Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)) : new TextEncoder().encode(f.text ?? "");
      files.items.add(new win.File([bytes], f.name, { type: f.base64 !== undefined ? "application/octet-stream" : "text/plain" }));
    }
    input.files = files.files;
    input.dispatchEvent(new win.Event("change", { bubbles: true }));
    await sleep(instantNow || reduced() ? 0 : 300);
  } else if ("wait" in action) {
    // A step that waits is the person approving on their device, if it asks. A wait for a time is
    // also whatever the step started (a sign-in, a send) finishing, so played or caught up the step
    // ends at the same moment; a wait for something on screen ends when it shows, even a passing
    // state ("Working on it").
    approveWhileWaiting(true, quick() || reduced() ? 0 : 150);
    try {
      if (typeof action.wait === "number") {
        // The time a step waits is the work moving on: the clock runs faster for a moment, so the work
        // goes as far in at most `WAIT_BUDGET` as it would in the time the script names.
        const real = quick() ? Math.min(action.wait, 50) : Math.min(action.wait, WAIT_BUDGET);
        const was = clock.speed;
        // Played for the learner only: a catch-up's short wait keeps the clock as it is, as it always has.
        if (!quick() && real < action.wait) clock.speed = was * (action.wait / real);
        try {
          await sleep(real);
        } finally {
          clock.speed = was;
        }
        await quiet();
      // On state, not on time: what the step waits for shows when the work it started gets there,
      // however loaded the machine (RUN-07, VERD-07, BLD-08, CHG-01 timed out at 6 s under load).
      } else await waitFor(action.wait, false, WAIT_PATIENCE);
    } finally {
      approveWhileWaiting(false);
    }
  } else if ("clock" in action) {
    // Answers are held from a settled screen: what the page was still loading is answered first.
    if (action.clock.hold) await settleBeforeHolding();
    runClock(action.clock);
  }
  if (!quick()) await pause(60);
}

/** What an action presses, types into or rests on, if it names something on screen. */
function targetOf(a: Action): { target: Target | string; field: boolean } | null {
  if ("click" in a) return { target: a.click, field: false };
  if ("hover" in a) return { target: a.hover, field: false };
  if ("type" in a) return { target: a.type.into, field: true };
  if ("select" in a) return { target: a.select.into, field: true };
  return null;
}

/**
 * Rings, with the step's number, where a step's actions are about to play: the smallest box on screen
 * now that holds every control they name (a form whose fields are filled in, then its button), so the
 * learner sees at once what the step is about. Nothing is waited for: a control not drawn yet is left
 * to the step's own spotlight.
 */
function ringWhereActing(actions: Action[], marker: number): boolean {
  const els = actions.map(targetOf).flatMap((t) => (t ? [find(t.target, t.field, true)] : [])).filter((el): el is HTMLElement => !!el && el.ownerDocument === document);
  if (!els.length) return false;
  let box: HTMLElement | null = els[0] as HTMLElement;
  while (box && !els.every((el) => box?.contains(el))) box = box.parentElement;
  if (!box || box === document.body) return false;
  const r = box.getBoundingClientRect();
  if (r.height > window.innerHeight * 0.62 || r.width * r.height > 0.6 * window.innerWidth * window.innerHeight) return false;
  // Nothing still loading stands where it plays: a skeleton is not what the step is about.
  if (loading()) return false;
  // Brought into view as the step's own spotlight is (a card below the fold, which the press then scrolls
  // to anyway): a ring drawn out of view is not drawn at all, and HIRE-02's waited 1.5 s for its press.
  const shown = box;
  reveal(shown, !reduced());
  showSpotlight(shown, { marker, keep: (want, current) => reveal(current && current !== shown && current.isConnected ? current : shown, false, current && current !== shown && current.isConnected ? current : shown, want) });
  return true;
}

/** How often a step's actions look again for where they play, until they are ringed (`ACT_RING_EVERY`). */
const ACT_RING_EVERY = 100;

async function settleBeforeHolding() {
  await quiet();
  await settled();
}

export function runClock(args: ClockArgs) {
  if (args.release) holdAnswers(false);
  if (args.hold) holdAnswers(true);
  if (args.speed !== undefined && args.speed > 0) setClock({ speed: args.speed });
  if (args.pause) setClock({ playing: false });
  if (args.play) setClock({ playing: true });
  if (args.seek !== undefined) seekTo(args.seek);
}

// ---------------------------------------------------------------------------------------------
// The operations
// ---------------------------------------------------------------------------------------------

export const endgameDemo = {
  /** Resolves once the new screen has been drawn, so what a step then acts on is that screen's. */
  async goto(args: { route?: string; persona?: string; scenario?: string }) {
    newScreen();
    clearRoom();
    holdAnswers(false);
    clearSpotlight();
    forgetSteps();
    openedSheet = null;
    ringedSheet = null;
    keepFocusOut(performance.now() + 2000);
    goto(args);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  },
  /**
   * Rings what a step is about. `marker` is the step's number, drawn on the ring; `region` rings a
   * region as it is (a step showing a state, not a control); `none` says, with its reason, that the
   * step has nothing to ring, and clears the ring. Any `note` is the academy's to show under its
   * frame: nothing is written over the console.
   */
  async highlight(args: Target & { note?: string; marker?: number; region?: boolean; none?: string }) {
    // The ring of the step before names what that step showed; it goes while this one is found — and the room made under
    // a page for it with it, so the next ring finds the page as it is (TALK-01 step 7: the pane left scrolled into it).
    clearSpotlight();
    clearRoom();
    const mine = ++moment;
    // A sheet the step before opened to show what it rang (a phone's More, for the mode) is closed
    // again, as a person would, before this step looks at the page (SHL-01 step 2: it stayed over the heading).
    await closeRingedSheet();
    openedSheet = null;
    if (args.none) return true;
    const target: Target = { selector: args.selector, testId: args.testId, text: args.text, label: args.label };
    // A cleared ring is a step with nothing of its own to show, or the learner taking the console: held answers go.
    if (!target.selector && !target.testId && !target.text && !target.label) {
      holdAnswers(false);
      return;
    }
    // A spotlight is guidance, not an action: when nothing matches, the step still goes on, unlit.
    // With answers held, the passing state is the lesson: it is not waited out.
    const gone = () => mine !== moment;
    if (!holdingAnswers()) await settled(4000, () => find(target, false, false, true), gone);
    // A spotlight looks in a phone's sheets only once what it names has had time to appear on the page.
    const el = gone() ? null : await waitFor(target, false, 5000, false, true, 2500, gone).catch(() => null);
    // The learner moved on while it was found: the ring would name a step no longer shown.
    if (mine !== moment) return true;
    // Found in a sheet opened for it: closed by the next step.
    const sheet = openedSheet as HTMLElement | null;
    ringedSheet = el && sheet?.contains(el) ? openedSheetClose : null;
    if (!el) {
      clearSpotlight();
      return false;
    }
    // On a phone, a page's conversation or More is a sheet over it: a step about the page closes the
    // sheet first (its own "Close: …"), as the laptop's docked pane never hides the page. A prompt
    // that asks something (the device, a confirmation) is never closed for it.
    // The sheet may stand over only the card round it (the More sheet over the foot of a list).
    const around = subjectOf(el, !!args.region);
    // Every sheet standing over it, one after another: the More sheet a step before opened can be
    // drawn twice while it settles, and closing one left the other over the page (SHL-01 step 2).
    let closed = false;
    for (let i = 0; i < 3; i++) {
      const layer = coveringLayer(el) ?? (around !== el ? coveringLayer(around) : null);
      const close = layer?.querySelector<HTMLElement>("[aria-label^='Close: ']");
      if (!close) break;
      close.click();
      closed = true;
      await sleep(300);
    }
    if (mine !== moment) return true;
    // A prompt still standing over it (the device asking, a confirmation) is what the learner sees and
    // answers: the ring goes round that dialog, above its scrim — never round the page behind it
    // (visual review 6, frame #1).
    const over = coveringLayer(el) ?? (around !== el ? coveringLayer(around) : null);
    const dialog = over ? (over.matches("[role=dialog], [role=alertdialog]") ? over : over.querySelector<HTMLElement>("[role=dialog], [role=alertdialog]") ?? over) : null;
    const ringed = dialog ?? el;
    const region = dialog ? false : !!args.region;
    const subject = dialog ? subjectOf(dialog) : closed ? subjectOf(el, region) : around;
    reveal(ringed, !reduced(), subject);
    // Laid out once the scroll that brings it into view has come to rest, never chased through it (A9).
    await scrolledToRest(ringed);
    // The page may have grown round it while it scrolled (a run's log filling in): placed again where it now rests.
    reveal(ringed, false, subject);
    if (mine !== moment) return true;
    let refoldAsked = 0;
    showSpotlight(ringed, { marker: typeof args.marker === "number" ? args.marker : null, region, keep: (want, current) => (current && current !== ringed && current.isConnected ? reveal(current, false, current, want) : reveal(ringed, false, subject, want)), unfold: unfoldAround }, () => {
      if (dialog && dialog.isConnected) return dialog;
      const again = find(target, false, false, true);
      if (again) return again;
      // Drawn again inside a fold the page has just closed (a run's part, folded as the next begins, draws its rows anew):
      // the fold is asked to open, a few times a second at most, and the ring follows the new one once it shows.
      const now = performance.now();
      if (now - refoldAsked > 250) {
        refoldAsked = now;
        revealHidden(target, FOLD);
      }
      return null;
    });
    await scrolledToRest(ringed);
    return true;
  },
  async act(actions: Action[], instant = false, marker?: number) {
    // A step's actions change the screen: the step before's ring and note never stand over the new
    // state, and answers the step before held go first; room made under the page for the step before goes with it.
    holdAnswers(false);
    clearSpotlight();
    clearRoom();
    await closeRingedSheet();
    // Played for the learner, with its number: the ring is there at once, round where the actions
    // play (the form a name is typed into, the button pressed), and the motion plays inside it — the
    // step's own spotlight then lands where the actions ended (visual review 6, frame #14: ID-01 step 3
    // showed no ring for 6.5 s while its form was filled in).
    const mine = (actingIn = ++moment);
    // Looked for again until it is found, not only once as the step begins: the screen a step opens is
    // often still drawing then, and the ring waited for the whole act — a second or three of a caption
    // over an unmarked console (final review F10: HIRE-02, EMP-04, TALK-06 at 2.4–3.5 s). Whatever
    // actions are still to play are what it rings.
    let next = 0;
    let ringedHere = !instant && typeof marker === "number" && ringWhereActing(actions, marker);
    const looking = instant || typeof marker !== "number" ? 0 : window.setInterval(() => {
      if (ringedHere || moment !== mine || next >= actions.length) return;
      ringedHere = ringWhereActing(actions.slice(next), marker);
    }, ACT_RING_EVERY);
    instantNow = instant;
    keepFocusOut(Infinity);
    try {
      for (const a of actions) {
        await perform(a);
        next += 1;
      }
    } finally {
      if (looking) window.clearInterval(looking);
      instantNow = false;
      actingIn = -1;
      // A screen that focuses a field as it opens (a form shown by the click) does so just after.
      keepFocusOut(performance.now() + 1500);
    }
  },
  clock: runClock,
  /**
   * The learner moved to another step: the ring and number come off at once, and whatever the step
   * before is still playing finishes with no motion, its own ring never drawn. What follows (that
   * step's catch-up, then the new step) is sent as usual.
   */
  interrupt() {
    moment += 1;
    clearSpotlight();
    hideCursor();
  },
  /**
   * The console's layout in this frame: which one it draws (`phone`, `tablet`, `desktop` — decided by
   * the frame's own width, never by a parameter), the widths it changes at, and the room its own
   * bars take at the top and the foot, which an overlay outside the frame can keep clear of.
   */
  layout() {
    const bar = document.querySelector<HTMLElement>("[data-bottom-nav]");
    const header = document.querySelector<HTMLElement>("header");
    return {
      viewport: currentViewport(),
      width: window.innerWidth,
      height: window.innerHeight,
      breakpoints: { ...breakpoints },
      top: header ? Math.round(header.getBoundingClientRect().bottom) : 0,
      bottom: bar ? Math.round(window.innerHeight - bar.getBoundingClientRect().top) : 0,
    };
  },
  inspect,
  state,
  /**
   * Every scenario and persona the demo knows, as its registry holds them (`world/scenarios*.ts`): a scenario's own start
   * route with what it features filled in, and the persona it is meant for. For tests that walk every scenario
   * (`tests-demo/controls.spec.ts`); `{app}`-style placeholders in `routes` are resolved the same way.
   */
  catalogue(routes: string[] = []) {
    const fallback = SCENARIOS.get("default");
    return {
      scenarios: [...SCENARIOS.values()].map((s) => ({ name: s.name, route: resolveRoute(s.route ?? fallback?.route ?? "/", [s]), persona: s.persona ?? null })),
      personas: [...PERSONAS.keys()],
      routes: routes.map((r) => resolveRoute(r, fallback ? [fallback] : [])),
      world: (() => {
        const w = getWorld();
        return {
          nodes: w.nodes.map((n) => ({ path: n.path, level: n.level })),
          apps: w.apps.map((a) => ({ id: a.id, path: a.path })),
          runs: w.runs.map((r) => ({ id: r.run.id, kind: r.run.kind, status: r.run.status })),
          ideas: w.ideas.map((i) => ({ id: i.id, status: i.status })),
          employees: w.employees.map((e) => ({ id: e.id, kind: e.kind, status: e.status })),
          hires: w.hires.map((h) => ({ id: h.id, status: h.status })),
          names: [...new Set([...w.nodes.map((n) => n.name), ...w.apps.map((a) => a.name), ...w.employees.map((e) => e.name), ...w.users.map((u) => u.displayName), ...w.organisations.map((o) => o.name)])].filter(Boolean),
        };
      })(),
    };
  },
  /** What the ring shows now (drawn, its box, the part in view, the area it is cut to): for the academy's checks. */
  ring: ringState,
  /** Holds the ring and the page where they rest while a picture is taken (`true`), and lets them follow the page again (`false`). */
  still(on: boolean) {
    holdStill(on);
  },
  /** Resolves once nothing on the screen is still loading (at most `ms`). */
  settled,
  reset() {
    newScreen();
    clearRoom();
    holdAnswers(false);
    clearSpotlight();
    forgetSteps();
    reset();
  },
};

declare global {
  interface Window {
    endgameDemo?: typeof endgameDemo;
  }
}

/**
 * Embedded, while the demo plays a step (and just after), the console does not take focus by
 * itself: focus inside the frame would take the academy's arrow keys, and scroll its page.
 */
let focusQuietUntil = 0;
function keepFocusOut(until: number) {
  focusQuietUntil = until;
}

/**
 * Scrolls an element into view inside the demo's own page only — its scroll areas, then the demo's
 * window (and, for an Edge page drawn in a frame, that frame in the demo's page) — never the page
 * the demo is embedded in. The browser's own `scrollIntoView` and a focus without `preventScroll`
 * also scroll every ancestor window, so the academy's page moved under the learner whenever the
 * console brought something into view by itself (visual review 6, frame #3: ONT-02, ONT-04 and
 * ORG-19 scrolled the lesson page 109–144 px at phone and tablet widths).
 */
export function scrollWithin(el: Element, options: ScrollIntoViewOptions = {}) {
  const block = options.block ?? "start";
  const behavior = options.behavior ?? "auto";
  const win = windowOf(el);
  const margin = parseFloat(win.getComputedStyle(el).scrollMarginTop) || 0;
  const delta = (r: DOMRect, top: number, bottom: number) => {
    const start = r.top - margin - top;
    const end = r.bottom - bottom;
    if (block === "start") return start;
    if (block === "end") return end;
    if (block === "center") return (r.top + r.bottom) / 2 - (top + bottom) / 2;
    // nearest: only as far as it takes to show it, its top first when it is taller than the view.
    if (start < 0) return start;
    if (end > 0) return Math.min(end, start);
    return 0;
  };
  let moved = 0;
  for (let box = el.parentElement; box && box !== el.ownerDocument.documentElement && box !== el.ownerDocument.body; box = box.parentElement) {
    const st = win.getComputedStyle(box);
    if (box.scrollHeight <= box.clientHeight + 1 || !/(auto|scroll)/.test(st.overflowY)) continue;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const by = Math.max(-box.scrollTop, Math.min(delta(new DOMRect(r.x, r.y - moved, r.width, r.height), b.top + box.clientTop, b.top + box.clientTop + box.clientHeight), box.scrollHeight - box.clientHeight - box.scrollTop));
    if (Math.abs(by) >= 1) {
      box.scrollBy({ top: by, behavior });
      moved += by;
    }
  }
  const r = el.getBoundingClientRect();
  const by = delta(new DOMRect(r.x, r.y - moved, r.width, r.height), 0, win.innerHeight);
  if (Math.abs(by) >= 1) win.scrollBy({ top: by, behavior });
  // An Edge page drawn in a frame of the demo's page: that frame is brought into the demo's own view, and no further.
  if (win !== window && win.frameElement) scrollWithin(win.frameElement, { block: "nearest", behavior });
}

/** Whether an element shows whole in its window's view. */
function inWindow(el: Element): boolean {
  const r = el.getBoundingClientRect();
  const win = windowOf(el);
  return r.top >= 0 && r.bottom <= win.innerHeight;
}

export function installBridge(embedded: boolean) {
  embeddedNow = embedded;
  if (embedded) {
    // In the academy's rounded frame, the corner where two scrollbars meet takes the page's own
    // ground rather than the browser's black square.
    const corner = document.createElement("style");
    corner.textContent = "::-webkit-scrollbar-corner { background: transparent; }";
    document.head.append(corner);
    // A screen that focuses a field by itself (a form or a confirmation the step opened) would pull
    // focus — and the browser's scroll — out of the academy page and into the frame. While a step
    // plays, and just after, that focus is not taken; at any other time it is taken without the
    // browser's scroll (which runs out into the academy's page), the field brought into the demo's
    // own view instead.
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
      if (performance.now() < focusQuietUntil) return;
      focus.call(this, { ...options, preventScroll: true });
      if (!options?.preventScroll && !inWindow(this)) scrollWithin(this, { block: "nearest" });
    };
    // The rule, not an instance fix: nothing the console does scrolls the page it is embedded in.
    Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
      scrollWithin(this, typeof arg === "object" ? arg : { block: arg === false ? "end" : "start" });
    };
  }
  window.endgameDemo = endgameDemo;
  window.addEventListener("message", (e: MessageEvent) => {
    const m = e.data as Envelope | null;
    if (!m || typeof m !== "object" || m.source !== ACADEMY || typeof m.id !== "string" || typeof m.op !== "string") return;
    if (embedded && e.source !== window.parent) return;
    void handle(m);
  });
}

async function handle(m: Envelope) {
  const args = m.args ?? {};
  try {
    switch (m.op) {
      case "goto":
        await endgameDemo.goto(args as { route?: string; persona?: string; scenario?: string });
        await sleep(50);
        post({ id: m.id, op: "goto" });
        break;
      case "highlight":
        post({ id: m.id, op: "highlight", args: { found: (await endgameDemo.highlight(args as Target & { note?: string; marker?: number; region?: boolean; none?: string })) !== false } });
        break;
      case "act": {
        post({ id: m.id, op: "act" });
        const actions = Array.isArray(args.actions) ? (args.actions as Action[]) : [];
        await endgameDemo.act(actions, args.instant === true, typeof args.marker === "number" ? args.marker : undefined);
        post({ id: `done-${m.id}`, op: "step-done", args: { id: m.id } });
        break;
      }
      case "clock":
        if ((args as ClockArgs).hold) await settleBeforeHolding();
        runClock(args as ClockArgs);
        post({ id: m.id, op: "clock" });
        break;
      case "layout":
        post({ id: m.id, op: "layout", args: { ...endgameDemo.layout() } });
        break;
      case "interrupt":
        endgameDemo.interrupt();
        post({ id: m.id, op: "interrupt" });
        break;
      case "reset":
        endgameDemo.reset();
        await sleep(50);
        post({ id: m.id, op: "reset" });
        break;
      default:
        post({ id: m.id, op: "error", args: { message: `Unknown op ${m.op}.` } });
    }
  } catch (e) {
    post({ id: m.id, op: "error", args: { message: e instanceof Error ? e.message : String(e) } });
  }
}

export function announceReady(embedded: boolean) {
  post({ id: "ready", op: "ready", args: { embed: embedded, viewport: currentViewport() } });
}

export function announceRoute(route: string) {
  post({ id: `route-${route}`, op: "route", args: { route } });
}
