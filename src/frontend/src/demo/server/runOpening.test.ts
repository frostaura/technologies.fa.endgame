import { describe, expect, it } from "vitest";
import type { RunEvent } from "@/store/types";
import { buildWorld, SCENARIOS } from "../world/scenarios";
import "../host";
import { advance } from "./engine";
import { answerApproval } from "./routes/work";
import type { World } from "./world";

/**
 * Every run's "Step by step" opens in one order (final review N1/N2): the estimate, then — when the start checkpoint asks —
 * "Asked for your approval" and its answer, and only then "Work started". A start the owner declined never started.
 */

const START_ASK = /^Start this work\?/;

/** What is out of order in one run's log, or null. */
export function openingOutOfOrder(events: RunEvent[]): string | null {
  const types = events.map((e) => e.type);
  const started = types.indexOf("run.started");
  const estimate = types.indexOf("estimate.made");
  const asks = events.filter((e) => e.type === "approval.requested" && START_ASK.test(String(e.payload.question ?? e.payload.title ?? "")));
  const ids = new Set(asks.map((e) => String(e.payload.approvalId)));
  const answers = events.filter((e) => e.type === "approval.answered" && ids.has(String(e.payload.approvalId)));
  const declined = answers.some((e) => e.payload.answer === "rejected");
  if (declined && started >= 0) return "a start the owner declined still says “Work started”";
  if (started < 0) return null;
  if (estimate >= 0 && estimate > started) return "“Work started” comes before “Estimated the cost”";
  for (const e of [...asks, ...answers]) if (events.indexOf(e) > started) return `“Work started” comes before ${e.type === "approval.requested" ? "“Asked for your approval”" : "“You answered”"}`;
  // The start's own wait for budget; a build that waits once its plan is re-estimated (BLD-05, RUN-09) has started by then.
  const planned = events.findIndex((e) => e.type === "estimate.made" && e.payload.stage === "plan");
  const budget = events.findIndex((e, i) => e.type === "run.paused" && e.payload.reason === "estimate_over_budget" && (planned < 0 || i < planned));
  if (budget > started) return "“Work started” comes before “Waiting for budget”";
  return null;
}

/** Plays every live run in a world to its end, answering each approval it asks with `answer`. */
function playOut(w: World, answer: "approve" | "reject") {
  for (let guard = 0; guard < 400; guard += 1) {
    const live = w.runs.filter((r) => r.playback);
    if (live.length === 0) return;
    for (const pending of w.approvals.filter((a) => a.answer === null && live.some((r) => r.run.id === a.runId))) answerApproval(w, pending.id, answer, "Mara Ellison");
    for (const r of live) {
      if (r.run.status === "paused") r.run.status = "running";
      advance(w, r, 60_000);
    }
  }
}

describe("every run's log opens estimate → approval → work started (final review N1/N2)", () => {
  it("knows every scenario", () => expect(SCENARIOS.size).toBeGreaterThan(50));

  // One test per scenario: each builds its world twice and plays it out — a few milliseconds — where all of them in one
  // test was half a second alone and ran past the five-second limit under a full suite's load.
  it.each([...SCENARIOS.keys()])("in %s, as it is and played to its end, approved or declined", (name) => {
    const off: string[] = [];
    for (const answer of ["approve", "reject"] as const) {
      const w = buildWorld(name, "owner").world;
      const check = (when: string) => {
        for (const r of w.runs) {
          const why = openingOutOfOrder(r.events);
          if (why) off.push(`${name} (${when}) ${r.run.title}: ${why}`);
        }
      };
      if (answer === "approve") check("as built");
      playOut(w, answer);
      check(answer === "approve" ? "approved" : "declined");
    }
    expect([...new Set(off)]).toEqual([]);
  });

  it("knows each wrong order when it sees one", () => {
    const ev = (type: string, payload: Record<string, unknown> = {}): RunEvent => ({ seq: 0, at: "", type, payload });
    const ask = ev("approval.requested", { approvalId: "a", question: "Start this work? Estimated 12 credits." });
    expect(openingOutOfOrder([ev("estimate.made"), ask, ev("approval.answered", { approvalId: "a", answer: "approved" }), ev("run.started")])).toBeNull();
    expect(openingOutOfOrder([ev("run.started"), ev("estimate.made")])).toMatch(/Estimated/);
    expect(openingOutOfOrder([ev("estimate.made"), ev("run.started"), ask])).toMatch(/Asked/);
    expect(openingOutOfOrder([ev("estimate.made"), ask, ev("approval.answered", { approvalId: "a", answer: "rejected" }), ev("run.started")])).toMatch(/declined/);
    // A plan's own approval is asked during the work, after it started: that is its place.
    expect(openingOutOfOrder([ev("estimate.made"), ev("run.started"), ev("approval.requested", { approvalId: "p", question: "Accept this plan?" })])).toBeNull();
  });
});
