import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OperatorAction } from "@/store/types";
import { ME, json, problem, renderWithStore, stubApi, type Route } from "@/test/harness";
import { AppShell } from "../shell/AppShell";
import { OperatorAccessView } from "./OperatorAccessView";

const CREDITS = { scope: "acme", balance: 5, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [], heldCredits: 0, available: 5 };
const LOG: OperatorAction[] = [
  { id: "a2", at: "2026-11-24T10:00:00Z", action: "credits.top_up", operator: { id: "u9", email: "support@frostaura.test", displayName: "Fixture Operator" }, detail: { credits: 500, note: "Added" } },
  { id: "a1", at: "2026-11-20T10:00:00Z", action: "organisation.entered", operator: { id: "u9", email: null, displayName: "" }, detail: { path: "acme" } },
];

function stub(log: Route) {
  return stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/audit/operator-access": log });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // A test that switches to technical mode must not leave it on for the next.
  window.localStorage.clear();
});

describe("OperatorAccessView", () => {
  it("shows a skeleton while the log loads", () => {
    stub("pending");
    renderWithStore(<OperatorAccessView />);
    expect(screen.getByRole("status", { name: "" }).dataset.state).toBe("loading");
  });

  it("leads each row with what was done, and names one operator once instead of a column of one name (console-small 5 #38, real-stack 5 #39)", async () => {
    const same = LOG.map((e) => ({ ...e, operator: { id: "u9", email: "nell@frostaura.test", displayName: "Nell Avery" } }));
    stub(json(same));
    renderWithStore(<OperatorAccessView />);
    const log = await screen.findByRole("list", { name: "Operator log" });
    expect(screen.getByText("Nell Avery").closest("[data-operator-log-by]")).toBeTruthy();
    const first = within(log).getAllByRole("listitem")[0] as HTMLElement;
    const cells = [...first.querySelectorAll(".tbl-cell")].map((c) => c.textContent ?? "");
    expect(cells[0]).toContain("Added 500 credits");
    expect(cells).toHaveLength(2);
    expect(first.textContent).not.toContain("Nell Avery");
  });

  it("lists every entry in plain words, newest first, for the organisation", async () => {
    const api = stub(json(LOG));
    renderWithStore(<OperatorAccessView />);
    const log = await screen.findByRole("list", { name: "Operator log" });
    const rows = within(log).getAllByRole("listitem");
    expect(within(rows[0] as HTMLElement).getByText("Added 500 credits")).toBeTruthy();
    // The name, with the e-mail as its tooltip rather than a second line on every row (real-stack 33).
    expect(within(rows[0] as HTMLElement).getByText("Fixture Operator").getAttribute("title")).toBe("support@frostaura.test");
    expect(within(rows[1] as HTMLElement).getByText("Entered the organisation")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("A FrostAura operator")).toBeTruthy();
    expect(api.calls.find((c) => c.path.startsWith("/api/audit"))?.path).toBe("/api/audit/operator-access?organisation=acme");
    // Normal mode keeps the raw action words out.
    expect(screen.queryByText(/credits\.top_up/)).toBeNull();
  });

  it("shows the raw action and its detail in technical mode", async () => {
    stub(json(LOG));
    renderWithStore(
      <>
        <AppShell crumbs={[]}>{null}</AppShell>
        <OperatorAccessView />
      </>,
    );
    await screen.findByRole("list", { name: "Operator log" });
    fireEvent.click(screen.getAllByRole("button", { name: "Technical" })[0] as HTMLElement);
    expect(screen.getByText(/credits\.top_up \{"credits":500/)).toBeTruthy();
  });

  it("records a refusal for anyone but the Owner as a failure, never as an empty log", async () => {
    stub(problem(403, "This needs the owner role at 'acme'"));
    renderWithStore(<OperatorAccessView />);
    const alert = await screen.findByRole("alert");
    expect(alert.dataset.state).toBe("failed");
    expect(alert.textContent).toContain("Only the Owner can read the operator log");
    expect(alert.textContent).toContain("This needs the owner role here.");
    expect(screen.queryByText(/No one from FrostAura has entered/)).toBeNull();
  });

  it("says plainly when no operator has ever entered", async () => {
    stub(json([]));
    renderWithStore(<OperatorAccessView />);
    expect((await screen.findByText("No one from FrostAura has entered Acme")).closest("[data-state]")?.getAttribute("data-state")).toBe("empty");
  });

  it("titles every action plainly, including each change an operator made inside as an Admin", async () => {
    const op = { id: "u9", email: "support@frostaura.test", displayName: "Fixture Operator" };
    stub(
      json([
        { id: "b1", at: "2026-11-24T10:00:00Z", action: "overdraft.set", operator: op, detail: { credits: 300 } },
        { id: "b2", at: "2026-11-24T09:00:00Z", action: "topup_request.declined", operator: op, detail: { credits: 50, note: "Not this month." } },
        { id: "b3", at: "2026-11-24T08:00:00Z", action: "topup_request.fulfilled", operator: op, detail: { credits: 250 } },
        { id: "b4", at: "2026-11-24T07:00:00Z", action: "pricing.changed", operator: op, detail: { margin: 1.2 } },
        { id: "b5", at: "2026-11-24T06:00:00Z", action: "admin.CreateDivision", operator: op, detail: { title: "Added a division", scope: "acme" } },
        { id: "b6", at: "2026-11-24T05:00:00Z", action: "organisation.screened", operator: op, detail: { method: "manual", result: "clear", reason: "A bakery." } },
      ]),
    );
    renderWithStore(<OperatorAccessView />);
    const log = await screen.findByRole("list", { name: "Operator log" });
    for (const title of [
      "Changed the deepest overdraft to 300 credits below zero",
      "Declined a top-up request for 50 credits: Not this month.",
      "Answered a top-up request with 250 credits",
      "Changed the prices for every organisation",
      "As an Admin: Added a division",
      "Screened against the red lines: it crosses none (by hand: A bakery.)",
    ])
      expect(within(log).getByText(title)).toBeTruthy();
    expect(within(log).queryByText("Acted on the organisation")).toBeNull();
  });
});
