import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreditsPill } from "@/features/shell/shellControls";
import { CreditsView } from "@/features/credits/CreditsView";
import { ME, json, renderWithStore, stubApi } from "@/test/harness";
import { balanceState } from "./balance";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the balance's state: one rule for the header's dot and the Credits hero (console-desktop 6 #30)", () => {
  it("is green with room, amber when it runs out within the month, red at or below zero, grey never topped up", () => {
    expect(balanceState({ balance: 1840, available: 1840, monthsLeftAtPace: 14 })).toBe("room");
    expect(balanceState({ balance: 1840, available: 1840, monthsLeftAtPace: null })).toBe("room");
    expect(balanceState({ balance: 38, available: 38, monthsLeftAtPace: 0.3 })).toBe("runs-out");
    expect(balanceState({ balance: 0, available: 200, monthsLeftAtPace: 0 })).toBe("limit");
    expect(balanceState({ balance: -120, available: 80, monthsLeftAtPace: null })).toBe("limit");
    expect(balanceState({ balance: 0, available: 0, monthsLeftAtPace: null, neverToppedUp: true })).toBe("never");
  });

  const credits = (balance: number, monthsLeftAtPace: number | null) => ({
    scope: "acme",
    balance,
    available: balance,
    month: { spent: 300, ai: 200, hosting: 100 },
    monthsLeftAtPace,
    budgets: [],
    estimates: null,
    notCharged: { credits: 0, repairs: 0 },
    overdraft: null,
    topUps: [],
  });

  it("draws the header's dot amber at 38 credits that run out this month, and says so to a screen reader", async () => {
    stubApi({ "GET /api/credits": json(credits(38, 0.3)) });
    renderWithStore(<CreditsPill scope="acme" />);
    const chip = await screen.findByText(/credits left/);
    expect(chip.textContent).toBe("38 credits left, runs out within the month");
    expect(document.querySelector("[data-balance]")?.getAttribute("data-balance")).toBe("runs-out");
    expect(document.querySelector("[data-balance]")?.className).toContain("bg-warn");
  });

  it("draws the dot red at zero and green with months to spend", async () => {
    stubApi({ "GET /api/credits": json(credits(0, 0)) });
    renderWithStore(<CreditsPill scope="acme" />);
    await screen.findByText(/credits left/);
    expect(document.querySelector("[data-balance]")?.className).toContain("bg-attention-text");
    cleanup();
    stubApi({ "GET /api/credits": json(credits(1840, 9)) });
    renderWithStore(<CreditsPill scope="acme" />);
    await screen.findByText(/credits left/);
    expect(document.querySelector("[data-balance]")?.className).toContain("bg-success");
  });

  it("sets the Credits hero's figure in amber by the same rule the dot reads", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(credits(38, 0.3)) });
    renderWithStore(<CreditsView />);
    const figure = await screen.findByRole("heading", { level: 1 });
    expect(figure.textContent).toContain("38");
    expect(figure.className).toContain("text-warn-text");
  });
});
