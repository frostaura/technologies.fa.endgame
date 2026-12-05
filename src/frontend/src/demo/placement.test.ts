import { describe, expect, it } from "vitest";
import { absorbNeighbours, carriedBy, carriedMarkerShows, chooseSubject, cornerDistance, crossings, EDGE_MIN, fillsView, holds, keepInside, keepOffBars, markerAt, markerPlaces, MARKER, MARKER_GAP, overlap, moveBox, ringBox, ringElement, ringInsets, RING_CLEAR, RING_MIN, RING_PAD, seenParts, shownFraction, snapScroll, type Box } from "./placement";

const view = { width: 1280, height: 800 };
const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });

describe("the ring", () => {
  it("stands its full distance off what it surrounds when there is room", () => {
    expect(ringInsets(box(100, 100, 200, 120), [])).toEqual({ top: RING_PAD, right: RING_PAD, bottom: RING_PAD, left: RING_PAD });
  });

  it("sets its line in the gap when a neighbour's words come close, never over them", () => {
    const target = box(100, 100, 300, 116);
    const above = box(100, 70, 180, 88); // a line 12 px above
    const insets = ringInsets(target, [above, box(110, 102, 200, 114) /* its own words */]);
    expect(insets.top).toBeLessThan(RING_PAD);
    const ring = ringBox(target, insets);
    expect(ring.top).toBeGreaterThanOrEqual(above.bottom);
    expect(insets.bottom).toBe(RING_PAD);
  });

  it("keeps a little breathing room where the gap allows it", () => {
    const target = box(100, 100, 300, 160);
    expect(ringInsets(target, [box(100, 160 + 2 * RING_MIN + 3, 300, 200)]).bottom).toBe(RING_MIN);
  });

  it("hugs its subject rather than strike through words set close to it (APP-01 step 3 on a phone)", () => {
    const alsoAt = box(16, 161, 81, 205);
    const address = box(16, 140, 110, 157); // 4 px above
    const ring = ringBox(alsoAt, ringInsets(alsoAt, [address]));
    expect(ring.top).toBeGreaterThanOrEqual(address.bottom);
    expect(crossings(ring, [address], box(0, 0, 390, 640))).toEqual([]);
  });
});

describe("a ring beside a bar that stands over the page", () => {
  // ORG-02 variation 2 step 1 on a phone: the error, and the form's sticky "Research this idea" row resting right under it.
  const error = box(16, 92, 374, 206);
  const bar = box(16, 206, 374, 271);
  it("ends on the bar's edge rather than run its line over the bar", () => {
    expect(keepOffBars(box(3, 79, 387, 219), error, [bar])).toEqual(box(3, 79, 387, 206));
  });
  it("keeps off a bar above it the same way", () => {
    expect(keepOffBars(box(3, 79, 387, 219), error, [box(0, 40, 390, 88)])).toEqual(box(3, 88, 387, 219));
  });
  it("is left as it is by a bar it does not reach, or one beside it", () => {
    const ring = box(3, 79, 387, 219);
    expect(keepOffBars(ring, error, [box(16, 260, 374, 320), box(400, 100, 500, 140)])).toEqual(ring);
  });
});

describe("what the ring surrounds", () => {
  const named = box(120, 110, 260, 130); // a heading's line
  it("is the card a heading sits in, not the line of words", () => {
    const chain = [{ box: box(110, 100, 400, 140), card: false }, { box: box(100, 90, 420, 260), card: true }, { box: box(0, 0, 1280, 3000), card: false }];
    expect(chooseSubject(named, chain, view)).toEqual(box(100, 90, 420, 260));
  });

  it("never grows to a whole column or page", () => {
    const chain = [{ box: box(0, 60, 1280, 2000), card: true }];
    expect(chooseSubject(named, chain, view)).toEqual(named);
  });

  it("takes a card that spans a phone's width", () => {
    const phone = { width: 390, height: 640 };
    const card = box(0, 135, 390, 505);
    expect(chooseSubject(box(25, 240, 365, 272), [{ box: box(25, 240, 365, 332), card: false }, { box: card, card: true }], phone)).toEqual(card);
  });

  it("grows a speck (a 6 px dot) to the first thing around it big enough to see", () => {
    const dot = box(10, 10, 16, 16);
    const chain = [{ box: box(8, 8, 18, 18), card: false }, { box: box(0, 0, 400, 44), card: false }];
    expect(chooseSubject(dot, chain, view)).toEqual(box(0, 0, 400, 44));
  });
});

describe("a ring that never strikes through words", () => {
  const named = box(120, 110, 260, 130);
  it("never takes a row that holds nothing (display: contents, a collapsed row) as the card", () => {
    const flat = { box: box(0, 118, 818, 134), card: true }; // 818 × 16, over the name
    const card = { box: box(100, 90, 420, 200), card: true };
    expect(chooseSubject(named, [flat, card], view)).toEqual(card.box);
  });

  it("rings a figure itself, not a panel fifty times its size", () => {
    const figure = box(500, 300, 640, 320);
    const panel = { box: box(300, 120, 1180, 600), card: true };
    expect(chooseSubject(figure, [panel], view)).toEqual(figure);
  });

  it("takes in the label above and the hint below a title, so the ring's line crosses neither", () => {
    const title = box(100, 100, 300, 120);
    const label = box(100, 88, 190, 98); // 2 px above
    const hint = box(100, 124, 280, 136); // 4 px below
    const far = box(100, 200, 300, 220);
    const grown = absorbNeighbours(title, [label, hint, far], view);
    expect(grown).toEqual(box(100, 88, 300, 136));
    const ring = ringBox(grown, ringInsets(grown, [far]));
    expect(ring.bottom).toBeLessThanOrEqual(far.top);
  });

  it("takes in a label drawn partly over it (a header's eyebrow set tight above a field)", () => {
    const field = box(1280, 150, 1500, 190);
    const eyebrow = box(1285, 143, 1400, 157);
    expect(absorbNeighbours(field, [eyebrow, box(1290, 160, 1450, 180) /* its own words */], { width: 1920, height: 1080 })).toEqual(box(1280, 143, 1500, 190));
  });

  it("does not swallow a dense list row by row", () => {
    const rows = Array.from({ length: 20 }, (_, i) => box(100, 100 + i * (20 + RING_CLEAR - 2), 300, 120 + i * (20 + RING_CLEAR - 2)));
    const grown = absorbNeighbours(rows[5] ?? box(0, 0, 0, 0), rows, view);
    expect(grown.bottom - grown.top).toBeLessThanOrEqual(20 + 64);
  });

  it("takes every line of a title that wraps, never its first line alone (RUN-01 step 2)", () => {
    const badgeRow = box(32, 109, 643, 133);
    const line1 = box(32, 141, 380, 181);
    const line2 = box(32, 181, 436, 221);
    const intro = box(32, 233, 740, 253);
    const grown = absorbNeighbours(badgeRow, [line1, line2, intro], view);
    expect(grown.bottom).toBeGreaterThanOrEqual(line2.bottom);
    const ring = ringBox(grown, ringInsets(grown, [intro]));
    expect(crossings(ring, [line1, line2, intro], box(0, 0, 1280, 800))).toEqual([]);
  });

  it("rings the subject alone when the block it heads is too big to take whole, never stopping mid-paragraph", () => {
    const heading = box(100, 100, 400, 124);
    const lines = Array.from({ length: 14 }, (_, i) => box(100, 128 + i * 20, 700, 148 + i * 20));
    expect(absorbNeighbours(heading, lines, view)).toEqual(heading);
  });
});

describe("words touching the subject", () => {
  it("are taken in along the whole line even past the usual growth, so the ring never cuts “ · Check: …” after it (BLD-06 step 2)", () => {
    const view = { width: 1280, height: 800 };
    const named = box(93, 111, 248, 128);
    const dot = box(248, 111, 260, 128);
    const rest = box(260, 111, 640, 128);
    const below = Array.from({ length: 12 }, (_, i) => box(93, 131 + i * 20, 900, 149 + i * 20)); // a block too big to take whole
    const grown = absorbNeighbours(named, [dot, rest, ...below], view);
    expect(grown.right).toBeGreaterThanOrEqual(rest.right);
    expect(crossings(ringBox(grown, ringInsets(grown, below)), [dot, rest], box(0, 0, 1280, 800))).toEqual([]);
  });
});

describe("a ring's line never runs through words", () => {
  const view = box(0, 0, 1280, 800);
  it("names the words the line cuts", () => {
    const ring = box(100, 100, 400, 200);
    const cut = box(120, 190, 300, 210); // straddles the bottom edge
    const inside = box(120, 120, 300, 140);
    const outside = box(120, 220, 300, 240);
    const picture = box(0, 0, 1000, 700); // a chart the ring is drawn over
    expect(crossings(ring, [cut, inside, outside, picture], view)).toEqual([cut]);
  });

  it("does not count a side the view cuts away, where no line is drawn", () => {
    const ring = box(100, -50, 400, 200);
    expect(crossings(ring, [box(120, 2, 300, 20)], view)).toEqual([]);
  });
});

describe("scrolling a subject into view", () => {
  const v = box(0, 64, 1280, 800); // under a 64 px sticky header
  it("leaves a subject already in view, with room around it, where it is", () => {
    expect(snapScroll(box(0, 200, 400, 400), box(0, 210, 100, 230), v)).toBe(0);
  });

  it("snaps a card cut by the view's top to a margin under the header, never slicing it", () => {
    const by = snapScroll(box(0, 30, 400, 300), box(0, 40, 100, 60), v, 20);
    expect(30 - by).toBeGreaterThanOrEqual(64 + 20);
    expect(30 - by).toBeLessThanOrEqual(64 + 20 + 72);
  });

  it("never parks a subject at the view's foot with what it introduces hidden below: its top goes a margin under the view's top (frame #8)", () => {
    // CHG-04: "History" sits in the lower part of the view, whole — its versions under it, out of view.
    const history = box(0, 690, 300, 730);
    const by = snapScroll(history, history, v, 20);
    // In the view's upper part, a little room above it for its heading.
    expect(690 - by).toBeGreaterThanOrEqual(64 + 20);
    expect(690 - by).toBeLessThanOrEqual(64 + 0.4 * (800 - 64));
    // In the view's upper part it stays where it is.
    expect(snapScroll(box(0, 300, 300, 340), box(0, 300, 300, 340), v, 20)).toBe(0);
  });

  it("brings a card below the fold up whole, its actions at its foot included", () => {
    const card = box(0, 700, 400, 960); // Approve and Decline at its foot
    const by = snapScroll(card, box(0, 710, 100, 730), v, 20);
    expect(card.bottom - by).toBeLessThanOrEqual(800 - 20);
    expect(card.top - by).toBeGreaterThanOrEqual(64);
  });

  it("sets a form just under the fold with its top under the header, whole (HIRE-04's form)", () => {
    const form = box(0, 560, 400, 822);
    const by = snapScroll(form, box(0, 570, 100, 590), v, 20);
    expect(560 - by).toBeGreaterThanOrEqual(64 + 20);
    expect(822 - by).toBeLessThanOrEqual(800 - 20);
  });

  it("keeps what was named in view inside a subject taller than the view", () => {
    const tall = box(0, 100, 400, 2000);
    const named = box(0, 1500, 100, 1520);
    const by = snapScroll(tall, named, v, 20);
    expect(named.top - by).toBeGreaterThanOrEqual(64);
    expect(named.bottom - by).toBeLessThanOrEqual(800);
  });
});

describe("the step's number and what shows", () => {
  it("draws a ring round a card at the view's edge just inside it", () => {
    expect(keepInside(box(-13, 100, 403, 300), box(0, 0, 390, 640))).toEqual(box(1, 100, 389, 300));
  });

  const mbox = (at: { left: number; top: number }) => ({ left: at.left, top: at.top, right: at.left + MARKER, bottom: at.top + MARKER });

  it("hangs over the ring's top-left corner, outside it, by default", () => {
    const at = markerAt(box(100, 100, 300, 200), box(0, 0, 1280, 800));
    if (!at) throw new Error("no place");
    expect(at).toEqual({ left: 100, top: 100 - MARKER - MARKER_GAP });
    expect(cornerDistance(mbox(at), box(100, 100, 300, 200))).toBeLessThanOrEqual(MARKER_GAP);
  });

  it("keeps the frame's edge and every word 6 px clear, taking the next place in the fixed order (frame #5)", () => {
    // Against the frame's top: over the corner has no room, so beside it, on its left.
    const ring = box(60, 10, 300, 100);
    const at = markerAt(ring, box(0, 0, 1280, 800));
    expect(at).toEqual({ left: 60 - MARKER - MARKER_GAP, top: 10 });
    // A word 3 px from the place over the corner: too close, so the place beside it is taken.
    const near = markerAt(box(100, 100, 300, 200), box(0, 0, 1280, 800), [box(80, 50, 140, 69)]);
    expect(near).toEqual({ left: 100 - MARKER - MARKER_GAP, top: 100 });
  });

  it("never sits on the first letter of what the ring surrounds, nor inside the ring (frame #2)", () => {
    // A phone's card spans the width: no room left of it; the row above leaves room over the corner.
    const ring = box(9, 120, 381, 260);
    const firstWord = box(24, 134, 120, 152);
    const at = markerAt(ring, box(0, 0, 390, 640), [firstWord, box(24, 160, 300, 178), box(16, 60, 300, 80)]);
    if (!at) throw new Error("no place");
    const b = mbox(at);
    expect(overlap(b, firstWord)).toBe(0);
    expect(b.bottom).toBeLessThanOrEqual(ring.top);
    expect(cornerDistance(b, ring)).toBeLessThanOrEqual(12);
  });

  it("with no room outside, sits on the ring's own corner, half out, clear of the words in it", () => {
    // Rows set tight above and below a card the width of a phone: the corner itself, over the ring's padding.
    const ring = box(22, 140, 368, 222);
    const words = [box(16, 100, 380, 126), box(16, 226, 380, 260), box(80, 160, 200, 178), box(80, 186, 160, 204), box(34, 158, 66, 190)];
    const at = markerAt(ring, box(0, 0, 390, 640), words);
    if (!at) throw new Error("no number");
    expect(at).toEqual({ left: ring.left - MARKER / 2, top: ring.top - MARKER / 2 });
  });

  it("with every corner outside taken, sits in the ring's own top-right corner on empty ground, never on a neighbour's link (frame #2)", () => {
    const ring = box(9, 140, 381, 222);
    const words = [box(0, 100, 390, 138), box(0, 224, 390, 260), box(30, 160, 200, 178), box(30, 186, 160, 204)];
    const at = markerAt(ring, box(0, 0, 390, 640), words);
    if (!at) throw new Error("no number");
    const b = mbox(at);
    expect(words.every((w) => overlap(w, b) === 0)).toBe(true);
    expect(cornerDistance(b, ring)).toBeLessThanOrEqual(12);
    expect(b.right).toBeLessThanOrEqual(ring.right);
  });

  it("in a list of rows set edge to edge, sits on the ringed row's own ground, never on the edge of the row above (ORG-06 on a phone)", () => {
    // The phone's pages for a level: each row a link 44 px tall, the row above ending on the pixel the ringed one starts.
    const above = box(17, 133, 373, 177);
    const row = box(17, 178, 373, 222);
    const below = box(17, 223, 373, 267);
    const ring = box(9, 170, 381, 229);
    const words = [Object.assign(box(61, 146, 120, 164), { text: true }), Object.assign(box(61, 191, 110, 209), { text: true }), Object.assign(box(61, 236, 220, 254), { text: true })];
    const at = markerAt(ring, box(0, 0, 390, 640), [above, row, below, ...words], MARKER, () => true, row);
    if (!at) throw new Error("no number");
    const b = mbox(at);
    expect(overlap(above, b)).toBe(0);
    expect(overlap(below, b)).toBe(0);
    expect(words.every((w) => overlap(w, b) === 0)).toBe(true);
    expect(cornerDistance(b, ring)).toBeLessThanOrEqual(12);
  });

  it("a neighbouring row drawn as a button, taken in with the one rung, is never its ground, though it crosses the ring's middle (BLD-08 on a phone)", () => {
    // A check's group ("Checked", its tag and "Show its 1 step") over its result line, rung together; rows above and below it set tight.
    const ring = box(59, 43, 365, 236);
    const group = Object.assign(box(51, 52, 373, 148), { mine: false });
    const show = Object.assign(box(170, 88, 280, 108), { mine: false });
    const above = Object.assign(box(51, 0, 373, 40), { mine: false });
    const below = Object.assign(box(51, 237, 373, 320), { mine: false });
    const words = [box(111, 60, 170, 80), box(111, 90, 150, 106), box(290, 60, 357, 80), box(111, 161, 357, 193), box(111, 200, 200, 218), box(111, 10, 250, 30), box(111, 250, 250, 270)].map((w) => Object.assign(w, { text: true }));
    const controls = [group, show, above, below];
    // The card's edge either side is not clear ground (the page's own test): the number goes inside, at a clear corner.
    const at = markerAt(ring, box(51, 0, 373, 640), [...controls, ...words], MARKER, () => false);
    if (!at) throw new Error("no number");
    const b = mbox(at);
    expect(controls.every((c) => overlap(c, b) === 0)).toBe(true);
    expect(words.every((w) => overlap(w, b) === 0)).toBe(true);
    expect(cornerDistance(b, ring)).toBeLessThanOrEqual(12);
  });

  it("the row it rings, drawn as one button across its middle, is its own ground (`mine` unset or true)", () => {
    const ring = box(9, 170, 381, 229);
    const row = Object.assign(box(17, 178, 373, 222), { mine: true });
    const above = Object.assign(box(17, 133, 373, 177), { mine: false });
    const below = Object.assign(box(17, 223, 373, 267), { mine: false });
    const words = [Object.assign(box(61, 191, 110, 209), { text: true })];
    const at = markerAt(ring, box(0, 0, 390, 640), [above, row, below, ...words], MARKER, () => true, row);
    if (!at) throw new Error("no number");
    const b = mbox(at);
    expect(overlap(above, b)).toBe(0);
    expect(overlap(below, b)).toBe(0);
    expect(cornerDistance(b, ring)).toBeLessThanOrEqual(12);
  });

  it("over a line too low to hold it, under a row of controls, slides out to the frame's edge at the corner (TALK-01 on a phone)", () => {
    // The cost line under the composer's tools: "Attach" over its left end, Send over its right.
    const ring = box(9, 604, 381, 631);
    const attach = box(29, 553, 82, 597);
    const send = box(321, 553, 365, 597);
    const words = [Object.assign(box(20, 612, 370, 628), { text: true }), Object.assign(box(36, 580, 74, 594), { text: true })];
    const at = markerAt(ring, box(0, 0, 390, 640), [attach, send, ...words]);
    if (!at) throw new Error("no number");
    const b = mbox(at);
    expect([attach, send, ...words].every((w) => overlap(w, b) === 0)).toBe(true);
    expect(cornerDistance(b, ring)).toBeLessThanOrEqual(12);
  });

  it("where every place is taken, still carries its number at a corner, the place it covers least (frame #2)", () => {
    const ring = box(0, 0, 390, 640);
    const at = markerAt(ring, box(0, 0, 390, 640), [box(0, 0, 390, 640)]);
    if (!at) throw new Error("no number");
    expect(cornerDistance(mbox(at), ring)).toBeLessThanOrEqual(12);
  });

  it("never wanders along the ring's edge: every place it may take touches a corner", () => {
    const ring = box(40, 620, 460, 700);
    for (const p of markerPlaces(ring)) expect(cornerDistance(mbox(p), ring)).toBeLessThanOrEqual(MARKER_GAP);
  });

  it("keeps a ring clear of the frame's edge where its subject leaves room", () => {
    const view = box(0, 0, 390, 640);
    const subject = box(12, 20, 378, 120);
    const kept = keepInside(ringBox(subject, { top: 10, right: 10, bottom: 10, left: 10 }), view, 1, subject);
    expect(kept.left).toBeGreaterThanOrEqual(8);
    expect(kept.right).toBeLessThanOrEqual(390 - 8);
    expect(kept.left).toBeLessThanOrEqual(subject.left - 3);
  });

  it("measures how much of a box is in view", () => {
    expect(shownFraction(box(0, 0, 100, 100), box(0, 50, 100, 200))).toBeCloseTo(0.5);
    expect(shownFraction(box(0, 0, 100, 100), box(0, 0, 1280, 800))).toBe(1);
  });
});

describe("a ring against the frame's edge", () => {
  it("is drawn inside the edge, never on it, round a header across the top", () => {
    const header = box(0, 0, 1280, 69);
    const ring = keepInside(ringBox(header, ringInsets(header, [])), box(0, 0, 1280, 800), EDGE_MIN, header);
    expect(ring.left).toBeGreaterThanOrEqual(EDGE_MIN);
    expect(ring.top).toBeGreaterThanOrEqual(EDGE_MIN);
    expect(ring.right).toBeLessThanOrEqual(1280 - EDGE_MIN);
  });

  it("hangs its number under it, where no corner outside it is in view, off the words in it", () => {
    const ring = box(4, 4, 1276, 82);
    const logo = box(20, 10, 160, 60);
    const at = markerAt(ring, box(0, 0, 1280, 800), [logo]);
    if (!at) throw new Error("no place");
    expect(at.top).toBeGreaterThanOrEqual(ring.bottom);
  });
});

describe("a ring cut by a bar, and what is ringed, through a scroll", () => {
  const phone = box(0, 57, 390, 575); // a phone's console under its header, over its bottom bar
  const badge = (at: { left: number; top: number }) => box(at.left, at.top, at.left + MARKER, at.top + MARKER);

  it("draws the ring's element as the part in view, so its number at that part's corner is at the element's corner", () => {
    // ORG-04 step 2 on the phone: the band scrolled 40 px under the header, its ring cut at the header's foot.
    const ring = box(1, 1, 387, 400);
    const visible = box(1, 57, 387, 400);
    const { box: el, cut } = ringElement(ring, visible);
    expect(cut).toEqual({ top: true, right: false, bottom: false, left: false });
    expect(el.top).toBe(visible.top);
    const at = markerAt(visible, phone, [], MARKER);
    if (!at) throw new Error("no place");
    expect(cornerDistance(badge(at), el)).toBeLessThanOrEqual(12);
  });

  it("keeps the element one pixel inside an uncut ring, as before", () => {
    const ring = box(20, 80, 350, 180);
    expect(ringElement(ring, ring)).toEqual({ box: box(21, 81, 349, 179), cut: { top: false, right: false, bottom: false, left: false } });
  });

  it("judges whether a subject fills the view on its own size, never on the part a scroll left in view", () => {
    // The organisation band: 358 × 351 on a 390 × 518 view — most of it, at rest and 40 px scrolled under the header alike.
    const band = box(16, 77, 374, 428);
    expect(fillsView(band, phone)).toBe(true);
    expect(fillsView({ ...band, top: band.top - 40, bottom: band.bottom - 40 }, phone)).toBe(true);
    expect(fillsView(box(16, 77, 374, 177), phone)).toBe(false);
  });
});

describe("the ring and its number, carried as one mark", () => {
  const phone = box(0, 57, 390, 575);
  const badge = (at: { left: number; top: number }) => box(at.left, at.top, at.left + MARKER, at.top + MARKER);

  it("carries a mark by what it marks has moved, while its size stays", () => {
    expect(carriedBy(box(16, 77, 374, 428), box(16, 37, 374, 388))).toEqual({ dx: 0, dy: -40 });
    expect(carriedBy(box(16, 77, 374, 428), box(16, 77, 374, 428))).toEqual({ dx: 0, dy: 0 });
  });

  it("lays the mark out again when what it marks changes size", () => {
    expect(carriedBy(box(16, 77, 374, 428), box(16, 37, 374, 420))).toBeNull();
    expect(carriedBy(box(16, 77, 374, 428), box(16, 77, 380, 428))).toBeNull();
  });

  it("keeps the number at its ring's corner through a 40 px scroll, both ways (ORG-04 step 2, TALK-21 step 4 on the phone)", () => {
    // TALK-21 step 4: the work card's head ringed in the conversation, its number laid out at the ring's top-left.
    const ring = box(28, 83, 365, 288);
    const at = markerAt(ring, phone, [], MARKER);
    if (!at) throw new Error("no place");
    const laid = cornerDistance(badge(at), ring);
    for (const dy of [-40, 40]) {
      const by = carriedBy(box(16, 77, 378, 689), box(16, 77 + dy, 378, 689 + dy));
      if (!by) throw new Error("not carried");
      const r = moveBox(ring, by);
      const m = moveBox(badge(at), by);
      // Wherever it is still drawn, it is exactly as far from its corner as when it was laid out.
      expect(cornerDistance(m, r)).toBe(laid);
    }
  });

  it("does not draw a carried number any of which has gone under a bar, nor beyond its view", () => {
    expect(carriedMarkerShows(box(28, 59, 52, 83), phone)).toBe(true);
    expect(carriedMarkerShows(box(28, 31, 52, 55), phone)).toBe(false);
    expect(carriedMarkerShows(box(28, 50, 52, 74), phone)).toBe(false);
    expect(carriedMarkerShows(box(28, 560, 52, 584), phone)).toBe(false);
  });
});

describe("the number keeps off what is seen, not what a bar hides", () => {
  // NOTE-05 step 1 on the phone (390 x 640): the bottom bar's Alerts tab ringed; behind the bar, the page's last card,
  // "What you are told about", drawn as one button, shows only its top 26 px above the bar.
  const view = box(0, 0, 390, 640);
  const screen = box(0, 0, 390, 576); // the page shows above the bottom bar
  const ring = box(153, 576, 246, 636);
  const bar = [
    { ...box(0, 576, 78, 640), text: false, bar: true },
    { ...box(78, 576, 156, 640), text: false, bar: true },
    { ...box(156, 576, 234, 640), text: false, bar: true }, // the ringed tab
    { ...box(234, 576, 312, 640), text: false, bar: true },
    { ...box(312, 576, 390, 640), text: false, bar: true },
    { ...box(185, 589, 205, 609), text: false, bar: true }, // the bell
    { ...box(197, 583, 213, 599), text: true, bar: true }, // its count
    { ...box(178, 613, 212, 628), text: true, bar: true }, // "Alerts"
  ];
  const page = [
    { ...box(17, 550, 373, 638), text: false, bar: false }, // the card's button, mostly under the bar
    { ...box(33, 562, 250, 586), text: true, bar: false }, // "What you are told about"
    { ...box(33, 586, 325, 626), text: true, bar: false }, // "Verdicts, approvals, …"
  ];
  const button = page[0] as Box;
  const seenButton = box(17, 550, 373, 576);
  const badge = (at: { left: number; top: number }) => box(at.left, at.top, at.left + MARKER, at.top + MARKER);

  it("cuts the page's words and controls to the screen they show in, and drops what does not show", () => {
    const seen = seenParts([...bar, ...page], screen, (b) => b.bar);
    expect(seen).toHaveLength(bar.length + 2);
    expect(seen.find((b) => !b.bar && !b.text)).toMatchObject(seenButton);
    expect(seen.filter((b) => !b.bar && b.text)).toEqual([{ ...box(33, 562, 250, 576), text: true, bar: false }]);
    for (const b of bar) expect(seen).toContainEqual(b);
  });

  it("set among what a bar hides, the number sat on the part of the button that shows", () => {
    const at = markerAt(ring, view, [...bar, ...page], MARKER);
    if (!at) throw new Error("no place");
    expect(overlap(badge(at), seenButton)).toBeGreaterThan(0);
    expect(overlap(badge(at), button)).toBeGreaterThan(0);
  });

  it("among what is seen, it is set on no control and no words, at its ring's corner", () => {
    const avoid = seenParts([...bar, ...page], screen, (b) => b.bar);
    const at = markerAt(ring, view, avoid, MARKER);
    if (!at) throw new Error("no place");
    const m = badge(at);
    expect(overlap(m, seenButton)).toBe(0);
    // Off every word and control, but for the tab it rings: the number sits in that tab's own corner.
    const ringed = bar[2];
    for (const b of avoid) if (b !== ringed) expect(overlap(m, b), JSON.stringify(b)).toBe(0);
    expect(holds(ring, m)).toBe(true);
    expect(cornerDistance(m, ring)).toBeLessThanOrEqual(12);
  });
});

describe("the number on a tab of a bar", () => {
  // Final review A6/F2: on a phone the number sat inside the ring round the bell's tab, beside its own "7", and read as a count.
  const ring = box(153, 576, 246, 636);
  const tab = box(156, 576, 234, 640);
  const ink = box(180, 583, 214, 628); // its icon, its count and its label
  const screen = box(0, 56, 390, 640);
  const neighbours = [box(78, 576, 156, 640), box(234, 576, 312, 640), box(17, 487, 373, 555), tab];
  const inside = (at: { left: number; top: number }) => overlap({ left: at.left, top: at.top, right: at.left + MARKER, bottom: at.top + MARKER }, ink) > 0;

  it("hangs outside the ring, off the tab's own icon and count, even where the page comes close above the bar", () => {
    const at = markerAt(ring, screen, neighbours, MARKER, () => true, ink, true);
    expect(at).not.toBeNull();
    if (!at) return;
    expect(inside(at)).toBe(false);
    expect(at.top + MARKER).toBeLessThanOrEqual(ink.top);
    expect(cornerDistance({ left: at.left, top: at.top, right: at.left + MARKER, bottom: at.top + MARKER }, ring)).toBeLessThanOrEqual(12);
    // Off the card above the bar and off the neighbouring tabs.
    for (const n of neighbours.slice(0, 3)) expect(overlap({ left: at.left, top: at.top, right: at.left + MARKER, bottom: at.top + MARKER }, n)).toBe(0);
  });

  it("without the rule, the same ring takes its inner corner, on the tab", () => {
    const at = markerAt(ring, box(0, 576, 390, 640), neighbours, MARKER, () => true, ink, false);
    expect(at && at.top).toBeGreaterThanOrEqual(ring.top);
  });
});
