import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource, ME, json, renderWithStore, stubApi } from "@/test/harness";
import { ideaFixture } from "@/test/fixtures";
import { RunView } from "./RunView";
import { ApprovalCard } from "./ApprovalCard";
import { flushRunStreams } from "./useRunStream";
import { addShown, partTotals, shownCredits } from "./partTotals";
import { scoredWords } from "./runModel";

/**
 * Round seven: figures on one screen that disagreed (desktop 21, real-stack 2, 3, 5, small 35). Each test renders both places a
 * figure is said and compares them.
 */
const CREDITS = { scope: "acme", balance: 5, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };
const AT = "2026-11-24T10:00:00Z";
const BUILD = { id: "r1", kind: "build", title: "Build: Pager", scope: "acme", status: "failed", startedAt: AT, finishedAt: "2026-11-24T10:05:00Z", lastSeq: 0, ideaId: null, estimateCredits: 16, spentCredits: 0 };

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function feed(events: [string, Record<string, unknown>?][]) {
  act(() => {
    const es = FakeEventSource.latest();
    es.open();
    events.forEach(([type, payload], i) => es.emit(i + 1, type, payload ?? {}));
    flushRunStreams();
  });
}

const call = (credits: number, billable = true): [string, Record<string, unknown>] => ["model.replied", { settledCredits: credits, billable }];

/** A failed build whose last part holds two pieces of work with figures of their own, its own calls besides, and repairs. */
const FAILED: [string, Record<string, unknown>?][] = [
  ["run.started", {}],
  ["estimate.made", { credits: 16 }],
  ["plan.accepted", { summary: "Two parts.", items: [{ id: "one", text: "The list of books" }, { id: "two", text: "The screens for a phone" }] }],
  ["subagent.started", { agent: "builder-one-0", title: "Built the list" }],
  call(5.314),
  ["subagent.finished", { agent: "builder-one-0", title: "Built the list", credits: 5.314 }],
  ["evaluation.passed", { item: "one", evidence: "It works." }],
  ["subagent.started", { agent: "builder-two-0", title: "Built the screens" }],
  call(4.296),
  ["subagent.finished", { agent: "builder-two-0", title: "Built the screens", credits: 4.296 }],
  ["subagent.started", { agent: "evaluator-two-0", title: "Checked the screens" }],
  call(3.806),
  ["subagent.finished", { agent: "evaluator-two-0", title: "Checked the screens", credits: 3.806 }],
  call(0.333, false),
  call(0.4),
  ["evaluation.failed", { item: "two", evidence: "Covered by the footer." }],
  ["estimate.scored", { expectedCredits: 16, actualCredits: 14.15, nonBillableCredits: 0 }],
  ["run.finished", { outcome: "failed", summary: "'The screens for a phone' still did not work after 3 rounds of repair.", totals: { credits: 14.15, nonBillableCredits: 0 } }],
];

/** The figure a meta line shows ("10:00 · 8.5 credits in all · +0.33 not charged"): credits, and not charged. */
function figures(line: Element): { credits: number; free: number } {
  const text = line.textContent ?? "";
  const credits = Number(/([\d.,]+) credits?/.exec(text)?.[1]?.replace(/,/g, "") ?? 0);
  const free = Number(/\+?([\d.,]+) not charged/.exec(text)?.[1]?.replace(/,/g, "") ?? 0);
  return { credits, free };
}

function cardValue(label: string): string {
  const cost = screen.getByRole("region", { name: "Cost" });
  const tile = within(cost).getByText(label).closest("[data-stat-label]")?.parentElement ?? within(cost).getByText(label).parentElement?.parentElement;
  return tile?.textContent ?? "";
}

describe("a run's figures agree with each other", () => {
  it("says what repairs used on a failed run, from the same calls its parts add up (desktop 21)", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json({ ...BUILD, lastSeq: FAILED.length }) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Build: Pager" });
    feed(FAILED);
    const line = screen.getByTestId("parts-add-up").textContent ?? "";
    expect(line).toContain("0.33 more its repairs used");
    expect(cardValue("Not charged")).toContain("0.33");
    expect(cardValue("Not charged")).not.toMatch(/\b0 credits/);
  });

  it("indents a part's lines under it and adds what they show up to its own figure and the header's (real-stack 3)", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json({ ...BUILD, lastSeq: FAILED.length }) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Build: Pager" });
    feed(FAILED);
    const parts = [...document.querySelectorAll("li[data-part]")];
    let partsSum = 0;
    for (const part of parts) {
      const lines = [...part.querySelectorAll("[data-meta-line]")];
      const first = lines[0];
      if (!first) continue;
      const head = figures(first);
      partsSum += head.credits;
      const children = lines.slice(1).map(figures);
      if (children.some((c) => c.credits > 0)) {
        // The parent says it includes them, and they add up to it, exactly as shown.
        expect(first.textContent).toContain("in all");
        expect(first.textContent).not.toContain("incl.");
        expect(Math.round(children.reduce((n, c) => n + c.credits, 0) * 100) / 100).toBe(head.credits);
        expect(Math.round(children.reduce((n, c) => n + c.free, 0) * 100) / 100).toBe(head.free);
      }
    }
    const header = /together ([\d.,]+) credits/.exec(screen.getByTestId("parts-add-up").textContent ?? "")?.[1];
    expect(Number(header)).toBe(Math.round(partsSum * 100) / 100 >= 10 ? Math.round(partsSum) : Math.round(partsSum * 100) / 100);
    expect(cardValue("Spent")).toContain(header ?? "?");
    // No line says "this part": every part is named (real-stack 14).
    expect(document.body.textContent).not.toMatch(/this part/);
  });

  it("scores a stopped run over its estimate in the card and the step alike (real-stack 2), and never as a saving (small 35)", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json({ ...BUILD, lastSeq: 4 }) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Build: Pager" });
    feed([
      ["run.started", {}],
      ["estimate.made", { credits: 16 }],
      ["estimate.scored", { expectedCredits: 16, actualCredits: 27 }],
      ["run.finished", { outcome: "failed", summary: "It stopped." }],
    ]);
    expect(cardValue("Against estimate")).toContain("69% over");
    expect(screen.getByText(/Estimated 16, cost 27 \(69% over\)/)).toBeTruthy();
  });
});

describe("the run's header cards say one figure once (real-stack 1)", () => {
  /** A change that stopped under a plan re-estimated at 11.5: its calls add to 7.46 while the score says 7.468. */
  const STOPPED: [string, Record<string, unknown>?][] = [
    ["run.started", {}],
    ["estimate.made", { credits: 9 }],
    ["plan.accepted", { summary: "One part.", items: [{ id: "one", text: "The list of books" }] }],
    ["estimate.made", { credits: 11.5, stage: "plan" }],
    ["subagent.started", { agent: "builder-one-0", title: "Built the list" }],
    call(3.73),
    ["subagent.finished", { agent: "builder-one-0", title: "Built the list", credits: 3.73 }],
    ["subagent.started", { agent: "builder-one-1", title: "Built the cards" }],
    call(3.73),
    ["subagent.finished", { agent: "builder-one-1", title: "Built the cards", credits: 3.73 }],
    ["estimate.scored", { expectedCredits: 11.5, actualCredits: 7.468, nonBillableCredits: 0 }] /* the server's own sum, a hundredth from the calls' */,
    ["run.finished", { outcome: "failed", summary: "It stopped." }],
  ];
  it("derives Spent, its percentage, the score and the step from one rounded value", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json({ ...BUILD, estimateCredits: 9, lastSeq: STOPPED.length }) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Build: Pager" });
    feed(STOPPED);
    const spent = /([\d.]+) credits/.exec(cardValue("Spent"))?.[1] ?? "?";
    const base = /% of ([\d.,]+)/.exec(cardValue("Spent"))?.[1] ?? "?";
    const pct = Number(/(\d+)% of/.exec(cardValue("Spent"))?.[1]);
    // The percentage is of the base it names, as shown.
    expect(pct).toBe(Math.round((Number(spent) / Number(base)) * 100));
    expect(cardValue("Estimate")).toContain(base);
    // The score and the step that scored it say the spent figure the card shows, never a hundredth away.
    const against = cardValue("Against estimate");
    for (const n of against.match(/\d+(\.\d+)?/g) ?? []) if (n.includes(".")) expect(n).toBe(spent);
    expect(against).toContain(`${spent} (estimate ${base})`);
    expect(screen.getByText(new RegExp(`Stopped after ${spent.replace(".", "\\.")} credits \\(estimate ${base}\\)`))).toBeTruthy();
    expect(document.body.textContent).not.toContain("7.47");
  });
});

describe("a research run's end follows the decision", () => {
  const RESEARCH = { ...BUILD, kind: "research", title: "Researching Pager", status: "finished", ideaId: "i1", lastSeq: 2 };
  const ENDED: [string, Record<string, unknown>?][] = [
    ["run.started", {}],
    ["run.finished", { outcome: "succeeded", summary: "Research finished; the verdict waits for your decision." }],
  ];
  it("waits for a decision only while none is taken", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json(RESEARCH), "GET /api/ideas/i1": json(ideaFixture({ status: "verdict" })) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Researching Pager" });
    feed(ENDED);
    expect(await screen.findByText("The verdict is ready")).toBeTruthy();
  });
  it("says what was decided once the owner chose to build, and leads to the build (real-stack 5)", async () => {
    const decision = { choice: "build", at: "2026-11-24T11:00:00Z", by: "Mara", overruled: false, runId: "r2", via: "person" };
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json(RESEARCH), "GET /api/ideas/i1": json(ideaFixture({ status: "decided", decision })) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Researching Pager" });
    feed(ENDED);
    expect(await screen.findByText(/You chose to build it on/)).toBeTruthy();
    expect(screen.queryByText(/waits for your decision/)).toBeNull();
    expect(screen.getByRole("link", { name: /The work that followed/ }).getAttribute("href")).toContain("/runs/r2");
  });
});

describe("a plan's approval leads to the plan rather than repeating it (desktop 23)", () => {
  it("says the plan in two lines and offers to see it", () => {
    const seePlan = vi.fn();
    const approval = { id: "a1", question: "Accept this plan?", detail: "A long plan summary. Left out: reminders.", technical: null, answer: null, note: null, seq: 3, onDecline: "stops" as const };
    renderWithStore(<ApprovalCard runId="r1" approval={approval} seePlan={seePlan} />);
    // Whole sentences, never cut mid-word (desktop 6).
    expect(screen.getByTestId("approval-gist").className).not.toContain("line-clamp");
    expect(screen.getByTestId("approval-gist").textContent).toBe("A long plan summary. Left out: reminders.");
    fireEvent.click(screen.getByRole("button", { name: "See the plan" }));
    expect(seePlan).toHaveBeenCalled();
  });
});

describe("scoredWords", () => {
  it("does not score a stopped run under its estimate, in either place", () => {
    const w = scoredWords({ estimated: 90, actual: 0.83 }, true);
    expect(w.value).toBe("Stopped early");
    expect(w.caption).toBe("After 0.83 (estimate 90)");
    expect(w.sentence).toBe("Stopped after 0.83 credits (estimate 90)");
    expect(w.sentence).not.toMatch(/under/);
  });
  it("says work that stopped over its estimate as credits after, never an impossible fraction (real 15)", () => {
    const w = scoredWords({ estimated: 15, actual: 19 }, true);
    expect(w.caption).toBe("Stopped after 19 credits (estimate 15)");
    expect(w.caption).not.toMatch(/19 of 15/);
  });
  it("never leaves a dash beside two real figures under a 1-credit estimate (real 18)", () => {
    expect(scoredWords({ estimated: 0.04, actual: 0.02 }, false)).toMatchObject({ value: "Too small", caption: "Estimated 0.04, cost 0.02" });
    expect(scoredWords({ estimated: 0.05, actual: 0.05 }, false).value).toBe("As estimated");
  });
  it("scores finished work as before", () => {
    expect(scoredWords({ estimated: 12, actual: 9.8 }, false).value).toBe("18% under");
  });
});

describe("partTotals", () => {
  it("makes a part's figure the sum of the figures shown under it", () => {
    const t = partTotals(8.1, 6.69, [
      { credits: 4.296, freeCredits: 3.344 },
      { credits: 3.806, freeCredits: 3.344 },
    ]);
    expect(t.includes).toBe(true);
    expect(t.charged).toBe(addShown([4.296, 3.806, t.own]));
    expect(t.free).toBe(addShown([3.344, 3.344, t.ownFree]));
  });
  it("leaves a part with no priced pieces at its own figure", () => {
    expect(partTotals(5.314, 0, [{ credits: 0, freeCredits: 0 }])).toEqual({ charged: 5.31, free: 0, own: 0, ownFree: 0, includes: false });
    expect(shownCredits(12.6)).toBe(13);
  });
});

describe("placed work follows its trail (desktop 4)", () => {
  it("reads the run again once when the log says it was placed, never again and again", async () => {
    const RUNNING = { ...BUILD, status: "running", finishedAt: null };
    const api = stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/runs/r1": json(RUNNING) });
    renderWithStore(<RunView runId="r1" />);
    await screen.findByRole("heading", { name: "Build: Pager" });
    feed([["run.started", {}], ["message", { from: "builder", title: "Placed", text: "Pager is a new app.", milestone: "placed" }]]);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    const reads = api.calls.filter((c) => c.method === "GET" && c.path === "/api/runs/r1").length;
    expect(reads).toBeGreaterThanOrEqual(2);
    expect(reads).toBeLessThanOrEqual(3);
  });
});
