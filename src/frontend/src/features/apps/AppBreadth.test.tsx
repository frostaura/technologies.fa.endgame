import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modeSet } from "@/store/uiSlice";
import type { AppDetail } from "@/store/types";
import { ASK_ANSWER, ASK_ESTIMATE, ONTOLOGY_APP, SAVED, VERSIONS } from "@/test/breadth";
import { ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { AppView } from "./AppView";
import { historyRows, isBookkeeping, niceStep, reuseLabel, servicesOf, versionTitle } from "./appModel";
import { AskChartView } from "./AskChart";

const CREDITS = { scope: "acme", balance: 5, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };
const APP: AppDetail = {
  id: "a1",
  name: "Ledger web",
  scope: "acme/tools/ledger/web",
  health: { state: "healthy", summary: "Running version f2a84f83c1f6d2852e9f62f57720ec931052273d." },
  running: "awake",
  addresses: { path: "https://host.test/acme/tools/ledger/web/", subdomain: "https://acme.host.test/tools/ledger/web/" },
  telemetry: { visitsToday: 2, requestsToday: 22, errorsToday: 0, latencyP50Ms: 1.9, latencyP95Ms: 174.3, lastVisitAt: null },
  cost: { monthCredits: 0.07, capCredits: null },
  settings: { running: "sleep", access: "public" },
  runningCost: { state: "estimated", windowDays: 14, minimumHours: 24, measuredHours: 58, basis: "Measured over the last 14 days: awake 8 of the 58 hours measured, using 448 MB while awake, 2 GB stored and about 59,586 requests a month.", prices: "Today's prices: 0.2 credits an awake hour, 0.4 per GB of memory an awake hour, 10 per GB stored a month and 20 per million requests.", sleep: { credits: 74, awakeHoursPerMonth: 99.3, basis: "Awake about 99 hours a month, as it was 8 of the 58 hours measured in the last 14 days, using 448 MB while awake, with 2 GB stored and about 59,586 requests a month." }, alwaysOn: { credits: 184, awakeHoursPerMonth: 720, basis: "Awake all 720 hours of a month at the 448 MB it uses while awake, with the same 2 GB stored and about 59,586 requests a month." }, measured: { awakeHours: 8, memoryMb: 448, storageMb: 2048, requestsPerMonth: 59586 } },
  sharedWith: 0,
  endUsers: 0,
  status: "running",
  version: "f2a84f83c1f6d2852e9f62f57720ec931052273d",
  publishedAt: "2026-11-25T01:59:54Z",
  idleMinutes: 15,
};
const SECRETS = { scope: APP.scope, effective: [{ name: "MAIL_KEY", setAtLevel: "organisation", setAtPath: "acme", setAt: "2026-11-01T00:00:00Z", inherited: true, overrides: [] }], setBelow: [] };
const VIEWER = { ...ME, memberships: [{ ...ME.memberships[0], role: "viewer" }] };
const VIEWER_TREE = { generatedAt: "t", viewerRole: "viewer", organisation: null, divisions: [], needsYou: [] };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // The mode toggle is remembered; each test starts in normal mode.
  localStorage.clear();
});

function stub(extra: Record<string, Parameters<typeof stubApi>[0][string]> = {}) {
  return stubApi({
    "GET /api/me": json(ME),
    "GET /api/credits": json(CREDITS),
    "GET /api/tree": json({ generatedAt: "t", viewerRole: "owner", organisation: null, divisions: [], needsYou: [] }),
    "GET /api/notifications": json({ organisation: "acme", unread: 0, notifications: [] }),
    "GET /api/apps/a1": json(APP),
    "GET /api/secrets": json(SECRETS),
    "GET /api/ontology": json(ONTOLOGY_APP),
    "GET /api/apps/a1/dashboard": json([]),
    "GET /api/apps/a1/versions": json(VERSIONS),
    "GET /api/cascade": json([]),
    ...extra,
  });
}

/** The ask panel: the app page also carries "Change {app}", whose own "See what it costs" prices a change. */
const askPanel = () => screen.getByRole("region", { name: "Asking about this app" });

describe("asking about an app", () => {
  it("shows what it costs before anything is asked, then the answer and its chart, without the query in normal mode", async () => {
    const api = stub({ "POST /api/apps/a1/ask/estimate": json(ASK_ESTIMATE), "POST /api/apps/a1/ask": json(ASK_ANSWER) });
    renderWithStore(<AppView appId="a1" />);
    fireEvent.change(await screen.findByLabelText("Ask about this app"), { target: { value: "Which days are busiest?" } });
    expect(screen.queryByRole("button", { name: "Ask it" })).toBeNull();
    fireEvent.click(within(askPanel()).getByRole("button", { name: "See what it costs" }));
    expect(await screen.findByText("At most 0.42 credits.")).toBeTruthy();
    expect(api.calls.some((c) => c.path === "/api/apps/a1/ask")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Ask it" }));
    expect(await screen.findByText("Tuesday and Thursday are the busiest days.")).toBeTruthy();
    expect(screen.getByRole("img", { name: /visits: Mon 52, Tue 96, Thu 88/ })).toBeTruthy();
    expect(screen.getByText("Cost 0.11 credits of at most 0.42 credits")).toBeTruthy();
    expect(screen.queryByText("The query")).toBeNull();
  });

  it("names a question it cannot answer in words, and keeps the page", async () => {
    stub({ "POST /api/apps/a1/ask/estimate": json(ASK_ESTIMATE), "POST /api/apps/a1/ask": json({ title: "That question could not be turned into a safe query", status: 422, code: "ask_unanswerable" }, 422) });
    renderWithStore(<AppView appId="a1" />);
    fireEvent.change(await screen.findByLabelText("Ask about this app"), { target: { value: "Drop everything" } });
    fireEvent.click(within(askPanel()).getByRole("button", { name: "See what it costs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ask it" }));
    expect((await screen.findByText(/Try asking it another way/)).getAttribute("role")).toBe("alert");
  });

  it("keeps an answer on the dashboard at once, and takes it off again when the control plane refuses", async () => {
    stub({ "POST /api/apps/a1/ask/estimate": json(ASK_ESTIMATE), "POST /api/apps/a1/ask": json(ASK_ANSWER), "POST /api/apps/a1/dashboard": problem(403, "This needs the builder role") });
    renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByText("Nothing is kept on the dashboard yet")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ask about this app"), { target: { value: "Which days are busiest?" } });
    fireEvent.click(within(askPanel()).getByRole("button", { name: "See what it costs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ask it" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep this on the dashboard" }));
    expect(await screen.findByText(/It was not kept: This needs the builder role/)).toBeTruthy();
    expect(screen.getByText("Nothing is kept on the dashboard yet")).toBeTruthy();
  });

  async function askAndFail(body: Record<string, unknown>) {
    stub({ "POST /api/apps/a1/ask/estimate": json(ASK_ESTIMATE), "POST /api/apps/a1/ask": json(body, 422) });
    const rendered = renderWithStore(<AppView appId="a1" />);
    fireEvent.change(await screen.findByLabelText("Ask about this app"), { target: { value: "How many visits did it get today, by hour?" } });
    fireEvent.click(within(askPanel()).getByRole("button", { name: "See what it costs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ask it" }));
    return { ...rendered, alert: await within(askPanel()).findByRole("alert") };
  }

  it("says an answer too long to finish plainly, with what to ask instead (R2-6)", async () => {
    const { alert } = await askAndFail({ title: "The answer was too long to finish", detail: "Working out the answer took more room than one answer has, even when asked again with twice as much.", status: 422, code: "ask_too_long", credits: 0.04 });
    expect(alert.textContent).toContain("The answer was too long to finish.");
    expect(alert.textContent).toContain("Ask something shorter or narrower");
    expect(alert.textContent).not.toMatch(/ask_too_long|422/);
  });

  it("says a query that could not run in plain words in normal mode, never the database's message", async () => {
    const { alert } = await askAndFail({ title: "The query could not run", detail: 'column "id" does not exist', status: 422, code: "query_failed" });
    expect(alert.textContent).toContain("could not be answered from what the app records");
    expect(alert.textContent).not.toMatch(/query/i);
    expect(document.body.textContent).not.toMatch(/column|does not exist/);
  });

  it("shows an unanswerable question's plain reason, and the query and the database's message only in technical mode", async () => {
    const { alert, store } = await askAndFail({
      title: "That question could not be answered",
      detail: "It could not be worked out from what this app records. Try asking it another way.",
      status: 422,
      code: "ask_unanswerable",
      technical: { sql: "SELECT count(id) AS visits FROM requests", error: 'column "id" does not exist' },
    });
    expect(alert.textContent).toContain("It could not be worked out from what this app records.");
    expect(document.body.textContent).not.toContain("count(id)");
    expect(document.body.textContent).not.toContain("does not exist");
    act(() => void store.dispatch(modeSet("technical")));
    expect(screen.getByText("SELECT count(id) AS visits FROM requests")).toBeTruthy();
    expect(screen.getByText('column "id" does not exist')).toBeTruthy();
  });

  it("shows a declined question's own plain reason", async () => {
    const { alert } = await askAndFail({ title: "That question cannot be answered from what this app records", detail: "The app does not record where its visitors come from.", status: 422, code: "ask_unanswerable" });
    expect(alert.textContent).toContain("The app does not record where its visitors come from.");
  });

  it("offers estimates but not asking to a Viewer", async () => {
    stub({ "GET /api/me": json(VIEWER), "GET /api/tree": json(VIEWER_TREE), "POST /api/apps/a1/ask/estimate": json(ASK_ESTIMATE) });
    renderWithStore(<AppView appId="a1" />);
    fireEvent.change(await screen.findByLabelText("Ask about this app"), { target: { value: "Visits?" } });
    fireEvent.click(within(askPanel()).getByRole("button", { name: "See what it costs" }));
    expect(await screen.findByText(/needs the Builder role here/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask it" })).toBeNull();
  });
});

describe("the dashboard", () => {
  it("shows a skeleton, then each kept question re-run, and a broken one says why", async () => {
    stub({ "GET /api/apps/a1/dashboard": json([SAVED, { ...SAVED, id: "q2", question: "Bookings?", error: "It reads a table the app no longer has." }]) });
    renderWithStore(<AppView appId="a1" />);
    const list = await screen.findByRole("list", { name: "Kept questions" });
    expect(within(list).getByText("About forty a day this week.")).toBeTruthy();
    expect(within(list).getByText("This question no longer runs: It reads a table the app no longer has.")).toBeTruthy();
  });

  it("records a failed read on the page", async () => {
    stub({ "GET /api/apps/a1/dashboard": problem(503, "Questions about apps cannot be answered yet") });
    renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByText("The dashboard could not be loaded")).toBeTruthy();
  });

  it("says why a kept question no longer works out in plain words, and what failed underneath only in technical mode", async () => {
    stub({
      "GET /api/apps/a1/dashboard": json([{ ...SAVED, error: "It can no longer be worked out from what the app records.", technical: { sql: "SELECT count(id) AS n FROM requests", error: 'column "id" does not exist' } }]),
    });
    const { store } = renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByText("This question no longer runs: It can no longer be worked out from what the app records.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("does not exist");
    act(() => void store.dispatch(modeSet("technical")));
    expect(screen.getByText('column "id" does not exist')).toBeTruthy();
  });

  it("shows each saved query only in technical mode", async () => {
    stub({ "GET /api/apps/a1/dashboard": json([SAVED]) });
    const { store } = renderWithStore(<AppView appId="a1" />);
    await screen.findByRole("list", { name: "Kept questions" });
    expect(screen.queryByText("The query")).toBeNull();
    act(() => void store.dispatch(modeSet("technical")));
    expect(screen.getByText("The query")).toBeTruthy();
  });
});

describe("history", () => {
  // console-small 31: a down app's current version is not a green "Live now" while Health says Down.
  it("names the current version of a down app plainly, never Live now", async () => {
    stub({ "GET /api/apps/a1": json({ ...APP, status: "failed", health: { state: "down", summary: "It crashed." } }) });
    renderWithStore(<AppView appId="a1" />);
    const list = await screen.findByRole("list", { name: "Versions" });
    expect(within(list).queryByText("Live now")).toBeNull();
    expect(within(list).getByText("Current version")).toBeTruthy();
  });

  it("lists versions with who made each and which is live, in plain words", async () => {
    stub();
    renderWithStore(<AppView appId="a1" />);
    const list = await screen.findByRole("list", { name: "Versions" });
    expect(within(list).getByText("Fix ownership check on book status update")).toBeTruthy();
    expect(within(list).getByText("Replace the Notes screens with the Books screens")).toBeTruthy();
    // D38: the factory's own bookkeeping is folded behind "Show every saved step" in normal mode.
    expect(within(list).queryByText("Endgame recorded its progress")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show every saved step (1 more)" }));
    expect(within(screen.getByRole("list", { name: "Versions" })).getByText("Endgame recorded its progress")).toBeTruthy();
    expect(within(list).getAllByRole("link", { name: "Theo" })[0]?.getAttribute("href")).toBe("/employees/e1");
    expect(within(list).getByText("Live now")).toBeTruthy();
    expect(list.textContent).not.toMatch(/f2a84f83|web\/src/);
    expect(screen.getByRole("button", { name: "Show earlier versions" })).toBeTruthy();
  });

  it("asks before bringing a version back, says a public app becomes private, and reports the result", async () => {
    const api = stub({ "POST /api/apps/a1/versions/0a38497783f51c9f0e344298c429e72d336b8814/restore": json({ version: VERSIONS.versions[2], published: true, madePrivate: true, publishError: null }) });
    renderWithStore(<AppView appId="a1" />);
    const list = await screen.findByRole("list", { name: "Versions" });
    const row = list.querySelector('[data-version="0a38497783f51c9f0e344298c429e72d336b8814"]') as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /^Bring back “Replace the Notes screens/ }));
    const dialog = within(row).getByRole("alertdialog");
    expect(dialog.textContent).toContain("It is public now, so it becomes private");
    fireEvent.click(within(dialog).getByRole("button", { name: "Bring it back" }));
    expect(await screen.findByText("The earlier version is back and running.")).toBeTruthy();
    expect(screen.getByText(/It was public, so it is private now/)).toBeTruthy();
    expect(api.calls.some((c) => c.method === "POST" && c.path.endsWith("/restore"))).toBe(true);
  });

  it("keeps the live version when a restore is refused, with the reason", async () => {
    stub({ "POST /api/apps/a1/versions/0a38497783f51c9f0e344298c429e72d336b8814/restore": problem(502, "Hosting did not answer") });
    renderWithStore(<AppView appId="a1" />);
    const row = (await screen.findByRole("list", { name: "Versions" })).querySelector('[data-version="0a38497783f51c9f0e344298c429e72d336b8814"]') as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: /^Bring back “Replace the Notes screens/ }));
    fireEvent.click(within(row).getByRole("button", { name: "Bring it back" }));
    expect(await screen.findByText(/That version was not brought back: Hosting did not answer/)).toBeTruthy();
  });

  it("records a failed read and an empty history distinctly", async () => {
    stub({ "GET /api/apps/a1/versions": problem(502, "Hosting did not answer") });
    renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByText("The history could not be loaded")).toBeTruthy();
    cleanup();
    stub({ "GET /api/apps/a1/versions": json({ appId: "a1", live: null, versions: [], hasMore: false }) });
    renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByText("No versions yet")).toBeTruthy();
  });

  // R2-4: the server's plain title per version; every saved step without one folded; "Live now" on a published change.
  const V = (commit: string, message: string, extra: Record<string, unknown> = {}) => ({ commit: commit.repeat(40).slice(0, 40), message, at: "2026-11-26T10:00:00Z", author: { kind: "employee", id: "e1", name: "Theo" }, live: false, ...extra });
  const TITLED = {
    appId: "a1",
    live: "a".repeat(40),
    versions: [
      V("a", "Record progress: book-count-line is built and checked", { author: { kind: "factory", id: null, name: "The factory" }, live: true, title: null }),
      V("b", "Repair [book-count-line] evidence: connect call_app calls to r1/r2/r3", { title: null }),
      V("c", "Verify book-count line is above the list (r2)", { title: null }),
      V("d", "book-count-line: show how many books the home page lists", { title: "Show how many books the home page lists" }),
      V("e", "Give the book count its own single-book test", { title: null, published: false }),
      V("f", "Start from the app kit", { title: "The first version" }),
    ],
    hasMore: false,
  };

  it("R2-4: normal mode lists the plain titles only, folds every other step, and marks the published change live", async () => {
    stub({ "GET /api/apps/a1/versions": json(TITLED) });
    const { store } = renderWithStore(<AppView appId="a1" />);
    const list = await screen.findByRole("list", { name: "Versions" });
    expect(within(list).getAllByRole("listitem").map((li) => li.querySelector("span")?.textContent)).toEqual(["Show how many books the home page lists", "The first version"]);
    expect(list.textContent).not.toMatch(/Repair \[|r1\/r2\/r3|Verify book-count|recorded its progress/);
    const live = list.querySelector(`[data-version="${"d".repeat(40)}"]`) as HTMLElement;
    expect(within(live).getByText("Live now")).toBeTruthy();
    expect(within(live).queryByRole("button", { name: /^Bring back/ })).toBeNull();
    expect(within(list).getAllByText("Live now")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Show every saved step (4 more)" }));
    expect(within(screen.getByRole("list", { name: "Versions" })).getAllByText("Live now")).toHaveLength(1);
    // Technical mode: everything, raw, the badge where the server put it.
    act(() => void store.dispatch(modeSet("technical")));
    const all = screen.getByRole("list", { name: "Versions" });
    expect(within(all).getAllByRole("listitem")).toHaveLength(6);
    expect(within(all).getByText("Repair [book-count-line] evidence: connect call_app calls to r1/r2/r3")).toBeTruthy();
    expect(within(all.querySelector(`[data-version="${"a".repeat(40)}"]`) as HTMLElement).getByText("Live now")).toBeTruthy();
  });

  it("R2-4: from an older server, a live bookkeeping step hands its badge to the change beneath it; plainTitle is read too", () => {
    const old = TITLED.versions.map((v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== "title" && k !== "published"))) as never[];
    const rows = historyRows(old, false, false).rows;
    expect(rows.map((r) => r.title)).toEqual(["Show how many books the home page lists", "Give the book count its own single-book test", "Start from the app kit"]);
    expect(rows.find((r) => r.live)?.title).toBe("Show how many books the home page lists");
    const aliased = [V("a", "x", { plainTitle: "A plain change", live: true }), V("b", "y", { plainTitle: null })] as never[];
    expect(historyRows(aliased, false, false)).toMatchObject({ rows: [{ title: "A plain change", live: true }], folded: 1 });
  });

  it("names a version by its first line, its id only in technical mode", () => {
    expect(versionTitle(VERSIONS.versions[2] as never, false)).toBe("Replace the Notes screens with the Books screens");
    expect(versionTitle(VERSIONS.versions[2] as never, true)).toBe("frontend-books: replace the Notes screens with the Books screens");
  });

  it("names a restore for what it is, not by its commit id", () => {
    const restore = { commit: "c".repeat(40), message: "Restore the version 8433c60166e2", at: "t", author: { kind: "person", id: "u1", name: "Ada Lovelace" }, live: true };
    expect(versionTitle(restore as never, false)).toBe("Brought back an earlier version");
    expect(versionTitle(restore as never, true)).toBe("Restore the version 8433c60166e2");
  });
});

describe("what it uses, and taking it away", () => {
  it("lists the services it leans on, its secrets by name, and that assistants can use it", async () => {
    stub();
    renderWithStore(<AppView appId="a1" />);
    const uses = await screen.findByRole("list", { name: "What it uses" });
    expect(within(uses).getByText("Sign-in")).toBeTruthy();
    expect(within(uses).getByText("Health and traffic")).toBeTruthy();
    expect(within(uses).getByText("1 secret")).toBeTruthy();
    expect(within(uses).getByText("Open to AI assistants")).toBeTruthy();
    // The secrets' names are the Secrets card's to list, once: never again here (real #37).
    expect(screen.queryByText(/^Secrets it can read:/)).toBeNull();
    expect(screen.getAllByText("MAIL_KEY")).toHaveLength(1);
    expect(screen.queryByText(/MCP:/)).toBeNull();
  });

  it("lets the Owner download everything, and says plainly when the download cannot be made", async () => {
    stub({ "GET /api/apps/a1/export": json({ title: "Not found", detail: "Dock found nothing for the data export.", status: 404 }, 404) });
    renderWithStore(<AppView appId="a1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Download everything" }));
    expect((await screen.findByText(/The download could not be made: Dock found nothing for the data export/)).getAttribute("role")).toBe("alert");
  });

  it("tells anyone but the Owner that only the Owner can download it", async () => {
    stub({ "GET /api/me": json(VIEWER), "GET /api/tree": json(VIEWER_TREE) });
    renderWithStore(<AppView appId="a1" />);
    expect(await screen.findByText("Only the Owner can download it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download everything" })).toBeNull();
  });

  it("shows what the app is underneath only in technical mode, and never its version id in normal mode", async () => {
    stub();
    const { store } = renderWithStore(<AppView appId="a1" />);
    await screen.findByRole("heading", { name: "Ledger web" });
    expect(document.body.textContent).not.toContain("f2a84f83c1f6d2852e9f62f57720ec931052273d");
    expect(screen.getByText("No errors today")).toBeTruthy();
    act(() => void store.dispatch(modeSet("technical")));
    const underneath = screen.getByRole("region", { name: "Underneath" });
    expect(within(underneath).getByText("awake")).toBeTruthy();
    expect(within(underneath).getAllByText("f2a84f83c1f6d2852e9f62f57720ec931052273d").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByText(/MCP: .*\/mcp\/apps\/a1/)).toBeTruthy());
  });
});

describe("after the real-stack walk", () => {
  // D38: a repair's progress note reads as bookkeeping; a real change, and the live version, never do.
  it("tells the factory's bookkeeping from a change", () => {
    const v = (message: string, kind: "employee" | "factory" = "employee", live = false) => ({ commit: "c", message, at: "t", author: { kind, id: null, name: "Theo" }, live });
    expect(isBookkeeping(v("Record real-id running-app verification of the Notes→Books replacement (repair round 2)"))).toBe(true);
    expect(isBookkeeping(v("Document repair round 1"))).toBe(true);
    expect(isBookkeeping(v("Anything", "factory"))).toBe(true);
    expect(isBookkeeping(v("Anything", "factory", true))).toBe(false);
    expect(isBookkeeping(v("Fix ownership check on book status update"))).toBe(false);
    expect(isBookkeeping(v("Repair [book-count-line] evidence: connect call_app calls to r1/r2/r3"))).toBe(true);
    expect(isBookkeeping(v("Verify book-count line is above the list (r2)"))).toBe(true);
  });

  // D35: the graph names service:data for an app that has run or stores data; nothing is guessed beyond its edges.
  // One name everywhere: "Stored data", as the organisation's "How data flows" matrix heads its column.
  it("counts Stored data among what an app uses when the graph says so, and nothing it does not", async () => {
    expect(servicesOf({ id: "a1" }, ONTOLOGY_APP)).toEqual(["telemetry", "identity", "data"]);
    expect(servicesOf({ id: "a1" }, { nodes: [], edges: [] })).toEqual([]);
    stub();
    renderWithStore(<AppView appId="a1" />);
    expect(within(await screen.findByRole("list", { name: "What it uses" })).getByText("Stored data")).toBeTruthy();
  });

  // D50: the same plain service names wherever a service is named.
  it("names a service the way the app page does", () => {
    expect(reuseLabel("identity (service)")).toBe("Sign-in");
    expect(reuseLabel("the email service")).toBe("Email");
    expect(reuseLabel("data")).toBe("Stored data");
    expect(reuseLabel("Court booking's sessions")).toBe("Court booking's sessions");
  });

  // D39: while the one call runs, the page says what it does and how long it usually takes.
  it("says what asking does while it waits", async () => {
    stub({ "POST /api/apps/a1/ask/estimate": json(ASK_ESTIMATE), "POST /api/apps/a1/ask": "pending" });
    renderWithStore(<AppView appId="a1" />);
    fireEvent.change(await screen.findByLabelText("Ask about this app"), { target: { value: "Visits this week?" } });
    fireEvent.click(within(askPanel()).getByRole("button", { name: "See what it costs" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ask it" }));
    expect((await screen.findByTestId("ask-progress")).textContent).toContain("usually takes up to half a minute");
  });

  // D39: a bar or line starts at zero, so 4 → 3 reads as a quarter less, not a collapse.
  it("draws a table answer as the house table: a named list, one row per record, every cell under its column", () => {
    render(<AskChartView chart={null} columns={["day", "visits"]} rows={[{ day: "Monday", visits: 1840.4 }, { day: "Tuesday", visits: 7.466 }]} />);
    const list = screen.getByRole("list", { name: "The answer's rows" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(list.textContent).toContain("1,840");
    expect(list.textContent).toContain("7.47");
    cleanup();
  });

  // console-desktop 23: a name and its figure on one line, the figure at the row's right edge.
  it("draws a two-column answer as a name and its figure on one line, never a card per row", () => {
    render(<AskChartView chart={null} columns={["time", "no_shows"]} rows={[{ time: "21:30", no_shows: 7 }]} />);
    const row = screen.getByRole("list", { name: "The answer's rows" }).querySelector("li") as HTMLElement;
    expect(row.className).toContain("justify-between");
    expect(row.children).toHaveLength(2);
    expect(row.lastElementChild?.textContent).toBe("7");
    expect(screen.getByText("No shows")).toBeTruthy();
    cleanup();
  });

  it("draws bars and lines from zero", () => {
    const chart = (kind: "bar" | "line") => ({ kind, x: "day", y: ["visits"], series: [{ name: "visits", points: [{ x: "Mon", y: 4 }, { x: "Tue", y: 3 }] }] });
    const { container, unmount } = render(<AskChartView chart={chart("bar")} columns={[]} rows={[]} />);
    const shares = [...container.querySelectorAll<HTMLElement>("[data-share]")].map((el) => el.dataset.share);
    expect(shares).toEqual(["100", "75"]);
    // Every bar is drawn in the accent from its first frame: no entrance animation that could leave it at nothing.
    for (const bar of container.querySelectorAll("[data-share]")) {
      expect(bar.className).toContain("bg-primary");
      expect(bar.className).not.toContain("animate-");
    }
    unmount();
    const line = render(<AskChartView chart={chart("line")} columns={[]} rows={[]} />);
    expect(line.container.textContent).toContain("0");
    const points = line.container.querySelector("polyline")?.getAttribute("points") ?? "";
    // 3 of 4 sits a quarter of the way down from the top, not at the bottom.
    const ys = points.split(" ").map((p) => Number(p.split(",")[1]));
    expect(ys[1]).toBeGreaterThan(ys[0] ?? 0);
    expect(ys[1]).toBeLessThan(150);
    // Round gridlines from zero, a dot for each point that says its value on hover, and the day under each.
    expect([...line.container.querySelectorAll("[data-tick]")].map((t) => t.textContent)).toEqual(["0", "1", "2", "3", "4"]);
    expect(line.container.querySelectorAll("line")).toHaveLength(5);
    expect([...line.container.querySelectorAll("[role=tooltip]")].map((t) => t.textContent)).toEqual(["Mon: 4", "Tue: 3"]);
  });

  it("rounds an axis to 1, 2 or 5 of a power of ten", () => {
    expect(niceStep(203)).toBe(50);
    expect(niceStep(61)).toBe(20);
    expect(niceStep(4)).toBe(1);
    expect(niceStep(0)).toBe(1);
  });

  // D34 + D37: what saving said sits under the field, and the side panel says one thing at a time.
  it("keeps the idle-minutes field whole beside its message, and one message in the side panel", async () => {
    stub({
      "POST /api/apps/a1/settings": json({ ...APP, idleMinutes: 30 }),
      "GET /api/cascade": json([]),
      "PUT /api/cascade": json({ kind: "budget", key: "monthly_credits", value: 50, setAtLevel: "app", setAtPath: APP.scope, setAt: "t", overrides: [] }),
    });
    renderWithStore(<AppView appId="a1" />);
    fireEvent.change(await screen.findByLabelText("Sleeps after this many idle minutes"), { target: { value: "30" } });
    const form = screen.getByRole("form", { name: "Idle minutes before it sleeps" });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    const saved = await screen.findByText("It sleeps after 30 idle minutes now.");
    // The message is not in the field's row, so it cannot squeeze the field; "Save" is in that row, beside it (D34).
    const input = screen.getByLabelText("Sleeps after this many idle minutes");
    const row = input.parentElement as HTMLElement;
    expect(within(row).getByRole("button", { name: "Save" })).toBeTruthy();
    expect(row.contains(saved)).toBe(false);
    // Another card acts: the first card's message goes.
    fireEvent.click(screen.getAllByRole("button", { name: "Set its own" })[0] as HTMLElement);
    expect(screen.queryByText("It sleeps after 30 idle minutes now.")).toBeTruthy();
    fireEvent.change(screen.getAllByLabelText("Credits a month")[0] as HTMLElement, { target: { value: "50" } });
    fireEvent.click(within(screen.getAllByRole("form", { name: /^Set its/ })[0] as HTMLElement).getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/may spend 50 credits a month here/)).toBeTruthy();
    expect(screen.queryByText("It sleeps after 30 idle minutes now.")).toBeNull();
  });

  // D37 + D79: "The app itself" says one thing at a time, and a refused delete is a plain sentence.
  it("offers Delete only when the app can be deleted, and says why not otherwise (console-small 15)", async () => {
    stub();
    renderWithStore(<AppView appId="a1" />);
    const del = await screen.findByRole("button", { name: /^Delete Ledger/ });
    expect((del as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Only an empty app can be deleted, and Ledger web holds its published versions/)).toBeTruthy();
  });

  it("goes by the control plane's deletable: refused even when the page sees nothing held, offered when it says yes (console-small 15)", async () => {
    stub({ "GET /api/apps/a1": json({ ...APP, version: null, publishedAt: null, notBuilt: null, status: "draft", cost: { ...APP.cost, monthCredits: 0 }, deletable: false }) });
    renderWithStore(<AppView appId="a1" />);
    const del = await screen.findByRole("button", { name: /^Delete Ledger/ });
    expect((del as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/holds its work and credit history/)).toBeTruthy();
    cleanup();
    stub({ "GET /api/apps/a1": json({ ...APP, deletable: true }) });
    renderWithStore(<AppView appId="a1" />);
    expect(((await screen.findByRole("button", { name: /^Delete Ledger/ })) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says where its idle minutes come from (real-stack 7 #11)", async () => {
    stub({ "GET /api/apps/a1": json({ ...APP, idleMinutes: 30, idleMinutesSetAt: "acme/tools" }) });
    renderWithStore(<AppView appId="a1" />);
    expect((await screen.findAllByText(/^From /)).some((e) => e.getAttribute("data-idle-source") === "above")).toBe(true);
    cleanup();
    stub({ "GET /api/apps/a1": json({ ...APP, idleMinutes: 20, idleMinutesSetAt: APP.scope }) });
    renderWithStore(<AppView appId="a1" />);
    await waitFor(() => expect(document.querySelector("[data-idle-source=here]")).not.toBeNull());
  });

  it("replaces the rename note with the delete refusal, worded plainly", async () => {
    // A draft that holds nothing the page can see is offered Delete; the control plane may still refuse it.
    stub({
      "GET /api/apps/a1": json({ ...APP, version: null, publishedAt: null, notBuilt: null, status: "draft", cost: { ...APP.cost, monthCredits: 0 } }),
      "PATCH /api/apps/a1": json({ id: "a1", level: "app", slug: "web", name: "Ledger site", path: APP.scope, status: "active", createdAt: "t" }),
      "DELETE /api/apps/a1": problem(409, `'${APP.scope}' still has children, work or credit history attached. Archive it instead (status: archived).`),
    });
    renderWithStore(<AppView appId="a1" />);
    const itself = await screen.findByRole("form", { name: "Rename the app" });
    fireEvent.change(within(itself).getByRole("textbox", { name: "Name" }), { target: { value: "Ledger site" } });
    fireEvent.click(within(itself).getByRole("button", { name: "Save the name" }));
    expect(await screen.findByText("It is called Ledger site now.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Delete Ledger/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Yes, delete Ledger/ }));
    const refusal = await screen.findByText(/was not deleted/);
    expect(refusal.textContent).toContain("It still has things beneath it, work or credit history. Archive it instead");
    expect(refusal.textContent).not.toMatch(/\(409\)|status: archived|\//);
    expect(screen.queryByText("It is called Ledger site now.")).toBeNull();
  });
});
