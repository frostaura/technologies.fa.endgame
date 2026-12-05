import { absorbNeighbours, carriedBy, carriedMarkerShows, chooseSubject, crossings, EDGE_MIN, EDGE_ROOM, fillsView, RING_LINE, RING_MIN, holds, intersect, keepInside, keepOffBars, MARKER, markerAt, moveBox, overlap, ringBox, ringElement, ringInsets, seenParts, shownFraction, union, type Box, type Rung } from "./placement";

/**
 * The academy's marks on the page: a spotlight ring around what a step is about, with the step's
 * number on its corner, and a soft cursor that moves to what a step acts on. Both are drawn above
 * the console, never take a click (`pointer-events: none`), and follow what they mark as the page
 * scrolls or reflows. The ring is cut where the scroll area it sits in ends (under a sticky header,
 * above a phone's bottom bar), and is not drawn at all while what it marks is out of view.
 */

let ring: HTMLDivElement | null = null;
let marker: HTMLDivElement | null = null;
let cursor: HTMLDivElement | null = null;
let cursorFade = 0;
let tracked: HTMLElement | null = null;
/** What the ring goes round: the tracked element, or the card it sits in — decided once, as it is shown. */
let subjectEl: HTMLElement | null = null;
let asRegion = false;
let frame = 0;
/**
 * When the page (or a scroll area in it) last scrolled: only a scroll carries the mark (`carriedBy`).
 * Anything else that moves what is marked (a card rising into place, a list growing above it) moves
 * it against its neighbours too, and the mark is laid out again at once, as before.
 */
let scrolledAt = 0;
const onScroll = () => {
  scrolledAt = performance.now();
};

function layer(className: string): HTMLDivElement {
  const el = document.createElement("div");
  el.setAttribute("data-demo-chrome", "");
  el.setAttribute("aria-hidden", "true");
  el.className = className;
  document.body.appendChild(el);
  return el;
}

/**
 * Where an element sits in the demo's own page: an Edge page is drawn in a frame, so its controls'
 * boxes are moved by the frame's own place on the page.
 */
export function pageRect(el: Element): { left: number; top: number; width: number; height: number; bottom: number; right: number } {
  const r = el.getBoundingClientRect();
  const { dx, dy } = offsetOf(el);
  return { left: r.left + dx, top: r.top + dy, width: r.width, height: r.height, bottom: r.bottom + dy, right: r.right + dx };
}

/** How far an element's own document is moved on the demo's page: by each Edge page frame it is drawn in. */
function offsetOf(el: Element): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  // Out to the demo's own page, and no further: embedded, the demo is itself in the academy's frame.
  let win = el.ownerDocument.defaultView;
  while (win && win !== window && win.frameElement) {
    const f = win.frameElement;
    const r = f.getBoundingClientRect();
    dx += r.left + f.clientLeft;
    dy += r.top + f.clientTop;
    win = f.ownerDocument.defaultView;
  }
  return { dx, dy };
}

const boxOf = (el: Element): Box => {
  const r = pageRect(el);
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

/**
 * Whether an element's words are drawn for the eye: not hidden, not transparent, and not words for a
 * screen reader only (clipped to nothing, as `sr-only` does).
 */
function seen(el: Element | null): boolean {
  if (!el) return false;
  if (typeof (el as HTMLElement).checkVisibility === "function" && !(el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  for (let p: Element | null = el, i = 0; p && i < 4; p = p.parentElement, i++) {
    const s = (p.ownerDocument.defaultView ?? window).getComputedStyle(p);
    if (s.clip && s.clip !== "auto") return false;
  }
  return true;
}

/**
 * What the page shows inside the viewport: each run of words and each control, image or chart, in
 * the demo's own page coordinates (an Edge page's frame included). The ring stands clear of them.
 */
/** A box on the page: a run of words, or a control, picture or chart (`text` false), and what draws it. */
type Content = Box & { text: boolean; el?: Element };

function contentBoxes(): Content[] {
  const out: Content[] = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const memo = new Map<Element, Box>();
  const ended = new Map<Element, Box | null>();
  const push = (r: DOMRect, dx: number, dy: number, text = false, el?: Element) => {
    if (r.width * r.height < 4) return;
    let b = { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy, text, el };
    // A line ended with an ellipsis reports every word it would have run on to: only what shows of it is words on the page.
    // Its hidden run reached across "Leave Northwind" in God mode's band, and the ring took the whole band in (ORG-18 step 4).
    const cut = text && el ? endedIn(el, ended, dx, dy) : null;
    if (cut) {
      const seenPart = intersect(b, cut);
      if (seenPart.right - seenPart.left < 1 || seenPart.bottom - seenPart.top < 1) return;
      b = { ...b, ...seenPart };
    }
    if (b.right <= 0 || b.bottom <= 0 || b.left >= vw || b.top >= vh) return;
    // Scrolled wholly out of the area that shows it (a conversation's earlier lines, above its list's top edge and so
    // "under" the pane's header): not drawn, so never a neighbour the ring takes in or keeps off (TALK-01 step 7 took in
    // a message scrolled under the header and rang the count through the title over it).
    // (A run of words is cut by the box it is in; a control, picture or chart by the box around it.)
    const holder = text ? el : el?.parentElement;
    if (holder && overlap(b, shownIn(holder, memo, dx, dy)) <= 0) return;
    out.push(b);
  };
  const visit = (doc: Document, dx: number, dy: number) => {
    if (!doc.body) return;
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeValue?.trim() && !n.parentElement?.closest("[data-demo-chrome], script, style, title") && seen(n.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    const range = doc.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) push(r, dx, dy, true, n.parentElement ?? undefined);
    }
    for (const el of doc.querySelectorAll("input, textarea, select, button, img, canvas, video, svg, [role=img], [role=progressbar]")) {
      if (el.closest("[data-demo-chrome]") || el.parentElement?.closest("svg")) continue;
      push(el.getBoundingClientRect(), dx, dy, false, el);
    }
    for (const frame of doc.querySelectorAll("iframe")) {
      try {
        const inner = frame.contentDocument;
        const f = frame.getBoundingClientRect();
        if (inner) visit(inner, dx + f.left + frame.clientLeft, dy + f.top + frame.clientTop);
      } catch {
        // A frame from another origin: its contents are its own.
      }
    }
  };
  visit(document, 0, 0);
  return out;
}

/**
 * The box of the nearest element, the one given or one above it in the same line, that ends its words with an ellipsis
 * (`truncate`), in the demo's page coordinates: where its words stop being drawn. Null where nothing ends them. `memo`
 * holds the answer per element for one layout.
 */
function endedIn(el: Element, memo: Map<Element, Box | null>, dx: number, dy: number): Box | null {
  const known = memo.get(el);
  if (known !== undefined) return known;
  const s = (el.ownerDocument.defaultView ?? window).getComputedStyle(el);
  let box: Box | null = null;
  if (s.textOverflow === "ellipsis" && /(hidden|clip)/.test(s.overflowX)) {
    const r = el.getBoundingClientRect();
    box = { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy };
  } else if (/^inline/.test(s.display) && el.parentElement) {
    // Words inside a run of text (a bold word, a link) are ended by the line they are in.
    box = endedIn(el.parentElement, memo, dx, dy);
  }
  memo.set(el, box);
  return box;
}

/**
 * The part of the page an element's contents can be drawn in, in the demo's page coordinates: cut by every box on its
 * way up that scrolls or clips its contents (a line ended with an ellipsis is not one: its words run on to be cut
 * neatly). Unlike `clipFor`, no bar is taken off: words under a bar are still drawn, and the ring keeps off them.
 */
function shownIn(el: Element, memo: Map<Element, Box>, dx: number, dy: number): Box {
  const known = memo.get(el);
  if (known) return known;
  const doc = el.ownerDocument;
  const up = el.parentElement && el !== doc.body ? shownIn(el.parentElement, memo, dx, dy) : { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
  let box = up;
  const s = (doc.defaultView ?? window).getComputedStyle(el);
  const endsWords = s.textOverflow === "ellipsis" || (s.getPropertyValue("-webkit-line-clamp") || "none") !== "none";
  // An HTML box only: an SVG's own parts report no client size, and a `display: contents` box has no box to clip to.
  const html = el.namespaceURI === "http://www.w3.org/1999/xhtml" && s.display !== "contents";
  if (html && el !== doc.body && el !== doc.documentElement && !endsWords && /(auto|scroll|hidden|clip)/.test(`${s.overflowX} ${s.overflowY}`)) {
    const r = el.getBoundingClientRect();
    const left = r.left + dx + el.clientLeft;
    const top = r.top + dy + el.clientTop;
    box = intersect(up, { left, top, right: left + el.clientWidth, bottom: top + el.clientHeight });
  }
  memo.set(el, box);
  return box;
}

/** Every control's whole box (a link's padding included), in the demo's page coordinates: the step's number keeps off all of it. */
function controlBoxes(modal: Element | null = null): (Box & { el: Element })[] {
  const out: (Box & { el: Element })[] = [];
  const visit = (doc: Document, dx: number, dy: number) => {
    for (const el of doc.querySelectorAll(CONTROL)) {
      if (el.closest("[data-demo-chrome]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < 4) continue;
      const box = { left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy };
      // Over a dialog's scrim, a control the dialog covers is not seen: the number may sit over it.
      if (modal && !modal.contains(el) && hidden({ ...box, text: false, el })) continue;
      out.push({ ...box, el });
    }
    for (const f of doc.querySelectorAll("iframe")) {
      try {
        const inner = f.contentDocument;
        const r = f.getBoundingClientRect();
        if (inner) visit(inner, dx + r.left + f.clientLeft, dy + r.top + f.clientTop);
      } catch {
        // Another origin's frame: its contents are its own.
      }
    }
  };
  visit(document, 0, 0);
  return out;
}

/**
 * Whether an element stands over the page rather than in it: it, or a box it is drawn in (an Edge
 * page's frame included), is fixed or sticky — a bar, a sheet, a dialog. `memo` holds the answer per
 * element for one layout.
 */
function standsOver(el: Element, memo: Map<Element, boolean>): boolean {
  const known = memo.get(el);
  if (known !== undefined) return known;
  const doc = el.ownerDocument;
  const up: Element | null = el.parentElement && el.parentElement !== doc.body && el.parentElement !== doc.documentElement ? el.parentElement : (doc.defaultView && doc.defaultView !== window ? doc.defaultView.frameElement : null);
  const answer = /sticky|fixed/.test((doc.defaultView ?? window).getComputedStyle(el).position) || (up !== null && standsOver(up, memo));
  memo.set(el, answer);
  return answer;
}

/** The fixed or sticky layer an element is drawn in (a bar, a sheet), itself included; null for the page itself. */
function stuckLayer(el: Element): HTMLElement | null {
  for (let p: Element | null = el; p && p !== p.ownerDocument.body && p !== p.ownerDocument.documentElement; p = p.parentElement) {
    if (p instanceof (p.ownerDocument.defaultView ?? window).HTMLElement && /sticky|fixed/.test((p.ownerDocument.defaultView ?? window).getComputedStyle(p).position)) return p;
  }
  return null;
}

/** What the step's number keeps off, as it is seen: the page's words and controls cut to the screen they show in (`seenParts`). */
function seenAvoid<T extends Box & { el?: Element }>(boxes: T[]): T[] {
  const memo = new Map<Element, boolean>();
  return seenParts(boxes, clipFor(document.body), (b) => !b.el || standsOver(b.el, memo));
}

/**
 * What a ring's line must not run through: words, and a field, picture or icon the size of one. A
 * button is judged by its words (they are words on the page too): its box is mostly padding, and a
 * row drawn as one big button the ring sits inside is crossed only at its edge.
 */
const struck = (content: Content[]): Content[] => content.filter((c) => c.text || (c.bottom - c.top <= 48 && !c.el?.matches("button, [role=button]")));

/** The words and controls a ring's line runs through, of those that are seen. */
const crossed = (ring: Box, content: Content[], clip: Box): Content[] => (crossings(ring, struck(content), clip) as Content[]).filter((c) => !hidden(c));

/** Words drawn under something else (the page behind a dialog the ring is in): no line can cross what is not seen. */
function hidden(c: Content): boolean {
  const el = c.el;
  if (!el) return false;
  const x = Math.min(Math.max((c.left + c.right) / 2, 0), window.innerWidth - 1);
  const y = Math.min(Math.max((c.top + c.bottom) / 2, 0), window.innerHeight - 1);
  const hit = document.elementFromPoint(x, y);
  if (!hit || hit.closest("[data-demo-chrome]")) return false;
  if (el.ownerDocument !== document) {
    // Words in an Edge page's frame: hidden where the demo's own page draws something else over the
    // frame there (the device's prompt and its scrim), so a dialog over a hosted page never takes the
    // page's words behind it in as its neighbours (visual review 8, frame #4: ACC-04 step 3).
    let frame: Element | null = el.ownerDocument.defaultView?.frameElement ?? null;
    while (frame && frame.ownerDocument !== document) frame = frame.ownerDocument.defaultView?.frameElement ?? null;
    return !!frame && hit !== frame && !frame.contains(hit);
  }
  return !(hit === el || el.contains(hit) || hit.contains(el));
}

const CARDISH = "li, article, fieldset, dialog, tr, [role=group], [role=region], [role=listitem], [role=row], [role=article], [role=dialog], [data-card]";
const transparent = (c: string) => c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);

/** Drawn as a card: a border, a shadow, a ground of its own — or a list item or a group the page names. */
function isCard(el: HTMLElement): boolean {
  if (el.matches(CARDISH)) return true;
  const s = (el.ownerDocument.defaultView ?? window).getComputedStyle(el);
  if (s.boxShadow && s.boxShadow !== "none") return true;
  const bordered = ["Top", "Right", "Bottom", "Left"].filter((side) => parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && !transparent(s.getPropertyValue(`border-${side.toLowerCase()}-color`))).length;
  if (bordered >= 3) return true;
  const ground = s.backgroundColor;
  if (!transparent(ground) && el.parentElement) {
    const parent = (el.ownerDocument.defaultView ?? window).getComputedStyle(el.parentElement).backgroundColor;
    if (ground !== parent && s.borderRadius !== "0px") return true;
  }
  return false;
}

/** How far a panel anchored to the top bar may run up under it and still be ringed from the bar's edge down. */
const TUCKED = 12;

/** The layer an element is drawn in over the page (a menu, a dropdown), itself included: its ring keeps inside it, off the page and the bars behind. */
function layerOf(el: HTMLElement): HTMLElement | null {
  for (let p: HTMLElement | null = el; p && p !== el.ownerDocument.body; p = p.parentElement) {
    const st = (p.ownerDocument.defaultView ?? window).getComputedStyle(p);
    // Fixed over the page, or floating on it with a shadow of its own (a dropdown from the header).
    if (st.position === "fixed" || (st.position === "absolute" && st.boxShadow !== "none" && p.getBoundingClientRect().height > 120)) {
      const r = p.getBoundingClientRect();
      return r.height < (p.ownerDocument.defaultView ?? window).innerHeight * 0.95 ? p : null;
    }
  }
  return null;
}

/** A strip across the top of the view an element sits in (God mode's band): its ring stays inside it, off the bar under it. */
function stripAround(el: HTMLElement): HTMLElement | null {
  const win = el.ownerDocument.defaultView ?? window;
  for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
    const r = p.getBoundingClientRect();
    if (r.top <= 1 && r.left <= 1 && r.right >= win.innerWidth - 1 && r.height < 80) return p;
    if (r.height >= 80) return null;
  }
  return null;
}

/** The nearest card or bar around an element (not the element itself), whose edge its ring keeps inside. */
function cardAround(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
    const s = (p.ownerDocument.defaultView ?? window).getComputedStyle(p);
    if (s.display === "contents") continue;
    if (isCard(p) || parseFloat(s.borderBottomWidth) > 0) return p;
  }
  return null;
}

/** The console's bars of tabs: a phone's bottom bar. */
const BAR_TABS = "[data-bottom-nav]";

/** Things a learner presses or types into: ringed as themselves, not as the card around them. */
const CONTROL = "button, a[href], input, select, textarea, summary, [role=button], [role=link], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=menuitem]";

/**
 * The cards this lesson has rung so far, each with what it named in it: a later step about another
 * thing inside one of them (its Approve button, after the plan above it; the third figure of a
 * balance already rung) rings that thing, not the same card again.
 */
let rung: { subject: HTMLElement; named: HTMLElement }[] = [];

/** What the ring surrounds for this element (see `chooseSubject`); a region is ringed as it is. */
export function subjectOf(el: HTMLElement, region = false): HTMLElement {
  if (region) return el;
  const named = boxOf(el);
  const isControl = el.matches(CONTROL) && (named.right - named.left) >= 24 && (named.bottom - named.top) >= 16;
  if (isControl) return el;
  const avoid = rung.filter((r) => r.named !== el && r.subject !== el && r.subject.isConnected && r.subject.contains(el)).map((r) => r.subject);
  const rungs: { el: HTMLElement; rung: Rung }[] = [];
  for (let p = el.parentElement; p && p !== el.ownerDocument.body && p !== el.ownerDocument.documentElement && !avoid.includes(p); p = p.parentElement) {
    // A box drawn as `display: contents` (a row of a grid) has no box of its own to ring.
    if ((p.ownerDocument.defaultView ?? window).getComputedStyle(p).display === "contents") continue;
    rungs.push({ el: p, rung: { box: boxOf(p), card: isCard(p) } });
  }
  const chosen = chooseSubject(named, rungs.map((r) => r.rung), { width: window.innerWidth, height: window.innerHeight });
  const found = rungs.find((r) => r.rung.box === chosen)?.el;
  if (found) return found;
  // Inside a card the lesson has already rung, a label is ringed with what it labels (its figure):
  // the small group it heads, when it is no more than a few lines.
  const group = avoid.length ? rungs[0] : undefined;
  if (group && group.rung.box.bottom - group.rung.box.top <= Math.max(96, 3 * (named.bottom - named.top)) && group.rung.box.right - group.rung.box.left <= window.innerWidth * 0.6) return group.el;
  return el;
}

/** Fixed or sticky bars that stand over the page (the console's header, a phone's bottom bar), unless they hold the element. */
function bars(el: Element): { top: number; bottom: number } {
  let top = 0;
  let bottom = window.innerHeight;
  // Drawn in a layer of its own (a sheet, a dialog, a bar itself): no bar stands over it.
  for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
    if (p.ownerDocument !== document) break;
    // A sheet or dialog fixed over the page; a layer stuck beside it (the docked pane) still sits under the console's top bar.
    if (getComputedStyle(p).position === "fixed") return { top, bottom };
  }
  const nav = document.querySelector<HTMLElement>("[data-bottom-nav]");
  // The console's own top bar: whatever stands stuck at the top of the window (the header, or the
  // sticky box it sits in). It stands over the page only once stuck there: above it (a God-mode band
  // at the page's top, before any scroll) the page is still seen.
  // Bars stack (God mode's band, then a phone's header under it): each one stuck under the last is counted too.
  for (let i = 0; i < 3; i++) {
    let bar: Element | null = document.elementFromPoint(window.innerWidth / 2, top + 1);
    while (bar && bar !== document.body && !/sticky|fixed/.test(getComputedStyle(bar).position)) bar = bar.parentElement;
    if (!bar || bar === document.body || bar.contains(el) || bar.closest("[data-demo-chrome]")) break;
    const h = bar.getBoundingClientRect();
    if (h.top > top + 1 || h.bottom <= top + 1 || h.height >= window.innerHeight / 3) break;
    top = h.bottom;
  }
  if (nav && !nav.contains(el)) {
    const r = nav.getBoundingClientRect();
    if (r.height > 0) bottom = Math.min(bottom, r.top);
  }
  // A page's own bar stuck to the foot above that (a form's sticky row of actions): the page is seen above it too.
  let foot: Element | null = document.elementFromPoint(window.innerWidth / 2, bottom - 2);
  while (foot && foot !== document.body && !/sticky|fixed/.test(getComputedStyle(foot).position)) foot = foot.parentElement;
  if (foot && foot !== document.body && foot !== nav && !foot.contains(el) && (el === document.body || !el.contains(foot)) && !foot.closest("[data-demo-chrome], [data-bottom-nav]")) {
    const f = foot.getBoundingClientRect();
    if (f.bottom >= bottom - 2 && f.height < window.innerHeight / 3) bottom = Math.min(bottom, f.top);
  }
  return { top, bottom };
}

/**
 * The part of the page an element can be seen in: the viewport, less the bars standing over it, cut
 * by every box on its way up that scrolls or clips its contents (a pane, a sheet, an Edge page's frame).
 */
export function clipFor(el: Element): Box {
  const b = bars(el);
  let clip: Box = { left: 0, top: b.top, right: window.innerWidth, bottom: b.bottom };
  let node: Element | null = el.parentElement;
  while (node) {
    const doc = node.ownerDocument;
    if (node === doc.documentElement || node === doc.body) {
      const frameEl: Element | null = doc.defaultView && doc.defaultView !== window ? doc.defaultView.frameElement : null;
      if (!frameEl) break;
      clip = intersect(clip, boxOf(frameEl));
      node = frameEl.parentElement;
      continue;
    }
    const s = (doc.defaultView ?? window).getComputedStyle(node);
    // A line cut short with an ellipsis, or a few lines clamped, hides its overflow to end its words
    // neatly: it is not a scroll area, and a ring round it is not cut to it.
    const endsWords = s.textOverflow === "ellipsis" || (s.getPropertyValue("-webkit-line-clamp") || "none") !== "none";
    if (!endsWords && /(auto|scroll|hidden|clip)/.test(`${s.overflowX} ${s.overflowY}`)) {
      const r = boxOf(node);
      const html = node as HTMLElement;
      // The box's inside: its scrollbars and borders are not where the page is drawn.
      clip = intersect(clip, { left: r.left + html.clientLeft, top: r.top + html.clientTop, right: r.left + html.clientLeft + html.clientWidth, bottom: r.top + html.clientTop + html.clientHeight });
    }
    node = node.parentElement;
  }
  return clip;
}

let refind: (() => HTMLElement | null) | null = null;
/** The first part ringed for a subject too big to ring whole (`partOf`), this placement. */
let partShown: HTMLElement | null = null;
/** Brings what is ringed back into view when the page moves it out (a conversation that follows its newest reply down). */
let keep: ((want?: Box, current?: HTMLElement) => void) | null = null;
let kept = { times: 0, at: 0 };
/**
 * Opens a fold the page closed over what is ringed (a run's finished part, folded as the next begins): asked whenever
 * the ringed thing has no box at all, apart from `keep`'s few scrolls, which a live page may already have spent
 * (BLD-05 step 1: the run page's growth used them, and the ring was lost to the fold for good). Returns whether it asked.
 */
let unfold: ((el: HTMLElement) => boolean) | null = null;
let unfolded = { times: 0, at: 0 };
/** How many times a squeezed ring has had its area scrolled, this spotlight. */
let squeezes = 0;
let lostSince = 0;
let number: number | null = null;
/** Still drawn: in the page, or in an Edge page's frame that is itself still in the page (a removed frame's nodes stay "connected" to its own document). */
function onPage(el: Element): boolean {
  if (!el.isConnected) return false;
  const win = el.ownerDocument.defaultView;
  if (!win) return false;
  return win === window || (win.frameElement !== null && onPage(win.frameElement));
}

/**
 * The mark as laid out: the ring, its number and what they were laid out for — what was named and
 * the part of the page it was seen in, as they stood then (`named`, `clip`; moved along with the mark
 * since). `moved` is when it was last carried by a move of what it marks (0: never); `inClip`,
 * whether the number was set inside the ring's own scroll area (else only on the screen less its bars):
 * carried, it is held to the same part of the screen.
 */
let placed: { key: string; at: number; moved: number; named: Box; clip: Box; ring: Box; marker: { left: number; top: number } | null; inClip: boolean; crossed: Box[]; around: Box } | null = null;
/** How long what is marked stays still after a move before the mark is laid out again where it came to rest. */
const SETTLE = 120;
/**
 * A ring is first drawn once what it marks has held still for `STEADY` ms (`steady`): laid out while a
 * page still scrolled or a thread still grew under it, it was drawn, carried off, hidden, drawn again
 * without its number and moved twice more before it settled — four places in 2.4 s (final review A9,
 * TALK-07 step 5 on a phone). Never held back longer than `STEADY_MOST` after the step rang it: a
 * thing that keeps moving (a live figure) is ringed as it is.
 */
const STEADY = 140;
/** How long a ring whose element the page is drawing anew stays where it was before it is hidden. */
const REDRAW_GRACE = 400;
const STEADY_MOST = 900;
let steady = { key: "", since: 0, from: 0, shown: false };
/** Whether the page under a bar's tab has been moved once already to give its number clear ground. */
let nudged = false;
/**
 * What the ring showed last, for the academy's checks (`endgameDemo.ring()`): its box, the part in
 * view, what it is cut to, what was named, the words its line runs through, and the number's place.
 */
interface Shown { shown: boolean; ring: Box | null; visible: Box | null; clip: Box | null; named: Box | null; crossed: Box[]; marker: Box | null; whole?: boolean }
const NOTHING: Shown = { shown: false, ring: null, visible: null, clip: null, named: null, crossed: [], marker: null };

const boxArea = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

/** A subject taller than the view it is seen in, or covering most of it (60 %): the whole screen, not a part of it. */
export function wholeView(subject: Box, clip: Box, view = window.innerHeight): boolean {
  // Judged against a real view (the window less its bars, a pane): a card that clips its own overflow is not one.
  if (clip.bottom - clip.top < 0.4 * view) return false;
  return fillsView(subject, clip);
}

/**
 * The first meaningful part of a subject too big to ring whole: going down from it toward what was
 * named (or, where it is the subject itself, its first part with words in it — a header row, the
 * first card), the first element that fits the view, at most 62 % of its height and 60 % of its area.
 */
function partOf(subject: HTMLElement, named: HTMLElement, clip: Box): HTMLElement | null {
  const fits = (b: Box) => b.bottom - b.top <= 0.62 * (clip.bottom - clip.top) && boxArea(b) <= 0.6 * boxArea(clip);
  const kidsOf = (el: Element): HTMLElement[] =>
    [...el.children].flatMap((k) => {
      if (!(k instanceof (k.ownerDocument.defaultView ?? window).HTMLElement) || k.closest("[data-demo-chrome]")) return [];
      if ((k.ownerDocument.defaultView ?? window).getComputedStyle(k).display === "contents") return kidsOf(k);
      const b = boxOf(k);
      // Something to see: a box of a size, with words or a control in it, and not a screen reader's alone.
      return b.right - b.left >= 40 && b.bottom - b.top >= 16 && seen(k) && (k.innerText ?? "").trim().length > 0 ? [k] : [];
    });
  let cur: HTMLElement = subject;
  for (let depth = 0; depth < 10; depth++) {
    const kids = kidsOf(cur);
    const next = cur !== named && cur.contains(named) ? kids.find((k) => k.contains(named)) ?? kids[0] : kids[0];
    if (!next) return null;
    if (fits(boxOf(next))) return next;
    cur = next;
  }
  return null;
}
let last: Shown = NOTHING;

/** What stands over a page as a whole: a dialog, a sheet, the device's own prompt. */
const MODAL = "[role=dialog], [role=alertdialog], dialog[open], [aria-modal=true], [data-demo-device]";

/**
 * Whether something modal now covers the control — a dialog opened over it after it was ringed. The
 * ring steps aside, so it never draws over the dialog's own words.
 */
function covered(el: HTMLElement): boolean {
  return coveringLayer(el) !== null;
}

/** The dialog, sheet or device prompt standing over an element, if one is. */
export function coveringLayer(el: HTMLElement): HTMLElement | null {
  const r = el.getBoundingClientRect();
  const doc = el.ownerDocument;
  const x = Math.min(Math.max(r.left + r.width / 2, 0), (doc.defaultView?.innerWidth ?? 1) - 1);
  const y = Math.min(Math.max(r.top + r.height / 2, 0), (doc.defaultView?.innerHeight ?? 1) - 1);
  const hit = doc.elementFromPoint(x, y);
  if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
    const over = hit.closest<HTMLElement>(MODAL);
    if (over && !over.contains(el)) return over;
  }
  // A sheet over only part of it (the More sheet risen over the foot of a card): where the two
  // meet, the sheet is what shows.
  for (const layer of doc.querySelectorAll<HTMLElement>(MODAL)) {
    if (layer.contains(el) || el.contains(layer) || layer.closest("[data-demo-chrome]")) continue;
    const l = layer.getBoundingClientRect();
    const meet = { left: Math.max(l.left, r.left), top: Math.max(l.top, r.top), right: Math.min(l.right, r.right), bottom: Math.min(l.bottom, r.bottom) };
    if (meet.right - meet.left < 2 || meet.bottom - meet.top < 2) continue;
    const at = doc.elementFromPoint((meet.left + meet.right) / 2, (meet.top + meet.bottom) / 2);
    if (at && layer.contains(at)) return layer;
  }
  return null;
}

/**
 * Shows or hides one of the marks. `hidden` alone is not enough: the number's own `flex` class
 * outranks the browser's `[hidden]` rule, so a hidden number stayed drawn with no ring round it
 * (visual review 5, frame #13: HOST-01's "1" on "Back to Endgame" once the waking page it rang had gone).
 */
function setShown(el: HTMLElement | null, on: boolean) {
  if (!el) return;
  el.hidden = !on;
  el.style.display = on ? "" : "none";
}

function hide() {
  setShown(ring, false);
  setShown(marker, false);
  last = { ...last, shown: false, visible: null, marker: null };
}

/** The element drawn at a point of the demo's page, looked for inside an Edge page's frame too. */
function hitAt(x: number, y: number): Element | null {
  let doc: Document = document;
  let px = x;
  let py = y;
  for (let i = 0; i < 3; i++) {
    const hit = doc.elementFromPoint(px, py);
    if (!(hit instanceof (doc.defaultView ?? window).HTMLIFrameElement)) return hit;
    const inner = (() => {
      try {
        return hit.contentDocument;
      } catch {
        return null;
      }
    })();
    if (!inner) return hit;
    const r = hit.getBoundingClientRect();
    px -= r.left + hit.clientLeft;
    py -= r.top + hit.clientTop;
    doc = inner;
  }
  return null;
}

/**
 * Whether a place for the step's number is the page's own clear ground: at its middle and its
 * corners there is nothing but the page (or the ringed thing's own card) — no row, tile, card or
 * control beside it, where a number reads as that thing's count badge.
 */
function clearGround(b: Box): boolean {
  const own = subjectEl && onPage(subjectEl) ? subjectEl : tracked;
  if (!own) return true;
  const points: [number, number][] = [[(b.left + b.right) / 2, (b.top + b.bottom) / 2], [b.left + 3, b.top + 3], [b.right - 3, b.top + 3], [b.left + 3, b.bottom - 3], [b.right - 3, b.bottom - 3]];
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false;
    const hit = hitAt(x, y);
    if (!hit || hit.closest("[data-demo-chrome]")) continue;
    for (let p: Element | null = hit; p && p !== p.ownerDocument.body && p !== p.ownerDocument.documentElement; p = p.parentElement) {
      // The page the ringed thing sits on (or its own card): ground.
      if (p.contains(own) || own.contains(p)) break;
      if (!(p instanceof (p.ownerDocument.defaultView ?? window).HTMLElement)) continue;
      if (p.matches(CONTROL) || isCard(p)) return false;
    }
  }
  return true;
}

/**
 * Held still while a picture is taken (the academy's print copies, `tools/capture-shots.ts`): the ring stays as it is
 * drawn and the page is never moved under it. Setting a screen aside for paper hides everything but what is pictured,
 * and laid out again on that screen the ring read the hidden header as gone, judged itself low and scrolled the page
 * 35 px between the crop's reading and its picture, cutting a line at the picture's top edge (SEC-03 step 5).
 */
let still = false;
export function holdStill(on: boolean) {
  still = on;
  if (!on && tracked && ring && !frame) frame = requestAnimationFrame(place);
}

function place() {
  frame = 0;
  if (!tracked || !ring) return;
  if (still) {
    frame = requestAnimationFrame(place);
    return;
  }
  if (!onPage(tracked)) {
    // The screen drew it again (a refresh, a retry): the ring follows the new one, and waits a while for it.
    const again = refind?.();
    if (again) {
      tracked.removeAttribute("data-demo-ringed");
      tracked = again;
      tracked.setAttribute("data-demo-ringed", "");
      subjectEl = subjectOf(again, asRegion);
      placed = null;
      // Found again after it was gone a while (a fold the page closed, opened for it): brought into view at once, as if just rung.
      if (lostSince) kept = { times: 0, at: 0 };
    } else {
      lostSince ||= performance.now();
      if (performance.now() - lostSince > 10_000) {
        clearSpotlight();
        return;
      }
      // Drawn anew by the page (a run's part folded and opened again redraws its rows): the ring stays where it was for
      // the moment that takes, rather than blink out (BLD-05 step 1 under load: gone for two samples of 100 ms).
      if (performance.now() - lostSince > REDRAW_GRACE) hide();
      frame = requestAnimationFrame(place);
      return;
    }
  }
  lostSince = 0;
  // A dialog opened over the control: the ring waits, hidden, until it closes.
  if (covered(tracked) || (subjectEl && subjectEl !== tracked && onPage(subjectEl) && covered(subjectEl))) {
    hide();
    frame = requestAnimationFrame(place);
    return;
  }
  // Folded away by the page since it was rung: the fold is asked to open, and the ring waits for it, hidden.
  if (unfold && tracked.getClientRects().length === 0 && unfolded.times < 6 && performance.now() - unfolded.at > 250 && unfold(tracked)) {
    unfolded = { times: unfolded.times + 1, at: performance.now() };
    // Opened, it may lie out of view (the page shrank round the fold): it is brought back as if just rung.
    kept = { times: 0, at: 0 };
    placed = null;
    if (unfolded.times > 1) hide();
    frame = requestAnimationFrame(place);
    return;
  }
  const named = boxOf(tracked);
  const clip = clipFor(tracked);
  const view = { width: window.innerWidth, height: window.innerHeight };
  if (!steady.shown) {
    const now0 = performance.now();
    const where = [named.left, named.top, named.right, named.bottom, clip.top, clip.bottom].map(Math.round).join(",");
    if (where !== steady.key) steady = { ...steady, key: where, since: now0 };
    if (now0 - steady.since < STEADY && now0 - steady.from < STEADY_MOST) {
      hide();
      frame = requestAnimationFrame(place);
      return;
    }
  }
  // What the ring goes round as well as what was named: a card that grows as its figure loads ("0.09
  // credits this month") is re-fitted the moment it does, never cut for seconds (visual review 7, frame #10).
  const around0 = subjectEl && subjectEl !== tracked && onPage(subjectEl) ? boxOf(subjectEl) : named;
  // The mark's sizes: what was named, what it sits in and where in it, and the window. Its place on the page is not in it.
  const key = [named.right - named.left, named.bottom - named.top, around0.right - around0.left, around0.bottom - around0.top, around0.left - named.left, around0.top - named.top, view.width, view.height].map(Math.round).join(",");
  const now = performance.now();
  // Moved, the same size (a scroll, a header tucking away): the ring and its number are carried by the
  // same amount in this frame, as one mark (`carriedBy`), and laid out again once it has come to rest.
  const by = placed && placed.key === key && now - scrolledAt < 150 ? carriedBy(placed.named, named) : null;
  const sameRound = (a: Box, b: Box) => [a.left - b.left, a.top - b.top, a.right - b.right, a.bottom - b.bottom].every((d) => Math.abs(d) < 0.5);
  const shifted = !!placed && (!sameRound(placed.named, named) || !sameRound(placed.clip, clip));
  if (placed && by && shifted) {
    placed = { ...placed, moved: now, named, clip, ring: moveBox(placed.ring, by), around: moveBox(placed.around, by), marker: placed.marker && { left: placed.marker.left + by.dx, top: placed.marker.top + by.dy }, crossed: placed.crossed.map((c) => moveBox(c, by)) };
  }
  const resting = !placed || now - placed.moved > SETTLE;
  // Laid out again when its size changes, once it has come to rest after a move, and every so often
  // while it stays (the page may still be filling in).
  if (!placed || placed.key !== key || (shifted && !by) || (resting && (placed.moved > placed.at || now - placed.at > 400))) {
    partShown = null;
    let shownEl = subjectEl && onPage(subjectEl) ? subjectEl : tracked;
    let subject = boxOf(shownEl);
    // The ring always holds every line of what was named: a subject that came out shorter than its
    // words (a row that collapsed, a line box under a taller label) is grown to them.
    if (!holds(subject, named)) subject = union(subject, named);
    // The whole screen is the subject (a region that fills the view): it is ringed by nothing — a ring
    // a few pixels inside the frame reads as a second bezel (visual review 6, frame #5).
    // Judged against the screen the learner sees (the window less the console's bars), never a card that clips its own overflow.
    const screenView = clipFor(document.body);
    if (asRegion && wholeView(subject, screenView)) {
      hide();
      placed = null;
      last = { ...NOTHING, whole: true, named, clip };
      frame = requestAnimationFrame(place);
      return;
    }
    // Taller than its view, or most of it: the ring goes round its first meaningful part — the part
    // that holds what was named, else its header row or first card — never cut by the view's edge
    // through its rows (frame #4).
    if (!asRegion && wholeView(subject, screenView)) {
      const part = partOf(shownEl, tracked, clip);
      if (part) {
        partShown = part;
        shownEl = part;
        subject = boxOf(part);
        if (!holds(subject, named) && holds(clip, named, 0) && named.bottom - named.top <= 0.62 * (clip.bottom - clip.top)) subject = union(subject, named);
      }
    }
    const inside = (b: Box) => b.left >= clip.left - 2 && b.right <= clip.right + 2 && b.top >= clip.top - 2 && b.bottom <= clip.bottom + 2;
    // A card its scroll area cuts (a long reply in a pane), when what was named in it shows whole: the
    // ring goes round what was named, whole, rather than round a card shown in part.
    if (!inside(subject) && subject.bottom - subject.top <= clip.bottom - clip.top && inside(named)) subject = named;
    // Inside a dialog or sheet standing over the page, only the dialog's own words are its neighbours:
    // the page behind its scrim is not seen, and taking it in rang the section behind the dialog
    // (visual review 6, frame #1: ID-08 step 2 rang "Your passkeys" around the device's prompt).
    const modal = shownEl.closest<HTMLElement>(MODAL) ?? tracked.closest<HTMLElement>(MODAL);
    const content = modal ? contentBoxes().filter((c) => !c.el || modal.contains(c.el) || !hidden(c)) : contentBoxes();
    // A bar standing over the page that what is ringed is not in (a form's sticky row of actions, resting right under an
    // error on a phone) is not the subject's neighbour: its words are never taken in, and the ring's line keeps off it. Taking
    // them in rang the error with "Research this idea" and drew the line across that bar (ORG-02 variation 2 step 1).
    const layers = new Map<Element, HTMLElement | null>();
    const barOf = (c: Content): HTMLElement | null => {
      if (!c.el) return null;
      if (!layers.has(c.el)) layers.set(c.el, stuckLayer(c.el));
      const layer = layers.get(c.el) ?? null;
      return layer && !layer.contains(shownEl) && !shownEl.contains(layer) && !layer.closest("[data-demo-chrome]") ? layer : null;
    };
    const pageContent = content.filter((c) => !barOf(c));
    const barsBeside = [...new Set(content.map(barOf).filter((l): l is HTMLElement => l !== null))].map(boxOf).filter((b) => b.bottom - b.top < view.height / 3);
    // A subject that is not drawn as a card (a row of the layout, wider than what is in it) is ringed
    // round what it shows — its words and controls — not round the empty width of its box.
    if (!asRegion && !isCard(shownEl)) {
      const ink = content.filter((c) => holds(subject, c, 1) && c.right - c.left > 1);
      // From what was named — unless it is bigger than the part ringed for it (a whole list, rung by its first row).
      const seed = holds(subject, named, 1) ? named : ink[0];
      if (ink.length && seed) subject = ink.reduce<Box>((a, c) => union(a, c), seed);
    }
    // Words standing so close that the ring's line would cross them (the label over a title, the hint
    // under it) are taken in, so a stacked header is ringed as one block.
    // A layer floating over the page (a dropdown) is its own block: the page's words behind it are not its neighbours.
    const floating = layerOf(shownEl);
    if (!asRegion && !floating) {
      // A control is ringed as itself: another control beside it (the next icon in a pane's header) is never
      // taken in with it — the ring's line passes between them (final review A3: TALK-23 step 1 rang two icons).
      // (A field keeps its own button with it: "Name" and its "Save the name" are one row, its hint under both.)
      const self = shownEl.matches(CONTROL) && !shownEl.matches("input, select, textarea") ? shownEl : null;
      const neighbours = self ? pageContent.filter((c) => { const other = c.el?.closest(CONTROL); return !other || other === self || self.contains(other); }) : pageContent;
      const grown = absorbNeighbours(subject, neighbours, view);
      if (inside(grown) || !inside(subject)) subject = grown;
    }
    let around = ringBox(subject, ringInsets(subject, content));
    // A dialog or sheet rung whole (the device's prompt over the page): the ring is drawn on its own
    // edge, never out over the dimmed page behind it, where its line ran across that page's words and
    // its number sat on them (visual review 7, frame #12: ID-08 step 2 on the phone).
    const panelBox = modal ? boxOf(modal) : null;
    const panel = !!panelBox && holds(panelBox, subject, 1) && holds(subject, panelBox, 1);
    if (panel) around = ringBox(subject, { top: 0, right: 0, bottom: 0, left: 0 }, 1);
    // Inside a card or a bar of its own (a hosted app's address strip, a tile), the ring stays inside
    // it: its room around the subject never runs over the card's edge into the next one.
    // A layer floating over the page holds its ring even when it is rung as a region (a dropdown, rung whole).
    const strip = !asRegion && !floating ? stripAround(shownEl) : null;
    const holder = floating ?? strip ?? (!asRegion ? cardAround(shownEl) : null);
    // A strip across the top of the view (God mode's band): ringed just inside itself, never over the bar under it.
    if (named.top <= clip.top + 1 && named.left <= clip.left + 1 && named.right >= clip.right - 1 && named.bottom - named.top < view.height / 3) {
      around = keepInside(around, named, 1);
    }
    const held = (ring: Box): Box => {
      if (!holder) return ring;
      const whole = boxOf(holder);
      // A panel anchored to the console's top bar (the bell's dropdown, tucked a few pixels under it) is
      // ringed from the bar's edge down: its ring never stands over the bar. One that opens over a lower
      // row of the header (the breadcrumb row under the bell, NOTE-02) stands over the header by design:
      // it is ringed whole, from its own top.
      const bar = clipFor(document.body).top;
      const tucked = whole.top < bar && bar - whole.top <= TUCKED;
      const h = floating && holder.ownerDocument === document && tucked ? { ...whole, top: bar } : whole;
      if (!holds(whole, subject, 1) || holds(h, ring, 0)) return ring;
      const kept = keepInside(ring, h, 1, subject, RING_MIN + RING_LINE);
      // A floating panel rung whole, or a control in a strip across the top, is ringed inside its holder's edge,
      // never over the bar beside it.
      if (floating || strip) return kept;
      // Only where the card leaves room for the line beside the subject: a subject that fills its card
      // on a side (a list row's words to its edge) keeps its ring outside it there, never through its words.
      const room = RING_LINE + 1;
      return {
        left: subject.left - h.left >= room ? kept.left : ring.left,
        top: subject.top - h.top >= room ? kept.top : ring.top,
        right: h.right - subject.right >= room ? kept.right : ring.right,
        bottom: h.bottom - subject.bottom >= room ? kept.bottom : ring.bottom,
      };
    };
    around = held(around);
    // Words the line would still run through that sit mostly inside it (a figure's note tucked under
    // it, a line set tight beside it) are taken in, so the line passes outside them.
    for (let pass = 0; pass < 3; pass++) {
      const ring0 = around;
      const cut = crossed(ring0, pageContent, clip).filter((c) => overlap(c, ring0) >= 0.5 * Math.max(1, (c.right - c.left) * (c.bottom - c.top)));
      if (!cut.length) break;
      subject = cut.reduce(union, subject);
      around = held(ringBox(subject, ringInsets(subject, content)));
    }
    around = keepOffBars(around, subject, barsBeside);
    // A subject that shows whole is ringed whole: where its room around would run past the edge of
    // its scroll area (a card the width of a phone, a pane's last row), the ring is drawn inside that
    // edge, clear of it where the subject leaves room. One cut by the edge is left cut, and so shown
    // for what it is.
    const whole = inside(subject);
    // A subject bigger than its scroll area (a whole app's page, a long list) is ringed where it shows.
    const bigger = subject.bottom - subject.top > clip.bottom - clip.top;
    const drawn = whole || bigger ? keepInside(bigger ? intersect(around, clip) : around, clip, EDGE_MIN, bigger ? undefined : subject) : keepInside(around, { left: 0, top: -Infinity, right: view.width, bottom: Infinity });
    // The number hangs outside the ring's corner, off the words around it (`markerAt`).
    const shown = intersect(drawn, clip);
    // Round a dialog rung whole, the page behind its scrim is still under any number hung outside it: its words are avoided too.
    const avoidAll: (Box & { el?: Element })[] = panel ? [...contentBoxes(), ...controlBoxes(null)] : [...content, ...controlBoxes(modal)];
    // A control is the ringed row's own (`mine`) only where it is the ringed element, holds it or is held by it: a neighbouring
    // row drawn as a button, taken in with what is rung, is never ground for the number (`markerAt`).
    const ringedEl: Element = tracked;
    const avoid = seenAvoid(avoidAll).map((a) => (a.el && !(a as { text?: boolean }).text ? { ...a, mine: a.el === ringedEl || a.el.contains(ringedEl) || ringedEl.contains(a.el) } : a));
    // It may hang outside a card that clips its own overflow (a disclosure, a tile): it is drawn over the page, so the
    // screen it is seen on (the window less the console's bars) is its bound, never the card's own edge, where a
    // ring that filled its card left the number nowhere but inside it (visual review 8, frame #2: CRED-01 step 4).
    const seenIn = bars(tracked);
    const markerView = { left: 0, top: seenIn.top, right: view.width, bottom: seenIn.bottom };
    // A tab of a bar (the phone's bottom bar): its number only ever hangs outside its ring (`markerAt`, `outsideOnly`).
    const barTab = !!tracked.closest(BAR_TABS);
    // A tab fills its bar's height; what it shows (its icon, its label, its count) is what the number keeps off.
    const tabInk = barTab ? content.filter((c) => c.el && tracked?.contains(c.el)).reduce<Box | null>((a, c) => (a ? union(a, c) : c), null) : null;
    const markerBox = number === null || shown.right - shown.left < 8 || shown.bottom - shown.top < 8 ? null : markerAt(shown, barTab ? { left: 0, top: clipFor(document.body).top, right: view.width, bottom: view.height } : holds(markerView, shown, 1) ? markerView : clip, avoid, MARKER, clearGround, tabInk ?? subject, barTab);
    // Round a bar's tab, with no clear ground above it as the page now rests (a row of controls set right over the bar),
    // the page under the bar is moved, once and by at most 80 px, to the nearest place that leaves the number clear ground
    // above the tab — rather than hang it inside the ring beside the tab's own count (final review A6).
    const markAt = (m: { left: number; top: number }): Box => ({ left: m.left, top: m.top, right: m.left + MARKER, bottom: m.top + MARKER });
    // Settled where it may not be: inside the ring, or on the page's words or controls (none clear outside it).
    const wrong = (m: { left: number; top: number }, boxes: Box[]) => overlap(markAt(m), shown) > MARKER * MARKER * 0.5 || boxes.some((a) => !holds(a, tabInk ?? shown, 1) && overlap(a, markAt(m)) > 0);
    if (barTab && markerBox && tabInk && !nudged && wrong(markerBox, avoid)) {
      nudged = true;
      const memo = new Map<Element, boolean>();
      const most = (document.scrollingElement?.scrollHeight ?? 0) - window.innerHeight;
      const bound = { left: 0, top: clipFor(document.body).top, right: view.width, bottom: view.height };
      for (const dy of Array.from({ length: 40 }, (_, i) => (i % 2 ? -1 : 1) * 4 * (Math.floor(i / 2) + 1))) {
        if (window.scrollY + dy < 0 || window.scrollY + dy > most) continue;
        // What the page shows once moved: its boxes moved with it (what was under the bar comes up over it), then cut to the screen.
        const moved = seenParts(avoidAll.map((a) => (a.el && standsOver(a.el, memo) ? a : moveBox(a, { dx: 0, dy: -dy }))), clipFor(document.body), (b) => !b.el || standsOver(b.el, memo));
        const at = markerAt(shown, bound, moved, MARKER, () => true, tabInk, true);
        if (at && !wrong(at, moved)) {
          window.scrollBy({ top: dy, behavior: "instant" });
          placed = null;
          hide();
          frame = requestAnimationFrame(place);
          return;
        }
      }
    }
    const inClip = !!markerBox && holds(clip, { left: markerBox.left, top: markerBox.top, right: markerBox.left + MARKER, bottom: markerBox.top + MARKER }, 0.5);
    placed = { key, at: now, moved: 0, named, clip, inClip, ring: drawn, marker: markerBox, around, crossed: crossed(drawn, content, clip)
      // A subject bigger than its view (a whole app's page) is ringed along the view's edges: words a
      // page sets against its own edge (a bottom bar's labels) are where that ring has to run.
      // Words under what was named itself (a line box a control is drawn over) are not seen where the ring runs.
      .filter((c) => overlap(c, named) <= 0)
      .filter((c) => !bigger || (c.top > clip.top + EDGE_ROOM + 4 && c.bottom < clip.bottom - EDGE_ROOM - 4 && c.left > clip.left + EDGE_ROOM + 4 && c.right < clip.right - EDGE_ROOM - 4))
      .map(({ left, top, right, bottom }) => ({ left, top, right, bottom })) };
    // A ring squeezed against the edge of its scroll area (a field scrolled flush under the top, its
    // label above it) would run through what it takes in: the area is scrolled to show it whole.
    // (Squeezed: the edge's least room, `EDGE_MIN`, would clamp the ring into what it takes in. A scroll
    // area cut short by the window's foot, as here, is scrolled up with the page; so the ring is judged
    // against the window's height, not the part of the area now in view.)
    const squeezed = whole && !bigger && (around.top < clip.top + EDGE_MIN || around.bottom > clip.bottom - EDGE_MIN) && around.bottom - around.top <= view.height * 0.8;
    // Its own few tries, apart from the tries that bring back a subject scrolled out of view.
    if (squeezed && keep && squeezes < 3) {
      squeezes += 1;
      keep(around, tracked ?? undefined);
      // Not drawn squeezed for a moment first: measured again once its area has moved, so the learner
      // (and the script check) never sees the ring run through what it takes in.
      placed = null;
      hide();
      frame = requestAnimationFrame(place);
      return;
    }
  }
  const box = placed.ring;
  // Brought back into view (below) only as laid out where the page rests, never while it is carried
  // through a move: judged on a mark laid out before a scroll, the tries were spent fighting the scroll.
  const settled = placed.moved <= placed.at;
  // Out of view (scrolled past, under a bar): no ring at all until what it marks is back.
  // Taller than its scroll area (a long list, a whole app's page), it is in view when it fills most of it.
  const filling = (Math.min(named.bottom, clip.bottom) - Math.max(named.top, clip.top)) / Math.max(1, clip.bottom - clip.top);
  const seen = Math.max(shownFraction(named, clip), named.bottom - named.top > clip.bottom - clip.top ? filling : 0);
  if (seen < (asRegion ? 0.25 : 0.9)) {
    // Scrolled away by the page itself after it was shown: brought back, a few times at most.
    if (settled && keep && kept.times < 3 && now - kept.at > 500) {
      kept = { times: kept.times + 1, at: now };
      keep(undefined, tracked ?? undefined);
    }
    hide();
    last = { ...NOTHING, ring: box, clip, named };
    frame = requestAnimationFrame(place);
    return;
  }
  const visible = intersect(box, clip);
  // A ring with nothing left to show (cut to a sliver, or no box at all) carries no number either: a number never floats alone.
  const degenerate = visible.right - visible.left < 8 || visible.bottom - visible.top < 8;
  if (degenerate) {
    hide();
    last = { ...NOTHING, ring: box, clip, named };
    frame = requestAnimationFrame(place);
    return;
  }
  // Shown, but cut by its scroll area's edge although it would fit (the page moved under it after
  // it was scrolled to: a list folding its older rows): brought whole into view again, a few times at most.
  const cut = (visible.bottom - visible.top) * (visible.right - visible.left) < 0.85 * (box.bottom - box.top) * (box.right - box.left);
  if (settled && cut && box.bottom - box.top <= clip.bottom - clip.top && keep && kept.times < 3 && now - kept.at > 500) {
    kept = { times: kept.times + 1, at: now };
    keep(undefined, tracked ?? undefined);
  }
  // Shown, but resting in the view's lower part with more of the page under it (the page grew under
  // it after it was scrolled to: a run's steps filling in): brought up again, so what it introduces
  // shows under it (frame #8). A few times at most. At the very end of its page too: the bridge makes room under the
  // page for it (`withRoom`), so the last row of a log that grew under it still comes up (F8: VERD-01 step 2, RUN-05).
  const upper = clip.top + 0.5 * (clip.bottom - clip.top);
  if (settled && !cut && box.top > upper && clip.bottom - clip.top >= 360 && keep && kept.times < 3 && now - kept.at > 500 && !/fixed|sticky/.test((tracked.ownerDocument.defaultView ?? window).getComputedStyle(tracked).position)) {
    kept = { times: kept.times + 1, at: now };
    // The part ringed for a subject too big to ring whole is what is brought up, not the whole subject again.
    keep(undefined, partShown ?? tracked ?? undefined);
  }
  setShown(ring, true);
  steady.shown = true;
  // Cut where its scroll area ends: never drawn over a sticky header, a bar, or the next pane. The
  // element is the part that shows (`ringElement`): the number is laid out on that part's corner.
  const drawnEl = ringElement(box, visible);
  const sq = (a: boolean, b: boolean) => (a || b ? "0px" : "");
  Object.assign(ring.style, {
    left: `${drawnEl.box.left}px`,
    top: `${drawnEl.box.top}px`,
    width: `${drawnEl.box.right - drawnEl.box.left}px`,
    height: `${drawnEl.box.bottom - drawnEl.box.top}px`,
    borderTopWidth: drawnEl.cut.top ? "0px" : "",
    borderRightWidth: drawnEl.cut.right ? "0px" : "",
    borderBottomWidth: drawnEl.cut.bottom ? "0px" : "",
    borderLeftWidth: drawnEl.cut.left ? "0px" : "",
    borderTopLeftRadius: sq(drawnEl.cut.top, drawnEl.cut.left),
    borderTopRightRadius: sq(drawnEl.cut.top, drawnEl.cut.right),
    borderBottomRightRadius: sq(drawnEl.cut.bottom, drawnEl.cut.right),
    borderBottomLeftRadius: sq(drawnEl.cut.bottom, drawnEl.cut.left),
    // The light outline outside the line shows on no side, as before: the box is its own clip.
    clipPath: "inset(0px)",
  });
  // Carried since it was laid out, the number shows only while all of it is still where it was set (`carriedMarkerShows`).
  const carried = placed.moved > placed.at;
  const screen = carried && !placed.inClip ? bars(tracked) : null;
  const bound = !carried ? null : screen ? { left: 0, top: screen.top, right: view.width, bottom: screen.bottom } : clip;
  const at = placed.marker && (!bound || carriedMarkerShows({ left: placed.marker.left, top: placed.marker.top, right: placed.marker.left + MARKER, bottom: placed.marker.top + MARKER }, bound)) ? placed.marker : null;
  if (marker) {
    setShown(marker, !!at);
    if (at) Object.assign(marker.style, { left: `${at.left}px`, top: `${at.top}px` });
  }
  last = { shown: true, ring: box, visible, clip, named, crossed: placed.crossed, marker: at ? { left: at.left, top: at.top, right: at.left + MARKER, bottom: at.top + MARKER } : null };
  frame = requestAnimationFrame(place);
}

/**
 * Ring an element: `marker` is the step's number, drawn on the ring's corner (the academy's caption
 * under its frame starts with the same number); `region` rings a region as it is, where a step
 * shows a state rather than a control. `again` finds the element anew when the screen replaces it.
 */
export function showSpotlight(el: HTMLElement, options: { marker?: number | null; region?: boolean; keep?: (want?: Box, current?: HTMLElement) => void; unfold?: (el: HTMLElement) => boolean } = {}, again?: () => HTMLElement | null) {
  clearSpotlight();
  tracked = el;
  asRegion = !!options.region;
  number = options.marker ?? null;
  el.setAttribute("data-demo-ringed", "");
  refind = again ?? null;
  keep = options.keep ?? null;
  kept = { times: 0, at: performance.now() };
  unfold = options.unfold ?? null;
  unfolded = { times: 0, at: 0 };
  squeezes = 0;
  steady = { key: "", since: 0, from: performance.now(), shown: false };
  nudged = false;
  subjectEl = subjectOf(el, asRegion);
  rung = [...rung.filter((r) => r.subject.isConnected), { subject: subjectEl, named: el }];
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  // A faint wash of the accent inside the line: a ring never reads as one of the console's own selected options, which are the same blue edge on white (frame #33).
  // No transition on its place: the ring and its number move as one, in the same frame, as the page
  // scrolls under them. An eased ring trailed its number by up to 260 px through a smooth scroll and
  // was left on empty space (visual review 8, frame #3).
  ring = layer("pointer-events-none fixed z-50 rounded-md border-2 border-primary bg-primary/5 outline outline-1 outline-surface");
  ring.setAttribute("data-demo-spotlight", "");
  setShown(ring, false);
  if (number !== null) {
    marker = layer("pointer-events-none fixed z-50 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-ink shadow-raised outline outline-2 outline-surface");
    marker.setAttribute("data-demo-marker", "");
    marker.textContent = String(number);
    setShown(marker, false);
  }
  place();
}

export function clearSpotlight() {
  still = false;
  document.removeEventListener("scroll", onScroll, { capture: true });
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  tracked?.removeAttribute("data-demo-ringed");
  ring?.remove();
  marker?.remove();
  ring = null;
  marker = null;
  tracked = null;
  subjectEl = null;
  refind = null;
  keep = null;
  unfold = null;
  lostSince = 0;
  placed = null;
  number = null;
  last = NOTHING;
}

/** A new screen or a new lesson: what the step before rang no longer matters. */
export function forgetSteps() {
  rung = [];
}

/**
 * The bars a drawn ring's line stands over: a fixed or sticky layer (the console's header, a phone's
 * bottom bar, a pane's sticky head) found under the line that does not hold what is ringed. The ring
 * is cut to the area its subject is seen in, so this is always empty unless that cut is wrong.
 */
function barsUnder(): string[] {
  const v = last.visible;
  if (!last.shown || !v || !tracked) return [];
  const el = tracked;
  const doc = document;
  const points: [number, number][] = [];
  const midX = (v.left + v.right) / 2;
  const midY = (v.top + v.bottom) / 2;
  // In the middle of the ring's accent line (2 px in from its outer edge), not on its light outline.
  if (last.ring && v.top <= last.ring.top + 1) points.push([midX, v.top + 2], [v.left + 12, v.top + 2], [v.right - 12, v.top + 2]);
  if (last.ring && v.bottom >= last.ring.bottom - 1) points.push([midX, v.bottom - 2], [v.left + 12, v.bottom - 2], [v.right - 12, v.bottom - 2]);
  if (last.ring && v.left <= last.ring.left + 1) points.push([v.left + 2, midY]);
  if (last.ring && v.right >= last.ring.right - 1) points.push([v.right - 2, midY]);
  const found = new Set<string>();
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
    const hit = doc.elementFromPoint(x, y);
    if (!hit || hit.ownerDocument !== doc || hit.closest("[data-demo-chrome]")) continue;
    for (let p: Element | null = hit; p && p !== doc.body; p = p.parentElement) {
      if (p.contains(el) || el.contains(p)) break;
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") {
        const r = p.getBoundingClientRect();
        // A bar: a strip across the view at its top or its foot, not a pane beside the page.
        if (r.height < window.innerHeight / 3) found.add(`${p.tagName.toLowerCase()}${p.getAttribute("data-bottom-nav") !== null ? "[data-bottom-nav]" : ""} at ${Math.round(r.top)}–${Math.round(r.bottom)}`);
        break;
      }
    }
  }
  return [...found];
}

/** Whether a mark is drawn for the eye now: in the page, not hidden, and with a size. */
function drawnNow(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false;
  const s = getComputedStyle(el);
  if (s.display === "none" || s.visibility === "hidden" || el.hidden) return false;
  const r = el.getBoundingClientRect();
  return r.width > 4 && r.height > 4;
}

/**
 * How far the view the ringed thing scrolls in could still scroll down: its nearest scroll area,
 * else the page (0 in a layer stuck to the window, which the page's scroll does not move). Where it
 * could, the ring is owed a place in the view's upper part, with what follows it showing under it.
 */
function moreBelow(el: Element): number {
  // A bar fixed to the window (the phone's bottom bar, rung whole) has nothing below it to bring up.
  if (/fixed|sticky/.test((el.ownerDocument.defaultView ?? window).getComputedStyle(el).position)) return 0;
  for (let box = el.parentElement; box && box !== el.ownerDocument.body && box !== el.ownerDocument.documentElement; box = box.parentElement) {
    const st = (box.ownerDocument.defaultView ?? window).getComputedStyle(box);
    if (/(auto|scroll)/.test(st.overflowY) && box.scrollHeight > box.clientHeight + 2) return Math.max(0, box.scrollHeight - box.clientHeight - box.scrollTop);
    if (st.position === "fixed" || st.position === "sticky") return 0;
  }
  const page = el.ownerDocument.scrollingElement;
  const win = el.ownerDocument.defaultView;
  return page && win ? Math.max(0, page.scrollHeight - win.innerHeight - page.scrollTop) : 0;
}

/** What the ring shows now, in the demo's page coordinates: for the academy's checks of every step. */
export function ringState() {
  return {
    ...last,
    number,
    region: asRegion,
    tracking: tracked !== null,
    under: barsUnder(),
    // What is actually drawn, read from the page rather than from what was meant: a number never shows without its ring.
    drawn: { ring: drawnNow(ring), marker: drawnNow(marker) },
    more: tracked ? moreBelow(tracked) : 0,
  };
}

/** A small pointer, its tip on the point it names: an arrow outlined in white so it reads on any ground. */
const POINTER = '<svg viewBox="0 0 16 20" width="16" height="20" aria-hidden="true"><path d="M1.5 1.5v15l4-3.6 2.6 5.6 2.6-1.2-2.6-5.5h5.4z" fill="currentColor" stroke="white" stroke-width="1.5" stroke-linejoin="round"/></svg>';

/** The learner moved on: the pointer of the step before is not left over the next one. */
export function hideCursor() {
  window.clearTimeout(cursorFade);
  cursor?.classList.add("opacity-0");
}

/**
 * Glide the soft cursor to a point; resolves when it has arrived and pressed. It fades once the
 * press is done, so it never stays behind over what the press opened.
 */
export function moveCursor(x: number, y: number): Promise<void> {
  if (!cursor) {
    cursor = layer("pointer-events-none fixed z-50 text-ink opacity-0 drop-shadow transition-all duration-200 ease-out motion-reduce:transition-none");
    cursor.innerHTML = POINTER;
    cursor.setAttribute("data-demo-cursor", "");
    Object.assign(cursor.style, { left: `${window.innerWidth / 2}px`, top: `${window.innerHeight / 2}px` });
  }
  const c = cursor;
  window.clearTimeout(cursorFade);
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      c.classList.remove("opacity-0");
      Object.assign(c.style, { left: `${x}px`, top: `${y}px` });
      setTimeout(() => {
        c.classList.add("scale-90");
        setTimeout(() => {
          c.classList.remove("scale-90");
          cursorFade = window.setTimeout(() => c.classList.add("opacity-0"), 450);
          resolve();
        }, 80);
      }, 240);
    });
  });
}
