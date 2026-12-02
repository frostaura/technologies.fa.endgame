import { PRINT_SHOT, printMmPerPx } from "../src/theme/tokens.ts";

/**
 * What a step's print picture is (`make academy-shots`): one element of the screen, pictured alone on
 * plain paper — never a window cut out of the screen. `capture-shots.ts` reads the screen in the
 * browser (the ringed control, its ancestors, every line of text); this decides which element, so the
 * rules can be tested without one.
 *
 * Round seven (academy 35): three rounds of moving a window's edges off the words and boxes they
 * crossed still left God-mode bars sliced, rings open and half-empty strips, because a window of a
 * screen has edges that fall wherever the screen puts things. An element has edges of its own. So:
 *
 * - The subject is what the step rings: the ringed control and the ring drawn around it.
 * - Under an open dialog (or a ringed control inside one), the dialog's panel is the picture.
 * - Otherwise the picture is the innermost card around the subject (a bordered, shadowed or filled
 *   box, a list item, a section, a dialog) of a real size that prints legibly; failing one, the
 *   innermost row at least a small card wide around it; failing that, the widest element around it
 *   that prints legibly; and a subject wider than any of those (a bar across the whole screen) is
 *   pictured itself, whole, printed smaller.
 * - The element must be on the screen whole and not clipped by a scroller, its ring too: a picture
 *   never shows where the screen cut something.
 * - Everything but that element and the ring is hidden for the picture, so nothing outside it can be
 *   cut, and it sits on the paper with the same padding on every side.
 * - With no ring and no dialog there is no subject: the step prints no picture rather than a guess.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One line of text on the screen, and its font size in CSS pixels. */
export interface Line extends Box {
  font: number;
}

export interface Scene {
  viewport: { width: number; height: number };
  /** The control the step rings (`[data-demo-ringed]`). */
  target: Box | null;
  /** The ring itself (`[data-demo-spotlight]`), which may be drawn around more than the control. */
  ring: Box | null;
  /** The target's ancestors, innermost first (the target itself at 0), whether each reads as a card, and whether a scroller clips it (`clipped`). */
  ancestors: { box: Box; card: boolean; clipped?: boolean }[];
  /** An open dialog or sheet, topmost. */
  dialog: Box | null;
  /** The page's main region. */
  main: Box | null;
  lines: Line[];
  /** Every bordered or shadowed box on the screen (cards, fields, buttons). */
  boxes?: Box[];
}

export interface Crop {
  box: Box;
  /** The smallest font, in CSS pixels, of the text wholly inside the crop (0 with none). */
  font: number;
  /** The element pictured alone: the open dialog, or the ancestor (its index in `Scene.ancestors`). */
  alone: "dialog" | number;
}

export const CROP = {
  /** The even margin round an element pictured alone: it sits on plain paper. */
  pad: 16,
  /** A card smaller than this is a control or a row, not a component: the next card out says more. */
  cardWidth: 240,
  cardHeight: 96,
  /** A row narrower than this says too little on its own: the next element out is taken. */
  rowWidth: 240,
} as const;

/** The widest and tallest element, in CSS pixels, whose smallest console text still prints at the minimum size across the page. */
export const MAX = { width: PRINT_SHOT.maxWidthPx, height: PRINT_SHOT.maxHeightPx } as const;

const right = (b: Box) => b.x + b.width;
const bottom = (b: Box) => b.y + b.height;
const box = (x: number, y: number, r: number, b: number): Box => ({ x, y, width: r - x, height: b - y });

export function union(a: Box, b: Box): Box {
  return box(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(right(a), right(b)), Math.max(bottom(a), bottom(b)));
}

export function contains(outer: Box, inner: Box, slack = 1): boolean {
  return inner.x >= outer.x - slack && inner.y >= outer.y - slack && right(inner) <= right(outer) + slack && bottom(inner) <= bottom(outer) + slack;
}

const intersects = (a: Box, b: Box) => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
const rounded = (b: Box) => box(Math.floor(b.x), Math.floor(b.y), Math.ceil(right(b)), Math.ceil(bottom(b)));

/** Words on one line set as separate pieces of text (a link, a breakable address) are one line. */
export function joinLines(lines: Line[]): Line[] {
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Line[] = [];
  for (const l of sorted) {
    const same = out.find((o) => Math.abs(o.y + o.height / 2 - (l.y + l.height / 2)) < Math.min(o.height, l.height) / 2 && l.x <= right(o) + Math.max(8, l.font * 0.6) && right(l) >= o.x - Math.max(8, l.font * 0.6));
    if (same) {
      const u = union(same, l);
      Object.assign(same, u, { font: Math.min(same.font, l.font) });
    } else out.push({ ...l });
  }
  return out;
}

/**
 * The lines of words a picture's edge runs through: each starts inside it and runs on past an edge.
 * Read after the screen is set aside for paper (only what the picture shows), it must be none — the
 * check `tools/print-check.ts` holds every print copy to.
 */
export function cutLines(crop: Box, lines: Line[]): number {
  return joinLines(lines).filter((l) => intersects(crop, l) && !contains(crop, l, 0.5)).length;
}

/** The smallest font of the text inside a box. */
function smallest(lines: Line[], within: Box): number {
  const inside = lines.filter((l) => contains(within, l) && l.font > 0);
  return inside.length ? Math.min(...inside.map((l) => l.font)) : 0;
}

/** An element with its ring (where the ring reaches past it), padded evenly, when all of it is on the screen. */
function padded(el: Box, ring: Box | null, vw: number, vh: number): Box | null {
  // A ring drawn past the screen's edge (round a bar along it) is pictured as far as the screen shows it.
  const shown = ring ? box(Math.max(0, ring.x), Math.max(0, ring.y), Math.min(vw, right(ring)), Math.min(vh, bottom(ring))) : null;
  const whole = shown && intersects(el, shown) ? union(el, shown) : el;
  if (whole.x < -0.5 || whole.y < -0.5 || right(whole) > vw + 0.5 || bottom(whole) > vh + 0.5) return null;
  // At the screen's edge the padding is what the screen has.
  return rounded(box(Math.max(0, whole.x - CROP.pad), Math.max(0, whole.y - CROP.pad), Math.min(vw, right(whole) + CROP.pad), Math.min(vh, bottom(whole) + CROP.pad)));
}

/** The element a step is pictured as, or `null` when the step has nothing to picture (no ring, no dialog). */
export function cropFor(scene: Scene): Crop | null {
  const { width: vw, height: vh } = scene.viewport;
  const ringed = scene.target && scene.ring ? union(scene.target, scene.ring) : (scene.target ?? scene.ring);
  // A dialog open over the ringed control is what the screen shows: the dialog is the picture.
  // (Judged by the ringed control: a ring drawn round the dialog itself reaches past it, and is still its subject.)
  const inDialog = (x: Box) => !!scene.dialog && contains(scene.dialog, scene.target && contains(x, scene.target) ? scene.target : x);
  if (scene.dialog) {
    const ring = ringed && scene.ring && inDialog(ringed) ? scene.ring : null;
    const b = padded(scene.dialog, ring, vw, vh) ?? padded(scene.dialog, null, vw, vh);
    if (b) return { box: b, font: smallest(scene.lines, b), alone: "dialog" };
  }
  if (!ringed) return null;
  const subject = scene.target ?? ringed;
  const ring = scene.ring;
  const fits = (b: Box) => b.width <= MAX.width && b.height <= MAX.height;
  // Every element round the subject that could be pictured whole: on the screen, unclipped, holding the subject.
  // The ring says what the step is about: drawn round more than the control (a heading and its words), the
  // element pictured holds all of it, or what the ring takes in beside the control would be blank paper.
  const ringShown = ring ? box(Math.max(0, ring.x), Math.max(0, ring.y), Math.min(vw, right(ring)), Math.min(vh, bottom(ring))) : null;
  const holdsRing = (a: Box) => !ringShown || contains(box(a.x - CROP.pad, a.y - CROP.pad, right(a) + CROP.pad, bottom(a) + CROP.pad), ringShown);
  const around = scene.ancestors
    .map((a, i) => ({ ...a, i, crop: a.clipped ? null : padded(a.box, ring, vw, vh) }))
    .filter((a) => a.crop && contains(a.box, subject, 2));
  const whole = around.some((a) => holdsRing(a.box)) ? around.filter((a) => holdsRing(a.box)) : around;
  const pick =
    whole.find((a) => a.card && a.box.width >= CROP.cardWidth && a.box.height >= CROP.cardHeight && fits(a.box)) ??
    whole.find((a) => a.box.width >= CROP.rowWidth && fits(a.box)) ??
    [...whole].reverse().find((a) => fits(a.box)) ??
    // Wider than prints legibly, the subject itself (a bar across the screen): whole, printed smaller.
    whole.find((a) => a.box.height <= MAX.height);
  if (pick?.crop) return { box: pick.crop, font: smallest(scene.lines, pick.crop), alone: pick.i };
  return null;
}

/** The size, in points, that text of `font` CSS pixels prints at when a crop `width` pixels wide is set on the page. */
export function printedPoints(font: number, width: number): number {
  return (font * printMmPerPx(width, font) * 72) / 25.4;
}

/**
 * Whether a step's crop could repeat the step before's (round five: 40): the same rectangle ("same"),
 * or one inside it ("inside") — in which case the step before's picture may already show all of it.
 * Whether it does is the pixels' to say (`tools/capture-shots.ts`), with the rings left out (`ringBands`).
 */
export function repeatOf(previous: Box, box: Box, slack = 6): "same" | "inside" | null {
  const same = Math.abs(previous.x - box.x) <= slack && Math.abs(previous.y - box.y) <= slack && Math.abs(right(previous) - right(box)) <= slack && Math.abs(bottom(previous) - bottom(box)) <= slack;
  if (same) return "same";
  return contains(previous, box, slack) ? "inside" : null;
}

/**
 * The bands round each ring, relative to `origin`, that a comparison of two pictures leaves out: the
 * ring's own line and a margin either side. A step that only moves the ring from one part of a
 * picture to another differs from the step before in these bands alone; one that changes what the
 * screen shows (a toggle turned, a field filled) differs elsewhere too, inside a ring included.
 */
export function ringBands(rings: (Box | null)[], origin: Box, band = 8): { outer: Box; inner: Box }[] {
  return rings.flatMap((r) =>
    r
      ? [
          {
            outer: { x: r.x - band - origin.x, y: r.y - band - origin.y, width: r.width + 2 * band, height: r.height + 2 * band },
            inner: { x: r.x + band - origin.x, y: r.y + band - origin.y, width: Math.max(0, r.width - 2 * band), height: Math.max(0, r.height - 2 * band) },
          },
        ]
      : [],
  );
}
