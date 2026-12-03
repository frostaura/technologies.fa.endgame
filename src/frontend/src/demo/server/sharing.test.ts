import { describe, expect, it } from "vitest";
import { buildWorld, SCENARIOS } from "../world/scenarios";
import "../host";

/**
 * Who an app is shared with and who has registered at it, one count (final review D2): the people registered at a shared app
 * are the shares marked registered — the app page's "(n so far)" and "n people signed up" and its list's "Registered" rows.
 */
describe("an app's people registered agree with its registered shares (final review D2)", () => {
  it("in every scenario", () => {
    const off: string[] = [];
    for (const name of SCENARIOS.keys()) {
      const w = buildWorld(name, "owner").world;
      for (const a of w.apps) {
        const shares = w.shares.filter((s) => s.appId === a.id);
        if (a.access !== "shared" && shares.length === 0) continue;
        const registered = shares.filter((s) => s.registered).length;
        if (a.endUsers !== registered) off.push(`${name} ${a.name}: ${a.endUsers} signed up, ${registered} registered shares`);
      }
    }
    expect(off).toEqual([]);
  });
});
