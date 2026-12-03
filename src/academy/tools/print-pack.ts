/**
 * Fills the print version's pages (`tools/render-pdf.ts`): a block that must not split (a step's
 * words with its picture, a branch with its picture, a flow's heading with its first step) and that
 * Chromium moved to the next page, leaving a hole on the page before, has its picture drawn a little
 * smaller — by as little as lets it stay — when that costs no more than `SHRINK_FLOOR` of the
 * picture's size (`BIG_HOLE_FLOOR` where the hole would be more than a third of a page). A block that would need more moves on whole, its caption with it. A block of code
 * moves whole to the next page when it fits there (`break-inside: avoid`), unless that leaves more
 * than `CODE_HOLE` of a page empty: then it runs on across the page, saying so first.
 *
 * The positions are the printer's own, not a model of it: a first render marks every block as a
 * link target, and Chromium writes each target's page and place on it into the PDF (`targets` in
 * render-pdf.ts reads them back). Only the heights are measured in the page. A picture drawn
 * smaller moves what follows up, so a later decision made on the first render's positions may turn
 * out unneeded; it is never harmful — that block then simply fits.
 */

export interface Placed {
  /** The page it starts on (1-based) and its top on that page, in CSS pixels from the page's top edge. */
  page: number;
  top: number;
  /** Its height, and its picture's (a block with exactly one picture), in CSS pixels. */
  height: number;
  picture?: number;
  /** How far below the block before it this one starts in the long column, in CSS pixels. */
  after: number;
  /** A block of code: it moves whole to the next page when it fits there, unless that leaves too big a hole. */
  code?: boolean;
}

/** The least a picture is drawn at to fill a page: 85 % of its size keeps its smallest words readable. */
export const SHRINK_FLOOR = 0.85;
/**
 * Where moving the block would leave more than `BIG_HOLE` of a page empty, a picture may be drawn as
 * small as this: its smallest words, set at 7.5 pt, print at 5.6 pt — still read, where a page a
 * third empty is a defect every reader sees.
 */
export const BIG_HOLE_FLOOR = 0.75;
export const BIG_HOLE = 0.35;
/**
 * Where moving it would leave a page under 60% full — a defect the print check refuses — a picture
 * may be drawn smaller still, to this: it is captured at over 200 dpi at its full size, so drawn
 * smaller it only grows sharper, and its words stay legible at 4 pt and more (round seven, academy 37).
 */
export const HOLE_FLOOR = 0.55;
export const HOLE = 0.4;
/** What a filled page keeps spare, in CSS pixels: the measure and the printer differ by a line's rounding here and there. */
export const SLACK = 12;
/** Two blocks this close in the long column follow each other directly (only margins between them); further apart, other content sits between. */
export const ADJACENT = 48;

/** The page's content box, in CSS pixels from its top edge (A4 with the `@page` margins of src/index.css). */
export interface PageBox {
  top: number;
  bottom: number;
}

/**
 * The page's content box as this printer set it: its top read off where the blocks landed — the highest a block started
 * on any page past the cover, among the five highest, so one odd block cannot move it — and its foot the page's content
 * height below that top (A4 less its `@page` margins).
 *
 * The foot was read off the blocks too, the lowest five a block ended, which only a block that ends on its own page can
 * tell: blocks of code that run on across a page (the operator flows' long terminals) end on the next page, below it, and
 * put the foot 53 px too low, so a block that could not fit was judged to fit, its picture was never drawn smaller, and
 * Chromium moved it whole, leaving the page before half empty (round nine: page 58 of the academy, 49 % full in NOTE-03);
 * and in a short document few pages are full, so the lowest five ends sat above the foot. The printer fills a page to its
 * content height (the academy's full pages end within 2 px of it), so that is the foot.
 * `content` is the page's content height in CSS pixels and its top from the page's edge.
 */
export function contentBox(blocks: Pick<Placed, "page" | "top">[], content: { top: number; height: number }): PageBox {
  const starts = blocks.filter((p) => p.page > 1).map((p) => p.top).sort((x, y) => x - y);
  const top = Math.max(0, Math.min(content.top, (starts[4] ?? content.top) - 2));
  return { top, bottom: top + content.height };
}

/** A block of code moved whole may leave at most this share of a page empty; past it, it runs on across the page with its cue. */
export const CODE_HOLE = 0.25;

export interface Filling {
  /** Block index → the scale its picture prints at. */
  shrink: Record<number, number>;
  /** Block indexes of code that runs on across a page (with its cue) rather than leave a hole. */
  runOn: number[];
}

export function fill(blocks: Placed[], box: PageBox, floor = SHRINK_FLOOR, slack = SLACK): Filling {
  const out: Record<number, number> = {};
  const runOn: number[] = [];
  for (let i = 1; i < blocks.length; i++) {
    const b = blocks[i];
    const prev = blocks[i - 1];
    if (!b || !prev || (!b.picture && !b.code)) continue;
    // Moved to the next page: it starts that page, straight after the block before it on the page before.
    if (b.page !== prev.page + 1 || b.top > box.top + slack || b.after > ADJACENT) continue;
    const hole = box.bottom - (prev.top + prev.height) - Math.max(0, b.after);
    if (hole <= 0) continue;
    if (b.code) {
      if (hole > CODE_HOLE * (box.bottom - box.top) && b.height > hole) runOn.push(i);
      continue;
    }
    if (!b.picture) continue;
    const need = b.height - hole + slack;
    const scale = (b.picture - need) / b.picture;
    const page = box.bottom - box.top;
    const least = hole > HOLE * page ? Math.min(floor, HOLE_FLOOR) : hole > BIG_HOLE * page ? Math.min(floor, BIG_HOLE_FLOOR) : floor;
    if (scale >= least && scale < 1) out[i] = Math.floor(scale * 1000) / 1000;
  }
  return { shrink: out, runOn };
}
