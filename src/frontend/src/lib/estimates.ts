import type { Estimates } from "@/store/types";
import { NO_VALUE } from "@/components/ui/stat";
import { formatNumber, plural } from "./format";

/**
 * How far off the estimates usually are, and which way (ARCH-004 `estimates`): the typical gap is the median, across
 * scored pieces, of (cost − estimate) / estimate. "Usually 84% under the estimate" means the work usually cost far less
 * than it was estimated at; "usually within 3%" that it landed close. "Usually" needs a few pieces behind it: below
 * the control plane's `enoughToSay` it says how few were scored — one piece 60% over is that piece, not a habit
 * (real-stack 7 #10).
 */
export function estimateHeadline(e: Estimates): string {
  if (!enoughToSay(e)) return `Only ${plural(e.pieces, "piece")} of work scored so far`;
  if (e.typicalGapPercent === null || e.typically === null) return `${formatNumber(e.withinPercent)}% came within 10%`;
  const gap = Math.round(Math.abs(e.typicalGapPercent));
  return e.typically === "within" ? `Usually within ${formatNumber(Math.max(1, gap))}%` : `Usually ${formatNumber(gap)}% ${e.typically} the estimate`;
}

/** Whether there are enough scored pieces to say what is usual: the control plane's word (`EstimatesView.EnoughToSay`). */
export function enoughToSay(e: Pick<Estimates, "enoughToSay">): boolean {
  return e.enoughToSay;
}

/**
 * The same, as a figure short enough for a figure tile ("53% under"); the sentence goes in its caption. With too few
 * pieces to say what is usual, no figure ("—"): the caption says how few ({@link estimateHeadline}).
 */
export function estimateFigure(e: Estimates): string {
  if (!enoughToSay(e)) return NO_VALUE;
  if (e.typicalGapPercent === null || e.typically === null) return `${formatNumber(e.withinPercent)}%`;
  const gap = Math.round(Math.abs(e.typicalGapPercent));
  return e.typically === "within" ? `±${formatNumber(Math.max(1, gap))}%` : `${formatNumber(gap)}% ${e.typically}`;
}

/**
 * What a figure tile can say before there are enough pieces to say what is usual (real-stack 8 #27): how many of the
 * pieces scored so far came within 10% of their estimate ("1 of 2"), never a bare "—" beside a sentence that knows more.
 * Its caption is {@link FEW_CAPTION}.
 */
export function estimateFewFigure(e: Estimates): string {
  return `${formatNumber(Math.max(0, e.pieces - e.under - e.over))} of ${formatNumber(e.pieces)}`;
}

/** The caption under {@link estimateFewFigure}. */
export const FEW_CAPTION = "Came within 10%; too few to say what is usual";

/** How many pieces came close, and how many cost less or more than estimated. */
export function estimateSpread(e: Estimates): string {
  const close = Math.max(0, e.pieces - e.under - e.over);
  const landed = close === 0 ? "None came within 10% of its estimate" : `${formatNumber(close)} of ${plural(e.pieces, "piece")} came within 10% of the estimate`;
  return `${landed}; ${formatNumber(e.under)} cost less, ${formatNumber(e.over)} more.`;
}

/**
 * Below this many credits an estimate is too small to measure a run against: a percentage of it says nothing
 * ("217% of 0.05") and must never raise a red alarm (ARCH-011).
 */
export const ESTIMATE_FLOOR = 1;

/** Within 10% of its estimate, either way: the one test of "as estimated" (`ReadModels.EstimateTolerance`). */
export function withinTolerance(estimate: number, actual: number): boolean {
  return Math.abs(actual - estimate) <= 0.1 * estimate;
}

/**
 * A finished piece against an estimate under {@link ESTIMATE_FLOOR}, where a percentage says nothing: "Under 1 credit, as
 * estimated" only within 10% of it ("As estimated" when it still came to a credit or more), otherwise the real pair —
 * "Estimated 0.03, cost 0.05". `lead` is the pair's first word, capitalised or not for the sentence it sits in.
 */
export function smallEstimate(estimate: number, actual: number, lead: "Estimated" | "estimated"): string {
  if (withinTolerance(estimate, actual)) {
    const said = actual < ESTIMATE_FLOOR ? "under 1 credit, as estimated" : "as estimated";
    return lead === "Estimated" ? `${said.charAt(0).toUpperCase()}${said.slice(1)}` : said;
  }
  return `${lead} ${formatNumber(estimate)}, cost ${formatNumber(actual)}`;
}

/**
 * What a run, part or step has spent, set against its estimate — the one rule for every "Spent" figure:
 *
 * - finished work says "Spent", with no bar; work under way says "Spent so far", with a bar;
 * - against an estimate under {@link ESTIMATE_FLOOR}, no percentage and no bar: finished within 10% of it, "Under 1 credit,
 *   as estimated"; finished further from it, the real pair, "Estimated 0.03, cost 0.05" — "as estimated" beside a cost 67%
 *   over is untrue (real-stack 7 #9); under way, "Estimated 0.03";
 * - otherwise the true percentage ("130% of the 12 estimated"); the bar turns to the attention colour only above
 *   100% of a real estimate.
 */
export function spentAgainst(spent: number, estimate: number | null, finished: boolean): {
  label: "Spent" | "Spent so far";
  value: string;
  caption: string;
  meter: { value: number; label: string; tone: "primary" | "bad" } | null;
  over: boolean;
} {
  const label = finished ? "Spent" : "Spent so far";
  const value = formatNumber(spent);
  if (estimate === null) return { label, value, caption: "No estimate was made", meter: null, over: false };
  if (estimate < ESTIMATE_FLOOR) return { label, value, caption: finished ? smallEstimate(estimate, spent, "Estimated") : `Estimated ${formatNumber(estimate)}`, meter: null, over: false };
  const pct = Math.max(0, Math.round((spent / estimate) * 100));
  const over = pct > 100;
  const caption = `${pct}% of the ${formatNumber(estimate)} estimated`;
  return { label, value, caption, over, meter: finished ? null : { value: Math.min(100, pct), label: caption, tone: over ? "bad" : "primary" } };
}
