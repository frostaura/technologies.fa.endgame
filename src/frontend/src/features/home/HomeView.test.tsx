import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tree } from "@/store/types";
import { api as consoleApi } from "@/store/api";
import { modeSet } from "@/store/uiSlice";
import { FakeEventSource, ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { employeeDetailFixture } from "@/test/fixtures";
import { HomeView } from "./HomeView";

const CREDITS = { scope: "acme", balance: 1234, month: { spent: 10, ai: 6, hosting: 4 }, monthsLeftAtPace: 3, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };

const worker = (id: string, name: string, activity: string | null = null) => ({ id, name, role: "Engineer", kind: "employee" as const, activity, status: activity ? ("working" as const) : ("idle" as const), idle: false, standing: null, briefedBy: null });

const TREE: Tree = {
  generatedAt: "2026-11-24T10:00:00Z",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "acme", name: "Acme", summary: "All apps healthy", spend: { monthCredits: 77 }, workers: [] },
  divisions: [
    {
      id: "d1",
      slug: "tools",
      name: "Tools",
      spend: { monthCredits: 70 },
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
          spend: { monthCredits: 70 },
          workers: [worker("w1", "Kit", "Fixing the export")],
          apps: [{ id: "a1", slug: "web", name: "Ledger web", health: "healthy", running: "asleep", access: "public", sharedWith: 0, visitsToday: 5, lastVisitAt: null, spend: { monthCredits: 70 }, workers: [] }],
        },
      ],
    },
  ],
  needsYou: [{ kind: "verdict", id: "n1", ideaId: "i1", title: "Research says change “Pager”", verdict: "change", detail: "Read it, or overrule." }],
};

const NO_HISTORY = { scope: "acme", conversationId: null, employeeId: null, messages: [] };

function stub(tree: Response | "pending", extra = {}) {
  return stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/tree": tree, "GET /api/conversations": json(NO_HISTORY), ...extra });
}

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // Technical mode is remembered between visits; each test starts in normal mode.
  localStorage.clear();
});

describe("HomeView", () => {
  it("draws the banner with the organisation's name while the tree loads, only its figures and the chart as skeletons (real-stack R8 #2)", async () => {
    stub("pending");
    renderWithStore(<HomeView />);
    const banner = await screen.findByRole("region", { name: "Organisation" });
    expect(banner.dataset.state).toBe("summary-first");
    expect(within(banner).getByRole("heading", { level: 1 }).textContent).toBe("Acme");
    expect(within(banner).getByRole("link", { name: "New idea" })).toBeTruthy();
    expect(within(banner).getByRole("status").dataset.state).toBe("loading");
    expect(screen.queryByRole("region", { name: "Organisation chart" })).toBeNull();
  });

  it("shows skeletons while neither the organisation nor its tree is known", () => {
    stub("pending", { "GET /api/me": "pending" });
    renderWithStore(<HomeView />);
    // The page's own skeleton: the shell holds the pane's column beside it with a skeleton of its own (conversation #42).
    const loading = within(screen.getByRole("main")).getByRole("status", { name: "" });
    expect(loading.dataset.state).toBe("loading");
    expect(screen.queryByRole("region", { name: "Organisation chart" })).toBeNull();
  });

  it("keeps an approval's tool line for technical mode on its needs-you card", async () => {
    stub(json({ ...TREE, needsYou: [{ kind: "approval", id: "n2", runId: "r1", approvalId: "a1", title: "Change Ledger: Add star ratings?", detail: "This waits for your sign-off before it is done.", technical: "change_app: acme/tools/ledger/web: Add star ratings." }] }));
    const { store } = renderWithStore(<HomeView />);
    const needs = await screen.findByRole("region", { name: "Needs you" });
    expect(needs.textContent).toContain("Change Ledger: Add star ratings?");
    expect(needs.textContent).not.toContain("change_app");
    act(() => void store.dispatch(modeSet("technical")));
    expect(needs.textContent).toContain("change_app: acme/tools/ledger/web: Add star ratings.");
  });

  it("says a verdict waiting in a headline and one line, never its whole summary", async () => {
    // The shape the control plane sends: the idea's text as the title, the verdict's entire summary as the detail.
    const summary =
      "The case against first. This idea is three commodities bolted together: an ingest endpoint, storage, and charts. Each one is already solved, free. Commercially it is worse: Oura, Whoop and Fitbit already sell trends. Verdict: do not build. Missing evidence of demand is a reason not to spend money.";
    stub(json({ ...TREE, needsYou: [{ kind: "verdict", id: "n1", ideaId: "i1", title: "A personal health trends app. A device or script posts my health readings such as weight, resting heart rate and slee...", verdict: "do-not-build", detail: summary }] }));
    renderWithStore(<HomeView />);
    const needs = await screen.findByRole("region", { name: "Needs you" });
    const card = within(needs).getByRole("link");
    // A long idea is quoted up to its first clause break: a whole thought, no ellipsis inside the marks.
    expect(card.textContent).toContain("Research says do not build “A personal health trends app”");
    expect(card.textContent).toContain("This idea is three commodities bolted together: an ingest endpoint, storage, and charts.");
    expect(card.textContent).not.toContain("Commercially it is worse");
    expect(card.textContent).not.toContain("The case against first");
    // Exactly the badge, a headline and one line.
    expect(card.children).toHaveLength(3);
  });

  it("words a red-line verdict as refused, not as a verdict waiting, and leads to the idea (R3 walk)", async () => {
    const title = "Track where staff go after their shift from their phones";
    stub(json({ ...TREE, needsYou: [{ kind: "verdict", id: "n1", ideaId: "i9", title, verdict: "do-not-build", detail: "Following employees' phones after hours is surveillance." }] }), {
      "GET /api/ideas/i9": json({ id: "i9", title, text: title, constraints: [], status: "verdict", runId: "r9", scope: null, research: { estimatedCredits: 60, spentCredits: 12, by: null }, verdict: null, decision: null, record: { total: 1, build: 0, change: 0, doNotBuild: 1, overruled: [] }, redLine: "surveillance", history: [], tryAgain: null }),
    });
    renderWithStore(<HomeView />);
    const needs = await screen.findByRole("region", { name: "Needs you" });
    const card = within(needs).getByRole("link");
    await waitFor(() => expect(card.textContent).toContain("Research refused this idea: it crosses a red line"));
    expect(card.textContent).toContain("Refused");
    // What to do, then the idea whole in its quote: the line ends on the closing mark (real-stack 19).
    expect(card.textContent).toContain(`Drop it, or change it: “${title}”`);
    expect(card.textContent).not.toContain("Verdict waiting");
    expect(card.textContent).not.toContain("Research says do not build");
    expect(card.getAttribute("href")).toBe("/ideas/i9");
  });

  it("records a failed read on the page, never as an empty organisation", async () => {
    stub(problem(500, "The tree could not be read"));
    renderWithStore(<HomeView />);
    const alert = await screen.findByRole("alert");
    expect(alert.dataset.state).toBe("failed");
    expect(alert.textContent).toContain("The organisation could not be loaded");
    expect(alert.textContent).toContain("The tree could not be read.");
    expect(screen.queryByText(/has nothing in it yet/)).toBeNull();
    expect(screen.queryByText("Name your organisation, then describe your first idea.")).toBeNull();
  });

  it("keeps the organisation in the trail when the tree cannot be read, and names it once at the top (round nine)", async () => {
    stub(problem(500, "The tree could not be read"));
    renderWithStore(<HomeView />);
    await screen.findByRole("alert");
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Where you are" }).textContent).toBe(ME.organisation.name));
    cleanup();
    stub(json(TREE));
    renderWithStore(<HomeView />);
    await screen.findByRole("region", { name: "Organisation chart" });
    // The organisation alone: never "Acme / Whole organisation", the same place named twice.
    expect(screen.getByRole("navigation", { name: "Where you are" }).textContent).toBe("Acme");
  });

  it("tells an operator once that an organisation named in the address does not exist, never asking again and again", async () => {
    window.history.replaceState(null, "", "/?organisation=nowhere");
    const api = stubApi({
      "GET /api/me": json({ ...ME, isOperator: true, organisation: null, memberships: [] }),
      "GET /api/tree?organisation=nowhere": problem(404, "The organisation 'nowhere' was not found, or you cannot see it."),
    });
    renderWithStore(<HomeView />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The organisation could not be loaded");
    await new Promise((r) => setTimeout(r, 300));
    expect(api.calls.filter((c) => c.path === "/api/tree?organisation=nowhere").length).toBeLessThanOrEqual(2);
    window.history.replaceState(null, "", "/");
  });

  it("an organisation that is not there is an answer, with no 'Nothing here is known'", async () => {
    window.history.replaceState(null, "", "/?organisation=nowhere");
    stubApi({
      "GET /api/me": json({ ...ME, isOperator: true, organisation: null, memberships: [] }),
      "GET /api/tree?organisation=nowhere": problem(404, "The organisation 'nowhere' was not found, or you cannot see it."),
    });
    renderWithStore(<HomeView />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("Nothing here is known until it loads.");
    expect(within(alert).getByRole("link", { name: "Back to the org chart" })).toBeTruthy();
    window.history.replaceState(null, "", "/");
  });

  it("leads a first run to Start", async () => {
    stub(json({ generatedAt: "2026-11-24T10:00:00Z", viewerRole: "none", organisation: null, divisions: [], needsYou: [] }));
    renderWithStore(<HomeView />);
    expect(await screen.findByText("Name your organisation, then describe your first idea.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start" }).getAttribute("href")).toBe("/start");
  });

  it("says plainly when an organisation is genuinely empty", async () => {
    stub(json({ ...TREE, divisions: [], needsYou: [] }));
    renderWithStore(<HomeView />);
    const empty = await screen.findByText("Acme has nothing in it yet");
    expect(empty.closest("[data-state]")?.getAttribute("data-state")).toBe("empty");
    expect(screen.getByText(/Nothing needs you right now/)).toBeTruthy();
  });

  it("draws the org chart with live status, spend and people from the API", async () => {
    stub(json(TREE));
    renderWithStore(<HomeView />);
    const chart = await screen.findByRole("region", { name: "Organisation chart" });
    expect(within(chart).getByText("Tools")).toBeTruthy();
    const ledger = within(chart).getByRole("article", { name: "Ledger" });
    expect(within(ledger).queryByText("Healthy")).toBeNull();
    expect(within(ledger).getByText("Asleep")).toBeTruthy();
    expect(within(ledger).getByText("Public")).toBeTruthy();
    expect(within(ledger).getByRole("link", { name: /Ledger web/ }).getAttribute("href")).toBe("/apps/a1");
    expect(within(ledger).getByRole("button", { name: /Kit · Engineer/ })).toBeTruthy();
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(within(needs).getByRole("link", { name: /Pager/ }).getAttribute("href")).toBe("/ideas/i1");
    // Totals are counted from the tree, not copied from anywhere.
    const band = screen.getByRole("region", { name: "Organisation" });
    // The banner's figures are the house StatRow: each label over its value.
    const figure = (label: string) => {
      let tile: HTMLElement | null = within(band).getByText(label);
      while (tile && !tile.querySelector("[data-stat-value]")) tile = tile.parentElement;
      return tile?.querySelector("[data-stat-value]")?.textContent;
    };
    expect(figure("Division")).toBe("1");
    expect(figure("Employee")).toBe("1");
    // The period is the figure's caption, so its label is one word like its neighbours' (console-small 12).
    // Spending is labelled as spending, never "Credits" beside the header's balance (desktop 3).
    expect(figure("Spent this month")).toBe("77");
    expect(within(band).queryByText("Credits")).toBeNull();
    expect(screen.getAllByText(/Kit is fixing the export/).length).toBeGreaterThan(0);
  });

  it("scopes the breadcrumb and the conversation to the selected node, and streams the reply", async () => {
    const api = stub(json(TREE));
    api.fetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const path = new URL(req.url).pathname;
      if (path === "/api/conversations" && req.method === "GET") return json(NO_HISTORY);
      if (path === "/api/conversations/estimate") return json({ credits: 0.5, ceiling: 3.2, basis: "The measured starting figure." });
      if (path === "/api/conversations") return json({ id: "run-c1", kind: "conversation", title: "", scope: "acme/tools", status: "running", startedAt: "", finishedAt: null, lastSeq: 0, ideaId: null, estimateCredits: null, spentCredits: 0 }, 201);
      if (path === "/api/tree") return json(TREE);
      if (path === "/api/credits") return json(CREDITS);
      return json(ME);
    });
    renderWithStore(<HomeView />);
    await screen.findByRole("region", { name: "Organisation chart" });
    expect(screen.getByRole("heading", { name: "Talking to Acme" })).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: /Tools/ }));
    expect(screen.getByRole("heading", { name: "Talking to Tools" })).toBeTruthy();
    const crumbs = screen.getByRole("navigation", { name: "Where you are" });
    expect(crumbs.textContent).toBe("Acme/Tools");

    fireEvent.change(screen.getByLabelText("Message Tools"), { target: { value: "What needs me?" } });
    // What a message can cost at most is shown before it is sent (CLAUDE.md rule 11).
    expect((await screen.findByTestId("message-estimate")).textContent).toMatch(/at most 3\.2 credits, usually about 0\.5\./);
    await waitFor(() => expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(FakeEventSource.instances.length).toBe(1));
    const sent = api.fetch.mock.calls.map(([r]) => r as Request).find((r) => new URL(r.url).pathname === "/api/conversations" && r.method === "POST");
    expect(await sent?.clone().json()).toEqual({ scope: "acme/tools", message: "What needs me?" });
    expect(screen.getByText("What needs me?")).toBeTruthy();
    expect(screen.getByText("Working on it")).toBeTruthy();

    act(() => {
      const es = FakeEventSource.latest();
      es.open();
      // The control plane writes the owner's own message into the run first; it is not a reply.
      es.emit(1, "message", { from: "owner", text: "What needs me?" });
      es.emit(2, "message", { text: "One verdict waits." });
      es.emit(3, "run.finished", { outcome: "succeeded" });
    });
    expect(screen.getByText("One verdict waits.")).toBeTruthy();
    expect(screen.getAllByText("What needs me?")).toHaveLength(1);
    expect(screen.queryByText("Working on it")).toBeNull();

    // Back up the breadcrumb to the whole organisation.
    fireEvent.click(within(crumbs).getByRole("button", { name: "Acme" }));
    expect(screen.getByRole("heading", { name: "Talking to Acme" })).toBeTruthy();
  });

  it("keeps a message that failed to send, says why, and offers to send it again", async () => {
    stub(json(TREE), { "POST /api/conversations": problem(503, "Busy") });
    renderWithStore(<HomeView />);
    await screen.findByRole("region", { name: "Organisation chart" });
    fireEvent.change(screen.getByLabelText("Message Acme"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const alert = await screen.findByText(/Not sent: Busy\./);
    expect(within(alert).getByRole("button", { name: "Send again" })).toBeTruthy();
  });

  it("reads what was said before at the selected scope, so the conversation survives a reload", async () => {
    const history = {
      scope: "acme",
      conversationId: "c1",
      employeeId: null,
      messages: [
        { runId: "r1", seq: 1, at: "2026-11-24T09:00:00Z", from: "owner", text: "Is anything over budget?" },
        { runId: "r1", seq: 3, at: "2026-11-24T09:00:05Z", from: "Kit", text: "Nothing is." },
        { runId: "r1", seq: 4, at: "2026-11-24T09:00:06Z", from: "Kit", text: "Ledger web is at 70 credits." },
      ],
    };
    const api = stub(json(TREE), { "GET /api/conversations": json(history) });
    renderWithStore(<HomeView />);
    const log = await screen.findByRole("log", { name: "Conversation with Acme" });
    expect(await within(log).findByText("Is anything over budget?")).toBeTruthy();
    // One run's consecutive replies read as one bubble.
    const bubble = (text: string) => within(log).getByText(text).closest("[data-markdown]")?.parentElement;
    expect(bubble("Nothing is.")).toBe(bubble("Ledger web is at 70 credits."));
    expect(within(log).queryByText(/Ask what needs you/)).toBeNull();
    expect(api.calls.find((c) => c.path.startsWith("/api/conversations"))?.path).toBe("/api/conversations?scope=acme");
  });

  it("asks for one employee's conversation by their id", async () => {
    const api = stub(json(TREE));
    renderWithStore(<HomeView />);
    await screen.findByRole("region", { name: "Organisation chart" });
    fireEvent.click(screen.getByRole("button", { name: /Kit · Engineer/ }));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/conversations?scope=acme%2Ftools%2Fledger&employeeId=w1")).toBe(true));
  });

  it("appends a new turn after the history, and does not draw a turn twice when the history includes it", async () => {
    const history = { scope: "acme", conversationId: "c1", employeeId: null, messages: [{ runId: "r0", seq: 1, at: "2026-11-24T09:00:00Z", from: "owner", text: "Earlier question" }] };
    const api = stub(json(TREE), { "GET /api/conversations": json(history) });
    api.fetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const path = new URL(req.url).pathname;
      if (path === "/api/conversations" && req.method === "POST") return json({ id: "r1", kind: "conversation", title: "", scope: "acme", status: "running", startedAt: "", finishedAt: null, lastSeq: 0, ideaId: null, estimateCredits: null, spentCredits: 0 }, 201);
      // A refetch of the history now carries the new turn too.
      if (path === "/api/conversations") return json({ ...history, messages: [...history.messages, { runId: "r1", seq: 1, at: "2026-11-24T10:00:00Z", from: "owner", text: "Newer question" }] });
      if (path === "/api/tree") return json(TREE);
      if (path === "/api/credits") return json(CREDITS);
      return json(ME);
    });
    const { store } = renderWithStore(<HomeView />);
    const log = await screen.findByRole("log", { name: "Conversation with Acme" });
    await within(log).findByText("Earlier question");
    fireEvent.change(screen.getByLabelText("Message Acme"), { target: { value: "Newer question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(FakeEventSource.instances.length).toBe(1));
    act(() => {
      store.dispatch(consoleApi.util.invalidateTags(["Conversation"]));
    });
    const historyReads = () => api.fetch.mock.calls.filter(([r]) => new URL((r as Request).url).pathname === "/api/conversations" && (r as Request).method === "GET").length;
    await waitFor(() => expect(historyReads()).toBe(2));
    await waitFor(() => expect(store.getState().api.queries['getConversation({"scope":"acme"})']?.status).toBe("fulfilled"));
    expect(within(log).getAllByText("Newer question")).toHaveLength(1);
    const texts = [...log.querySelectorAll("p")].map((p) => p.textContent);
    expect(texts.indexOf("Earlier question")).toBeLessThan(texts.indexOf("Newer question"));
  });

  it("records a failed history read on the page, and still lets a message be sent", async () => {
    stub(json(TREE), { "GET /api/conversations": problem(500, "History unavailable") });
    renderWithStore(<HomeView />);
    const log = await screen.findByRole("log", { name: "Conversation with Acme" });
    const alert = await within(log).findByRole("alert");
    expect(alert.dataset.state).toBe("failed");
    expect(alert.textContent).toContain("History unavailable.");
    expect(within(log).queryByText(/Ask what needs you/)).toBeNull();
    expect((screen.getByLabelText("Message Acme") as HTMLInputElement).disabled).toBe(false);
  });

  it("offers the Owner the selection's secrets and the operator log", async () => {
    stub(json(TREE));
    renderWithStore(<HomeView />);
    const manage = await screen.findByRole("navigation", { name: "Manage" });
    expect(within(manage).getByRole("link", { name: "Secrets for Acme" }).getAttribute("href")).toBe("/secrets?scope=acme");
    expect(within(manage).getByRole("link", { name: "Operator access" }).getAttribute("href")).toBe("/operator-access");
    fireEvent.click(await screen.findByRole("button", { name: /Tools/ }));
    expect(within(manage).getByRole("link", { name: "Secrets for Tools" }).getAttribute("href")).toBe("/secrets?scope=acme%2Ftools");
  });

  it("shows an Admin the secrets but not the operator log, and a Builder neither", async () => {
    stub(json({ ...TREE, viewerRole: "admin" }));
    const first = renderWithStore(<HomeView />);
    const manage = await screen.findByRole("navigation", { name: "Manage" });
    expect(within(manage).queryByRole("link", { name: "Operator access" })).toBeNull();
    first.unmount();
    stub(json({ ...TREE, viewerRole: "builder" }));
    renderWithStore(<HomeView />);
    await screen.findByRole("region", { name: "Organisation chart" });
    const builder = screen.getByRole("navigation", { name: "Manage" });
    expect(within(builder).queryByRole("link", { name: /Secrets/ })).toBeNull();
    expect(within(builder).queryByRole("link", { name: "Operator access" })).toBeNull();
    // Autonomy and hiring are readable by everyone; changing them is refused below Admin.
    expect(within(builder).getByRole("link", { name: "Autonomy for Acme" }).getAttribute("href")).toBe("/autonomy?scope=acme");
  });

  it("does not offer a first organisation to someone who can never name one", async () => {
    stub(json({ generatedAt: "2026-11-24T10:00:00Z", viewerRole: "none", organisation: null, divisions: [], needsYou: [], firstRun: false }));
    renderWithStore(<HomeView />);
    expect(await screen.findByRole("heading", { name: "Organisations are set up by FrostAura" })).toBeTruthy();
    expect(screen.getByText(/You are signed in as o@example.test, but you hold no role in any organisation yet/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Start" })).toBeNull();
  });

  it("claims only what it checks when nothing needs you", async () => {
    stub(json({ ...TREE, needsYou: [] }));
    renderWithStore(<HomeView />);
    const line = await screen.findByText(/Nothing needs you right now/);
    expect(line.textContent).toBe("Nothing needs you right now: no verdict, approval or hire is waiting, and no one is idle.");
    expect(line.textContent).not.toContain("budget");
  });

  it("starts someone granted only a division at that division, and asks the conversation and the graphs there", async () => {
    const partial: Tree = {
      ...TREE,
      viewerRole: "builder",
      organisation: { ...(TREE.organisation as NonNullable<Tree["organisation"]>), role: null, workers: [] },
      divisions: TREE.divisions.map((d) => ({ ...d, role: "builder" as const, projects: d.projects.map((p) => ({ ...p, role: "builder" as const })) })),
      needsYou: [],
    };
    const api = stub(json(partial), { "GET /api/ontology": json({ scope: "acme/tools", view: "org-chart", nodes: [], edges: [] }) });
    renderWithStore(<HomeView />);
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/conversations?scope=acme%2Ftools")).toBe(true));
    expect(api.calls.some((c) => c.path === "/api/conversations?scope=acme")).toBe(false);
    // The organisation is a name on the way down, not a level they may be scoped to.
    const where = screen.getByRole("navigation", { name: "Where you are" });
    expect(within(where).queryByRole("button", { name: "Acme" })).toBeNull();
    // The banner names where they start, Tools, and offers no way up to the organisation they hold no role in.
    const banner = screen.getByRole("region", { name: "Organisation" });
    expect(within(banner).getByRole("heading", { level: 1 }).textContent).toBe("Tools");
    expect(within(banner).queryByRole("button", { name: /Acme/ })).toBeNull();
    expect(api.calls.some((c) => c.path === "/api/conversations?scope=acme")).toBe(false);
    fireEvent.click(await screen.findByRole("tab", { name: "Who works on what" }));
    await waitFor(() => expect(api.calls.some((c) => c.path === "/api/ontology?scope=acme%2Ftools&view=org-chart")).toBe(true));
    expect(api.calls.some((c) => c.path.startsWith("/api/ontology?scope=acme&"))).toBe(false);
  });

  it("offers People and Secrets by the role at the level selected, as the server resolves it", async () => {
    // An organisation Admin who is a Viewer in Tools is a Viewer there: the deepest grant wins.
    const mixed: Tree = {
      ...TREE,
      viewerRole: "admin",
      organisation: { ...(TREE.organisation as NonNullable<Tree["organisation"]>), role: "admin" },
      divisions: TREE.divisions.map((d) => ({ ...d, role: "viewer" as const })),
    };
    stub(json(mixed));
    renderWithStore(<HomeView />);
    const manage = await screen.findByRole("navigation", { name: "Manage" });
    expect(within(manage).getByRole("link", { name: "People" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /Tools/ }));
    await waitFor(() => expect(within(manage).queryByRole("link", { name: "People" })).toBeNull());
    expect(within(manage).queryByRole("link", { name: /Secrets/ })).toBeNull();
  });

  it("offers no New idea to someone who cannot start one anywhere, and offers it to a Builder of one division (console-small 11)", async () => {
    const viewer: Tree = { ...TREE, viewerRole: "viewer", organisation: { ...(TREE.organisation as NonNullable<Tree["organisation"]>), role: "viewer" }, divisions: TREE.divisions.map((d) => ({ ...d, role: "viewer" as const })) };
    stub(json(viewer));
    renderWithStore(<HomeView />);
    await screen.findByRole("region", { name: "Organisation" });
    expect(screen.queryByRole("link", { name: "New idea" })).toBeNull();
    cleanup();
    const builder: Tree = { ...viewer, divisions: viewer.divisions.map((d, i) => ({ ...d, role: i === 0 ? ("builder" as const) : ("viewer" as const) })) };
    stub(json(builder));
    renderWithStore(<HomeView />);
    expect(await screen.findByRole("link", { name: "New idea" })).toBeTruthy();
  });
});

describe("choosing a place on home scopes the page to it (desktop 2, real-stack 13)", () => {
  const TWO: Tree = {
    ...TREE,
    divisions: [
      ...TREE.divisions,
      { id: "d2", slug: "kitchen", name: "Kitchen", spend: { monthCredits: 7 }, workers: [], projects: [] },
    ],
  };
  it("shows only the division chosen, renames the tab, hides Add a division and says the cards are the organisation's", async () => {
    stub(json(TWO));
    renderWithStore(<HomeView />);
    const chart = await screen.findByRole("region", { name: "Organisation chart" });
    expect(within(chart).getByText("Kitchen")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Add a division/ })).toBeTruthy();
    fireEvent.click(within(chart).getByRole("button", { name: /Tools/ }));
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Organisation chart" })).queryByText("Kitchen")).toBeNull());
    expect(screen.getByRole("tab", { name: "The division" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Add a division/ })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Needs you" })).getByText("Needs you across Acme")).toBeTruthy();
  });
  it("shows only what waits at the place chosen, by each need's own scope (desktop 7 #2)", async () => {
    const needs: Tree["needsYou"] = [
      { kind: "verdict", id: "n1", ideaId: "i1", title: "Research says change “Pager”", verdict: "change", detail: "Read it, or overrule.", scope: "acme/tools" },
      { kind: "approval", id: "n2", runId: "r1", approvalId: "a1", title: "Make Soup public?", detail: null, scope: "acme/kitchen" },
    ];
    stub(json({ ...TWO, needsYou: needs }));
    renderWithStore(<HomeView />);
    const chart = await screen.findByRole("region", { name: "Organisation chart" });
    expect(within(screen.getByRole("region", { name: "Needs you" })).getAllByRole("link")).toHaveLength(2);
    fireEvent.click(within(chart).getByRole("button", { name: /Tools/ }));
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Needs you" })).getAllByRole("link")).toHaveLength(1));
    const strip = screen.getByRole("region", { name: "Needs you" });
    expect(strip.textContent).toContain("Pager");
    expect(strip.textContent).not.toContain("Soup");
    expect(within(strip).queryByText(/Needs you across/)).toBeNull();
  });
  it("gives a chosen employee their own figures", async () => {
    const record = employeeDetailFixture();
    stub(json(TREE), { "GET /api/employees/w1": json(employeeDetailFixture({ id: "w1" })) });
    renderWithStore(<HomeView />);
    fireEvent.click(await screen.findByRole("button", { name: /Kit · Engineer/ }));
    const band = screen.getByRole("region", { name: "Organisation" });
    expect(await within(band).findByText("Pieces of work led")).toBeTruthy();
    expect(within(band).getByText(String(record.trackRecord.runs.finished))).toBeTruthy();
    expect(within(band).getByText("Memory notes")).toBeTruthy();
  });
});
