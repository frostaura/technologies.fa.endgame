import { describe, expect, it } from "vitest";
import { absorbNeighbours, chooseSubject, keepInside, markerAt, MARKER, overlap, ringBox, ringInsets, RING_CLEAR, RING_MIN, RING_PAD, shownFraction, snapScroll, type Box } from "./placement";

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

  it("always keeps a little breathing room, even between cards close together", () => {
    const target = box(100, 100, 300, 160);
    expect(ringInsets(target, [box(100, 160 + 2, 300, 200)]).bottom).toBe(RING_MIN);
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
});

describe("scrolling a subject into view", () => {
  const v = box(0, 64, 1280, 800); // under a 64 px sticky header
  it("leaves a subject already in view, with room around it, where it is", () => {
    expect(snapScroll(box(0, 200, 400, 400), box(0, 210, 100, 230), v)).toBe(0);
  });

  it("snaps a card cut by the view's top to a margin under the header, never slicing it", () => {
    const by = snapScroll(box(0, 30, 400, 300), box(0, 40, 100, 60), v, 20);
    expect(30 - by).toBe(64 + 20);
  });

  it("brings a card below the fold up whole, its actions at its foot included", () => {
    const card = box(0, 700, 400, 960); // Approve and Decline at its foot
    const by = snapScroll(card, box(0, 710, 100, 730), v, 20);
    expect(card.bottom - by).toBeLessThanOrEqual(800 - 20);
    expect(card.top - by).toBeGreaterThanOrEqual(64);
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

  it("hangs outside the ring's top-left corner, inside the view", () => {
    const at = markerAt(box(100, 100, 300, 200), box(0, 0, 1280, 800));
    expect(at.left + MARKER).toBeLessThanOrEqual(100 + 8);
    expect(at.top + MARKER).toBeLessThanOrEqual(100 + 8);
    const edge = markerAt(box(0, 0, 300, 200), box(0, 0, 1280, 800));
    expect(edge.left).toBeGreaterThanOrEqual(0);
    expect(edge.top).toBeGreaterThanOrEqual(0);
  });

  it("never sits on the first letter of what the ring surrounds: at the view's edge it moves to a free corner", () => {
    // A phone's card spans the width: the ring's left corner is at the view's edge, its first word just inside.
    const ring = box(1, 120, 389, 260);
    const firstWord = box(16, 134, 120, 152);
    const at = markerAt(ring, box(0, 0, 390, 640), [firstWord, box(16, 160, 300, 178)]);
    expect(overlap({ left: at.left, top: at.top, right: at.left + MARKER, bottom: at.top + MARKER }, firstWord)).toBe(0);
    expect(at.left).toBeGreaterThanOrEqual(2);
  });

  it("goes where it covers least when every place is taken", () => {
    const ring = box(0, 0, 390, 640);
    const at = markerAt(ring, box(0, 0, 390, 640), [box(0, 0, 390, 640)]);
    expect(at.left).toBeGreaterThanOrEqual(2);
    expect(at.top).toBeGreaterThanOrEqual(2);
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
