import { describe, expect, it } from "vitest";
import { reconcileSpent } from "@/features/credits/creditsModel";
import { formatNumber } from "./format";
import { treeSpendShown } from "./spend";
import type { BudgetLine, Tree } from "@/store/types";

/**
 * Home draws an organisation's month from its tree; Credits draws it from its budget lines. Both shapes are made here
 * from ONE set of raw figures, and the two screens must show one figure for every level (console-desktop 7 #37: home
 * said 777 where Credits said 776).
 */
describe("one month's spending on home and on Credits", () => {
  // The demo's shape: parts whose own roundings carry the total across a half (776.6 as a whole, 776 as its parts shown).
  const raw = { org: 776.62, tech: 361.3, techP: 361.3, learn: 146.4, learnP: 146.4, ops: 265.52, opsP: 265.52, events: 3.4, eventsP: 3.4 };
  const spend = (monthCredits: number) => ({ monthCredits });
  const project = (name: string, n: number) => ({ id: name, name, spend: spend(n), apps: [{ id: `${name}-app`, name, spend: spend(n) }] });
  const tree = {
    organisation: { slug: "nw", name: "Northwind", spend: spend(raw.org) },
    divisions: [
      { slug: "tech", name: "Technologies", spend: spend(raw.tech), projects: [project("court", raw.techP)] },
      { slug: "learn", name: "Learning", spend: spend(raw.learn), projects: [project("notes", raw.learnP)] },
      { slug: "ops", name: "Operations", spend: spend(raw.ops), projects: [project("stock", raw.opsP)] },
      { slug: "events", name: "Events", spend: spend(raw.events), projects: [project("ladder", raw.eventsP)] },
    ],
  } as unknown as Pick<Tree, "organisation" | "divisions">;
  const line = (scope: string, level: BudgetLine["level"], spentCredits: number): BudgetLine =>
    ({ scope, name: scope, level, depth: scope.split("/").length - 1, spentCredits, capCredits: null, appId: null }) as BudgetLine;
  const lines = [
    line("nw", "organisation", raw.org),
    ...(["tech", "learn", "ops", "events"] as const).flatMap((d) => {
      const p = { tech: "court", learn: "notes", ops: "stock", events: "ladder" }[d];
      return [line(`nw/${d}`, "division", raw[d]), line(`nw/${d}/${p}`, "project", raw[`${d}P`]), line(`nw/${d}/${p}/${p}`, "app", raw[`${d}P`])];
    }),
  ];

  it("shows the organisation's month as one figure on both screens", () => {
    const home = treeSpendShown(tree).organisation;
    const credits = reconcileSpent(lines).find((l) => l.scope === "nw")?.spentCredits;
    expect(formatNumber(home ?? NaN)).toBe(formatNumber(credits ?? NaN));
    // And it is the sum of its parts as shown, not the whole rounded on its own (777).
    expect(formatNumber(home ?? NaN)).toBe("776");
  });

  it("shows every division as one figure on both screens", () => {
    const shown = treeSpendShown(tree);
    const credits = reconcileSpent(lines);
    for (const d of tree.divisions) expect(formatNumber(shown.of(d))).toBe(formatNumber(credits.find((l) => l.scope === `nw/${d.slug}`)?.spentCredits ?? NaN));
  });
});
