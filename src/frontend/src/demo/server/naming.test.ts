import { describe, expect, it } from "vitest";
import { buildWorld } from "../world/scenarios";
import { ORG } from "../world/default";
import { freshName, NAME_POOL, takenNames } from "./scripts";

/** v17: the people the demo's factory hires are named distinctly within an organisation, as the control plane names them. */
describe("the demo's hire names", () => {
  it("never gives a name a live employee or an open proposal in the organisation holds", () => {
    const w = buildWorld("default", "owner").world;
    const taken = takenNames(w, ORG, []);
    // Juniper already builds Tutor match: a new engineer whose usual name lands on Juniper gets another.
    expect(taken.has("juniper")).toBe(true);
    const names = Array.from({ length: 6 }, (_, i) => freshName(taken, `${ORG}/technologies/p${i}`, ["Arlo", "Juniper", "Felix", "Rosa"]));
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(6);
    expect(names).not.toContain("Juniper");
  });

  it("is the same name for the same world, and a number only once the pool is used up", () => {
    const seed = "northwind/technologies/allergen-labels";
    expect(freshName(new Set(), seed, ["Arlo", "Juniper"])).toBe(freshName(new Set(), seed, ["Arlo", "Juniper"]));
    const all = new Set(NAME_POOL.map((n) => n.toLowerCase()));
    expect(freshName(all, seed)).toMatch(/ 2$/);
  });

  it("leaves out the people the run itself hires, so a script read again names them the same", () => {
    const w = buildWorld("default", "owner").world;
    const own = w.employees.find((e) => e.name === "Kasper");
    expect(own).toBeTruthy();
    expect(takenNames(w, ORG, []).has("kasper")).toBe(true);
    // Kasper's id is a key's: `employee:<key>`.
    expect(takenNames(w, ORG, [`${ORG}/technologies/court-booking:engineer`]).has("kasper")).toBe(false);
  });
});
