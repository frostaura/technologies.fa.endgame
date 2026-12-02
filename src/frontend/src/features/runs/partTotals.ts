/**
 * The figures a run's steps show, made to add up on screen (real-stack 3): every total is the sum of the figures shown under
 * it, each rounded as the console rounds credits (`formatNumber`: whole from 10, two decimals under it), never a separately
 * rounded raw sum that can be a hundredth (or a line) away from what the eye adds.
 */

/** A figure as `formatCredits` shows it. */
export function shownCredits(n: number): number {
  const abs = Math.abs(n);
  const rounded = abs >= 10 ? Math.round(abs) : Math.round(abs * 100) / 100;
  return Math.sign(n) * rounded;
}

/** Shown figures added up, free of float noise. */
export function addShown(values: readonly number[]): number {
  return Math.round(values.reduce((sum, v) => sum + shownCredits(v), 0) * 100) / 100;
}

export interface PartTotals {
  /** What the part's line shows as charged: its pieces' shown figures plus its own calls'. */
  charged: number;
  /** What the part's line shows as not charged, the same way. */
  free: number;
  /** The part's own calls, outside any piece of work: a line of its own when it shows, so the pieces and it add up. */
  own: number;
  /** What the part's own calls used that was not charged. */
  ownFree: number;
  /** Whether the part's figure includes lines indented under it that show figures of their own ("in all"). */
  includes: boolean;
}

/**
 * A part's totals from what its calls settled (`charged`, `free`) and the pieces of work under it, each with its own figures.
 * With no piece showing a figure the part's own figure stands alone; otherwise it is the sum of the pieces' shown figures and
 * the shown remainder, which the page draws as the part's own line.
 */
export function partTotals(charged: number, free: number, pieces: readonly { credits: number; freeCredits: number }[]): PartTotals {
  const priced = pieces.filter((p) => p.credits > 0 || p.freeCredits > 0);
  if (priced.length === 0) return { charged: shownCredits(charged), free: shownCredits(free), own: 0, ownFree: 0, includes: false };
  const piecesCharged = priced.reduce((n, p) => n + p.credits, 0);
  const piecesFree = priced.reduce((n, p) => n + p.freeCredits, 0);
  const own = shownCredits(Math.max(0, charged - piecesCharged));
  const ownFree = shownCredits(Math.max(0, free - piecesFree));
  return {
    charged: addShown([...priced.map((p) => p.credits), own]),
    free: addShown([...priced.map((p) => p.freeCredits), ownFree]),
    own,
    ownFree,
    includes: true,
  };
}
