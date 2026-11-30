import type { DerivedApproval } from "../runs/runModel";

/**
 * What declining does, said once (conversation 28): an approval's detail that already says it ("… If you decline,
 * nothing changes.") gives that sentence to the line under the buttons and keeps the rest; otherwise the line says what
 * declining does to the work.
 */
export function declineWords(detail: string | null, onDecline: DerivedApproval["onDecline"]): { detail: string | null; declining: string } {
  const said = detail ? /\s*(If you decline,[^]*?\.)\s*$/.exec(detail) : null;
  if (detail && said) return { detail: detail.slice(0, said.index).trim() || null, declining: said[1] ?? "" };
  return { detail, declining: onDecline === "stops" ? "Declining stops this work." : "Declining skips only this step; the work goes on without it." };
}
