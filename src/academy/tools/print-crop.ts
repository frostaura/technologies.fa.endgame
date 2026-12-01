import { PRINT_SHOT, printMmPerPx } from "../src/theme/tokens.ts";

/**
 * Where a step's print picture is cut from the screen (`make academy-shots`): the whole component
 * the step points at, never a slice of it. `capture-shots.ts` reads the screen in the browser (the
 * ringed control, its ancestors, every line of text); this decides the rectangle, so the rules can
 * be tested without one.
 *
 * - The subject is what the step rings: the ringed control and the ring drawn around it.
 * - Alone, where it can be: the card the subject sits in (or the open dialog) is pictured by itself —
 *   everything else on the screen hidden for the picture, the backdrop behind a dialog and any bar
 *   that sticks to the top included — with the same padding on every side (`alone`).
 * - The crop is the nearest enclosing card of a reasonable size (a bordered, shadowed or filled box,
 *   a list item, a section, a dialog), plus padding, grown to a minimum so a small card keeps its
 *   surroundings, kept inside the screen — and then brought in to what it shows, so empty ground
 *   beside or under the subject is never pictured (`trim`).
 * - A card wider or taller than a page can print legibly is not taken whole: the crop is then the
 *   control with its surroundings.
 * - No line of text and no box is cut: an edge that crosses one moves in to leave it out, or, where
 *   that would cut the subject, out to take it in.
 * - With no ring, or a dialog open over the ringed control: the open dialog, else the page's main region from its top left, as much of it as
 *   prints legibly.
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
  /** The target's ancestors, innermost first, and whether each reads as a card. */
  ancestors: { box: Box; card: boolean }[];
  /** An open dialog or sheet, topmost. */
  dialog: Box | null;
  /** The page's main region. */
  main: Box | null;
  lines: Line[];
  /** Every bordered or shadowed box on the screen (cards, fields, buttons): an edge never runs through one. */
  boxes?: Box[];
}

export interface Crop {
  box: Box;
  /** The smallest font, in CSS pixels, of the text wholly inside the crop (0 with none). */
  font: number;
  /**
   * Pictured alone: the open dialog, or the ancestor (its index in `Scene.ancestors`) whose card the
   * crop is — the capture hides everything but it and the ring. Absent, the crop shows the screen
   * around the subject, with any bar that sticks over it hidden.
   */
  alone?: "dialog" | number;
  /**
   * The edges ("t", "r", "b", "l") the crop cuts through a line of words or a box it could not take
   * in whole (a band wider than prints legibly, a card taller than the screen): the print fades the
   * picture out on that side, so the cut reads as "it goes on" rather than a slice. Absent, nothing is cut.
   */
  cut?: string;
}

export const CROP = {
  /** Breathing room around the card. */
  pad: 24,
  /** Never smaller than this: a small card keeps enough of its screen to be found again. */
  minWidth: 360,
  minHeight: 160,
  /** A card smaller than this is a control, not a component: the next card out is taken. */
  cardWidth: 160,
  cardHeight: 56,
  /** An edge takes in a line or box it crosses when that moves it no further than this; further, it leaves it out. */
  near: 96,
  /** The even margin round a card pictured alone: it sits on plain paper, so less is needed than round a piece of the screen. */
  alonePad: 16,
  /** A card pictured alone is at least this big: a smaller one is a row or a control, and the next card out says more. */
  aloneWidth: 240,
  aloneHeight: 96,
  /**
   * The least a picture is, however little it shows (round six, academy 38: a thin strip of a
   * wordmark said nothing): trimming to what is shown stops here, and a crop smaller than this is
   * grown back round its subject, so every picture carries enough of its screen to be recognised.
   */
  floorWidth: 280,
  floorHeight: 80,
} as const;

/** The widest and tallest crop, in CSS pixels, whose smallest console text still prints at the minimum size across the page. */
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

function clampToScreen(b: Box, vw: number, vh: number): Box {
  const width = Math.min(b.width, vw);
  const height = Math.min(b.height, vh);
  return { x: Math.max(0, Math.min(vw - width, b.x)), y: Math.max(0, Math.min(vh - height, b.y)), width, height };
}

/** A span of `size` around `[from, to]`, centred on it unless `focus` must stay inside: then shifted just enough to hold it. */
function span(from: number, to: number, size: number, focus: [number, number]): [number, number] {
  let start = (from + to) / 2 - size / 2;
  if (focus[0] < start) start = focus[0] - CROP.pad;
  if (focus[1] > start + size) start = focus[1] + CROP.pad - size;
  return [start, start + size];
}

/**
 * Moves each edge that crosses a line of text or a box (a card, a field, a button) so nothing is cut:
 * in, to leave it out, when that does not cut into `keep`; else out, to take it in whole. A box that
 * runs past both opposite edges is the ground the crop sits on, and is not moved for.
 */
export function snap(crop: Box, lines: Line[], keep: Box, vw: number, vh: number, boxes: Box[] = []): Box {
  // Boxes first, then text: where the two disagree, a line of text is never the one cut.
  // Text last, and only ever left out (unless that cuts the subject): what the boxes took in stays, nothing more creeps in.
  const words = joinLines(lines);
  return snapText(boxes.length ? snapTo(crop, boxes, keep, vw, vh, true) : crop, words, keep, vw, vh);
}

/**
 * The last word on the edges: a line of text the crop cuts is left out, past whichever edge loses
 * the least picture — a line beside the subject by moving a side, one above or below it by moving
 * the top or the foot — or, where every way out would cut the subject, taken in whole.
 */
function snapText(crop: Box, lines: Line[], keep: Box, vw: number, vh: number): Box {
  let c = crop;
  const given = new Set<Line>();
  for (let round = 0; round < 24; round++) {
    const cut = lines.find((l) => !given.has(l) && intersects(c, l) && !contains(c, l, 0.5));
    if (!cut) break;
    const options: Box[] = [];
    if (bottom(cut) + 2 <= keep.y) options.push(box(c.x, bottom(cut) + 2, right(c), bottom(c)));
    if (cut.y - 2 >= bottom(keep)) options.push(box(c.x, c.y, right(c), cut.y - 2));
    if (right(cut) + 2 <= keep.x) options.push(box(right(cut) + 2, c.y, right(c), bottom(c)));
    if (cut.x - 2 >= right(keep)) options.push(box(c.x, c.y, cut.x - 2, bottom(c)));
    const fair = options.filter((o) => o.width > 0 && o.height > 0).sort((a, b) => b.width * b.height - a.width * a.height);
    // A line wider or taller than any crop, or running off the screen, cannot be taken in whole: it is let be.
    if (!fair[0] && (cut.width > MAX.width || cut.height > MAX.height || cut.x < 0 || cut.y < 0 || right(cut) > vw || bottom(cut) > vh)) {
      given.add(cut);
      continue;
    }
    c = fair[0] ?? box(Math.max(0, Math.min(c.x, cut.x - 4)), Math.max(0, Math.min(c.y, cut.y - 2)), Math.min(vw, Math.max(right(c), right(cut) + 4)), Math.min(vh, Math.max(bottom(c), bottom(cut) + 2)));
  }
  return c;
}

/** Words on one line set as separate pieces of text (a link, a breakable address) are one line: an edge may not fall between them. */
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

function snapTo(crop: Box, things: Box[], keep: Box, vw: number, vh: number, takeNear: boolean): Box {
  let [l, t, r, b] = [crop.x, crop.y, right(crop), bottom(crop)];
  /**
   * Out, to take the thing in, when that is a small step and the crop still prints legibly; else
   * in, to leave it out, unless that cuts the subject; else out after all.
   */
  const decide = (step: number, size: number, max: number, inAllowed: boolean, whole: boolean): "out" | "in" => (takeNear && whole && step <= CROP.near && size + step <= max) || !inAllowed ? "out" : "in";
  for (let round = 0; round < 12; round++) {
    let moved = false;
    const move = (next: number, edge: number) => {
      if (next !== edge) moved = true;
      return next;
    };
    for (const thing of things) {
      const [tl, tt, tr, tb] = [thing.x, thing.y, right(thing), bottom(thing)];
      if (!(tl < r && tr > l && tt < b && tb > t)) continue;
      // Too big to take in whole, or running off the screen: the ground the crop sits on.
      const tallGround = thing.height > MAX.height || tt < 0 || tb > vh;
      const wideGround = thing.width > MAX.width || tl < 0 || tr > vw;
      const [top, foot, left, end] = [tt < t && tb > t, tb > b && tt < b, tl < l && tr > l, tr > r && tl < r];
      // A thing cut across the other way cannot be shown whole: it is better left out.
      const wholeAcross = !wideGround && !(left && end);
      const wholeDown = !tallGround && !(top && foot);
      if (!tallGround && top && !foot) t = move(decide(t - tt + 4, b - t, MAX.height, tb + 2 <= keep.y, wholeAcross) === "out" ? Math.max(0, tt - 4) : tb + 2, t);
      if (!tallGround && foot && !top) b = move(decide(tb + 4 - b, b - t, MAX.height, tt - 2 >= bottom(keep), wholeAcross) === "out" ? Math.min(vh, tb + 4) : tt - 2, b);
      if (!wideGround && left && !end) l = move(decide(l - tl + 4, r - l, MAX.width, tr + 2 <= keep.x, wholeDown) === "out" ? Math.max(0, tl - 4) : tr + 2, l);
      if (!wideGround && end && !left) r = move(decide(tr + 4 - r, r - l, MAX.width, tl - 2 >= right(keep), wholeDown) === "out" ? Math.min(vw, tr + 4) : tl - 2, r);
    }
    if (!moved) break;
  }
  return box(Math.max(0, l), Math.max(0, t), Math.min(vw, r), Math.min(vh, b));
}

/** The card a step's picture is cut around: the innermost card of a reasonable size that holds the subject, when it fits on paper. */
export function cardFor(subject: Box, ancestors: Scene["ancestors"]): Box | null {
  const card = ancestors.find((a) => a.card && a.box.width >= CROP.cardWidth && a.box.height >= CROP.cardHeight && contains(a.box, subject));
  return card ? card.box : null;
}

/** The crop of a card pictured alone: the card (and the ring, where it reaches past it) with even padding, when that is on the screen and prints legibly. */
function aloneBox(card: Box, ring: Box | null, vw: number, vh: number): Box | null {
  // The ring round the subject is pictured whole, never cut by the picture's edge (round six, academy
  // 35: a dialog's ring left open at the foot): a card whose ring will not fit is not pictured alone.
  const whole = ring && intersects(card, ring) ? union(card, ring) : card;
  const padded = box(whole.x - CROP.alonePad, whole.y - CROP.alonePad, right(whole) + CROP.alonePad, bottom(whole) + CROP.alonePad);
  if (whole.x < 0 || whole.y < 0 || right(whole) > vw || bottom(whole) > vh) return null;
  if (whole.width > MAX.width || whole.height > MAX.height) return null;
  // Kept on the screen: at its edge the padding is what the screen has.
  return box(Math.max(0, padded.x), Math.max(0, padded.y), Math.min(vw, right(padded)), Math.min(vh, bottom(padded)));
}

/** The smallest font of the text inside a box. */
function smallest(lines: Line[], within: Box): number {
  const inside = lines.filter((l) => contains(within, l) && l.font > 0);
  return inside.length ? Math.min(...inside.map((l) => l.font)) : 0;
}

export function cropFor(input: Scene): Crop {
  let scene = input;
  const { width: vw, height: vh } = scene.viewport;
  const screen = box(0, 0, vw, vh);
  const ringed = scene.target && scene.ring ? union(scene.target, scene.ring) : (scene.target ?? scene.ring);
  // A dialog open over the ringed control is what the screen shows: the dialog is the picture.
  // (Judged by the ringed control: a ring drawn round the dialog itself reaches past it, and is still its subject.)
  const inDialog = (x: Box) => !!scene.dialog && contains(scene.dialog, scene.target && contains(x, scene.target) ? scene.target : x);
  const subject = ringed && scene.dialog && !inDialog(ringed) ? null : ringed;
  const fits = (c: Box) => c.width <= MAX.width && c.height <= MAX.height;
  // Alone where it can be: the open dialog, else the innermost card of a real size around the subject.
  if (scene.dialog && (!subject || inDialog(subject))) {
    const alone = aloneBox(scene.dialog, subject && scene.ring ? scene.ring : null, vw, vh);
    if (alone) return withCut({ box: rounded(alone), font: smallest(scene.lines, alone), alone: "dialog" }, scene);
  } else if (subject) {
    const at = scene.ancestors.findIndex((a) => a.card && a.box.width >= CROP.aloneWidth && a.box.height >= CROP.aloneHeight && contains(a.box, scene.target ?? subject, 2) && fits(a.box));
    const card = at >= 0 ? scene.ancestors[at] : undefined;
    const alone = card ? aloneBox(card.box, scene.ring, vw, vh) : null;
    if (alone) return withCut({ box: rounded(alone), font: smallest(scene.lines, alone), alone: at }, scene);
  }
  // Under a dialog the page is a dimmed backdrop: only what is inside the dialog keeps the crop's edges off it.
  if (scene.dialog && (!subject || inDialog(subject))) {
    const dialog = scene.dialog;
    scene = { ...scene, lines: scene.lines.filter((l) => contains(dialog, l)), boxes: (scene.boxes ?? []).filter((x) => contains(dialog, x)) };
  }
  let focus: Box;
  if (subject) {
    // The card when it fits on paper; else the control itself, with its surroundings.
    // A card the screen's edge cuts is taken as far as it shows.
    const card = cardFor(subject, scene.ancestors);
    const shown = card ? clampToScreen(box(Math.max(0, card.x), Math.max(0, card.y), Math.min(vw, right(card)), Math.min(vh, bottom(card))), vw, vh) : null;
    focus = clampToScreen(shown && fits(shown) ? shown : subject, vw, vh);
  } else {
    // No ring: the open dialog; else the page from its top left, as much as prints legibly.
    let region = clampToScreen(scene.dialog ?? scene.main ?? screen, vw, vh);
    // A page too big to print whole whose words sit in a smaller block (a card centred on the screen): that block.
    const words = joinLines(scene.lines).filter((l) => contains(region, l));
    if (!fits(region) && words.length) {
      const text = words.reduce((u, l) => union(u, l), words[0] as Box);
      const held = (scene.boxes ?? []).filter((x) => contains(x, text) && contains(region, x) && fits(x)).sort((a, b) => a.width * a.height - b.width * b.height)[0];
      if (fits(held ?? text)) region = held ?? text;
    }
    focus = fits(region) ? region : box(region.x, region.y, region.x + Math.min(region.width, CROP.minWidth), region.y + Math.min(region.height, CROP.minHeight));
    if (!fits(region)) {
      const window = clampToScreen(box(region.x, region.y, region.x + MAX.width, region.y + MAX.height), vw, vh);
      return finish(window, focus, scene, vw, vh);
    }
  }
  // A subject wider or taller than prints legibly (a whole band, a whole panel): from where it starts,
  // as much as prints; only its first corner must stay whole, so what crosses the far edges is left out.
  const oversized = focus.width > MAX.width - 2 * CROP.pad || focus.height > MAX.height - 2 * CROP.pad;
  focus = box(focus.x, focus.y, focus.x + Math.min(focus.width, MAX.width - 2 * CROP.pad), focus.y + Math.min(focus.height, MAX.height - 2 * CROP.pad));
  const corner = box(focus.x, focus.y, focus.x + Math.min(focus.width, CROP.minWidth), focus.y + Math.min(focus.height, CROP.minHeight));
  const width = Math.min(MAX.width, vw, Math.max(CROP.minWidth, focus.width + 2 * CROP.pad));
  const height = Math.min(MAX.height, vh, Math.max(CROP.minHeight, focus.height + 2 * CROP.pad));
  const [x0, x1] = span(focus.x, right(focus), width, [focus.x, right(focus)]);
  const [y0, y1] = span(focus.y, bottom(focus), height, [focus.y, bottom(focus)]);
  return finish(clampToScreen(box(x0, y0, x1, y1), vw, vh), oversized ? corner : focus, scene, vw, vh);
}

const screenBox = (vw: number, vh: number) => box(0, 0, vw, vh);
const rounded = (b: Box) => box(Math.floor(b.x), Math.floor(b.y), Math.ceil(right(b)), Math.ceil(bottom(b)));

/**
 * Takes in no empty ground: each edge comes in to the padding round what the crop actually shows —
 * its subject, and every line and box wholly inside it — so a small control's picture is not grown
 * into a blank band of page below or beside it. Only ever in, never out.
 */
export function trim(crop: Box, keep: Box, scene: Pick<Scene, "lines" | "boxes">): Box {
  const shown = [keep, ...scene.lines, ...(scene.boxes ?? [])].filter((t) => t.width > 0 && t.height > 0 && contains(crop, t, 0.5));
  if (!shown.length) return crop;
  const held = shown.reduce((u, t) => union(u, t));
  return box(Math.max(crop.x, held.x - CROP.pad), Math.max(crop.y, held.y - CROP.pad), Math.min(right(crop), right(held) + CROP.pad), Math.min(bottom(crop), bottom(held) + CROP.pad));
}

/** Grows a crop smaller than the floor back round what it keeps, within `room` (never past the screen). */
export function floored(crop: Box, keep: Box, room: Box, vw: number, vh: number): Box {
  if (crop.width >= CROP.floorWidth && crop.height >= CROP.floorHeight) return crop;
  const grow = (from: number, to: number, size: number, lo: number, hi: number): [number, number] => {
    if (to - from >= size) return [from, to];
    const mid = (from + to) / 2;
    let start = Math.max(lo, mid - size / 2);
    const end = Math.min(hi, start + size);
    start = Math.max(lo, end - size);
    return [Math.min(start, from), Math.max(end, to)];
  };
  const [x0, x1] = grow(crop.x, right(crop), CROP.floorWidth, Math.max(0, Math.min(room.x, keep.x)), Math.min(vw, Math.max(right(room), right(keep))));
  const [y0, y1] = grow(crop.y, bottom(crop), CROP.floorHeight, Math.max(0, Math.min(room.y, keep.y)), Math.min(vh, Math.max(bottom(room), bottom(keep))));
  return box(x0, y0, x1, y1);
}

function finish(placed: Box, focus: Box, scene: Scene, vw: number, vh: number): Crop {
  const keep = box(Math.max(placed.x, focus.x), Math.max(placed.y, focus.y), Math.min(right(placed), right(focus)), Math.min(bottom(placed), bottom(focus)));
  const trimmed = trim(snap(placed, scene.lines, keep, vw, vh, scene.boxes ?? []), keep, scene);
  // Too little to recognise: grown back to the floor inside the screen around it, then held off any line or box it would now cut.
  const grown = floored(trimmed, keep, screenBox(vw, vh), vw, vh);
  const snapped = rounded(grown === trimmed ? trimmed : snap(grown, scene.lines, keep, vw, vh, scene.boxes ?? []));
  const inside = scene.lines.filter((l) => contains(snapped, l) && intersects(snapped, l) && l.font > 0);
  return withCut({ box: snapped, font: inside.length ? Math.min(...inside.map((l) => l.font)) : 0 }, scene);
}

/**
 * The edges a crop cuts something on: a line of words, or a box (a card, a field, a button), that
 * crosses the edge — starting inside the crop and running on past it. Ground the crop sits on (a
 * box that runs past both opposite edges) is not cut on those two edges; a line is cut wherever it
 * crosses. A crop pictured alone sits on plain paper: only its own card's contents are judged.
 */
export function cutEdges(box: Box, scene: Pick<Scene, "lines" | "boxes">): string {
  const over = 2;
  const [l, t, r, b] = [box.x, box.y, right(box), bottom(box)];
  const edges = new Set<string>();
  const judge = (thing: Box, isLine: boolean) => {
    if (!intersects(box, thing)) return;
    const [tl, tt, tr, tb] = [thing.x, thing.y, right(thing), bottom(thing)];
    const across = tl < l - over && tr > r + over;
    const down = tt < t - over && tb > b + over;
    if (isLine || !across) {
      if (tl < l - over && tr > l + over) edges.add("l");
      if (tr > r + over && tl < r - over) edges.add("r");
    }
    if (isLine || !down) {
      if (tt < t - over && tb > t + over) edges.add("t");
      if (tb > b + over && tt < b - over) edges.add("b");
    }
  };
  for (const line of joinLines(scene.lines)) judge(line, true);
  for (const x of scene.boxes ?? []) judge(x, false);
  return ["t", "r", "b", "l"].filter((e) => edges.has(e)).join("");
}

function withCut(crop: Crop, scene: Scene): Crop {
  // Pictured alone, everything outside the card is hidden: only what lies inside its card can be cut.
  const card = crop.alone === undefined ? null : crop.alone === "dialog" ? scene.dialog : (scene.ancestors[crop.alone]?.box ?? null);
  const judged = card ? { lines: scene.lines.filter((x) => intersects(card, x)), boxes: (scene.boxes ?? []).filter((x) => contains(card, x)) } : scene;
  const cut = cutEdges(crop.box, judged);
  return cut ? { ...crop, cut } : crop;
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
