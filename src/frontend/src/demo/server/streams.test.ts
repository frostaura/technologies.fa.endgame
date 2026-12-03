import { describe, expect, it } from "vitest";
import { createControlPlane } from "./index";
import { seek } from "./engine";
import { answerApproval } from "./routes/work";
import { runRecord, type World } from "./world";
import { buildWorld } from "../world/scenarios";
import { IDS } from "../world/default";

const BASE = "https://endgame.demo.invalid/api";

/** A world waiting on its build's plan, as the demo's fresh start builds it. */
function waitingOnPlan(): World {
  const w = buildWorld("build-waiting-on-plan", "owner").world;
  seek(w, "build:waiting-on-plan", () => undefined);
  return w;
}

describe("a run's stream reads its own world only", () => {
  it("an answer that lands in the world before a fresh start never reaches the fresh world's page (the controls sweep's Decline)", async () => {
    const before = waitingOnPlan();
    let world = before;
    const cp = createControlPlane({ base: BASE, world: () => world, afterChange: () => undefined });
    // A fresh start: a new world, the same run ids. The run page opens its stream on the fresh one.
    world = waitingOnPlan();
    const fresh = world;
    const types: string[] = [];
    const stream = new cp.EventSource(`${BASE}/runs/${IDS.runBuildReadingList}/events?after=${runRecord(fresh, IDS.runBuildReadingList)?.run.lastSeq ?? 0}`);
    stream.addEventListener("approval.answered", (e) => types.push((e as MessageEvent).type));
    await new Promise((r) => setTimeout(r, 60));
    expect(stream.readyState).toBe(1);
    // The decline pressed in the world before is answered there, after the fresh start.
    const open = before.approvals.find((a) => a.runId === IDS.runBuildReadingList && a.answer === null);
    expect(open).toBeDefined();
    answerApproval(before, open?.id ?? "", "reject", "Dana");
    expect(types).toEqual([]);
    // Its own world's answer still reaches it.
    const mine = fresh.approvals.find((a) => a.runId === IDS.runBuildReadingList && a.answer === null);
    answerApproval(fresh, mine?.id ?? "", "reject", "Dana");
    expect(types).toEqual(["approval.answered"]);
    stream.close();
  });
});
