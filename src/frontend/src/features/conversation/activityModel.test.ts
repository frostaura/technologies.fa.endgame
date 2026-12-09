import { describe, expect, it } from "vitest";
import type { Run, RunEvent } from "@/store/types";
import { glanceOf, inTimeOrder, latestStep, nowOf, pauseOf, posterOf, when, workToPost } from "./activityModel";
import { deriveWork } from "./workModel";

let seq = 0;
function ev(type: string, payload: Record<string, unknown> = {}, at = "2026-12-09T10:00:00Z"): RunEvent {
  seq += 1;
  return { seq, type, at, payload };
}

function now(events: RunEvent[]) {
  return nowOf(events, deriveWork(events), "normal");
}

const RUN: Run = {
  id: "r1",
  kind: "research",
  title: "Research: Life OS",
  scope: "frostaura/labs",
  status: "running",
  startedAt: "2026-12-09T10:00:00Z",
  finishedAt: null,
  lastSeq: 0,
  ideaId: "i1",
  estimateCredits: 9,
  spentCredits: 0,
  employeeId: "e1",
  conversationId: null,
  budgetExhausted: false,
  outcome: null,
  summary: null,
  createdAt: "2026-12-09T10:00:00Z",
  canTryAgain: false,
};

describe("what the work is doing now", () => {
  it("says the researchers search side by side, then what one of them is doing, then the weighing", () => {
    const started = [
      ev("run.started"),
      ev("subagent.started", { subagent: "contractor-existing", title: "Looked for existing products" }),
      ev("message", { kind: "activity", subagent: "contractor-existing", doing: "Searching the web to find products that already do this" }),
      ev("subagent.started", { subagent: "contractor-gap", title: "Looked for what they leave undone" }),
      ev("message", { kind: "activity", subagent: "contractor-gap", doing: "Searching the web to find what existing products leave undone" }),
    ];
    expect(now(started)).toEqual({ text: "2 researchers searching the web at the same time", tone: "working" });
    const weighing = [...started, ev("subagent.finished", { subagent: "contractor-existing" }), ev("subagent.finished", { subagent: "contractor-gap" }), ev("message", { kind: "activity", agent: "judge", doing: "Weighing what the researchers found in 4 sources" })];
    expect(now(weighing)).toEqual({ text: "Weighing what the researchers found in 4 sources", tone: "working" });
  });

  it("names the part being built and what it does, never a file path in normal mode", () => {
    const events = [
      ev("run.started"),
      ev("message", { kind: "activity", agent: "planner", doing: "Drawing up the plan" }),
      ev("plan.proposed", { items: [{ id: "accounts", text: "Accounts and balances", plain: "Accounts and balances" }] }),
      ev("plan.accepted", { items: [{ id: "accounts", text: "Accounts and balances", plain: "Accounts and balances" }] }),
      ev("message", { kind: "agent.start", agent: "builder-accounts-0" }),
      ev("tool.requested", { agent: "builder-accounts-0", name: "edit_file", arguments: { path: "src/accounts.ts" } }),
    ];
    expect(now(events.slice(0, 2)).text).toBe("Drawing up the plan");
    const said = now(events);
    expect(said.text).toBe("Building Accounts and balances: changing the code");
    expect(said.text).not.toContain("src/");
    expect(nowOf(events, deriveWork(events, "technical"), "technical").text).toContain("src/accounts.ts");
  });

  it("says a run waiting for budget is paused, with Endgame's own sentence, and forgets it once resumed", () => {
    const paused = [ev("run.started"), ev("message", { from: "runner", title: "Waiting for budget", code: "estimate_over_budget", text: "This work is estimated at 9 credits, more than the 0 left." }), ev("run.paused", { by: "runner", reason: "estimate_over_budget" })];
    expect(pauseOf(paused)).toEqual({ why: "budget", text: "This work is estimated at 9 credits, more than the 0 left." });
    expect(now(paused)).toEqual({ text: "Waiting for budget", tone: "paused" });
    const resumed = [...paused, ev("run.resumed", { by: "credits", reason: "topped_up" })];
    expect(pauseOf(resumed)).toBeNull();
    expect(now(resumed)).toEqual({ text: "Starting again", tone: "working" });
    expect(pauseOf([ev("run.paused", { by: "owner", reason: "Paused by a person." })])).toEqual({ why: "person", text: null });
  });

  it("says when it waits for an answer, and how it ended", () => {
    const asking = [ev("run.started"), ev("approval.requested", { approvalId: "a1", title: "Accept this plan?" })];
    expect(now(asking).tone).toBe("waiting");
    expect(now(asking).text).toContain("Accept this plan?");
    expect(now([ev("run.started"), ev("run.finished", { outcome: "succeeded", summary: "Life OS is built and running privately." })])).toEqual({ text: "Life OS is built and running privately.", tone: "ended" });
  });
});

describe("the latest step", () => {
  it("is the newest milestone said to the owner, never a reply or bookkeeping", () => {
    const events = [
      ev("message", { from: "researcher", title: "Research started", text: "3 researchers are looking. More follows." }, "2026-12-09T10:01:00Z"),
      ev("message", { kind: "activity", doing: "Searching" }),
      ev("message", { from: "assistant", text: "Hello" }),
    ];
    expect(latestStep(events)).toEqual({ title: "Research started", text: "3 researchers are looking.", at: "2026-12-09T10:01:00Z" });
    expect(latestStep([ev("run.started")])).toBeNull();
  });
});

describe("the thread in time order", () => {
  it("interleaves the work posted with what was said, by when each began; a thing with no time keeps its place", () => {
    const order = inTimeOrder([
      { at: when("2026-12-09T10:00:00Z"), item: "asked" },
      { at: when("2026-12-09T10:05:00Z"), item: "asked again" },
      { at: when("2026-12-09T10:02:00Z"), item: "research posted" },
      { at: null, item: "sent just now" },
      { at: when("2026-12-09T09:00:00Z"), item: "earlier build" },
    ]);
    expect(order).toEqual(["earlier build", "asked", "research posted", "asked again", "sent just now"]);
  });

  it("posts only the work the conversation does not already show, oldest first, never a conversation turn", () => {
    const runs = [
      { ...RUN, id: "b", createdAt: "2026-12-09T11:00:00Z", kind: "build" as const },
      { ...RUN, id: "a", createdAt: "2026-12-09T10:00:00Z" },
      { ...RUN, id: "c", kind: "conversation" as const },
      { ...RUN, id: "d" },
    ];
    expect(workToPost(runs, new Set(["d"])).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("the poster and the glance", () => {
  it("names the employee leading the work by name and role, or the work's kind", () => {
    const tree = { organisation: { workers: [{ id: "e1", name: "Iris", role: "Market researcher", kind: "employee" }] }, divisions: [] } as never;
    expect(posterOf(tree, RUN)).toEqual({ id: "e1", name: "Iris", role: "market researcher" });
    expect(posterOf(tree, { employeeId: null, kind: "build" })).toEqual({ id: null, name: "The build", role: null });
  });

  it("counts what is live, under way, paused and waiting, and says what last happened", () => {
    const glance = glanceOf(
      [
        { ...RUN, id: "w" },
        { ...RUN, id: "p", status: "paused" },
        { ...RUN, id: "old", status: "finished", finishedAt: "2026-12-08T10:00:00Z" },
        { ...RUN, id: "new", status: "failed", finishedAt: "2026-12-09T09:00:00Z" },
      ],
      [{ health: "healthy", running: "awake" }, { health: "down", running: "awake" }, { health: "healthy", running: "asleep", archived: true }],
      [],
    );
    expect([glance.live, glance.apps, glance.working.map((r) => r.id), glance.paused.map((r) => r.id), glance.last?.id]).toEqual([1, 2, ["w"], ["p"], "new"]);
  });
});
