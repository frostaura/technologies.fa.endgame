import { describe, expect, it } from "vitest";
import { seek, tick, clock } from "../server/engine";
import { answerApproval } from "../server/routes/work";
import { buildWorld, scenarioNamed } from "./scenarios";
import { S3 } from "./scenarios.s3";
import { IDS } from "./default";
import { orgOf, type World } from "../server/world";
import { dispatch } from "../server/index";

/** The factory's scenarios (docs/flows/03 and TALK) each show what their flow's "What else can happen" names. */

const world = (scenario: string): World => {
  const built = buildWorld(scenario, "owner");
  const target = built.scenarios.find((s) => s.seek !== undefined)?.seek;
  if (typeof target === "string") seek(built.world, target, (w, id) => answerApproval(w, id, "approve", "test"));
  return built.world;
};
const run = (w: World, id: string) => w.runs.find((r) => r.run.id === id);
const said = (w: World, id: string, title: string) => run(w, id)?.events.find((e) => e.payload.title === title)?.payload.text;
const play = (w: World, ms: number) => {
  clock.playing = true;
  for (let t = 0; t < ms; t += 250) tick(w, 250);
};

describe("the factory's scenarios", () => {
  it("registers every one", () => {
    for (const name of ["s3-research-failed", "s3-research-cancelled", "s3-checkpoints", "s3-start-checkpoint", "s3-waiting-for-budget", "s3-checkpoints-waiting-for-budget", "s3-build-waiting-for-budget", "s3-budget-runs-out", "s3-change-running", "s3-change-failed", "s3-stage-rules", "s3-suggestions", "s3-employee-paused", "talk-agents-at-work", "talk-paused-for-budget", "talk-level-at-rest"])
      expect(scenarioNamed(name), name).toBeDefined();
  });

  it("research that does not reach a verdict fails, and is offered again", () => {
    const w = world("s3-research-failed");
    expect(run(w, IDS.runResearchTides)?.run).toMatchObject({ status: "failed" });
    expect(said(w, IDS.runResearchTides, "Stopped")).toMatch(/^The research could not reach a verdict in the agreed form/);
  });

  it("waits for budget in auto-mode, and asks first with the start checkpoint", () => {
    const budget = world("s3-waiting-for-budget");
    play(budget, 2000);
    expect(run(budget, IDS.runResearchTides)?.run.status).toBe("paused");
    expect(said(budget, IDS.runResearchTides, "Waiting for budget")).toMatch(/^This work is estimated at 12 credits, more than the 5 left in its budget/);
    const start = world("s3-start-checkpoint");
    play(start, 2000);
    expect(start.approvals.find((a) => a.runId === IDS.runResearchTides)?.title).toBe("Start this work? Estimated 12 credits.");
  });

  it("a top-up or a budget raise restarts work waiting for budget at once, with no Resume pressed (OP-05)", async () => {
    const { world: w } = buildWorld("s3-waiting-for-budget", "operator");
    play(w, 2000);
    const r = run(w, IDS.runResearchTides);
    expect(r?.run.status).toBe("paused");
    // Credits came in, but Learning's own cap still binds: the work waits on, as the Runner's gate would pause it again.
    await dispatch(w, "POST", "credits/top-ups", new URLSearchParams(), { organisation: orgOf(r?.run.scope ?? ""), credits: 500, note: "", idempotencyKey: "credits" });
    expect(r?.run.status).toBe("paused");
    // The cap raised: it starts again at once.
    const raised = await dispatch(w, "PUT", "cascade", new URLSearchParams(), { scope: `${orgOf(r?.run.scope ?? "")}/learning`, kind: "budget", key: "monthly_credits", value: 1000 });
    expect(raised.status).toBe(200);
    expect(r?.run.status).not.toBe("paused");
    expect(r?.events.filter((e) => e.type === "run.resumed").at(-1)?.payload).toMatchObject({ by: "credits", reason: "budget_changed" });
  });

  it("posts the research into the organisation's conversation: its researchers say what they are doing (TALK-24)", async () => {
    const w = world("talk-agents-at-work");
    const listed = (await dispatch(w, "GET", "runs", new URLSearchParams({ scope: orgOf(run(w, IDS.runResearchTides)?.run.scope ?? ""), kind: "research,build,task,review", limit: "30" }), {})).body as { id: string }[];
    expect(listed.map((r) => r.id)).toContain(IDS.runResearchTides);
    const doing = run(w, IDS.runResearchTides)?.events.filter((e) => e.payload.kind === "activity").map((e) => e.payload.doing);
    expect(doing).toEqual(["Searching the web to find products that already do this", "Searching the web to find what existing products leave undone", "Searching the web to find evidence people will pay for it"]);
    expect((await dispatch(w, "GET", "runs", new URLSearchParams({ scope: "x", kind: "research,chat" }), {})).status).toBeGreaterThanOrEqual(400);
  });

  it("waits for budget in checkpoints mode too, and asks nothing until the estimate fits", () => {
    const w = world("s3-checkpoints-waiting-for-budget");
    play(w, 2000);
    expect(run(w, IDS.runResearchTides)?.run.status).toBe("paused");
    expect(said(w, IDS.runResearchTides, "Waiting for budget")).toMatch(/^This work is estimated at 12 credits, more than the 5 left in its budget/);
    expect(w.approvals.filter((a) => a.runId === IDS.runResearchTides)).toHaveLength(0);
  });

  it("a build whose plan is estimated at more than is left waits for budget after its re-estimate, before any part (BLD-05)", () => {
    const w = world("s3-build-waiting-for-budget");
    play(w, 4000);
    const r = run(w, IDS.runBuildReadingList);
    expect(r?.run.status).toBe("paused");
    const types = r?.events.map((e) => (e.type === "estimate.made" ? `estimate:${String(e.payload.stage)}` : e.payload.title === "Waiting for budget" ? "waiting" : e.type)) ?? [];
    expect(types.indexOf("estimate:plan")).toBeGreaterThan(-1);
    expect(types.indexOf("waiting")).toBeGreaterThan(types.indexOf("estimate:plan"));
    expect(said(w, IDS.runBuildReadingList, "Waiting for budget")).toMatch(/^The plan is estimated at 60 credits, more than the [\d.]+ left, so building has not started/);
    expect(r?.events.some((e) => e.type === "task.started" || (e.type === "message" && e.payload.kind === "agent.start" && String(e.payload.agent).startsWith("builder-")))).toBe(false);
  });

  it("stops a build when the budget runs out part-way, keeping what was finished", () => {
    const w = world("s3-budget-runs-out");
    seek(w, "build:finished", (x, id) => answerApproval(x, id, "approve", "test"));
    const r = run(w, IDS.runBuildReadingList);
    expect(r?.run).toMatchObject({ status: "failed", budgetExhausted: true });
    expect(r?.events.some((e) => e.payload.code === "budget_exhausted")).toBe(true);
  });

  it("plays a change of Court booking, and a change that fails after its repairs", () => {
    const w = world("s3-change-running");
    seek(w, "change:finished", () => undefined);
    expect(run(w, S3.runChange)?.run.status).toBe("finished");
    const failed = world("s3-change-failed");
    expect(run(failed, S3.runChange)?.run.status).toBe("failed");
    expect(said(failed, S3.runChange, "Stopped")).toMatch(/still did not work after 3 rounds of repair, each on a stronger model, so the app was not changed/);
  });

  it("says who refused what: a rule that never asked, and the owner who declined what they were asked (R6-1)", () => {
    const built = buildWorld("s3-stage-rules", "owner");
    seek(built.world, "build:finished", (x, id) => answerApproval(x, id, "reject", "Not now."));
    const denied = run(built.world, IDS.runBuildReadingList)?.events.filter((e) => e.type === "tool.denied") ?? [];
    expect(denied.find((e) => e.payload.by === "rule")?.payload).toMatchObject({ declined: null });
    expect(denied.find((e) => e.payload.by === "owner")?.payload).toMatchObject({ declined: "change part of the app" });
  });

  it("asks before the rule-bound file changes, and refuses the one denied", () => {
    const w = world("s3-stage-rules");
    seek(w, "build:finished", (x, id) => answerApproval(x, id, "approve", "test"));
    const r = run(w, IDS.runBuildReadingList);
    expect(w.approvals.some((a) => a.runId === IDS.runBuildReadingList && a.title === "Let the agent change part of the app?")).toBe(true);
    expect(r?.events.find((e) => e.type === "tool.denied")?.payload.reason).toBe("Denied by the build rule set set at northwind/learning ('edit_file(docs/decisions.md)').");
  });

  it("holds live work at the overdraft limit without failing it, and draws no project for an idea not yet built", () => {
    const w = world("at-overdraft-limit");
    expect(run(w, IDS.runBuildReadingList)?.run.status).toBe("paused");
    expect(run(w, IDS.runResearchTides)?.run.status).toBe("paused");
    const quiet = world("default");
    expect(quiet.nodes.some((n) => n.ideaId === IDS.ideaAllergen || n.ideaId === IDS.ideaTides)).toBe(false);
  });
});
