import { describe, expect, it } from "vitest";
import { conversationDeclined, planState, stoppedAfterParts } from "./runEnd";
import { EXPIRED, type DerivedPlan } from "./runModel";

const plan = (results: (string | null)[], accepted = true) => ({ accepted, items: results.map((result, i) => ({ id: `p${i + 1}`, result })) }) as unknown as DerivedPlan;

describe("how work's end is said (round six)", () => {
  it("names where failed work stopped when every part passed, and nothing when a part itself failed (real-stack 3)", () => {
    expect(stoppedAfterParts(plan(["passed", "passed"]), [{ key: "p2", heading: "Part 2 of 2" }, { key: "finish", heading: "Review and finish" }])).toBe("Review and finish");
    expect(stoppedAfterParts(plan(["passed", "passed"]), null)).toBe("Review and finish");
    expect(stoppedAfterParts(plan(["passed", "failed"]), null)).toBeNull();
    expect(stoppedAfterParts(plan([]), null)).toBeNull();
  });

  it("never leaves a plan reading Proposed once the work has ended without it (desktop 2)", () => {
    expect(planState(plan([], false), false)).toEqual({ label: "Proposed", tone: "info" });
    expect(planState(plan([], false), true)).toEqual({ label: "Not agreed", tone: "neutral" });
    expect(planState(plan([], true), true)).toEqual({ label: "Agreed", tone: "good" });
  });

  it("calls a conversation declined only when every answer it got was a decline (real-stack 4)", () => {
    expect(conversationDeclined([{ answer: "reject" }])).toBe(true);
    expect(conversationDeclined([{ answer: "reject" }, { answer: EXPIRED }])).toBe(true);
    expect(conversationDeclined([{ answer: "reject" }, { answer: "approve" }])).toBe(false);
    expect(conversationDeclined([{ answer: null }])).toBe(false);
    expect(conversationDeclined([])).toBe(false);
  });
});
