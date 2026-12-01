// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildWorld } from "../world/scenarios";
import "../world/scenarios.s4";
import { creditsView } from "./views";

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
