import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Run, Tree } from "@/store/types";
import { FakeEventSource, ME, json, renderWithStore, stubApi, type Route } from "@/test/harness";
import { flushRunStreams } from "../runs/useRunStream";
import { ConversationDock } from "../home/ConversationDock";

const TREE: Tree = {
  generatedAt: "2026-12-09T10:00:00Z",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "frostaura", name: "FrostAura", summary: null, spend: { monthCredits: 0 }, workers: [{ id: "e1", name: "Iris", role: "Market researcher", kind: "employee", activity: "Researching: Life OS", status: "working", idle: false, standing: null, briefedBy: null }] },
  divisions: [],
  needsYou: [],
};

const RESEARCH: Run = {
  id: "r-research",
  kind: "research",
  title: "Research: Life OS",
  scope: "frostaura",
  status: "running",
  startedAt: "2026-12-09T10:05:00Z",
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
  createdAt: "2026-12-09T10:05:00Z",
  canTryAgain: false,
};

const HISTORY = {
  scope: "frostaura",
  conversationId: "c1",
  employeeId: null,
  messages: [
    { runId: "t1", seq: 1, at: "2026-12-09T10:00:00Z", from: "owner", text: "What should we build first?", by: "Owner", code: null, attachments: [] },
    { runId: "t1", seq: 2, at: "2026-12-09T10:00:05Z", from: "assistant", text: "Research Life OS first.", by: null, code: null, attachments: [] },
    { runId: "t2", seq: 1, at: "2026-12-09T10:10:00Z", from: "owner", text: "How is it going?", by: "Owner", code: null, attachments: [] },
    { runId: "t2", seq: 2, at: "2026-12-09T10:10:05Z", from: "assistant", text: "The researchers are at it.", by: null, code: null, attachments: [] },
  ],
  turns: [
    { runId: "t1", status: "finished", toolCalls: 0, started: [], replied: true },
    { runId: "t2", status: "finished", toolCalls: 0, started: [], replied: true },
  ],
};

function stub(runs: Run[], extra: Record<string, Route> = {}) {
  return stubApi({
    "GET /api/me": json(ME),
    "GET /api/tree": json(TREE),
    "GET /api/conversations": json(HISTORY),
    "GET /api/runs": json(runs),
    [`GET /api/runs/${RESEARCH.id}`]: json(runs.find((r) => r.id === RESEARCH.id) ?? RESEARCH),
    ...extra,
  });
}

function stream(runId: string): FakeEventSource {
  const es = FakeEventSource.instances.find((x) => x.url.includes(`/runs/${runId}/events`));
  if (!es) throw new Error(`no stream for ${runId}`);
  return es;
}

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("agents in the conversation", () => {
  it("posts the work at the level as its employee, between the person's own messages in time order", async () => {
    stub([RESEARCH]);
    renderWithStore(<ConversationDock tree={TREE} selection={{ scope: "frostaura", kind: "organisation", trail: ["FrostAura"] }} />);
    const post = await screen.findByRole("article", { name: /Research: Life OS/ });
    expect(within(post).getByText("Iris")).toBeTruthy();
    expect(within(post).getByText("· market researcher")).toBeTruthy();
    // Asked at 10:00, research posted at 10:05, asked again at 10:10: the post sits between them.
    const thread = screen.getByRole("log");
    const first = within(thread).getByText("What should we build first?");
    const second = within(thread).getByText("How is it going?");
    expect(first.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(post.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says live what the researchers are doing, and updates the same post in place as they report", async () => {
    stub([RESEARCH]);
    renderWithStore(<ConversationDock tree={TREE} selection={{ scope: "frostaura", kind: "organisation", trail: ["FrostAura"] }} />);
    await screen.findByRole("article", { name: /Research: Life OS/ });
    await waitFor(() => expect(() => stream(RESEARCH.id)).not.toThrow());
    act(() => {
      const es = stream(RESEARCH.id);
      es.open();
      es.emit(1, "run.started", {});
      es.emit(2, "subagent.started", { subagent: "contractor-existing", title: "Looked for existing products", role: "research contractor" });
      es.emit(3, "message", { kind: "activity", subagent: "contractor-existing", doing: "Searching the web to find products that already do this" });
      flushRunStreams();
    });
    expect(await screen.findByText("Searching the web to find products that already do this", { selector: "[data-now] span" })).toBeTruthy();
    act(() => {
      const es = stream(RESEARCH.id);
      es.emit(4, "subagent.started", { subagent: "contractor-gap", title: "Looked for what they leave undone", role: "research contractor" });
      es.emit(5, "message", { kind: "activity", subagent: "contractor-gap", doing: "Searching the web to find what existing products leave undone" });
      flushRunStreams();
    });
    expect(await screen.findByText("2 researchers searching the web at the same time")).toBeTruthy();
    // One post, one card, updated in place.
    expect(document.querySelectorAll(`[data-agent-post][data-run="${RESEARCH.id}"]`).length).toBe(1);
    expect(document.querySelectorAll(`[data-work-card][data-run="${RESEARCH.id}"]`).length).toBe(1);
  });

  it("says a pause for budget plainly, offers credits and trying again, and resumes from the pane", async () => {
    const paused = { ...RESEARCH, status: "paused" as const };
    const { calls } = stub([paused], { [`POST /api/runs/${RESEARCH.id}/resume`]: json({ ...paused, status: "queued" }) });
    renderWithStore(<ConversationDock tree={TREE} selection={{ scope: "frostaura", kind: "organisation", trail: ["FrostAura"] }} />);
    await screen.findByRole("article", { name: /Research: Life OS/ });
    await waitFor(() => expect(() => stream(RESEARCH.id)).not.toThrow());
    act(() => {
      const es = stream(RESEARCH.id);
      es.open();
      es.emit(1, "run.started", {});
      es.emit(2, "message", { from: "runner", title: "Waiting for budget", code: "estimate_over_budget", text: "This work is estimated at 9 credits, more than the 0 left in its budget, so it has not started." });
      es.emit(3, "run.paused", { by: "runner", reason: "estimate_over_budget" });
      flushRunStreams();
    });
    await waitFor(() => expect(document.querySelector("[data-pause='budget']")).toBeTruthy());
    const pause = document.querySelector("[data-pause='budget']") as HTMLElement;
    expect(pause.textContent).toContain("Waiting for budget.");
    expect(pause.textContent).toContain("A top-up or a budget raise starts it again at once.");
    expect(within(pause).getByRole("link", { name: "Top up or raise the budget" }).getAttribute("href")).toContain("/credits");
    fireEvent.click(within(pause).getByRole("button", { name: "Try it now" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === `/api/runs/${RESEARCH.id}/resume`)).toBe(true));
  });

  it("folds work that ended to one line, its card a press away, and comes back after a reload", async () => {
    const done = { ...RESEARCH, status: "finished" as const, finishedAt: "2026-12-09T10:09:00Z", spentCredits: 8.4 };
    stub([done]);
    const first = renderWithStore(<ConversationDock tree={TREE} selection={{ scope: "frostaura", kind: "organisation", trail: ["FrostAura"] }} />);
    const post = await screen.findByRole("article", { name: "Life OS: ended" });
    expect(within(post).getByText("Done")).toBeTruthy();
    expect(post.querySelector("[data-work-card]")).toBeNull();
    fireEvent.click(within(post).getByRole("button", { name: "Show the work" }));
    expect(post.querySelector("[data-work-card]")).toBeTruthy();
    first.unmount();
    // A reload reads the work at the level again: the history comes back.
    renderWithStore(<ConversationDock tree={TREE} selection={{ scope: "frostaura", kind: "organisation", trail: ["FrostAura"] }} />);
    expect(await screen.findByRole("article", { name: "Life OS: ended" })).toBeTruthy();
  });

  it("opens on how the level stands, not an empty prompt, when nothing has been said or done here", async () => {
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/conversations": json({ scope: "frostaura", conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/runs": json([]),
    });
    renderWithStore(<ConversationDock tree={TREE} selection={{ scope: "frostaura", kind: "organisation", trail: ["FrostAura"] }} />);
    const glance = await screen.findByRole("region", { name: "How FrostAura stands now" });
    expect(glance.textContent).toContain("Nothing is under way here and nothing waits for you.");
    expect(glance.textContent).toContain("No apps yet");
    // The suggestions come after it.
    const asks = screen.getByRole("list", { name: "Things to ask" });
    expect(glance.compareDocumentPosition(asks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
