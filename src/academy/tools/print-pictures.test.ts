// @vitest-environment node
import { describe, expect, it } from "vitest";
import { encodePng } from "./palette.ts";
import { MIN_POINTS, atCss, choosePrints, contentOf, decodeGray, isEmpty, shownIn, type Gray } from "./print-pictures.ts";

/** A picture drawn with a few rectangles: 0 white paper, 1 ink (words), 2 the accent (a ring's line, a filled button). */
const PALETTE = Uint8Array.from([255, 255, 255, 20, 24, 40, 47, 91, 255]);
function picture(w: number, h: number, draw: [number, number, number, number, number][]): Buffer {
  const pixels = new Uint8Array(w * h);
  for (const [x, y, rw, rh, c] of draw) for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) pixels[yy * w + xx] = c;
  return encodePng({ width: w, height: h, pixels, palette: PALETTE });
}
/** "Words": short strokes across a band, as a line of text reads. */
function words(x: number, y: number, n: number, h = 12): [number, number, number, number, number][] {
  return Array.from({ length: n }, (_, i) => [x + i * 6, y, 3, h, 1] as [number, number, number, number, number]);
}
/** A ring: a 2 px line round a box. */
function ring(x: number, y: number, w: number, h: number): [number, number, number, number, number][] {
  return [[x, y, w, 2, 2], [x, y + h - 2, w, 2, 2], [x, y, 2, h, 2], [x + w - 2, y, 2, h, 2]];
}
const at = (png: Buffer, css: number): Gray => atCss(decodeGray(png), css);

describe("what a print copy's pixels say (round eight, academy 29–31)", () => {
  it("reads a palette PNG back as its shades", () => {
    const g = decodeGray(picture(4, 2, [[1, 0, 1, 1, 1], [2, 1, 1, 1, 2]]));
    expect([g.width, g.height]).toEqual([4, 2]);
    expect(g.pixels[0]).toBe(255);
    expect(g.pixels[1]).toBeLessThan(40);
  });

  it("finds a frame round one short line empty, and a card of words not", () => {
    const frame = picture(400, 200, [...ring(4, 4, 392, 192), ...words(20, 170, 12)]);
    expect(isEmpty(contentOf(decodeGray(frame), 16))).toBe(true);
    const bar = picture(600, 40, [...ring(2, 2, 596, 36), ...words(12, 14, 5)]);
    expect(isEmpty(contentOf(decodeGray(bar), 16))).toBe(true);
    const card = picture(400, 200, [...ring(4, 4, 392, 192), ...[20, 50, 80, 110, 140].flatMap((y) => words(20, y, 55))]);
    expect(isEmpty(contentOf(decodeGray(card), 16))).toBe(false);
  });

  it("finds the same screen with its ring moved a repeat, and one where a word changed not", () => {
    const lines = [30, 60, 90, 120].flatMap((y) => words(20, y, 50));
    const first = picture(400, 160, [...lines, ...ring(10, 25, 380, 24)]);
    const moved = picture(400, 160, [...lines, ...ring(10, 85, 380, 24)]);
    expect(shownIn(at(first, 400), at(moved, 400))).toBe(true);
    const changed = picture(400, 160, [...lines, ...ring(10, 85, 380, 24), [200, 118, 60, 16, 1]]);
    expect(shownIn(at(first, 400), at(changed, 400))).toBe(false);
    // A filled control that changed ("Pause" to "Resume", outlined to filled) is a change, though it is drawn in the accent.
    const button = picture(400, 160, [...lines, [300, 130, 80, 24, 2]]);
    expect(shownIn(at(first, 400), at(button, 400))).toBe(false);
    // Most of the earlier picture again is a repeat; a small part of it brought close is a detail.
    const most = picture(400, 84, [...[30, 60].flatMap((y) => words(20, y, 50))]);
    expect(shownIn(at(first, 400), at(most, 400))).toBe(true);
    const detail = picture(400, 30, words(20, 10, 50));
    expect(shownIn(at(first, 400), at(detail, 400))).toBe(false);
    // A later picture that shows more is never a repeat.
    expect(shownIn(at(most, 400), at(first, 400))).toBe(false);
  });

  it("chooses the copies the PDF prints: none empty, none too small to read, a repeat pointed at the picture already printed", () => {
    const card = picture(400, 160, [30, 60, 90, 120].flatMap((y) => words(20, y, 50)));
    const files: Record<string, Buffer> = {
      "print/card.png": card,
      "print/again.png": picture(400, 160, [...[30, 60, 90, 120].flatMap((y) => words(20, y, 50)), ...ring(10, 55, 380, 24)]),
      "print/empty.png": picture(400, 160, [...ring(4, 4, 392, 152), ...words(20, 130, 8)]),
      "print/bar.png": card,
    };
    const prints = {
      "ID-01/1": { file: "print/card.png", whole: false, width: 400, height: 160, font: 14 },
      "ID-01/2": { file: "print/again.png", whole: false, width: 400, height: 160, font: 14 },
      "ID-01/3": { file: "print/empty.png", whole: false, width: 400, height: 160, font: 14 },
      "ID-01/4": { file: "print/bar.png", whole: true, width: 1280, height: 160, font: 12 },
    };
    const points = (_font: number, width: number) => (width > 900 ? 5.6 : 7.5);
    const { kept, left } = choosePrints(prints, (f) => files[f] ?? card, points);
    expect(points(12, 1280)).toBeLessThan(MIN_POINTS);
    expect(Object.keys(kept)).toEqual(["ID-01/1", "ID-01/2"]);
    expect(kept["ID-01/2"]?.file).toBe("print/card.png");
    expect(left).toEqual([{ key: "ID-01/2", why: "repeat", of: "ID-01/1" }, { key: "ID-01/3", why: "empty" }, { key: "ID-01/4", why: "small" }]);
  });
});
