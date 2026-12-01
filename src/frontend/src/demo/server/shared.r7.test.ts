// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildWorld } from "../world/scenarios";
import "../world/scenarios.s4";
import { creditsView } from "./views";
import { dispatch } from "./index";

/** Round seven of the visual work, the shared lane's demo figures: one source for every figure two screens show. */

describe("the estimate record belongs to the organisation it is shown in (console-desktop 6 #31)", () => {
  it("shows an organisation with no scored work no estimates, and Northwind its own", () => {
    const { world } = buildWorld("s4-top-ups-waiting", "operator");
    expect(creditsView(world, "frostaura").estimates).toBeNull();
    const northwind = creditsView(world, "northwind").estimates;
    expect(northwind?.pieces).toBeGreaterThan(0);
    // A division holds only its own employees' pieces, never more than the organisation's.
    const division = world.nodes.find((n) => n.level === "division" && n.path.startsWith("northwind/"))?.path ?? "";
    expect(creditsView(world, division).estimates?.pieces ?? 0).toBeLessThanOrEqual(northwind?.pieces ?? 0);
  });
});

describe("a recurring role's history is told one way (real-stack review 6, #1)", () => {
  const call = (w: ReturnType<typeof buildWorld>["world"], p: string) => {
    const [pathname, query] = p.split("?");
    return dispatch(w, "GET", pathname ?? "", new URLSearchParams(query ?? ""), {}) as Promise<{ body?: unknown }>;
  };
  const figures = (sentence: string) => {
    const m = /briefed (\d+) times? (?:here|at [^,]+?) in the last 30 days, costing ([\d,.]+) credits?/i.exec(sentence);
    expect(m, sentence).not.toBeNull();
    return [Number(m?.[1]), m?.[2]];
  };

  it("gives a waiting promotion's page, Home's need and the Hiring panel the same count and cost, however stale the stored reason", async () => {
    const { world } = buildWorld("default", "owner");
    const role = world.recurringRoles[0];
    if (!role) throw new Error("the default world has a recurring role");
    const hire = { ...world.hires[0], id: "11111111-2222-3333-4444-555555555555", status: "proposed", trigger: "promotion", raisedBy: "runner", contractorRole: role.role, name: role.role, role: role.role, scope: role.scope, reason: "3 contractors were briefed here, costing 12.36 credits.", decision: null };
    world.hires.push(hire as (typeof world.hires)[number]);
    const page = (await call(world, `hires/${hire.id}`)).body as { reason: string };
    const tree = (await call(world, "tree")).body as { needsYou: { kind: string; hireId?: string; title: string; detail: string }[] };
    const need = tree.needsYou.find((n) => n.kind === "hire" && n.hireId === hire.id);
    const panel = ((await call(world, `employees/recurring-roles?scope=${role.scope}`)).body as { role: string; contractors: number; costCredits: number }[]).find((r) => r.role === role.role);
    expect(figures(page.reason)).toEqual([role.contractors, String(Math.round(role.costCredits))]);
    expect(figures(need?.detail ?? "")).toEqual(figures(page.reason));
    expect(panel?.contractors).toBe(role.contractors);
    expect(need?.title).toBe(`Hire a ${role.role}?`);
  });
});
