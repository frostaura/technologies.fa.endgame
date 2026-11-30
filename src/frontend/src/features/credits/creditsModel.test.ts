import { describe, expect, it } from "vitest";
import type { BudgetLine } from "@/store/types";
import { capAbove, foldLoneApps, noCapLine, paceLine } from "./creditsModel";

describe("paceLine", () => {
  it("never says about 0 months", () => {
    expect(paceLine({ balance: 0, monthsLeftAtPace: 0, overdraft: null })).toBe("Nothing is left to spend, and there is no overdraft, so work waits for a top-up.");
    expect(paceLine({ balance: 50, monthsLeftAtPace: 0.3, overdraft: null })).toBe("At this month’s pace, it runs out within the month.");
    expect(paceLine({ balance: 500, monthsLeftAtPace: 3.4, overdraft: null })).toBe("At this month’s pace, about 3 months.");
    expect(paceLine({ balance: 500, monthsLeftAtPace: null, overdraft: null })).toContain("no pace to project");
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
