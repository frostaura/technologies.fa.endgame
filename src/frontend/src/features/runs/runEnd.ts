import type { BadgeTone } from "@/components/ui/badge";
import { answerWord, EXPIRED, type DerivedPlan } from "./runModel";
import { PART_START } from "./timeline";

/** How work's end is said on its page: the plan's state once it ended, where failed work stopped, a declined conversation. */

/** Whether a conversation asked for something and every answer it got was a decline (so nothing it asked for was done). */
export function conversationDeclined(approvals: readonly { answer: string | null }[]): boolean {
  const answered = approvals.filter((a) => a.answer !== null && a.answer !== EXPIRED);
  return answered.length > 0 && answered.every((a) => answerWord(a.answer) === "declined");
}

/**
 * Where failed work stopped when every part of its plan had passed: the stage after the parts it was in (its review), or
 * null when a part itself did not pass (that part says so) or the plan has no parts.
 */
export function stoppedAfterParts(plan: DerivedPlan, sections: readonly { key: string; heading: string }[] | null): string | null {
  if (plan.items.length === 0 || plan.items.some((i) => i.result !== "passed")) return null;
  const last = sections?.at(-1);
  return last && !plan.items.some((i) => i.id === last.key) && last.key !== PART_START ? last.heading : "Review and finish";
}

/**
 * The plan's own state: agreed, or proposed while the work waits on it — and once the work has ended without it being agreed,
 * no longer "Proposed" (a declined plan read as still waiting beside "Declined by you", desktop 2).
 */
export function planState(plan: Pick<DerivedPlan, "accepted">, terminal: boolean): { label: string; tone: BadgeTone } {
  if (plan.accepted) return { label: "Agreed", tone: "good" };
  return terminal ? { label: "Not agreed", tone: "neutral" } : { label: "Proposed", tone: "info" };
}

/**
 * Whether work that finished did not do what it was asked because the owner declined it: a conversation whose every ask was
 * declined, or any work whose answered asks were all declined and one of them stopped it (real-stack 12: "making the app
 * public was not done" under a green "Finished").
 */
export function askDeclinedEnd(kind: string, approvals: readonly { answer: string | null; onDecline?: "continues" | "stops" }[]): boolean {
  if (!conversationDeclined(approvals)) return false;
  return kind === "conversation" || approvals.some((a) => a.answer !== null && a.answer !== EXPIRED && answerWord(a.answer) === "declined" && a.onDecline === "stops");
}

/** The earlier of a run's own start and its first event's time: no step is ever shown before the work began (real-stack 8). */
export function firstAt(startedAt: string, events: readonly { at: string }[]): string {
  const first = events[0]?.at;
  return first && Date.parse(first) < Date.parse(startedAt) ? first : startedAt;
}
