import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Run, RunEvent } from "@/store/types";
import { ME, json, renderWithStore, stubApi } from "@/test/harness";
import { RunNow } from "./RunNow";

const RUN: Run = {
  id: "r1",
  kind: "research",
  title: "Research: Life OS",
  scope: "acme",
  status: "running",
  startedAt: "2026-12-09T10:00:00Z",
  finishedAt: null,
  lastSeq: 0,
  ideaId: "i1",
  estimateCredits: 9,
  spentCredits: 0,
  employeeId: null,
  conversationId: null,
  budgetExhausted: false,
  outcome: null,
  summary: null,
  createdAt: "2026-12-09T10:00:00Z",
  canTryAgain: false,
};

const TREE = {
  generatedAt: "2026-12-09T10:00:00Z",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "acme", name: "Acme", summary: null, spend: { monthCredits: 0 }, workers: [{ id: "e1", name: "Iris", role: "Market researcher", kind: "employee", activity: null, status: "working", idle: false, standing: null, briefedBy: null }] },
  divisions: [],
  needsYou: [],
};

let seq = 0;
const ev = (type: string, payload: Record<string, unknown> = {}, at = "2026-12-09T10:01:00Z"): RunEvent => ({ seq: ++seq, type, at, payload });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Now, at the top of a run's page", () => {
  it("says who is working, what they are doing right now, and the latest step", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/tree": json(TREE) });
    const events = [
      ev("run.started"),
      ev("model.requested", { employeeId: "e1" }),
      ev("message", { from: "researcher", title: "Research started", text: "3 researchers are looking, at the same time. More follows.", milestone: "research.started" }),
      ev("subagent.started", { subagent: "contractor-existing", title: "Looked for existing products" }),
      ev("subagent.started", { subagent: "contractor-gap", title: "Looked for what they leave undone" }),
    ];
    renderWithStore(<RunNow run={RUN} events={events} mode="normal" />);
    const now = screen.getByRole("region", { name: "Now" });
    expect(await within(now).findByText("Iris")).toBeTruthy();
    expect(now.textContent).toContain("market researcher, with 2 researchers at work");
    expect(within(now).getByText("2 researchers searching the web at the same time")).toBeTruthy();
    expect(now.querySelector("[data-latest-step]")?.textContent).toContain("Research started — 3 researchers are looking, at the same time.");
  });

  it("says why it is paused and offers the way to credits, leaving Resume to the page's own button", () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/tree": json(TREE) });
    const events = [ev("run.started"), ev("message", { from: "runner", title: "Waiting for budget", code: "estimate_over_budget", text: "This work is estimated at 9 credits, more than the 0 left in its budget, so it has not started. A top-up or a budget raise starts it again at once." }), ev("run.paused", { by: "runner", reason: "estimate_over_budget" })];
    renderWithStore(<RunNow run={{ ...RUN, status: "paused" }} events={events} mode="normal" />);
    const now = screen.getByRole("region", { name: "Now" });
    expect(within(now).getAllByText("Waiting for budget").length).toBeGreaterThan(0);
    expect(within(now).getByRole("link", { name: "Top up or raise the budget" })).toBeTruthy();
    expect(within(now).queryByRole("button", { name: /Resume|Try it now/ })).toBeNull();
    // Said once: Endgame's sentence already says what restarts it.
    expect(now.textContent?.match(/starts it again at once/g)?.length).toBe(1);
  });
});
