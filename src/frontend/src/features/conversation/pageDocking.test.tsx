import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppDetail, Tree } from "@/store/types";
import { FakeEventSource, ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { AppView } from "../apps/AppView";

/** On a real page (ARCH-012, conversation 1, desktop 6): the conversation is the docked pane, scoped to the page, never a card in the page. */

const TREE: Tree = {
  generatedAt: "2026-11-27T10:00:00Z",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "acme", name: "Acme", summary: "", spend: { monthCredits: 0 }, workers: [] },
  divisions: [
    {
      id: "d1",
      slug: "tools",
      name: "Tools",
      spend: { monthCredits: 0 },
      workers: [],
      projects: [
        {
          id: "p1",
          slug: "ledger",
          name: "Ledger",
          stage: "live",
          ideaId: null,
          note: null,
          progress: null,
          spend: { monthCredits: 0 },
          workers: [],
          apps: [{ id: "a1", slug: "web", name: "Ledger web", health: "healthy", running: "asleep", access: "private", sharedWith: 0, visitsToday: 1, lastVisitAt: null, spend: { monthCredits: 0 }, workers: [] }],
        },
      ],
    },
  ],
  needsYou: [],
};

const APP = {
  id: "a1",
  name: "Ledger web",
  scope: "acme/tools/ledger/web",
  health: { state: "healthy", summary: "No errors today" },
  running: "asleep",
  addresses: { path: "https://host.test/acme/tools/ledger", subdomain: null },
  telemetry: { visitsToday: 1, requestsToday: 1, errorsToday: 0, latencyP50Ms: 1, latencyP95Ms: 1, lastVisitAt: null },
  cost: { monthCredits: 0, capCredits: null },
  settings: { running: "sleep", access: "private" },
  runningCost: { state: "not-enough-history", windowDays: 14, minimumHours: 24, measuredHours: 0, basis: "", prices: "", sleep: null, alwaysOn: null, measured: null },
  sharedWith: 0,
  endUsers: 0,
  status: "sleeping",
  version: "1.0.0",
  publishedAt: null,
  idleMinutes: 15,
} as unknown as AppDetail;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("an app's page", () => {
  it("docks the conversation about that app beside the page, its side cards in the page column", async () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/apps/a1": json(APP),
      "GET /api/conversations": json({ scope: APP.scope, conversationId: null, employeeId: null, messages: [], turns: [] }),
      "POST /api/conversations/estimate": json({ credits: 0.1, ceiling: 1, basis: "" }),
    });
    renderWithStore(<AppView appId="a1" />);
    // The shell holds the pane's column (a skeleton, or its rail) until the person and the app are read (conversation #42):
    // the pane meant here is the one that arrives with the conversation.
    await screen.findByRole("heading", { name: "Talking to Ledger web" });
    const pane = screen.getByRole("complementary", { name: "Conversation pane" });
    expect(within(pane).getByRole("heading", { name: "Talking to Ledger web" })).toBeTruthy();
    const column = document.querySelector("[data-page-column]") as HTMLElement;
    expect(column.contains(pane)).toBe(false);
    expect(within(column).queryByRole("region", { name: "Conversation" })).toBeNull();
    // The app page keeps its settings in its own sections: there is no side panel beside it.
    expect(screen.queryByRole("complementary", { name: "Beside this page" })).toBeNull();
    expect(column.contains(screen.getByTestId("app-settings"))).toBe(true);
    // The whole app page, its shell and the docked pane, rendered in jsdom: a limit sized to that work, not the 5 s default.
  }, 20_000);

  it("names a new app by its own name while the tree has not caught up with it, never by its slug \"web\" (the founder's first build)", async () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    // The tree as it was read before the factory placed the app: the project, without its app yet.
    const [division] = TREE.divisions;
    const [project] = division?.projects ?? [];
    if (!division || !project) throw new Error("the fixture has a division and a project");
    const stale: Tree = { ...TREE, divisions: [{ ...division, projects: [{ ...project, slug: "life-os", name: "Life OS", apps: [] }] }] };
    const life = { ...APP, name: "Life OS", scope: "acme/tools/life-os/web" } as unknown as AppDetail;
    const api = stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(stale),
      "GET /api/apps/a1": json(life),
      "GET /api/conversations": json({ scope: life.scope, conversationId: null, employeeId: null, messages: [], turns: [] }),
      "GET /api/runs": json([]),
      "POST /api/conversations/estimate": json({ credits: 0.1, ceiling: 1, basis: "" }),
    });
    renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByRole("heading", { name: "Talking to Life OS" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Talking to web" })).toBeNull();
    // The tree is read again once, so the trail catches up without waiting for home.
    await waitFor(() => expect(api.calls.filter((c) => c.path.startsWith("/api/tree")).length).toBeGreaterThan(1));
  }, 20_000);

  it("says in the pane that the organisation could not be read, with Try again, instead of placeholders for good (console-desktop 6)", async () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": problem(503, "The control plane could not answer"),
      "GET /api/apps/a1": json(APP),
    });
    renderWithStore(<AppView appId="a1" />);
    await screen.findByText("The conversation could not be opened.", {}, { timeout: 4000 });
    const pane = screen.getByRole("complementary", { name: "Conversation pane" });
    expect(within(pane).getByText("The conversation could not be opened.")).toBeTruthy();
    expect(within(pane).getByRole("button", { name: "Open the conversation again" })).toBeTruthy();
    expect(pane.getAttribute("aria-busy")).not.toBe("true");
  });

  it("has no conversation for an app outside the organisation read, never one named by its slug (the controls sweep)", async () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json(TREE),
      "GET /api/apps/a1": json({ ...APP, scope: "elsewhere/tools/ledger/web" }),
    });
    renderWithStore(<AppView appId="a1" />);
    await screen.findByRole("heading", { level: 1, name: "Ledger web" });
    expect(screen.queryByRole("heading", { name: /^Talking to/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Talk to web" })).toBeNull();
  });
});
