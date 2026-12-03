import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, ME, json, renderWithStore, stubApi } from "@/test/harness";
import { buildWorld } from "@/demo/world/scenarios";
import "@/demo/host";
import { seek } from "@/demo/server/engine";
import { answerApproval } from "@/demo/server/routes/work";
import type { DemoRun, World } from "@/demo/server/world";
import { RunView } from "./RunView";
import { flushRunStreams } from "./useRunStream";

/**
 * One state per part of the plan (final review D1): a live build's plan said Part 1 "To do" while its tasks' line said
 * "Build: in progress, Rosa" and the step list said "Working". The plan's tag and the step list's tag are now one value;
 * this plays the demo's own build to each part and reads both.
 */

const CREDITS = { scope: "northwind", balance: 500, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function buildAt(mark: string): { world: World; run: DemoRun } {
  const { world } = buildWorld("build-plan", "owner");
  expect(seek(world, mark, (w, id) => answerApproval(w, id, "approve", "Mara Ellison"))).toBe(true);
  const run = world.runs.find((r) => r.run.kind === "build" && r.events.some((e) => e.type === "plan.proposed"));
  if (!run) throw new Error("no build run reached its plan");
  return { world, run };
}

async function show(run: DemoRun) {
  stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), [`GET /api/runs/${run.run.id}`]: json({ ...run.run, lastSeq: 0 }) });
  renderWithStore(<RunView runId={run.run.id} />);
  await screen.findByRole("heading", { level: 1 });
  act(() => {
    const es = FakeEventSource.latest();
    es.open();
    for (const e of run.events) es.emit(e.seq, e.type, e.payload);
    flushRunStreams();
  });
}

/** Each part's tag in the plan and in the step list, by the part's id. */
function tags(): { plan: Map<string, string>; steps: Map<string, string> } {
  const plan = new Map<string, string>();
  for (const li of screen.getByRole("list", { name: "Parts of the plan" }).querySelectorAll<HTMLElement>(":scope > li[data-item]")) {
    plan.set(li.dataset.item ?? "", li.querySelector("span[title] > span.truncate")?.textContent ?? "");
  }
  const steps = new Map<string, string>();
  for (const li of screen.getByRole("list", { name: "Steps" }).querySelectorAll<HTMLElement>(":scope > li[data-part]")) {
    steps.set(li.dataset.part ?? "", li.querySelector("button span[title] > span.truncate")?.textContent ?? "");
  }
  return { plan, steps };
}

describe("a part of the plan has one state (final review D1)", () => {
  for (const mark of ["build:part-1", "build:part-1-built", "build:part-2"]) {
    it(`at ${mark}, the plan's tag is the step list's`, async () => {
      const { run } = buildAt(mark);
      await show(run);
      const { plan, steps } = tags();
      expect(plan.size).toBeGreaterThan(1);
      let compared = 0;
      for (const [part, tag] of steps) {
        if (!plan.has(part)) continue;
        compared += 1;
        expect(plan.get(part), `part ${part}`).toBe(tag);
      }
      expect(compared).toBeGreaterThan(0);
      // The part under way is never "To do" in the plan while its steps are working.
      const working = [...steps].find(([, t]) => t === "Working");
      if (working) expect(plan.get(working[0])).toBe("Working");
    });
  }
});
