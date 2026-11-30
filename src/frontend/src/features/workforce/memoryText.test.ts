import { describe, expect, it } from "vitest";
import { evidenceText, isMachineText, joinCut, readable, splitMemory } from "./memoryText";

// The shape the real stack wrote (real-stack 50): BuildWorkflow's "Sent back" lesson, cut by the harness.
const TITLE = "Sent back: The trip leader sees a readin ... [862 characters cut] ... rst responsive layout with large tap targets and full-width cards for phone use.";
const BODY =
  'Requirement r4 ("Make the trip leader\'s readiness view the product and treat the checklist as just its content") is marked met, but its evidence names no call_app call that was made (calls made: GET api/trips, POST api/trips, GET api/trips/01a2187c-16e8-7f11-80cd-8eeb98d554a4, POST api/shared-trips/b8efa6ecefaa7f47e4cc1b3bae91f2b8/\n\n... [1487 characters cut] ...\n\n1f2b8/packers/01a2187c-3856-72a5-af88-974d59e8d589/items, PUT api/shared-trips/b8ef/items).';

describe("a memory a person can read (real-stack 50)", () => {
  it("joins a cut title at whole words, with one ellipsis and no marker", () => {
    expect(joinCut(TITLE)).toBe("Sent back: The trip leader sees a … responsive layout with large tap targets and full-width cards for phone use.");
  });

  it("splits a body of machine text into the sentence before it and the evidence, kept whole", () => {
    const { words, evidence } = splitMemory(BODY);
    expect(words).toBe('Requirement r4 ("Make the trip leader\'s readiness view the product and treat the checklist as just its content") is marked met, but its evidence names no call_app call that was made.');
    expect(evidence).toContain("GET api/trips/01a2187c-16e8-7f11-80cd-8eeb98d554a4");
    expect(evidence).toContain("… 1487 characters not kept …");
    expect(evidence).not.toMatch(/characters cut/);
  });

  it("leaves prose as prose: a path or two is not machine text", () => {
    const prose = "Odile reads member-facing words; propose them in docs/app.md, never in src/app.tsx.";
    expect(isMachineText(prose)).toBe(false);
    expect(splitMemory(prose)).toEqual({ words: prose, evidence: null });
  });

  it("says the marker in words in the evidence", () => {
    expect(evidenceText("a ... [12 characters cut] ... b")).toBe("a\n… 12 characters not kept …\nb");
  });

  it("offers no sentence when nothing before the machine text is one", () => {
    expect(splitMemory("GET api/a/1, GET api/b/2, GET api/c/3").words).toBe("");
  });

  it("reads code ticks, heading hashes and the quoted marker as a person would (real-stack 63, Theo)", () => {
    expect(readable("Sent back: The home page shows a line ... loaded. Update `docs/app.md` row")).toBe("Sent back: The home page shows a line … loaded. Update docs/app.md row");
    expect(readable('PROGRESS.md keeps truncated "... [N characters cut] ..." bullets under "## Next".')).not.toMatch(/characters cut|##|\.\.\./);
    expect(readable("Courts are booked in 40-minute slots.")).toBe("Courts are booked in 40-minute slots.");
  });

  it("never ends its sentence inside a quotation it opened", () => {
    const { words } = splitMemory('Requirement k1 ("Delete. GET api/a/1, GET api/b/2, GET api/c/3');
    expect(words).not.toMatch(/\("|"$/);
  });
});

