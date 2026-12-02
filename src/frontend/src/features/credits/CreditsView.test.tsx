import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Credits } from "@/store/types";
import { ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { CreditsView } from "./CreditsView";

const CREDITS: Credits = {
  scope: "acme",
  balance: 4321,
  month: { spent: 300, ai: 200, hosting: 100 },
  monthsLeftAtPace: 14.4,
  budgets: [
    { scope: "acme", name: "Acme", level: "organisation", depth: 0, spentCredits: 300, capCredits: 1000, appId: null },
    { scope: "acme/tools", name: "Tools", level: "division", depth: 1, spentCredits: 250, capCredits: null, appId: null },
    { scope: "acme/tools/ledger/web", name: "Ledger web", level: "app", depth: 3, spentCredits: 90, capCredits: 100, appId: "a1" },
  ],
  estimates: { pieces: 8, withinPercent: 11, under: 5, over: 3, largestMissPercent: 19, typicalGapPercent: -12.5, typically: "under", enoughToSay: true },
  notCharged: { credits: 42, repairs: 3 },
  overdraft: { frostauraLimit: 2000, ownLimit: null, limits: [] },
  topUps: [{ at: "2026-11-01T00:00:00Z", credits: 5000, note: "Added by FrostAura" }],
  heldCredits: 6,
  available: 6321,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CreditsView", () => {
  it("says plainly when the organisation has never been given credits, and where to ask (D63)", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, balance: 0, topUps: [], neverToppedUp: true }) });
    renderWithStore(<CreditsView />);
    const note = await screen.findByTestId("never-topped-up");
    expect(note.textContent).toContain("This organisation has not been given credits yet: FrostAura adds them when you ask.");
    expect(within(note).getByRole("button", { name: "Ask for a top-up" })).toBeTruthy();
  });


  it("reads credits at the division of someone granted only that division, and lets its Admin set caps there", async () => {
    const division: Credits = {
      ...CREDITS,
      scope: "acme/tools",
      budgets: [
        { scope: "acme/tools", name: "Tools", level: "division", depth: 0, spentCredits: 250, capCredits: null, appId: null },
        { scope: "acme/tools/ledger/web", name: "Ledger web", level: "app", depth: 2, spentCredits: 90, capCredits: 100, appId: "a1" },
      ],
    };
    const me = { ...ME, memberships: [{ id: "m2", scope: "acme/tools", level: "division", role: "admin", organisationId: "o1", organisationSlug: "acme", organisationName: "Acme" }] };
    const api = stubApi({ "GET /api/me": json(me), "GET /api/credits?scope=acme%2Ftools": json(division) });
    renderWithStore(<CreditsView />);
    expect(await screen.findByText(/Your role is in Tools, so this shows its spending and caps/)).toBeTruthy();
    // The page and the header's balance pill both ask at the division, never at the organisation
    // they hold no role at (ORG-19), so the pill shows the organisation's balance, not a failure (D5).
    expect(api.calls.map((c) => c.path)).toContain("/api/credits?scope=acme%2Ftools");
    expect(api.calls.some((c) => c.path === "/api/credits?scope=acme")).toBe(false);
    await waitFor(() => expect(document.querySelector("header")?.textContent).toContain("credits left"));
    expect(screen.queryByText("Balance unavailable")).toBeNull();
    const budgets = screen.getByRole("list", { name: "Budgets" });
    expect(within(budgets).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/An Admin or the Owner sets the caps/)).toBeNull();
  });

  it("shows a skeleton while loading", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": "pending" });
    renderWithStore(<CreditsView />);
    expect((await screen.findByText("Loading credits")).closest("[data-state]")?.getAttribute("data-state")).toBe("loading");
  });

  it("records a failed read rather than a zero balance", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": problem(500, "Ledger unavailable") });
    renderWithStore(<CreditsView />);
    const alert = await screen.findByText("Credits could not be loaded");
    expect(alert.closest('[role="alert"]')?.textContent).toContain("Ledger unavailable.");
    expect(screen.queryByText("Credits left")).toBeNull();
  });

  it("shows the balance, AI against hosting, budgets down the cascade, accuracy and what was not charged", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS) });
    renderWithStore(<CreditsView />);
    expect(await screen.findByRole("heading", { name: "4,321" })).toBeTruthy();
    expect(screen.getByText("At the last 30 days’ pace, about 14 months.")).toBeTruthy();
    // One figure for the month, its two parts its line (console-small 8 #33): the parts add up to the figure shown.
    const month = screen.getByRole("region", { name: "This month" });
    expect(month.textContent).toContain("Spent this month300");
    expect(month.textContent).toContain("200 on AI work · 100 on hosting");
    const budgets = screen.getByRole("list", { name: "Budgets" });
    expect(within(budgets).getAllByRole("listitem")).toHaveLength(3);
    expect(within(budgets).getByLabelText("No cap here; the cap on Acme, 1,000 credits, holds")).toBeTruthy();
    expect(within(budgets).getByRole("link", { name: "Ledger web" }).getAttribute("href")).toBe("/apps/a1");
    expect(screen.getByText(/Usually 13% under the estimate/)).toBeTruthy();
    expect(screen.getByText("42 credits")).toBeTruthy();
    expect(screen.getByText(/3 repairs, where an employee got it wrong the first time, cost you nothing/)).toBeTruthy();
    expect(screen.getByText("Not set")).toBeTruthy();
  });

  it("says how far off the estimates usually are, and which way, rather than the share that landed close", async () => {
    // Every build was estimated far too high (90 against 14.56): none came within 10%, but that is not "within 0%".
    const estimates = { pieces: 5, withinPercent: 0, under: 5, over: 0, largestMissPercent: 85, typicalGapPercent: -83.8, typically: "under" };
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, estimates }) });
    renderWithStore(<CreditsView />);
    expect(await screen.findByText(/Usually 84% under the estimate/)).toBeTruthy();
    expect(screen.queryByText(/Within 0%/)).toBeNull();
    // The caption is one short line; the sentence that explains it sits under the figures, whole.
    expect(screen.getByText("Across 5 pieces of work")).toBeTruthy();
    expect(screen.getByText(/Usually 84% under the estimate this month\. None came within 10% of its estimate; 5 cost less, 0 more\. The largest miss was 85%\./)).toBeTruthy();
  });

  it("never calls one piece of work what usually happens (real-stack 7 #10)", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, estimates: { pieces: 1, withinPercent: 0, under: 0, over: 1, largestMissPercent: 60, typicalGapPercent: null, typically: null, enoughToSay: false } }) });
    renderWithStore(<CreditsView />);
    // The control plane says there are too few to say what is usual: the figure still says what the sentence knows — how
    // many of those scored came within 10% (real-stack 8 #27) — never a bare "—".
    expect(await screen.findByText(/Only 1 piece of work scored so far this month\./)).toBeTruthy();
    expect(screen.getByText("0 of 1")).toBeTruthy();
    expect(screen.getByText("Came within 10%; too few to say what is usual")).toBeTruthy();
    expect(screen.queryByText(/Usually/)).toBeNull();
  });

  it("says when the estimates usually land close, or usually run over", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, estimates: { pieces: 5, withinPercent: 80, under: 1, over: 0, largestMissPercent: 14, typicalGapPercent: 3.2, typically: "within" } }) });
    renderWithStore(<CreditsView />);
    expect(await screen.findByText(/Usually within 3%/)).toBeTruthy();
    cleanup();
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, estimates: { pieces: 5, withinPercent: 0, under: 0, over: 5, largestMissPercent: 40, typicalGapPercent: 21, typically: "over" } }) });
    renderWithStore(<CreditsView />);
    expect(await screen.findByText(/Usually 21% over the estimate/)).toBeTruthy();
  });

  it("says when nothing has been scored or topped up yet", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, budgets: [], estimates: null, topUps: [], overdraft: null, monthsLeftAtPace: null }) });
    renderWithStore(<CreditsView />);
    expect(await screen.findByText(/no estimate has been scored yet/)).toBeTruthy();
    expect(screen.getByText("No spending or caps anywhere in the tree yet.").dataset.state).toBe("empty");
    expect(screen.getByText(/No top-ups yet/)).toBeTruthy();
    expect(screen.getByText("Not enough spending yet to say how long it lasts.")).toBeTruthy();
  });

  it("shows the month's spending as the sum of its parts as shown, the tree's top row as that total, and every level as the sum of the rows under it (real-stack review 6, #4)", async () => {
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/credits": json({
        ...CREDITS,
        month: { spent: 0.588, ai: 0.054, hosting: 0.534 },
        budgets: [
          { scope: "acme", name: "Acme", level: "organisation", depth: 0, spentCredits: 0.588, capCredits: null, appId: null },
          { scope: "acme/community", name: "Community", level: "division", depth: 1, spentCredits: 0.534, capCredits: null, appId: null },
          { scope: "acme/community/a", name: "Alpha", level: "project", depth: 2, spentCredits: 0.267, capCredits: null, appId: null },
          { scope: "acme/community/b", name: "Beta", level: "project", depth: 2, spentCredits: 0.267, capCredits: null, appId: null },
        ],
      }),
    });
    renderWithStore(<CreditsView />);
    const hero = await screen.findByRole("region", { name: "Balance" });
    const text = hero.textContent ?? "";
    // 0.05 + 0.54 = 0.59, the tree's top row: 0.05 of its own and two projects of 0.27.
    expect(text).toContain("0.59");
    expect(text).toContain("0.05");
    expect(text).toContain("0.54");
    const budgets = (await screen.findAllByLabelText("Budgets"))[0] as HTMLElement;
    expect(budgets.textContent).toContain("0.59");
    expect(budgets.textContent).toContain("0.54");
    expect(budgets.textContent).not.toContain("0.53");
  });
});
