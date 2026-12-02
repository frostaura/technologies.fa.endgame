import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hireFixture } from "@/test/fixtures";
import { ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { HireView } from "./HireView";
import { HiresView } from "./HiresView";

const CREDITS = { scope: "acme", balance: 5, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };
const TREE = { generatedAt: "t", viewerRole: "owner", organisation: { id: "o1", slug: "acme", name: "Acme", summary: null, spend: { monthCredits: 0 }, workers: [] }, divisions: [{ id: "d", slug: "tools", name: "Tools", spend: { monthCredits: 0 }, workers: [], projects: [] }], needsYou: [] };

function stub(hire: Response | "pending", extra = {}) {
  return stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/tree": json(TREE), "GET /api/hires/h1": hire, ...extra });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("HireView", () => {
  it("puts the decision beside the proposal, under what it costs, and names every side card (console-desktop 33)", async () => {
    stub(json(hireFixture()));
    renderWithStore(<HireView hireId="h1" />);
    const side = await screen.findByRole("complementary", { name: "Beside this page" });
    expect(within(side).getByRole("button", { name: /^Hire Lin/ })).toBeTruthy();
    expect(within(side).getByRole("button", { name: "Decline" })).toBeTruthy();
    expect(within(side).getByRole("heading", { name: "If it has nothing to do" })).toBeTruthy();
    expect(within(screen.getByRole("main")).queryByRole("button", { name: /^Hire Lin/ })).toBeNull();
    // Editing waits the decision: it is made on the page, and the side card says so.
    fireEvent.click(within(side).getByRole("button", { name: "Edit the proposal" }));
    expect(await screen.findByRole("form", { name: "Edit the proposal" })).toBeTruthy();
    expect(within(side).getByText("Save or cancel the edit to decide on it.")).toBeTruthy();
  });


  it("makes editing the main choice when the hire is more than the budget has room for (real-stack 5 #8)", async () => {
    stub(json(hireFixture({ withinBudget: false })));
    renderWithStore(<HireView hireId="h1" />);
    const card = await screen.findByTestId("hire-decision");
    const edit = within(card).getByRole("button", { name: "Edit the proposal" });
    const anyway = within(card).getByRole("button", { name: "Hire Lin anyway" });
    expect(edit.className).toContain("bg-primary");
    expect(anyway.className).not.toContain("bg-primary");
    cleanup();
    stub(json(hireFixture({ withinBudget: true })));
    renderWithStore(<HireView hireId="h1" />);
    const fits = await screen.findByTestId("hire-decision");
    expect(within(fits).getByRole("button", { name: "Hire Lin" }).className).toContain("bg-primary");
    expect(within(fits).queryByRole("button", { name: /anyway/ })).toBeNull();
  });

  it("loading, failed", async () => {
    stub("pending");
    const first = renderWithStore(<HireView hireId="h1" />);
    expect(screen.getAllByRole("status")[0]?.dataset.state).toBe("loading");
    first.unmount();
    stub(problem(404, "Not found"));
    renderWithStore(<HireView hireId="h1" />);
    expect((await screen.findByRole("alert")).textContent).toContain("This hire proposal could not be found");
    // A not-found is an answer: the way back, not a retry (D62).
    expect(screen.getByRole("link", { name: "Back to the org chart" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says one cost everywhere when its own budget is below the expected cost (D24)", async () => {
    const capped = hireFixture({ expectedMonthlyCredits: 1500, jobDescription: { ...hireFixture().jobDescription, monthlyCreditLimit: 800 } });
    stub(json(capped));
    renderWithStore(<HireView hireId="h1" />);
    expect(await screen.findByText("800")).toBeTruthy();
    expect(screen.getByText("credits a month, at most")).toBeTruthy();
    expect(screen.getByText("Its own budget caps it.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Hire Lin/ }));
    expect(screen.getByText("Hire Lin at about 800 credits a month?")).toBeTruthy();
    expect(document.body.textContent).not.toContain("1,500");
  });

  it("shows the drafted job and its monthly cost in plain words, and whether it fits the budget", async () => {
    stub(json(hireFixture()));
    renderWithStore(<HireView hireId="h1" />);
    expect(await screen.findByRole("heading", { name: "Lin, Engineer" })).toBeTruthy();
    expect(screen.getByText("Build Ledger to its plan.")).toBeTruthy();
    expect(screen.getByText("Strong, for building")).toBeTruthy();
    expect(screen.getByText("300")).toBeTruthy();
    expect(screen.getByText("Over budget").closest("[title]")?.getAttribute("title")).toBe("More than the budget has room for");
    expect(document.body.textContent).not.toContain("build-t1");
  });

  it("shows a proposal the platform withdrew as closed, with why, and no decision to make", async () => {
    stub(json(hireFixture({ status: "declined", withdrawn: true, decision: { via: "platform", by: "Endgame", at: "2026-11-26T10:00:00Z", note: "The build it was for was cancelled before anything was built." } })));
    renderWithStore(<HireView hireId="h1" />);
    expect(await screen.findByText("Withdrawn")).toBeTruthy();
    expect(screen.getByText(/This proposal was withdrawn on .*: nobody needs to answer it\./)).toBeTruthy();
    expect(screen.getByText("The build it was for was cancelled before anything was built.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Hire / })).toBeNull();
    expect(screen.queryByText("This hire was declined")).toBeNull();
    // A withdrawn hire is weighed against no budget: no red warning (ARCH-011).
    expect(screen.queryByText("Over budget")).toBeNull();
    expect(screen.queryByText("Fits the budget")).toBeNull();
  });

  it("accepts after confirming, with a note", async () => {
    const api = stub(json(hireFixture()), { "POST /api/hires/h1/accept": json(hireFixture({ status: "accepted", employeeId: "e7", decision: { via: "person", by: "Owner", at: "2026-11-24T10:00:00Z", note: "Go" } })) });
    renderWithStore(<HireView hireId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: /^Hire Lin/ }));
    const form = screen.getByRole("form", { name: "Confirm the hire" });
    fireEvent.change(within(form).getByLabelText(/A note for the record/), { target: { value: "Go" } });
    fireEvent.click(within(form).getByRole("button", { name: "Yes, hire" }));
    expect(await screen.findByRole("link", { name: "See Lin’s record" })).toBeTruthy();
    expect(api.calls.find((c) => c.method === "POST")?.body).toEqual({ note: "Go" });
  });

  it("declines, and a refused decision rolls back with the reason", async () => {
    stub(json(hireFixture()), { "POST /api/hires/h1/decline": problem(409, "Already decided") });
    renderWithStore(<HireView hireId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, decline" }));
    expect(await screen.findByText(/Your decision was not recorded: Already decided/)).toBeTruthy();
    expect(screen.getByText("Hire proposed")).toBeTruthy();
  });

  it("says before a decline, and after it, when a recurring role can be proposed again (R5-3)", async () => {
    const recurring = hireFixture({ trigger: "promotion", raisedBy: "runner", needKey: "promotion:n:gap researcher", holdDays: 30 });
    stub(json(recurring), {
      "POST /api/hires/h1/decline": json({ ...recurring, status: "declined", holdDays: null, proposedAgainFrom: "2026-12-27T10:00:00Z", decision: { via: "person", by: "Owner", at: "2026-11-27T10:00:00Z", note: null } }),
    });
    renderWithStore(<HireView hireId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    const form = screen.getByRole("form", { name: "Confirm declining" });
    expect(within(form).getByText(/^It will not be proposed again here for 30 days, until .*\d{4}, however many more contractors are briefed\. You can still ask for this hire yourself before then\.$/)).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Yes, decline" }));
    expect(await screen.findByText(/^It will not be proposed again here before 27 Dec 2026\. You can ask for this hire yourself at any time\.$/)).toBeTruthy();
  });

  it("promises no hold for a need a decline does not hold", async () => {
    stub(json(hireFixture({ holdDays: null })));
    renderWithStore(<HireView hireId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    expect(screen.getByText("Decline this hire? The same need can be raised again later.")).toBeTruthy();
    expect(screen.queryByText(/will not be proposed again/)).toBeNull();
  });

  it("edits the proposal optimistically and puts it back when refused", async () => {
    const api = stub(json(hireFixture()), { "PATCH /api/hires/h1": problem(400, "Unknown model tier") });
    renderWithStore(<HireView hireId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit the proposal" }));
    fireEvent.change(screen.getByLabelText("Expected credits a month"), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "Save the proposal" }));
    expect(await screen.findByText(/The edit was not saved: Unknown model tier/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("300")).toBeTruthy());
    expect((api.calls.find((c) => c.method === "PATCH")?.body as { expectedMonthlyCredits: number }).expectedMonthlyCredits).toBe(250);
  });

  it("saves a budget below the expected cost as the cost too, so the page and the server agree (D24)", async () => {
    const api = stub(json(hireFixture()), { "PATCH /api/hires/h1": "pending" });
    renderWithStore(<HireView hireId="h1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit the proposal" }));
    fireEvent.change(screen.getByLabelText("Its own monthly budget (optional)"), { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: "Save the proposal" }));
    expect(await screen.findByText("200")).toBeTruthy();
    expect(api.calls.find((c) => c.method === "PATCH")?.body).toMatchObject({ expectedMonthlyCredits: 200, jobDescription: { monthlyCreditLimit: 200 } });
  });
});

describe("HiresView", () => {
  it("lists proposals waiting and decided, and proposes a recurring contractor role as a hire", async () => {
    window.history.replaceState(null, "", "/hires?scope=acme");
    const api = stubApi({
      "GET /api/me": json(ME),
      "GET /api/credits": json(CREDITS),
      "GET /api/tree": json(TREE),
      "GET /api/hires": json([hireFixture(), hireFixture({ id: "h2", status: "declined", name: "Ruth" })]),
      "GET /api/employees/recurring-roles": json([{ scope: "acme/tools", role: "Competitor sweep", contractors: 3, windowDays: 30, costCredits: 90, lastBriefedBy: "e1", lastBrief: "Sweep the competitors." }]),
      "POST /api/hires": json(hireFixture({ id: "h9" }), 201),
    });
    renderWithStore(<HiresView />);
    expect(await screen.findByRole("link", { name: /Lin, Engineer for Tools/ })).toBeTruthy();
    const decided = screen.getByRole("region", { name: "Decided" });
    expect(decided.textContent).toContain("Ruth");
    // A decided row is one line: its reason is folded under "Why" (real-stack 8 #43).
    const why = within(decided).getByRole("button", { name: "Why" });
    expect(why.getAttribute("aria-expanded")).toBe("false");
    const before = decided.textContent ?? "";
    fireEvent.click(why);
    expect(why.getAttribute("aria-expanded")).toBe("true");
    expect((decided.textContent ?? "").length).toBeGreaterThan(before.length);
    // A waiting proposal's state is whether it fits the budget; the section already says it waits (real-stack 47).
    const waiting = screen.getByRole("region", { name: "Waiting for you" });
    // A short tag (console-small 6): the whole sentence is its tooltip.
    expect(within(waiting).getByText("Over budget").closest("[title]")?.getAttribute("title")).toBe("More than the budget has room for");
    // Amber, a question for a person, never the red of a failure (real-stack 37).
    expect(within(waiting).getByText("Over budget").closest("[title]")?.className).toContain("bg-warn-tint");
    expect(within(waiting).queryByText("Waiting for you", { selector: "span" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Propose as a permanent hire" }));
    fireEvent.change(screen.getByLabelText("Name the new employee"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByRole("button", { name: "Propose the hire" }));
    await waitFor(() => expect(window.location.pathname).toBe("/hires/h9"));
    expect(api.calls.find((c) => c.method === "POST")?.body).toMatchObject({ scope: "acme/tools", name: "Sam", role: "Competitor sweep", trigger: "promotion", expectedMonthlyCredits: 90 });
  });

  // D78: with a proposal for the role already waiting, the aside leads to it instead of proposing again.
  it("leads a recurring role whose proposal already waits to that proposal", async () => {
    window.history.replaceState(null, "", "/hires?scope=acme");
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/credits": json(CREDITS),
      "GET /api/tree": json(TREE),
      "GET /api/hires": json([hireFixture({ id: "h7", scope: "acme/tools", role: "Competitor sweep", trigger: "promotion", contractorRole: "Competitor sweep" })]),
      "GET /api/employees/recurring-roles": json([{ scope: "acme/tools", role: "Competitor sweep", contractors: 3, windowDays: 30, costCredits: 90, lastBriefedBy: "e1", lastBrief: "Sweep the competitors." }]),
    });
    renderWithStore(<HiresView />);
    const open = await screen.findByRole("link", { name: "Already proposed — open it" });
    expect(open.getAttribute("href")).toBe("/hires/h7");
    expect(screen.queryByRole("button", { name: "Propose as a permanent hire" })).toBeNull();
  });

  it("shows nothing proposed as an empty state, and a failed read as a failure", async () => {
    window.history.replaceState(null, "", "/hires?scope=acme");
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/tree": json(TREE), "GET /api/hires": json([]), "GET /api/employees/recurring-roles": problem(500, "Down") });
    renderWithStore(<HiresView />);
    expect(await screen.findByText("No hires have been proposed here")).toBeTruthy();
    expect(await screen.findByText("Recurring roles could not be loaded")).toBeTruthy();
  });
});
