/**
 * Where the academy's marks go (overlay.ts), as plain geometry so it can be tested: what the ring
 * surrounds (the whole card a step's words sit in, not one line of them), how far it stands off
 * it, how a page is scrolled to show it, and where the step's number sits on it. There is no note
 * in the console: the academy sets a step's words in a strip under its frame, and the number on the
 * ring is the same number that strip starts with.
 */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** The ring's line, in pixels: two of the accent and one light one outside it, so it shows on any ground (a blue band too). */
export const RING_LINE = 3;
/** How far the ring stands off what it surrounds when nothing is close by: room to breathe, never hugging the words. */
export const RING_PAD = 10;
/** The least it stands off, even between two cards close together. */
export const RING_MIN = 4;
/** The room kept between what a step shows and the edge of the view it is scrolled into. */
export const SNAP_MARGIN = 20;
/** The step's number on the ring: a small round badge on its top-left corner. */
export const MARKER = 24;

const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
const height = (b: Box) => b.bottom - b.top;
const width = (b: Box) => b.right - b.left;

export function overlap(a: Box, b: Box): number {
  return area(intersect(a, b));
}

export function intersect(a: Box, b: Box): Box {
  return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
}

/** How much of a box shows inside a view: 1 when all of it, 0 when none. */
export function shownFraction(box: Box, view: Box): number {
  const whole = area(box);
  return whole > 0 ? area(intersect(box, view)) / whole : 0;
}

/**
 * How far the ring stands off each side: `RING_PAD` when there is room, and where a neighbour's
 * words come closer, the ring's line is set in the middle of the gap so it never paints over them —
 * but never closer than `RING_MIN`, which keeps a line of breathing room around what is ringed.
 */
export function ringInsets(target: Box, content: Box[], pad = RING_PAD, line = RING_LINE): Insets {
  const fit = (gap: number) => Math.max(Math.min(RING_MIN, pad), Math.min(pad, Math.floor((gap - line) / 2)));
  let top = Infinity;
  let bottom = Infinity;
  let left = Infinity;
  let right = Infinity;
  const reach = pad + line;
  for (const c of content) {
    if (overlap(c, target) > 0) continue;
    const acrossX = c.right > target.left - reach && c.left < target.right + reach;
    const acrossY = c.bottom > target.top - reach && c.top < target.bottom + reach;
    if (acrossX && c.bottom <= target.top) top = Math.min(top, target.top - c.bottom);
    if (acrossX && c.top >= target.bottom) bottom = Math.min(bottom, c.top - target.bottom);
    if (acrossY && c.right <= target.left) left = Math.min(left, target.left - c.right);
    if (acrossY && c.left >= target.right) right = Math.min(right, c.left - target.right);
  }
  return { top: fit(top), right: fit(right), bottom: fit(bottom), left: fit(left) };
}

/** The ring's outer box: what it surrounds, its insets and the line. Not clipped: `clip` decides what of it shows. */
export function ringBox(target: Box, insets: Insets, line = RING_LINE): Box {
  return {
    left: target.left - insets.left - line,
    top: target.top - insets.top - line,
    right: target.right + insets.right + line,
    bottom: target.bottom + insets.bottom + line,
  };
}

/** The room a ring keeps from the edge of its view (the frame's edge, a pane's), where its subject leaves room for it. */
export const EDGE_ROOM = 8;

/**
 * A ring that would stand off a subject touching the view's edge is drawn inside the edge instead,
 * whole: `EDGE_ROOM` inside it where the subject leaves that much room, else just clear of the
 * subject, and never closer to the edge than `line`.
 */
export function keepInside(ring: Box, view: Box, line = 1, subject?: Box, room = EDGE_ROOM): Box {
  const lo = (edge: number, side: number | undefined) => (side === undefined ? edge + line : Math.max(edge + line, Math.min(edge + room, side - RING_LINE - 1)));
  const hi = (edge: number, side: number | undefined) => (side === undefined ? edge - line : Math.min(edge - line, Math.max(edge - room, side + RING_LINE + 1)));
  return {
    left: Math.max(ring.left, lo(view.left, subject?.left)),
    top: Math.max(ring.top, lo(view.top, subject?.top)),
    right: Math.min(ring.right, hi(view.right, subject?.right)),
    bottom: Math.min(ring.bottom, hi(view.bottom, subject?.bottom)),
  };
}

/** The smallest box holding both. */
export function union(a: Box, b: Box): Box {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

/** Whether `outer` holds `inner`, give or take a pixel or two (borders, rounding). */
export function holds(outer: Box, inner: Box, slack = 2): boolean {
  return outer.left <= inner.left + slack && outer.top <= inner.top + slack && outer.right >= inner.right - slack && outer.bottom >= inner.bottom - slack;
}

/** The least clear space a ring needs between what it surrounds and a neighbour's words: its breathing room both sides of its line. */
export const RING_CLEAR = 2 * RING_MIN + RING_LINE;

/**
 * What the ring surrounds, grown to take in words standing so close to it that the ring's line
 * would run through them — the label above a title, the hint under it, the avatar beside a name
 * — so a stacked header is ringed as the one block it reads as. It grows a little at most
 * (`grow` pixels each way), so a dense list is never swallowed row by row.
 */
export function absorbNeighbours(subject: Box, content: Box[], view: Size, grow = 64, clear = RING_CLEAR): Box {
  let out = subject;
  for (let pass = 0; pass < 3; pass++) {
    let next = out;
    for (const c of content) {
      // Its own words, or what it sits in: nothing to take in.
      if (holds(out, c, 0) || holds(c, out, 0)) continue;
      // Words drawn partly over it (a label set tight above a field): the ring would cross them.
      if (overlap(c, out) > 0) {
        next = union(next, c);
        continue;
      }
      const acrossX = c.right > out.left && c.left < out.right;
      const acrossY = c.bottom > out.top && c.top < out.bottom;
      const near = (acrossX && ((c.bottom <= out.top && out.top - c.bottom < clear) || (c.top >= out.bottom && c.top - out.bottom < clear)))
        || (acrossY && ((c.right <= out.left && out.left - c.right < clear) || (c.left >= out.right && c.left - out.right < clear)));
      if (near) next = union(next, c);
    }
    if (next === out) break;
    const within = height(next) <= height(subject) + grow && width(next) <= width(subject) + grow && height(next) <= view.height * 0.62 && width(next) <= view.width;
    if (!within) break;
    out = next;
  }
  return out;
}

/** One element on the way up from what a step names: its box, and whether it is drawn as a card (a border, a shadow, a ground of its own, or a list item). */
export interface Rung {
  box: Box;
  card: boolean;
}

/**
 * What the ring surrounds. A step's words name a heading, a label or a figure; what it teaches is
 * the tile or card they sit in, so the ring goes round the nearest card above them — while that
 * card stays a part of the view (at most `share` of its height), never the page or a whole column. With no such card, what was named, and a speck (a 6 px dot) grows to the
 * first thing around it big enough to see.
 */
/** How many times the area of what was named its card may be: a tile round a figure, a row round a name — not the panel it sits in. */
export const CARD_MOST = 16;
/** What a short word is measured as, so a card round one ("Live", "12") is not thought too big for it. */
const SMALLEST_SUBJECT = 160 * 24;

export function chooseSubject(named: Box, chain: Rung[], view: Size, share = 0.62, most = CARD_MOST): Box {
  // A card may span the width (a phone's cards do); it may not take most of the height. It must
  // hold what was named (a row drawn as `display: contents`, or one that collapses, holds nothing),
  // and stay near its size: a panel fifty times the size of one figure in it is not its card.
  const fits = (b: Box) => height(b) <= view.height * share && width(b) <= view.width + 1;
  const near = (b: Box) => area(b) <= most * Math.max(area(named), SMALLEST_SUBJECT);
  const usable = chain.filter((r) => width(r.box) > 0 && height(r.box) > 0 && holds(r.box, named));
  for (const rung of usable) {
    if (!fits(rung.box) || !near(rung.box)) break;
    if (rung.card) return rung.box;
  }
  if (width(named) >= 24 && height(named) >= 16) return named;
  for (const rung of usable) {
    if (!fits(rung.box)) break;
    if (width(rung.box) >= 24 && height(rung.box) >= 16) return rung.box;
  }
  return named;
}

/**
 * How far to scroll a view so a subject shows whole: not at all when it already does, with the
 * margin; else its top is set a margin under the view's top, so a card is read from its beginning
 * and nothing above it is sliced; and a subject taller than the view is set so that what was named
 * inside it is in view too.
 */
export function snapScroll(subject: Box, named: Box, view: Box, margin = SNAP_MARGIN): number {
  const roomy = { left: view.left, right: view.right, top: view.top + margin, bottom: view.bottom - margin };
  if (subject.top >= roomy.top && subject.bottom <= roomy.bottom) return 0;
  const by = subject.top - roomy.top;
  if (height(subject) <= height(roomy)) return by;
  // Taller than the view: its top, unless what was named would then be below the fold.
  return named.bottom - by > roomy.bottom ? named.top - roomy.top : by;
}

/**
 * The step's number, hung outside the ring's top-left corner — or, where that would leave the view
 * or sit on words (`avoid`: the words and controls on the page), outside another corner or edge —
 * so it never covers the first letter of what the ring surrounds. Where every place is taken it
 * goes where it covers least.
 */
export function markerAt(ring: Box, view: Box, avoid: Box[] = [], size = MARKER): { left: number; top: number } {
  const hang = size - 8;
  const candidates = [
    { left: ring.left - hang, top: ring.top - hang },
    { left: ring.right - 8, top: ring.top - hang },
    { left: ring.left + 6, top: ring.top - size - 2 },
    { left: ring.left - size - 2, top: ring.top + 6 },
    { left: ring.left - hang, top: ring.bottom - 8 },
    { left: ring.right - 8, top: ring.bottom - 8 },
    { left: ring.right + 2, top: ring.top + 6 },
  ];
  const inView = (c: { left: number; top: number }) => c.left >= view.left + 2 && c.top >= view.top + 2 && c.left + size <= view.right - 2 && c.top + size <= view.bottom - 2;
  const covers = (c: { left: number; top: number }) => avoid.reduce((sum, b) => sum + overlap(b, { left: c.left, top: c.top, right: c.left + size, bottom: c.top + size }), 0);
  let best: { left: number; top: number } | null = null;
  let least = Infinity;
  for (const c of candidates) {
    if (!inView(c)) continue;
    const cost = covers(c);
    if (cost === 0) return c;
    if (cost < least) {
      least = cost;
      best = c;
    }
  }
  if (best) return best;
  // No corner fits in the view (a ring as large as it): on the corner, inside the view.
  return {
    left: Math.min(Math.max(ring.left - size / 2, view.left + 2), view.right - size - 2),
    top: Math.min(Math.max(ring.top - size / 2, view.top + 2), view.bottom - size - 2),
  };
}
