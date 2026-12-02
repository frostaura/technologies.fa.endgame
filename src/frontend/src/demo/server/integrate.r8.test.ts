// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Credits, NotificationFeed, Run, Tree } from "@/store/types";
import { buildWorld } from "../world/scenarios";
import { IDS } from "../world/default";
import { dispatch } from "./index";
import { asScored, hireOutcome, hireQuestions } from "./views";
import { measuredWindow, withdrawPassedHires } from "./mutations";
import { uuidFor, type World } from "./world";

/**
 * Round eight's integration: the demo answers as the control plane now does, where the backend lane changed it and the
 * console reads the answer (real-stack review 7).
 */

const call = async <T,>(w: World, method: string, p: string, body: Record<string, unknown> = {}): Promise<T> => {
  const [pathname, query] = p.split("?");
  return ((await dispatch(w, method, pathname ?? "", new URLSearchParams(query ?? ""), body)) as { body: T }).body;
};

describe("a run starts no later than its first event (real-stack 8)", () => {
  it("reads its first event's time when that came first", async () => {
    const { world } = buildWorld("default", "owner");
    const r = world.runs.find((x) => x.events.length > 0);
    if (!r) throw new Error("the default world has a run with events");
    const first = r.events[0]?.at ?? "";
    r.run.startedAt = new Date(Date.parse(first) + 60_000).toISOString();
    const run = await call<Run>(world, "GET", `runs/${r.run.id}`);
    expect(run.startedAt).toBe(first);
  });
});

describe("a recovered app's notice is settled, with when (real-stack 7)", () => {
  it("settles Shift Rota's crash notice once it is brought back, titled so and with resolvedAt", async () => {
    const { world } = buildWorld("default", "owner");
    const before = (await call<NotificationFeed>(world, "GET", "notifications?organisation=northwind")).notifications.find((n) => n.kind === "app.crashed");
    expect(before?.resolved).toBe(false);
    expect(before?.resolvedAt ?? null).toBeNull();
    await call(world, "POST", `apps/${IDS.shiftRota}/republish`);
    const after = (await call<NotificationFeed>(world, "GET", "notifications?organisation=northwind")).notifications.find((n) => n.kind === "app.crashed");
    expect(after).toMatchObject({ resolved: true, read: true, title: "Shift Rota stopped working, and has recovered" });
    expect(Number.isNaN(Date.parse(after?.resolvedAt ?? ""))).toBe(false);
  });
});

describe("too few scored pieces say nothing is usual (real-stack 10)", () => {
  it("nulls the typical gap below five pieces, and keeps it at five", () => {
    const e: NonNullable<Credits["estimates"]> = { pieces: 1, withinPercent: 0, under: 0, over: 1, largestMissPercent: 60, typicalGapPercent: 60, typically: "over", enoughToSay: true };
    expect(asScored(e)).toMatchObject({ typicalGapPercent: null, typically: null, enoughToSay: false, pieces: 1 });
    expect(asScored({ ...e, pieces: 5 })).toMatchObject({ typicalGapPercent: 60, typically: "over", enoughToSay: true });
  });
});

describe("the running estimate says the span its hours cover (real-stack 2)", () => {
  it("names the days measured, at most the 14-day window", () => {
    expect(measuredWindow(150)).toBe("the last 7 days");
    expect(measuredWindow(20)).toBe("the last day");
    expect(measuredWindow(500)).toBe("the last 14 days");
  });
  it("is the basis an app's page shows", async () => {
    const { world } = buildWorld("default", "owner");
    const app = await call<{ runningCost: { basis: string } }>(world, "GET", `apps/${IDS.shiftRota}`);
    expect(app.runningCost.basis).toMatch(/^Measured over the last 7 days: awake 90 of the 150 hours measured/);
  });
});

describe("hires name their place and are settled as they were asked (real-stack 3, 19)", () => {
  it("names the place only where the same role waits in more than one", async () => {
    const { world } = buildWorld("default", "owner");
    const lark = world.hires.find((h) => h.id === uuidFor("hire:analyst"));
    if (!lark) throw new Error("the default world proposes Lark");
    expect(hireQuestions(world, "northwind").get(lark.id)).toBe("Hire Lark as data analyst?");
    world.hires.push({ ...lark, id: "11111111-2222-3333-4444-555555555555", name: "Ash", scope: "northwind/operations" });
    const asked = hireQuestions(world, "northwind");
    expect(asked.get(lark.id)).toBe("Hire Lark as data analyst for Technologies?");
    expect(asked.get("11111111-2222-3333-4444-555555555555")).toBe("Hire Ash as data analyst for Operations?");
    // Home and the notice ask the same question.
    const tree = await call<Tree>(world, "GET", "tree?organisation=northwind");
    expect(tree.needsYou.find((n) => n.kind === "hire" && n.id === lark.id)?.title).toBe("Hire Lark as data analyst for Technologies?");
    const notice = (await call<NotificationFeed>(world, "GET", "notifications?organisation=northwind")).notifications.find((n) => n.subject?.id === lark.id);
    expect(notice?.title).toBe("Hire Lark as data analyst for Technologies?");
  });
  it("says a role-named proposal's end once", () => {
    expect(hireOutcome("Gap researcher", "Gap researcher", false, true)).toBe("Hiring a Gap researcher was withdrawn");
    expect(hireOutcome("Gap researcher", "Gap researcher", true, false)).toBe("A Gap researcher was hired");
    expect(hireOutcome("Theo", "Software engineer", false, false)).toBe("Theo was not hired as Software engineer");
  });
  it("withdraws a build's unanswered stage hires once it has published, with the reason", () => {
    const { world } = buildWorld("default", "owner");
    const lark = world.hires.find((h) => h.id === uuidFor("hire:analyst"));
    if (!lark) throw new Error("the default world proposes Lark");
    const stage = { ...lark, id: "22222222-2222-3333-4444-555555555555", trigger: "stage" as const, raisedByRunId: "run-1" };
    world.hires.push(stage);
    withdrawPassedHires(world, "run-1", "Dive Seat Sheet");
    const after = world.hires.find((h) => h.id === stage.id);
    expect(after).toMatchObject({ status: "declined", withdrawn: true });
    expect(after?.decision?.note).toMatch(/^Withdrawn: Dive Seat Sheet was built, checked and published while this hire waited/);
    // A hire for anything but the build's own stage stays.
    expect(world.hires.find((h) => h.id === lark.id)?.status).toBe("proposed");
  });
});

describe("an app's page says whether it can be deleted, and where its idle minutes come from (console-small 15, real-stack 11)", () => {
  it("answers deletable as the delete would, and the default idle minutes as set nowhere", async () => {
    const { world } = buildWorld("default", "owner");
    const rota = await call<{ deletable: boolean; idleMinutesSetAt: string | null; idleMinutes: number }>(world, "GET", `apps/${IDS.shiftRota}`);
    expect(rota.deletable).toBe(false);
    const own = world.apps.find((a) => a.id === IDS.shiftRota);
    if (!own) throw new Error("Shift Rota");
    own.idleMinutes = 30;
    expect((await call<{ idleMinutesSetAt: string | null }>(world, "GET", `apps/${IDS.shiftRota}`)).idleMinutesSetAt).toBe(own.path);
  });
});

describe("a verdict refused over a red line is worded as the refusal at its source (console-desktop 8)", () => {
  it("titles the default world's refused idea so", async () => {
    const { world } = buildWorld("default", "owner");
    const feed = await call<NotificationFeed>(world, "GET", "notifications?organisation=northwind");
    expect(feed.notifications.some((n) => n.kind === "verdict" && n.title.startsWith("Refused over a red line: Track where staff go"))).toBe(true);
  });
});
