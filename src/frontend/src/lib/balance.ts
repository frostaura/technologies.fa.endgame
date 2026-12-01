import type { Credits } from "@/store/types";

/**
 * The balance's state, the one rule the header's dot and the Credits page's hero both read (console-desktop 6 #30 —
 * the dot stayed green at 38 credits while the page said "it runs out within the month"):
 * - `never`: an organisation never topped up (grey);
 * - `limit`: at or below zero with nothing left to spend, or at or below zero at all (red);
 * - `runs-out`: above zero, but at the last 30 days' pace it runs out within the month (amber);
 * - `room`: room to spend (green).
 */
export type BalanceState = "never" | "limit" | "runs-out" | "room";

export function balanceState(c: Pick<Credits, "balance" | "available" | "monthsLeftAtPace"> & { neverToppedUp?: boolean }): BalanceState {
  if (c.neverToppedUp) return "never";
  if (c.balance <= 0 || c.available <= 0) return "limit";
  if (c.monthsLeftAtPace !== null && c.monthsLeftAtPace !== undefined && c.monthsLeftAtPace < 1) return "runs-out";
  return "room";
}

/** The dot's fill for each state: the status tones, never a tinted pill (ARCH-011). */
export const BALANCE_DOT: Record<BalanceState, string> = {
  never: "bg-ink-muted",
  limit: "bg-attention-text",
  "runs-out": "bg-warn",
  room: "bg-success",
};

/** What a screen reader hears after the figure; nothing for room to spend. */
export const BALANCE_SAID: Record<BalanceState, string | null> = {
  never: "never topped up",
  limit: "at or below zero",
  "runs-out": "runs out within the month",
  room: null,
};
