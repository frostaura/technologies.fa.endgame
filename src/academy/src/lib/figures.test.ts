import { describe, expect, it } from "vitest";
import { CLIENT_LEVELS } from "../content/types.ts";
import { clientFlows, content, figures, operatorFlows, pathFlows, track } from "./data.ts";

describe("the academy's figures", () => {
  it("are counted once, from the flows the four paths teach, with the handbook apart", () => {
    const onPaths = new Set(CLIENT_LEVELS.flatMap((l) => track(l)?.flows ?? []));
    expect(figures.pathFlows).toBe(onPaths.size);
    expect(figures.pathFlows).toBe(pathFlows.length);
    expect(figures.flows).toBe(clientFlows.length);
    expect(figures.steps).toBe(clientFlows.reduce((n, f) => n + f.steps.length, 0));
    expect(figures.pathFlows + figures.reference).toBe(figures.flows);
    expect(figures.operatorFlows).toBe(operatorFlows.length);
    expect(pathFlows.some((f) => f.level === "Operator")).toBe(false);
  });

  // Final review A8: the cover said 293 flows, and Browse's area cards summed to 297.
  it("the cover's flows are the sum of Browse's areas: one count, from one list", () => {
    const byArea = content.areas.reduce((n, a) => n + clientFlows.filter((f) => f.area === a.id).length, 0);
    expect(byArea).toBe(figures.flows);
  });
});
