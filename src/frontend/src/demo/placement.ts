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
 * `RING_MIN` of breathing room where the gap allows it, and closer to what is ringed where it does
 * not: a ring may hug its subject, it may never strike through a neighbour's words.
 */
export function ringInsets(target: Box, content: Box[], pad = RING_PAD, line = RING_LINE): Insets {
  // In the middle of the gap, up to `pad`; at least `RING_MIN` where the gap allows it — and where a
  // neighbour's words stand closer still, nearer the subject rather than across those words.
  const fit = (gap: number) => {
    const middle = Math.floor((gap - line) / 2);
    return middle >= RING_MIN ? Math.min(pad, middle) : Math.max(0, Math.min(Math.min(RING_MIN, pad), middle));
  };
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
 * The least it keeps, even round a subject that touches the edge (a header across the top, a hosted app's address bar):
 * never drawn on the frame's own edge, nor hugging it — 4 px, and then 6, read as the ring sitting on the frame (frame
 * F12 asks 8–12). Not more: a subject that touches the edge is still held by its ring, give or take this much, and a
 * deeper inset cuts into it.
 */
export const EDGE_MIN = 8;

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

/**
 * A ring kept off the bars that stand over the page beside its subject (a form's sticky row of actions resting right
 * under it): a side that would run onto a bar above or below the subject is drawn on the bar's edge instead, never
 * nearer than the subject's own edge. A bar the ring does not reach, or one beside the subject rather than above or
 * below it, leaves the ring as it is.
 */
export function keepOffBars(ring: Box, subject: Box, bars: Box[]): Box {
  return bars.reduce<Box>((out, b) => {
    if (b.right <= out.left || b.left >= out.right) return out;
    if (b.top >= subject.bottom - 1 && out.bottom > b.top) return { ...out, bottom: Math.max(subject.bottom, b.top) };
    if (b.bottom <= subject.top + 1 && out.top < b.bottom) return { ...out, top: Math.min(subject.top, b.bottom) };
    return out;
  }, ring);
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
 * would run through them — the label above a title, the hint under it, the avatar beside a name,
 * every line of a title or a paragraph that wraps — so a stacked header is ringed as the one block
 * it reads as. It takes a block whole or not at all: where the whole block is more than a little
 * bigger (`grow` pixels each way, or most of the view), the subject is ringed alone and its line set
 * in the gaps around it (`ringInsets`), never across the middle of a paragraph. So a dense list is
 * never swallowed row by row, and a two-line title is never cut after its first line.
 */
export function absorbNeighbours(subject: Box, content: Box[], view: Size, grow = 160, clear = RING_CLEAR): Box {
  let out = subject;
  for (let pass = 0; pass < 12; pass++) {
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
    if (next === out) return out;
    const within = height(next) <= height(subject) + grow && width(next) <= width(subject) + grow && height(next) <= view.height * 0.62 && width(next) <= view.width;
    // Part of a block is worse than none of it: the ring would stop on its next line. Words touching it
    // (the rest of a line it ends, a label set flush above it) are still taken, however far they run
    // within the view, so its line can pass.
    if (!within) return clear > 2 ? absorbNeighbours(subject, content, view, Infinity, 2) : subject;
    out = next;
  }
  return subject;
}

/**
 * The words and controls the ring's line runs through: a box the ring overlaps that neither sits
 * wholly inside its line nor wholly holds the ring (a picture or a chart it is drawn over). A ring
 * that cuts a line of words reads as a strike-through; the academy's script check fails on any.
 */
export function crossings(ring: Box, content: Box[], view: Box, line = RING_LINE): Box[] {
  // A side cut by the edge of the view is not drawn: nothing crosses it.
  const inner = {
    left: ring.left < view.left ? -Infinity : ring.left + line,
    top: ring.top < view.top ? -Infinity : ring.top + line,
    right: ring.right > view.right ? Infinity : ring.right - line,
    bottom: ring.bottom > view.bottom ? Infinity : ring.bottom - line,
  };
  return content.filter((c) => {
    if (shownFraction(c, view) < 0.5 || overlap(c, ring) <= 0) return false;
    // A line the view's own edge already cuts (a word running off a phone's width, a line half under the fold) is cut by that edge, not by the ring.
    if (c.left < view.left - 1 || c.right > view.right + 1 || c.top < view.top - 1 || c.bottom > view.bottom + 1) return false;
    if (holds(inner, c, 1) || holds(c, ring, 1)) return false;
    // Touching by a pixel (a rounding, a descender) is not crossing.
    const o = intersect(c, ring);
    return width(o) > 2 && height(o) > 2;
  });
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
 * Where, down the view, a subject that fits may rest without being moved: in its upper part, so
 * what it introduces (the versions under a "History" heading, a card's buttons) shows under it.
 */
export const REST_ABOVE = 0.4;
/** The room left above a subject scrolled up into view, for the heading it belongs to. */
export const CONTEXT = 72;

/**
 * How far to scroll a view so a subject is shown with what it introduces: not at all when it
 * already shows whole in the view's upper part (`REST_ABOVE`), with the margin; otherwise its top is
 * set a margin under the view's top — a subject is never parked at the foot of the view with what
 * follows it hidden below (visual review 5, frame #8: 48 of 168 phone steps, CHG-04's "History" with
 * no versions). A subject taller than the view is set so that what was named inside it is in view.
 * The page clamps the scroll where it has nothing more below: a subject at the end of a page may
 * then rest lower, with nothing under it to show.
 */
export function snapScroll(subject: Box, named: Box, view: Box, margin = SNAP_MARGIN, rest = REST_ABOVE): number {
  const roomy = { left: view.left, right: view.right, top: view.top + margin, bottom: view.bottom - margin };
  const by = subject.top - roomy.top;
  if (height(subject) <= height(roomy)) {
    const upper = view.top + rest * (view.bottom - view.top);
    if (subject.top >= roomy.top && subject.bottom <= roomy.bottom && subject.top <= upper) return 0;
    // Its top a little under the view's top: room for the heading it belongs to above it (a ring
    // takes in words set tight over its subject), and what it introduces still in view below.
    const context = Math.max(0, Math.min(CONTEXT, 0.15 * height(roomy), height(roomy) - height(subject)));
    return by - context;
  }
  // Taller than the view: its top, unless what was named would then be below the fold.
  return named.bottom - by > roomy.bottom ? named.top - roomy.top : by;
}

/**
 * The step's number, hung outside the ring's top-left corner — or, where that would leave the view
 * or sit on anything (`avoid`: the words and controls on the page, with a little room round them;
 * `free`: the page's own test that the place is clear ground, not a neighbouring row or tile) —
 * outside another corner, or anywhere along the ring's edges, touching it. A number never sits on
 * words, a control or another card, where it reads as part of them (visual review 5, frame #12: a
 * count badge on "Operator access", over an "Open" button, on "Remove"): where no clear place
 * touches the ring outside, it is set inside the ring (below), so every ring carries its number.
 */
export function markerAt(ring: Box, view: Box, avoid: Box[] = [], size = MARKER, free: (at: Box) => boolean = () => true, subject?: Box, outsideOnly = false): { left: number; top: number } | null {
  // Round a tab of a bar (the phone's Alerts, its credits), the number hangs only outside the ring, wholly: inside it, or
  // on its corner, it sat beside the tab's own count and read as one — "1" by the bell's "7" (final review A6, F2).
  const gap0 = MARKER_GAP;
  const all = markerPlaces(ring, size);
  // Off the tab itself: over the ring's own room above it at most (the tab's icon and label stay clear), never on what it rings.
  const own = subject ?? ring;
  const candidates = outsideOnly ? all.filter((c) => !overlapsBox(c, own, size)) : all;
  const boxAt = (c: { left: number; top: number }): Box => ({ left: c.left, top: c.top, right: c.left + size, bottom: c.top + size });
  const inView = (c: { left: number; top: number }, edge: number) => c.left >= view.left + edge && c.top >= view.top + edge && c.left + size <= view.right - edge && c.top + size <= view.bottom - edge;
  const clear = (c: { left: number; top: number }, room: number) => {
    const b = boxAt(c);
    const around = { left: b.left - room, top: b.top - room, right: b.right + room, bottom: b.bottom + room };
    return avoid.every((a) => overlap(a, around) === 0);
  };
  // The rule, in order: the first place in the fixed order that is clear ground with `MARKER_CLEAR`
  // round it (off words, controls and the frame's edge); then the same order with a hair's room; then
  // the place in view it covers least — never inside the ring, never wandering along its edge.
  for (const c of candidates) if (inView(c, MARKER_CLEAR) && clear(c, MARKER_CLEAR) && free(boxAt(c))) return c;
  for (const c of candidates) if (inView(c, 2) && clear(c, 1) && free(boxAt(c))) return c;
  if (outsideOnly) {
    // The tab it rings is not a neighbour: the number may stand on the tab's bare top, off what it shows.
    const others = avoid.filter((a) => !(holds(a, own, 1) && overlap(a, ring) > 0));
    const clearOf = (c: { left: number; top: number }) => {
      const b = boxAt(c);
      return others.every((a) => overlap(a, { left: b.left - 1, top: b.top - 1, right: b.right + 1, bottom: b.bottom + 1 }) === 0);
    };
    // Off a bar, over the page: a card's bare ground is ground here (the page scrolls under the bar); words and controls are not.
    for (const c of candidates) if (inView(c, 2) && clearOf(c)) return c;
    // Where the page comes close above the bar (a card's foot a few pixels over it), the number comes down onto the ring's own
    // room above the tab, at its top-left corner and then its top-right, until it is clear — never onto the tab.
    // At the corner, then a few pixels in from it, so a neighbouring tab's box (the bar's full height) is not touched.
    for (const left of [ring.left, ring.right - size, ring.left + MARKER_GAP + 2, ring.right - size - MARKER_GAP - 2]) {
      for (let top = ring.top - size - gap0; top <= own.top - size; top += 2) {
        const c = { left, top };
        if (inView(c, 2) && clearOf(c) && !overlapsBox(c, own, size)) return c;
      }
    }
  }
  // A ring with no clear ground at any corner outside it (a card the width of a phone, rows set tight
  // round it): its own corner, inside the line, where that is empty ground — never on its words, nor on
  // a neighbour's link, where 90 phone steps put it once it could not go inside (visual review 8, frame #2).
  const corners = innerCorners(ring, size, subject);
  // Inside, what the ring itself holds whole (the row it rings, drawn as one button) is its own ground: only words and small controls count.
  // Its own: across the ring's middle, at least half the ring, and not marked as another row's (`mine: false`, from the page).
  // A row drawn as a button above the one rung, taken in with it (a check's group over its result line), crosses the middle
  // too, but is a neighbour: the number on it sat on that row's button (BLD-08 step 3) — the half, and the ringed element
  // itself, are the gate's own measure of what the ring goes round.
  const mid = { x: (ring.left + ring.right) / 2, y: (ring.top + ring.bottom) / 2 };
  const ringArea = Math.max(1, (ring.right - ring.left) * (ring.bottom - ring.top));
  const ownGround = (a: Box & { mine?: boolean }) => a.mine !== false && a.left <= mid.x && a.right >= mid.x && a.top <= mid.y && a.bottom >= mid.y && (a.right - a.left) * (a.bottom - a.top) >= 0.5 * ringArea;
  const small = avoid.filter((a) => (a as { text?: boolean }).text === true || !ownGround(a));
  // Words keep a hair's room round the number; a neighbouring control only has to be off it — in a list of rows set edge to
  // edge (a phone's pages for a level), the row above ends on the very pixel the ringed row starts.
  const clearIn = (c: { left: number; top: number }) => {
    const b = boxAt(c);
    return small.every((a) => {
      const room = (a as { text?: boolean }).text === true ? 2 : 0;
      return overlap(a, { left: b.left - room, top: b.top - room, right: b.right + room, bottom: b.bottom + room }) === 0;
    });
  };
  for (const c of corners) if (inView(c, 2) && clearIn(c)) return c;
  // A line too low for the number inside it, the width of the frame, with a row of controls over it (a phone's cost line under
  // the composer's tools): over or under a corner, slid out toward the frame's edge, still touching the corner.
  for (const c of pulledPlaces(ring, view, size)) if (inView(c, 2) && clearIn(c)) return c;
  for (const c of candidates) if (inView(c, 2) && clear(c, 1)) return c;
  // The last resort weighs the ring's own corners at their usual inset: kept to the subject's edge, they are only ever taken
  // where that is clear ground (above), never as the place that covers least.
  const shown = [...candidates, ...innerCorners(ring, size)].filter((c) => inView(c, 2));
  if (!shown.length) {
    const home = candidates[0] as { left: number; top: number };
    return { left: Math.min(Math.max(home.left, view.left + 2), view.right - size - 2), top: Math.min(Math.max(home.top, view.top + 2), view.bottom - size - 2) };
  }
  const covers = (c: { left: number; top: number }) => avoid.reduce((sum, a) => sum + overlap(a, boxAt(c)), 0);
  return shown.reduce((best, c) => (covers(c) < covers(best) ? c : best));
}

/** Whether the number placed at `c` covers any of the ring's box. */
function overlapsBox(c: { left: number; top: number }, ring: Box, size: number): boolean {
  return overlap({ left: c.left, top: c.top, right: c.left + size, bottom: c.top + size }, ring) > 0;
}

/** The clear ground kept round the step's number: off words, controls and the frame's edge (visual review 8, frame #5). */
export const MARKER_CLEAR = 6;
/** The gap between the number and its ring, where it hangs outside it. */
export const MARKER_GAP = 4;

/**
 * The places the step's number may take, in the one fixed order: at the ring's top-left corner —
 * over it, then beside it, then on the corner itself — and, where that corner has no clear ground,
 * the same three at the top-right, the bottom-left and the bottom-right corner. Every place touches
 * its corner (within `MARKER_GAP`), so the number reads as the ring's and moves with it; none is
 * inside the ring's words, where it sat on what the ring holds (visual review 8, frame #2 and #5);
 * where no corner outside it is clear, `markerAt` takes the ring's own corner on empty ground.
 */
export function markerPlaces(ring: Box, size = MARKER, gap = MARKER_GAP): { left: number; top: number }[] {
  const half = size / 2;
  return [
    { left: ring.left, top: ring.top - size - gap },
    { left: ring.left - size - gap, top: ring.top },
    { left: ring.left - half, top: ring.top - half },
    { left: ring.right - size, top: ring.top - size - gap },
    { left: ring.right + gap, top: ring.top },
    { left: ring.right - half, top: ring.top - half },
    { left: ring.left, top: ring.bottom + gap },
    { left: ring.left - size - gap, top: ring.bottom - size },
    { left: ring.left - half, top: ring.bottom - half },
    { left: ring.right - size, top: ring.bottom + gap },
    { left: ring.right + gap, top: ring.bottom - size },
    { left: ring.right - half, top: ring.bottom - half },
  ];
}

/**
 * Over and under each corner, slid outward as far as the view allows (2 px off its edge) — never further than the
 * number's own width past the corner, so it still touches it.
 */
export function pulledPlaces(ring: Box, view: Box, size = MARKER, gap = MARKER_GAP): { left: number; top: number }[] {
  const leftOf = Math.max(view.left + 2, ring.left - size + gap);
  const rightOf = Math.min(view.right - 2 - size, ring.right - gap);
  return [
    { left: leftOf, top: ring.top - size - gap },
    { left: rightOf, top: ring.top - size - gap },
    { left: leftOf, top: ring.bottom + gap },
    { left: rightOf, top: ring.bottom + gap },
  ];
}

/** The ring's own corners, just inside its line: top-right first (a card's badge corner), then top-left, bottom-right, bottom-left. */
export function innerCorners(ring: Box, size = MARKER, subject?: Box): { left: number; top: number }[] {
  const inset = RING_LINE + 3;
  // Where the ring stands closer to its subject than the inset (a row in a list set edge to edge), the number keeps to the
  // subject's own edge, so it sits on the ringed row and not on the edge of the row next to it — still within
  // `INNER_REACH` of the ring's corner, so it reads as the ring's.
  const near = (ringEdge: number, edge: number | undefined, inward: 1 | -1) =>
    edge !== undefined && (edge - ringEdge) * inward > inset && (edge - ringEdge) * inward <= INNER_REACH ? edge : ringEdge + inward * inset;
  const left = near(ring.left, subject?.left, 1);
  const top = near(ring.top, subject?.top, 1);
  const right = near(ring.right, subject?.right, -1);
  const bottom = near(ring.bottom, subject?.bottom, -1);
  return [
    { left: right - size, top },
    { left, top },
    { left: right - size, top: bottom - size },
    { left, top: bottom - size },
  ].filter((c) => c.left >= ring.left && c.top >= ring.top && c.left + size <= ring.right && c.top + size <= ring.bottom);
}

/** How far inside its ring's line the number may sit at a corner, each way: the academy's check holds it within 12 px of the corner. */
export const INNER_REACH = 8;

/**
 * Whether a subject is the whole screen, or most of it: taller than the view it is seen in, or over
 * `share` of its area. Judged on the subject's own size across the view, never on the part of it now
 * in view — so a scroll never changes what is ringed. Judged on what showed, a 40 px scroll under a
 * phone's header flipped ORG-04's ring from the organisation band's first row to the whole band, cut
 * by the header, with its number 61 px from the ring's corner.
 */
export function fillsView(subject: Box, clip: Box, share = 0.6): boolean {
  const across = Math.max(0, Math.min(subject.right, clip.right) - Math.max(subject.left, clip.left));
  return height(subject) > height(clip) + 2 || across * height(subject) > share * area(clip);
}

/** The sides of a ring its scroll area cuts (a sticky header over its top, a bottom bar over its foot). */
export interface Cut {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

/**
 * The ring's element as drawn: the part of the ring in view, never a box running on under a bar with
 * the bar's part clipped away. A cut side is drawn with no line and square corners, as the edge of
 * the view cuts it; an uncut side keeps the light outline outside the line (the box one pixel inside
 * the ring's). So the element is exactly the ring the learner sees, and the number laid out on the
 * corner of what shows (`markerAt`) is on the element's own corner.
 */
export function ringElement(ring: Box, visible: Box): { box: Box; cut: Cut } {
  const cut = { top: visible.top > ring.top + 0.5, right: visible.right < ring.right - 0.5, bottom: visible.bottom < ring.bottom - 0.5, left: visible.left > ring.left + 0.5 };
  return {
    box: {
      left: cut.left ? visible.left : ring.left + 1,
      top: cut.top ? visible.top : ring.top + 1,
      right: cut.right ? visible.right : ring.right - 1,
      bottom: cut.bottom ? visible.bottom : ring.bottom - 1,
    },
    cut,
  };
}

/**
 * The ring and its number are one mark, laid out once for what it marks and then carried with it.
 * How far what is marked has moved since the mark was laid out (a scroll, a header tucking away),
 * when it has only moved: the same size, so the mark is still right for it and moves by the same
 * amount, ring and number together. `null` when its size changed: the mark is laid out again.
 * Laid out afresh on every frame of a scroll instead, the ring flipped to another part of what it
 * marks and its number to another corner (ORG-04 step 2, TALK-21 step 4 on the phone: 61 and 83 px
 * from the ring's corner, 40 px into a scroll).
 */
export function carriedBy(was: Box, now: Box, slack = 0.5): { dx: number; dy: number } | null {
  if (Math.abs(width(was) - width(now)) > slack || Math.abs(height(was) - height(now)) > slack) return null;
  return { dx: now.left - was.left, dy: now.top - was.top };
}

export function moveBox<T extends Box>(b: T, by: { dx: number; dy: number }): T {
  return { ...b, left: b.left + by.dx, right: b.right + by.dx, top: b.top + by.dy, bottom: b.bottom + by.dy };
}

/**
 * Whether the step's number, carried with its ring, is still drawn: only while all of it is inside
 * the part of the screen it was set in. Carried under a bar or out of its scroll area it is not drawn
 * at all — never cut in half, never over the bar, and never left on a corner the cut ring no longer
 * has — until the mark is laid out again where the page came to rest.
 */
export function carriedMarkerShows(marker: Box, bound: Box): boolean {
  return holds(bound, marker, 0.5);
}

/**
 * What the step's number must keep off is what is seen: the page's words and controls are cut to the
 * screen the page shows in (the window less the bars standing over it), and dropped where nothing of
 * them shows. Under a phone's bottom bar, a card's hidden words and the hidden part of its button
 * blocked every clear corner of a ring round the bar's own tab, and the one "button" that spanned the
 * ring's middle was taken for the ring's own ground — so the number was set on the part of it that
 * shows (NOTE-05 step 1 on the phone). What stands over the page itself (`onTop`: a bar, a sheet) is
 * kept whole.
 */
export function seenParts<T extends Box>(boxes: T[], screen: Box, onTop: (b: T) => boolean): T[] {
  return boxes.flatMap((b) => {
    if (onTop(b)) return [b];
    const seen = intersect(b, screen);
    return width(seen) > 0 && height(seen) > 0 ? [{ ...b, ...seen }] : [];
  });
}

/** How far the number is from the nearest corner of its ring: 0 when it touches it (the academy's check holds it to 12 px). */
export function cornerDistance(marker: Box, ring: Box): number {
  const corners: [number, number][] = [[ring.left, ring.top], [ring.right, ring.top], [ring.left, ring.bottom], [ring.right, ring.bottom]];
  return Math.min(...corners.map(([x, y]) => Math.hypot(Math.max(0, marker.left - x, x - marker.right), Math.max(0, marker.top - y, y - marker.bottom))));
}
