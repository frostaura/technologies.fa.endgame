import { append } from "./engine";
import { headroomAt } from "./scripts";
import { orgOf, type World } from "./world";

/**
 * `RunService.ResumeWaitingForBudgetAsync`: credits came in or a budget was raised, so every run of the organisation whose
 * latest pause is waiting for budget goes on at once (OP-05); one a person paused afterwards is left as it is. The Runner's
 * gate runs again as it starts, so work whose estimate still does not fit stays waiting — here, it is simply not resumed.
 */
export function resumeWaitingForBudget(world: World, organisation: string, why: "topped_up" | "budget_changed") {
  for (const r of world.runs) {
    if (r.run.status !== "paused" || orgOf(r.run.scope) !== organisation) continue;
    const last = [...r.events].reverse().find((x) => x.type === "run.paused");
    if (last?.payload.reason !== "estimate_over_budget") continue;
    const asked = [...r.events].reverse().find((x) => x.type === "message" && x.payload.code === "estimate_over_budget")?.payload.estimate;
    if (typeof asked === "number" && asked > headroomAt(world, r.run.scope)) continue;
    append(world, r, "run.resumed", { by: "credits", reason: why });
  }
}
