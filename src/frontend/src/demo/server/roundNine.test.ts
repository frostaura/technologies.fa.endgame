import { describe, expect, it } from "vitest";
import { dispatch } from "./index";
import { buildWorld, SCENARIOS } from "../world/scenarios";
import "../host";
import "../world/scenarios.s3";
import type { AppDetail, Tree } from "@/store/types";
import type { World } from "./world";
import { operatorOrganisationView, treeView } from "./views";

/**
 * Round nine as the fake control plane mirrors it: what the control plane decides once, said the same in every place that
 * shows it — whether a level can be deleted and why not (the tree and an app's page), and an app's address.
 */

const as = (scenario = "default"): World => buildWorld(scenario, "owner").world;
const call = (w: World, method: string, p: string) => {
  const [pathname, query] = p.split("?");
  return dispatch(w, method, pathname ?? "", new URLSearchParams(query ?? ""), {});
};

describe("deletable and keptBecause on every level (real-stack 8 #34)", () => {
  it("answers each level of the tree, and an app's page and the tree say the same", async () => {
    const w = as("manage-tree");
    const tree = (await call(w, "GET", "tree")).body as Tree;
    const levels = tree.divisions.flatMap((d) => [d, ...d.projects, ...d.projects.flatMap((p) => p.apps)]);
    expect(levels.length).toBeGreaterThan(3);
    for (const l of levels) {
      expect(typeof l.deletable).toBe("boolean");
      expect(l.deletable ? l.keptBecause : typeof l.keptBecause).toBe(l.deletable ? null : "string");
    }
    // A division holding projects is held by them, in the words Manage says.
    const held = tree.divisions.find((d) => d.projects.length > 1);
    expect(held?.keptBecause).toBe(`Only an empty division can be deleted, and this one holds ${held?.projects.length} projects. Archive it instead.`);
    for (const a of tree.divisions.flatMap((d) => d.projects.flatMap((p) => p.apps))) {
      const page = (await call(w, "GET", `apps/${a.id}`)).body as AppDetail;
      expect([page.deletable, page.keptBecause]).toEqual([a.deletable, a.keptBecause]);
      // Where people open it, the page's own address — never the slug path it is filed under (#35).
      expect(a.address).toBe(page.addresses.subdomain);
    }
  });
});

describe("what can be spent, said as the sum of what is shown (real-stack 8 #45) and the cap that really holds (#28)", () => {
  it("adds the balance and the overdraft as each is shown, and names the smallest cap above each row", async () => {
    const w = as("default");
    const org = w.organisations[0]?.slug ?? "";
    const c = (await call(w, "GET", `credits?scope=${org}`)).body as import("@/store/types").Credits;
    const { roundShown } = await import("@/lib/format");
    const limit = c.overdraft ? (c.overdraft.ownLimit !== null ? Math.min(c.overdraft.ownLimit, c.overdraft.frostauraLimit) : c.overdraft.frostauraLimit) : 0;
    expect(c.availableShown).toBe(roundShown(c.balance) + roundShown(limit));
    for (const line of c.budgets) {
      expect(line.effectiveCapFrom === undefined).toBe(false);
      if (line.capUnreachable) expect(line.effectiveCapCredits).toBeLessThan(line.capCredits ?? 0);
      if (line.effectiveCapFrom) expect(c.budgets.find((l) => l.scope === line.effectiveCapFrom && l.level !== "employee")?.capCredits).toBe(line.effectiveCapCredits);
    }
  });
});

describe("God mode and home count the same apps (console-small 8 #38)", () => {
  it("in every scenario, every organisation's app count on God mode is the one its own home's summary says", () => {
    expect(SCENARIOS.size).toBeGreaterThan(50);
    const off: string[] = [];
    for (const name of SCENARIOS.keys()) {
      const w = buildWorld(name, "owner").world;
      for (const o of w.organisations) {
        const owner = w.memberships.find((m) => m.path === o.slug && m.role === "owner")?.userId ?? "";
        const summary = treeView(w, owner, o.slug).organisation?.summary ?? "";
        const home = Number(/(\d+) apps?\b/.exec(summary)?.[1] ?? NaN);
        const god = operatorOrganisationView(w, o.slug).apps;
        if (owner && home !== god) off.push(`${name} ${o.slug}: home ${home}, God mode ${god}`);
      }
    }
    expect(off).toEqual([]);
  });
});
