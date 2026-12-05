import { describe, expect, it } from "vitest";
import { JUMP_ANSWER_MS, advance, jump, seek, tick } from "./engine";
import { answerApproval } from "./routes/work";
import { buildWorld } from "../world/scenarios";
import { IDS } from "../world/default";
import type { DemoRun, World } from "./world";

/**
 * A jump to a named moment (a scenario's `seek`, an Academy step's) keeps its own clock: each event is dated at its script
 * time and the span laid down so the moment fell `ago` before now, so a card waiting there times its wait and its work from
 * the story, not from the page's opening (conversation #9, for every seek).
 */

const MIN = 60_000;
const approve = (w: World, id: string) => answerApproval(w, id, "approve", "test");
const build = (w: World) => w.runs.find((r) => r.run.id === IDS.runBuildReadingList) as DemoRun;
const times = (r: DemoRun) => r.events.map((e) => Date.parse(e.at));
const ordered = (xs: number[]) => xs.every((x, i) => i === 0 || (xs[i - 1] ?? x) <= x);

describe("a jump's own clock", () => {
  it("dates a build that jumped to its plan at its script times, the question asked `ago` before now", () => {
    const w = buildWorld("build-waiting-on-plan", "owner").world;
    const r = build(w);
    const now = Date.now();
    jump(w, (j) => seek(w, "build:waiting-on-plan", approve, j), 90_000);
    const asked = r.events.findLast((e) => e.type === "approval.requested");
    expect(asked).toBeDefined();
    expect(w.approvals.some((a) => a.runId === r.run.id && a.answer === null)).toBe(true);
    // The wait counts from a minute and a half ago, not from now.
    const waited = now - Date.parse(asked?.at ?? "");
    expect(waited).toBeGreaterThanOrEqual(89_000);
    expect(waited).toBeLessThan(2 * MIN);
    // The work started before the question by the script's span: events spread out, never one instant.
    expect(Date.parse(asked?.at ?? "") - Date.parse(r.run.startedAt)).toBeGreaterThan(5_000);
    expect(new Set(r.events.map((e) => e.at)).size).toBeGreaterThan(3);
    expect(ordered(times(r))).toBe(true);
    expect(Date.parse(r.run.createdAt)).toBeLessThanOrEqual(Date.parse(r.events[0]?.at ?? ""));
    // The question's notice is as old as the question.
    const notice = w.notifications.find((n) => n.approvalId === asked?.payload.approvalId);
    expect(notice?.createdAt).toBe(asked?.at);
  });

  it("puts a person's reading time between each question it answers on the way and its answer", () => {
    const w = buildWorld("build-waiting-on-plan", "owner").world;
    const r = build(w);
    jump(w, (j) => seek(w, "build:published", approve, j), 1_000);
    const asked = r.events.find((e) => e.type === "approval.requested");
    const next = r.events[r.events.indexOf(asked as never) + 1];
    expect(Date.parse(next?.at ?? "") - Date.parse(asked?.at ?? "")).toBeGreaterThanOrEqual(JUMP_ANSWER_MS);
    expect(ordered(times(r))).toBe(true);
  });

  it("moves what a run held before the jump back just far enough to stay before it, and live playback carries on after it", () => {
    const w = buildWorld("build-running", "owner").world;
    const r = build(w);
    // A few seconds played live: stamped at the wall clock.
    for (let i = 0; i < 20; i += 1) tick(w, 250);
    const held = r.events.length;
    expect(held).toBeGreaterThan(0);
    const firstLive = r.events[0];
    jump(w, (j) => seek(w, "build:sent-back", approve, j), 1_000);
    expect(r.events.length).toBeGreaterThan(held);
    // Same events, same order; the ones from before the jump now fall before its first.
    expect(r.events[0]).toBe(firstLive);
    expect(ordered(times(r))).toBe(true);
    const span = Date.parse(r.events[r.events.length - 1]?.at ?? "") - Date.parse(r.run.startedAt);
    expect(span).toBeGreaterThan(20_000);
    // Live playback after the jump is dated now, after everything the jump laid down.
    const before = r.events.length;
    for (let i = 0; i < 400 && r.events.length === before && r.playback; i += 1) advance(w, r, 250);
    const live = r.events.slice(before);
    expect(live.length).toBeGreaterThan(0);
    expect(ordered(times(r))).toBe(true);
    expect(Date.now() - Date.parse(live[0]?.at ?? "")).toBeLessThan(1_000);
  });

  it("dates a jump by script milliseconds on the same clock", () => {
    const w = buildWorld("build-running", "owner").world;
    const r = build(w);
    const now = Date.now();
    jump(
      w,
      (j) => {
        for (let left = 30_000; left > 0; left -= 250) {
          tick(w, 250);
          j.pass(250);
        }
      },
      1_000,
    );
    expect(ordered(times(r))).toBe(true);
    const first = Date.parse(r.events[0]?.at ?? "");
    expect(now - first).toBeGreaterThan(20_000);
    expect(now - first).toBeLessThan(40_000);
  });

  it("leaves the world untouched when the jump made nothing", () => {
    const w = buildWorld("build-running", "owner").world;
    const r = build(w);
    const was = r.events.map((e) => e.at);
    const ok = jump(w, (j) => seek(w, "no:such-moment", approve, j), 90_000);
    expect(ok).toBe(false);
    expect(r.events.map((e) => e.at)).toEqual(was);
  });
});
