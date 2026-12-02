import { describe, expect, it } from "vitest";
import type { BudgetLine } from "@/store/types";
import { capAbove, tighterAbove, foldLoneApps, monthSoFar, noCapLine, paceLine } from "./creditsModel";

describe("paceLine", () => {
  it("never says about 0 months", () => {
    expect(paceLine({ balance: 0, monthsLeftAtPace: 0, overdraft: null })).toBe("Nothing is left to spend, and there is no overdraft, so work waits for a top-up.");
    expect(paceLine({ balance: 50, monthsLeftAtPace: 0.3, overdraft: null })).toBe("At the last 30 days’ pace, it runs out within the month.");
    expect(paceLine({ balance: 500, monthsLeftAtPace: 3.4, overdraft: null })).toBe("At the last 30 days’ pace, about 3 months.");
    expect(paceLine({ balance: 500, monthsLeftAtPace: null, overdraft: null })).toBe("Not enough spending yet to say how long it lasts.");
    // The window and the rate it projects from are named (real-stack review 5, #2).
    expect(paceLine({ balance: 4977, monthsLeftAtPace: 331.8, overdraft: null, paceDays: 30, dailyAtPace: 0.5 })).toBe("At the last 30 days’ pace (0.5 credits a day), about 332 months.");
    expect(paceLine({ balance: 600, monthsLeftAtPace: 10, overdraft: null, paceDays: 10, dailyAtPace: 2 })).toBe("At the last 10 days’ pace (2 credits a day), about 10 months.");
  });

  it("says what is left of the overdraft when below zero, using the tighter of the two limits", () => {
    expect(paceLine({ balance: -200, monthsLeftAtPace: 0, overdraft: { frostauraLimit: 3000, ownLimit: 1000, limits: [] } })).toBe("You are below zero. 800 credits more can be spent before work stops; the next top-up settles the debt first.");
    expect(paceLine({ balance: -1000, monthsLeftAtPace: null, overdraft: { frostauraLimit: 1000, ownLimit: null, limits: [] } })).toContain("at your limit");
  });
});

describe("at zero", () => {
  it("says work carries on into the overdraft when there is one, instead of saying it stopped", () => {
    expect(paceLine({ balance: 0, monthsLeftAtPace: 0, overdraft: { frostauraLimit: 3000, ownLimit: 1000, limits: [] } })).toBe(
      "Nothing is left above zero. Work carries on into the overdraft, down to 1,000 credits below zero; the next top-up settles it.",
    );
  });
});

describe("the cap that holds a row", () => {
  const row = (scope: string, level: BudgetLine["level"], capCredits: number | null, name = scope): BudgetLine => ({ scope, name, level, depth: scope.split("/").length - 1, spentCredits: 0, capCredits, appId: null, employeeId: null });
  const lines = [row("acme", "organisation", null, "Acme"), row("acme/labs", "division", 500, "Labs"), row("acme/labs/x", "project", null, "X"), row("acme/labs/x", "employee", 40, "Ada"), row("acme/web", "division", null, "Web")];

  it("is the nearest level above with a cap, and an employee is held by its own node first", () => {
    expect(capAbove(lines, lines[2] as BudgetLine)?.name).toBe("Labs");
    expect(noCapLine(lines, lines[2] as BudgetLine)).toBe("No cap here; the cap on Labs, 500 credits, holds");
  });

  it("says so when nothing above has one, instead of pointing at a cap that does not exist", () => {
    expect(capAbove(lines, lines[4] as BudgetLine)).toBeNull();
    expect(noCapLine(lines, lines[0] as BudgetLine)).toBe("No cap here or above it");
  });

  it("names the lower cap above that holds a row's own cap first, so an unreachable cap is never shown alone (real-stack 8 #28)", () => {
    const high = [row("acme", "organisation", null, "Acme"), row("acme/labs", "division", 300, "Labs"), row("acme/labs/x", "employee", 1500, "Theo"), row("acme/labs/x", "employee", 100, "Nadia")];
    expect(tighterAbove(high, high[2] as BudgetLine)?.name).toBe("Labs");
    expect(tighterAbove(high, high[3] as BudgetLine)).toBeNull();
    expect(tighterAbove(high, high[1] as BudgetLine)).toBeNull();
  });

  it("goes by the control plane's effectiveCapFrom and capUnreachable where given: the smallest cap above, not the nearest (round nine)", () => {
    // Acme 300 over Labs 500: the row under Labs is held by Acme's 300, which the nearest-cap reading would have missed.
    const told = [
      { ...row("acme", "organisation", 300, "Acme"), effectiveCapCredits: 300, effectiveCapFrom: null, capUnreachable: false },
      { ...row("acme/labs", "division", 500, "Labs"), effectiveCapCredits: 300, effectiveCapFrom: "acme", capUnreachable: true },
      { ...row("acme/labs/x", "project", null, "X"), effectiveCapCredits: 300, effectiveCapFrom: "acme", capUnreachable: false },
    ];
    expect(capAbove(told, told[2] as BudgetLine)?.name).toBe("Acme");
    // Read by the console alone (an older control plane), the nearest cap was named instead.
    const older = told.map((l) => row(l.scope, l.level, l.capCredits, l.name));
    expect(capAbove(older, older[2] as BudgetLine)?.name).toBe("Labs");
    expect(tighterAbove(told, told[1] as BudgetLine)?.name).toBe("Acme");
    expect(tighterAbove(told, told[0] as BudgetLine)).toBeNull();
  });
});

describe("a project that is its one app (console-desktop 24, real-stack 35)", () => {
  const line = (scope: string, level: BudgetLine["level"], name: string, spent: number, cap: number | null, appId: string | null = null): BudgetLine => ({ scope, name, level, depth: scope.split("/").length - 1, spentCredits: spent, capCredits: cap, appId });
  it("is one row, named and linked as the app; an app with a cap or a name of its own keeps its row", () => {
    const lines = [
      line("n", "organisation", "Northwind", 200, null),
      line("n/l", "division", "Learning", 200, 400),
      line("n/l/notes", "project", "Course Notes", 47, null),
      line("n/l/notes/notes", "app", "Course Notes", 47, null, "a1"),
      line("n/l/stock", "project", "Stock Counter", 120, 120),
      line("n/l/stock/stock", "app", "Stock Counter", 120, 100, "a2"),
      line("n/l/rota", "project", "Rota", 33, null),
      line("n/l/rota/web", "app", "Rota web", 33, null, "a3"),
    ];
    const folded = foldLoneApps(lines);
    expect(folded.map((l) => l.name)).toEqual(["Northwind", "Learning", "Course Notes", "Stock Counter", "Stock Counter", "Rota", "Rota web"]);
    const notes = folded.find((l) => l.scope === "n/l/notes");
    expect(notes?.asApp).toBe(true);
    expect(notes?.appId).toBe("a1");
  });
});

describe("monthSoFar (real-stack review 5, #2)", () => {
  it("names the days this month covers, from the month's first in UTC", () => {
    expect(monthSoFar("2026-12-01T00:00:00Z", new Date("2026-12-01T09:30:00Z"))).toBe("1 Dec so far");
    expect(monthSoFar("2026-12-01T00:00:00Z", new Date("2026-12-15T09:30:00Z"))).toBe("1–15 Dec");
    expect(monthSoFar(null)).toBeNull();
  });
});

describe("figures that add up as shown (real-stack review 6, #4)", () => {
  it("shows a level as its own spending plus its children as shown, so the rows on screen always sum", async () => {
    const { reconcileSpent } = await import("./creditsModel");
    const { formatNumber } = await import("@/lib/format");
    const line = (scope: string, level: "organisation" | "division" | "project" | "app", spentCredits: number) => ({ scope, name: scope, level, depth: scope.split("/").length - 1, spentCredits, capCredits: null, appId: null });
    // Community 0.534 = two apps of 0.267, each shown as 0.27: the division shows 0.54, not 0.53.
    const lines = [line("fa", "organisation", 0.534), line("fa/community", "division", 0.534), line("fa/community/a", "project", 0.267), line("fa/community/b", "project", 0.267)];
    const shown = reconcileSpent(lines);
    const of = (s: string) => formatNumber(shown.find((l) => l.scope === s)?.spentCredits ?? NaN);
    expect(of("fa/community/a")).toBe("0.27");
    expect(of("fa/community")).toBe("0.54");
    expect(of("fa")).toBe("0.54");
  });

  it("shows a month's spending as the sum of its two parts as shown", async () => {
    const { formatNumber, sumShown } = await import("@/lib/format");
    // 0.054 AI + 0.534 hosting = 0.588: shown as 0.05 + 0.53, so the total is 0.58, never 0.59 or 0.57.
    expect(formatNumber(sumShown(0.054, 0.534))).toBe("0.58");
    expect(formatNumber(sumShown(4.4, 5.8))).toBe("10");
  });
});

describe("the month's three figures (real-stack review 6, #4)", () => {
  it("makes Spent the tree's top row and the sum of AI and hosting as shown", async () => {
    const { monthShown } = await import("./creditsModel");
    expect(monthShown({ spent: 776.6, ai: 752.8, hosting: 23.8 }, 776)).toEqual({ spent: 776, ai: 753, hosting: 23 });
    expect(monthShown({ spent: 0.588, ai: 0.054, hosting: 0.534 }, null)).toEqual({ spent: 0.58, ai: 0.05, hosting: 0.53 });
  });
});
