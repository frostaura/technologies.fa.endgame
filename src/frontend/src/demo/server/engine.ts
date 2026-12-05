import type { RunEvent, RunStatus } from "@/store/types";
import { notify } from "./mutations";
import { charge, newId, runRecord, type DemoApproval, type DemoRun, type World } from "./world";

/**
 * Runs that play. Each live run follows a script — a list of steps at script times — rebuilt from
 * its name and parameters whenever it is needed, so only the playback position is saved. A clock
 * moves script time forward; the academy can play, pause, change the speed or jump to a named
 * moment. An approval stops its run until someone answers; pause, resume and cancel work as on
 * the live stack.
 */

export interface Step {
  /** Script milliseconds after the run started. */
  at: number;
  event?: { type: string; payload: Record<string, unknown> };
  /** A change to the world at this moment; returns the tags it invalidates. */
  effect?: (world: World, run: DemoRun) => unknown;
  /** A named moment the academy can jump to, e.g. `build:published`. */
  mark?: string;
  /** Stop here until the approval is answered. */
  approval?: Omit<DemoApproval, "id" | "runId" | "answer">;
  /** An approval decided when the step is reached, from the world as it is then (a rule or a checkpoint set meanwhile); null asks nothing. */
  ask?: (world: World, run: DemoRun) => Omit<DemoApproval, "id" | "runId" | "answer"> | null;
}

export type ScriptBuilder = (world: World, run: DemoRun) => Step[];

const scripts = new Map<string, ScriptBuilder>();

export function defineScript(name: string, build: ScriptBuilder) {
  scripts.set(name, build);
}

const built = new WeakMap<World, Map<string, { key: string; steps: Step[] }>>();

/** A run's steps, built once per world, script and parameters (a script is deterministic in them). */
export function stepsOf(world: World, run: DemoRun): Step[] {
  const build = run.playback ? scripts.get(run.playback.script) : undefined;
  if (!build || !run.playback) return [];
  const key = `${run.playback.script}:${JSON.stringify(run.playback.params)}`;
  let cache = built.get(world);
  if (!cache) {
    cache = new Map();
    built.set(world, cache);
  }
  const hit = cache.get(run.run.id);
  if (hit?.key === key) return hit.steps;
  const steps = build(world, run);
  cache.set(run.run.id, { key, steps });
  return steps;
}

/** A little builder for scripts: `s.wait(800).event(...)`. */
export class Script {
  steps: Step[] = [];
  t = 0;
  wait(ms: number) {
    this.t += ms;
    return this;
  }
  event(type: string, payload: Record<string, unknown>, mark?: string) {
    this.steps.push({ at: this.t, event: { type, payload }, ...(mark ? { mark } : {}) });
    return this;
  }
  effect(fn: NonNullable<Step["effect"]>, mark?: string) {
    this.steps.push({ at: this.t, effect: fn, ...(mark ? { mark } : {}) });
    return this;
  }
  mark(name: string) {
    this.steps.push({ at: this.t, mark: name });
    return this;
  }
  approval(a: NonNullable<Step["approval"]>, mark?: string) {
    this.steps.push({ at: this.t, approval: a, ...(mark ? { mark } : {}) });
    return this;
  }
  ask(fn: NonNullable<Step["ask"]>, mark?: string) {
    this.steps.push({ at: this.t, ask: fn, ...(mark ? { mark } : {}) });
    return this;
  }
}

// ---------------------------------------------------------------------------------------------
// Streams: what the console's EventSource reads
// ---------------------------------------------------------------------------------------------

type Listener = (event: RunEvent) => void;
/**
 * Who reads each run's stream, by the run's own record in its own world — never by its id alone. Every fresh start (a reset,
 * a new scenario) builds a world with the same run ids, and an answer still in flight from the world before is written to
 * that world's record: keyed by id, it was read by the new world's stream too, so the new page showed a plan approval it
 * never gave (the controls sweep: "Yes, decline" pressed, then a fresh start, and Decline was gone).
 */
const listeners = new WeakMap<DemoRun, Set<Listener>>();

export function listen(r: DemoRun, fn: Listener): () => void {
  let set = listeners.get(r);
  if (!set) {
    set = new Set();
    listeners.set(r, set);
  }
  set.add(fn);
  return () => set.delete(fn);
}

function publish(r: DemoRun, event: RunEvent) {
  for (const fn of listeners.get(r) ?? []) fn(event);
}

// ---------------------------------------------------------------------------------------------
// Writing to a run
// ---------------------------------------------------------------------------------------------

export function append(world: World, r: DemoRun, type: string, payload: Record<string, unknown>): RunEvent {
  const event: RunEvent = { seq: r.events.length + 1, type, at: new Date().toISOString(), payload };
  r.events.push(event);
  r.run.lastSeq = event.seq;
  const status = r.run.status;
  switch (type) {
    case "run.started":
    case "run.resumed":
      r.run.status = "running";
      break;
    case "run.paused":
      r.run.status = "paused";
      break;
    case "model.replied": {
      const credits = typeof payload.settledCredits === "number" ? payload.settledCredits : 0;
      if (payload.billable !== false) {
        r.run.spentCredits += credits;
        charge(world, String(payload.scope ?? r.run.scope), credits);
        const employeeId = typeof payload.employeeId === "string" ? payload.employeeId : null;
        const tr = employeeId ? world.trackRecords.find((t) => t.employeeId === employeeId) : undefined;
        if (tr) {
          tr.cost.monthCredits += credits;
          tr.cost.toDateCredits += credits;
        }
      } else {
        const org = r.run.scope.split("/")[0] ?? "";
        const nc = (world.notCharged[org] ??= { credits: 0, repairs: 0 });
        nc.credits += credits;
      }
      break;
    }
    case "run.finished": {
      const outcome = String(payload.outcome ?? "succeeded");
      r.run.status = (outcome === "failed" ? "failed" : outcome === "cancelled" ? "cancelled" : "finished") as RunStatus;
      r.run.outcome = outcome;
      r.run.summary = typeof payload.summary === "string" ? payload.summary : r.run.summary;
      r.run.finishedAt = event.at;
      r.ended = r.playback ?? r.ended ?? null;
      r.playback = null;
      for (const e of world.employees) if (e.currentRun?.id === r.run.id) settle(world, e.id, r.run.id);
      // Every approval the run still waits on closes with it, whatever ended it (`RunService.ExpireOpenApprovalsAsync`).
      for (const a of world.approvals) {
        if (a.runId !== r.run.id || a.answer !== null) continue;
        a.answer = "expired";
        a.answeredBy = null;
        world.changed.push("Notifications");
      }
      break;
    }
    default:
      break;
  }
  if (status !== r.run.status) world.changed.push("Run", "Tree");
  publish(r, event);
  return event;
}

/** An employee finishes its part of a run: idle again, the run is its last. */
export function settle(world: World, employeeId: string, runId: string) {
  const e = world.employees.find((x) => x.id === employeeId);
  if (!e) return;
  e.currentRun = null;
  e.lastRunId = runId;
  e.lastActiveAt = new Date().toISOString();
  if (e.status === "working") e.status = e.kind === "contractor" ? "released" : "idle";
  world.changed.push("Tree", "Employee");
}

// ---------------------------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------------------------

export interface ClockState {
  playing: boolean;
  speed: number;
}

export const clock: ClockState = { playing: true, speed: 1 };

const clockListeners = new Set<() => void>();

/**
 * Plays, pauses or changes the speed, and tells whatever shows the clock (the demo strip's play button and speed), so
 * what it says is the clock's state whoever changed it: a reset, the academy's bridge, or the strip itself.
 */
export function setClock(next: Partial<ClockState>) {
  Object.assign(clock, next);
  for (const l of clockListeners) l();
}

export function onClock(fn: () => void): () => void {
  clockListeners.add(fn);
  return () => clockListeners.delete(fn);
}

function blocked(world: World, r: DemoRun): boolean {
  return world.approvals.some((a) => a.runId === r.run.id && a.answer === null);
}

/** Apply one step; false when it stopped the run for an approval. */
function apply(world: World, r: DemoRun, step: Step): boolean {
  if (step.event) append(world, r, step.event.type, step.event.payload);
  if (step.effect) {
    const tags = step.effect(world, r);
    if (Array.isArray(tags)) world.changed.push(...tags.map(String));
  }
  const approval = step.approval ?? (r.playback ? step.ask?.(world, r) : null) ?? null;
  if (approval) {
    const id = newId(world, "approval");
    world.approvals.push({ id, runId: r.run.id, answer: null, ...approval });
    append(world, r, "approval.requested", { approvalId: id, title: approval.title, question: approval.title, detail: approval.detail, ...(approval.technical ? { technical: approval.technical } : {}), onDecline: approval.onDecline ?? "continues" });
    // `NotificationSweep`: an approval the work waits on is a notice too, until it is answered or its work ends.
    notify(world, { key: `approval:${id}`, approvalId: id, kind: "approval", severity: "info", title: `Approval needed: ${approval.title}`, detail: approval.detail || "Work is waiting for your sign-off.", scope: r.run.scope, subject: { kind: "run", id: r.run.id } });
    r.run.status = "waiting";
    world.changed.push("Tree", "Run", "Notifications");
    return false;
  }
  return true;
}

/** Move one run forward by script milliseconds. */
export function advance(world: World, r: DemoRun, ms: number) {
  const pb = r.playback;
  if (!pb || r.run.status === "paused" || blocked(world, r)) return;
  if (r.run.status === "queued") r.run.status = "running";
  pb.elapsed += ms;
  const steps = stepsOf(world, r);
  while (r.playback && pb.cursor < steps.length) {
    const step = steps[pb.cursor];
    if (!step || step.at > pb.elapsed) break;
    pb.cursor += 1;
    if (!apply(world, r, step)) break;
    // A step that paused the run (waiting for budget) stops it here until it is resumed.
    if ((r.run.status as string) === "paused") break;
  }
}

/** Every live run moves forward by real milliseconds at the clock's speed. */
export function tick(world: World, realMs: number) {
  if (!clock.playing) return;
  for (const r of world.runs) if (r.playback) advance(world, r, realMs * clock.speed);
}

/** Every named moment in the live runs, for the academy. */
export function moments(world: World): { runId: string; mark: string; reached: boolean }[] {
  const out: { runId: string; mark: string; reached: boolean }[] = [];
  for (const r of world.runs) {
    if (!r.playback) continue;
    const steps = stepsOf(world, r);
    steps.forEach((s, i) => s.mark && out.push({ runId: r.run.id, mark: s.mark, reached: i < (r.playback?.cursor ?? 0) }));
  }
  return out;
}

/**
 * Jump a run to a named moment: every step before it happens at once, approvals on the way are
 * approved. Returns false when no live run has that moment. Inside a `jump` (`j`), each step is
 * stamped at its script time and each answer a person's reading time after its question.
 */
export function seek(world: World, mark: string, answer: (world: World, approvalId: string) => void, j?: Jump): boolean {
  const candidates = world.runs.filter((r) => r.playback && stepsOf(world, r).some((s) => s.mark === mark));
  const r = candidates[candidates.length - 1];
  if (!r?.playback) return false;
  for (let guard = 0; guard < 2000 && r.playback; guard += 1) {
    const steps = stepsOf(world, r);
    const target = steps.findIndex((s) => s.mark === mark);
    if (target < 0 || r.playback.cursor > target) return true;
    const pending = world.approvals.find((a) => a.runId === r.run.id && a.answer === null);
    if (pending) {
      answer(world, pending.id);
      j?.pass(JUMP_ANSWER_MS);
      continue;
    }
    if (r.run.status === "paused") append(world, r, "run.resumed", { by: "demo" });
    const step = steps[r.playback.cursor];
    if (!step) return true;
    const was = r.playback.elapsed;
    r.playback.elapsed = Math.max(r.playback.elapsed, step.at);
    r.playback.cursor += 1;
    apply(world, r, step);
    j?.pass(r.playback ? r.playback.elapsed - was : step.at - was);
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// A jump's own clock
// ---------------------------------------------------------------------------------------------

/** How long a person takes to read a question and answer it, on a jump's clock (as the conversation scenarios have it). */
export const JUMP_ANSWER_MS = 20_000;

/** A jump in progress: `pass(ms)` moves its clock on and stamps every event made since the last pass at the new time. */
export interface Jump {
  /** Script milliseconds the jump has covered so far. */
  t: number;
  pass: (ms: number) => void;
}

/**
 * Does a jump (`act`) on its own clock, then dates it so its last moment fell `ago` milliseconds before now.
 *
 * A jump plays minutes of script in an instant, so every event it made would carry that one moment: a card waiting at the
 * point jumped to timed its wait, and its work, from the page's opening (conversation #9). Inside a jump each event is
 * stamped on the jump's clock instead (`pass`); once done, the jump's span is laid down so it ends `ago` before now, and
 * whatever the runs it touched held before it is moved back just far enough to stay before it — order is never changed,
 * and live playback afterwards stamps at the wall clock, after the jump. A question's notice is as old as the question.
 */
export function jump<T>(world: World, act: (j: Jump) => T, ago: number): T {
  const began = Date.now() - 1;
  const before = new Map(world.runs.map((r) => [r, r.events.length]));
  const seen = new Map(before);
  const story = new Map<RunEvent, number>();
  const j: Jump = {
    t: 0,
    pass: (ms) => {
      j.t += Math.max(0, ms);
      for (const r of world.runs) {
        const from = seen.get(r) ?? 0;
        for (const e of r.events.slice(from)) story.set(e, j.t);
        seen.set(r, r.events.length);
      }
    },
  };
  const done = act(j);
  j.pass(0);
  const touched = world.runs.filter((r) => r.events.some((e) => story.has(e)));
  if (!touched.length) return done;

  const end = Date.now() - ago;
  const at = (t: number) => end - (j.t - t);
  const fresh = (iso: string | null | undefined) => !!iso && Date.parse(iso) >= began;
  const firstNew = at(Math.min(...story.values()));
  let latestOld = -Infinity;
  for (const r of touched) for (const e of r.events.slice(0, before.get(r) ?? 0)) latestOld = Math.max(latestOld, Date.parse(e.at));
  // What came before the jump stays before it: moved back only as far as that needs, and all by the same amount.
  const shift = Number.isFinite(latestOld) ? Math.max(0, latestOld - firstNew + 1) : 0;
  const back = (iso: string) => new Date(Date.parse(iso) - shift).toISOString();

  const asked = new Map<string, string>();
  for (const r of touched) {
    const old = before.get(r) ?? 0;
    r.events.forEach((e, i) => {
      const t = story.get(e);
      e.at = t !== undefined ? new Date(at(t)).toISOString() : i < old && shift ? back(e.at) : e.at;
      if (e.type === "approval.requested" && typeof e.payload.approvalId === "string") asked.set(e.payload.approvalId, e.at);
    });
    if (shift && old > 0) {
      r.run.createdAt = back(r.run.createdAt);
      if (r.run.startedAt) r.run.startedAt = back(r.run.startedAt);
    }
    // A run is never made or started after its first event (one the jump made, or made at once before it).
    const first = r.events[0]?.at;
    if (first && Date.parse(r.run.createdAt) > Date.parse(first)) r.run.createdAt = first;
    if (first && r.run.startedAt && Date.parse(r.run.startedAt) > Date.parse(first)) r.run.startedAt = r.events.find((e) => e.type === "run.started")?.at ?? first;
    const finished = [...r.events].reverse().find((e) => e.type === "run.finished");
    if (finished && r.run.finishedAt) r.run.finishedAt = finished.at;
  }
  for (const n of world.notifications) {
    const q = n.approvalId ? asked.get(n.approvalId) : undefined;
    if (q) n.createdAt = q;
    else if (fresh(n.createdAt)) n.createdAt = new Date(end).toISOString();
  }
  return done;
}

export function liveRun(world: World, runId: string): DemoRun | undefined {
  return runRecord(world, runId);
}
