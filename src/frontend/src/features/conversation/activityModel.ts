import { firstSentence, plainOrNull } from "@/lib/plain";
import { paths } from "@/lib/router";
import type { NeedsYou, Run, RunEvent, Tree } from "@/store/types";
import { isTerminal, str, type Mode } from "../runs/runModel";
import type { WorkView } from "./workModel";

/**
 * The conversation as the one place the work is followed (ARCH-012, "agents in the conversation"): what a piece of work is
 * doing right now, why it is paused and what restarts it, the latest step it took, and where every post sits among the
 * person's own messages. Pure functions over a run's log and the tree; the pane and the run page draw them.
 */

/** The kinds of run the pane posts: the work at a level, never its talk (a conversation turn) or the background suggestions. */
export const WORK_KINDS = "research,build,task,review";

/** How many pieces of work the pane lists at a level: the newest, its history after a reload. */
export const WORK_LIMIT = 30;

/** How often the pane asks for the work at its level, so work started anywhere is posted without a reload. */
export const WORK_POLL_MS = 8_000;

/** Why a run is paused, said once: waiting for budget (a top-up or a budget raise restarts it), with its employee, or by a person. */
export interface Pause {
  why: "budget" | "employee" | "person";
  /** Endgame's own sentence for it, when the log says one ("This work is estimated at 9 credits, more than…"). */
  text: string | null;
}

/** What the work is doing now, in one line, and how it stands. */
export interface Now {
  text: string;
  tone: "working" | "waiting" | "paused" | "ended";
}

/** The pause a run is in now, from its latest `run.paused` (null once resumed, or never paused). */
export function pauseOf(events: readonly RunEvent[]): Pause | null {
  let pause: Pause | null = null;
  let said: string | null = null;
  for (const e of events) {
    const p = e.payload ?? {};
    if (e.type === "message" && !str(p, "kind") && (str(p, "code") === "estimate_over_budget" || /waiting for/i.test(str(p, "title") ?? ""))) said = str(p, "text");
    if (e.type === "run.paused") {
      const reason = str(p, "reason") ?? "";
      pause = { why: reason === "estimate_over_budget" ? "budget" : reason === "employee_paused" ? "employee" : "person", text: reason === "estimate_over_budget" || reason === "employee_paused" ? said : null };
    }
    if (e.type === "run.resumed" || e.type === "run.finished") pause = null;
  }
  return pause;
}

const TOOL_NOW: Record<string, string> = {
  web_search: "Searching the web",
  read_file: "Reading the code",
  list_files: "Reading the code",
  git_diff: "Reading what changed",
  edit_file: "Changing the code",
  write_file: "Writing the code",
  commit: "Saving a version",
  git_commit: "Saving a version",
  check_preview: "Trying it in a preview",
  read_page: "Reading a page",
  read_memory: "Reading its notes",
  load_skill: "Reading how it is done",
};

/** What a tool call says the work is doing; in technical mode, with the file or command it names. */
function toolNow(name: string, args: Record<string, unknown>, mode: Mode): string {
  if (name === "run") return /\btest/i.test(String(args.command ?? "")) ? "Running the tests" : "Running a check";
  const said = TOOL_NOW[name] ?? "Working";
  const detail = typeof args.path === "string" ? args.path : typeof args.query === "string" ? args.query : null;
  if (name === "web_search" && typeof args.query === "string") return `Searching: ${args.query}`;
  return mode === "technical" && detail ? `${said}: ${detail}` : said;
}

function argsOf(p: Record<string, unknown>): Record<string, unknown> {
  const raw = p.arguments;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

/** `builder-<item>-<round>`, `evaluator-<item>-<round>`. */
const PART_AGENT = /^(builder|evaluator)-(.+)-(\d+)$/;

/**
 * What the work is doing right now, in one line: the latest thing its log says it is doing — a researcher searching, the
 * research being weighed, the plan being drawn up, a part being built or checked, the tests running — or, when it is not
 * moving, why (waiting for your answer, waiting for budget, paused), or how it ended. Never a raw event name.
 */
export function nowOf(events: readonly RunEvent[], work: WorkView, mode: Mode = "normal"): Now {
  const status = work.run.status;
  if (status === "finished" || status === "failed" || status === "cancelled") {
    const said = plainOrNull(firstSentence(work.run.finishedSummary ?? "", 140));
    return { text: said ?? (status === "finished" ? "Done" : status === "cancelled" ? "Stopped" : "Did not finish"), tone: "ended" };
  }
  const pause = pauseOf(events);
  if (status === "paused" || pause) {
    return { text: pause?.why === "budget" ? "Waiting for budget" : pause?.why === "employee" ? "Waiting for its employee, who is paused" : "Paused", tone: "paused" };
  }
  if (work.pending.length > 0) return { text: `Waiting for your answer: ${plainOrNull(work.pending[0]?.question ?? "") ?? "a question"}`, tone: "waiting" };

  const label = (id: string) => work.parts.find((p) => p.id === id)?.label ?? null;
  const researching = new Map<string, string>();
  let latest: string | null = null;
  for (const e of events) {
    const p = e.payload ?? {};
    switch (e.type) {
      case "run.started":
        latest = "Starting";
        break;
      case "run.resumed":
        latest = "Starting again";
        break;
      case "subagent.started": {
        const id = str(p, "subagent") ?? "";
        researching.set(id, str(p, "title") ?? "A researcher");
        latest = null;
        break;
      }
      case "subagent.finished":
        researching.delete(str(p, "subagent") ?? "");
        latest = null;
        break;
      case "plan.proposed":
        latest = "Proposing the plan";
        break;
      case "plan.accepted":
        latest = "Starting on the plan";
        break;
      case "tool.requested": {
        const agent = str(p, "agent");
        const m = agent ? PART_AGENT.exec(agent) : null;
        const part = m ? label(m[2] ?? "") : null;
        const doing = toolNow(str(p, "name") ?? "", argsOf(p), mode);
        latest = part ? `${m?.[1] === "evaluator" ? "Checking" : "Building"} ${part}: ${doing.charAt(0).toLowerCase()}${doing.slice(1)}` : doing;
        break;
      }
      case "evaluation.failed":
        latest = `Repairing ${label(str(p, "item") ?? "") ?? "a part"} after its check`;
        break;
      case "evaluation.passed": {
        const done = label(str(p, "item") ?? "");
        latest = done ? `${done} passed its check` : latest;
        break;
      }
      case "message": {
        const kind = str(p, "kind");
        if (kind === "activity") {
          latest = str(p, "doing") ?? latest;
          break;
        }
        if (kind === "agent.start") {
          const agent = str(p, "agent");
          const m = agent ? PART_AGENT.exec(agent) : null;
          const part = m ? label(m[2] ?? "") : null;
          if (part) latest = m?.[1] === "evaluator" ? `Checking ${part}` : `Building ${part}`;
          else if (agent?.startsWith("security-reviewer")) latest = "Reviewing its security";
          break;
        }
        break;
      }
      default:
        break;
    }
  }
  // Researchers at work side by side say so together: their cards show each one.
  if (researching.size > 1 && (latest === null || latest.startsWith("Searching the web to"))) return { text: `${researching.size} researchers searching the web at the same time`, tone: "working" };
  if (researching.size === 1 && latest === null) return { text: `${[...researching.values()][0]}`, tone: "working" };
  return { text: latest ?? (status === "queued" ? "About to start" : "Working"), tone: "working" };
}

/** The latest step the work told you about: a milestone's heading and its first sentence, and when. */
export interface Step {
  title: string;
  text: string | null;
  at: string;
}

/** Endgame's and its people's own words to the owner, newest last: the latest is the run page's "latest step". */
export function latestStep(events: readonly RunEvent[]): Step | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const e = events[i];
    if (!e || e.type !== "message") continue;
    const p = e.payload ?? {};
    if (str(p, "kind") || str(p, "from") === "owner" || str(p, "from") === "assistant") continue;
    const title = str(p, "title");
    if (!title) continue;
    return { title, text: plainOrNull(firstSentence(str(p, "text") ?? "", 160)), at: e.at };
  }
  return null;
}

/** The employees a run's model calls were charged to, in the order they first worked on it (contractors included). */
export function chargedTo(events: readonly RunEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.type !== "model.requested" && e.type !== "model.replied") continue;
    const id = str(e.payload ?? {}, "employeeId");
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Who a piece of work is, as the conversation names its poster: the employee leading it, with their role. */
export interface Poster {
  id: string | null;
  name: string;
  role: string | null;
}

const KIND_POSTER: Record<string, string> = { research: "Research", build: "The build", task: "A task", review: "The security review", factory: "The build" };

/**
 * The employee a run is theirs, from the tree — or, for work led by no one by id (the factory's research and builds), the
 * first employee its model calls were charged to (`charged`, read by {@link chargedTo}) or its log names at work on it
 * (`working`); failing all, the work's own kind ("Research").
 */
export function posterOf(tree: Tree | undefined, run: Pick<Run, "employeeId" | "kind">, working: readonly string[] = [], charged: readonly string[] = []): Poster {
  const all = tree ? [...(tree.organisation?.workers ?? []), ...tree.divisions.flatMap((d) => [...d.workers, ...d.projects.flatMap((p) => [...p.workers, ...p.apps.flatMap((a) => a.workers)])])] : [];
  const byId = (id: string) => all.find((x) => x.kind === "employee" && x.id === id);
  const w = run.employeeId ? all.find((x) => x.id === run.employeeId) : (charged.map(byId).find((x) => x !== undefined) ?? working.map((n) => all.find((x) => x.kind === "employee" && x.name === n)).find((x) => x !== undefined));
  if (w) return { id: w.id, name: w.name, role: w.role ? w.role.charAt(0).toLowerCase() + w.role.slice(1) : null };
  if (working[0]) return { id: null, name: working[0], role: null };
  return { id: null, name: KIND_POSTER[run.kind] ?? "The work", role: null };
}

/** One thing in the thread, with when it happened: the person's turn, a live message, or a piece of work posted. */
export interface Placed<T> {
  at: number | null;
  item: T;
}

/**
 * The thread in time order (ARCH-012): what was said and the work posted, interleaved by when each began. Something with
 * no time keeps its place after what came before it; ties keep the order given, so a turn stays before the work it caused.
 */
export function inTimeOrder<T>(items: Placed<T>[]): T[] {
  let last = Number.NEGATIVE_INFINITY;
  const keyed = items.map((x, i) => {
    const t = x.at !== null && Number.isFinite(x.at) ? x.at : last;
    last = Math.max(last, t);
    return { t, i, item: x.item };
  });
  return keyed.sort((a, b) => a.t - b.t || a.i - b.i).map((x) => x.item);
}

/** A time as a number, or null when it cannot be read. */
export function when(at: string | null | undefined): number | null {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isNaN(t) ? null : t;
}

/**
 * The work the pane posts at its level: the runs listed there, less the ones the conversation already shows (its own turns
 * and the work they started, each a card in its turn), oldest first.
 */
export function workToPost(runs: readonly Run[], shown: ReadonlySet<string>): Run[] {
  return runs.filter((r) => !shown.has(r.id) && r.kind !== "conversation" && r.kind !== "suggest").sort((a, b) => (when(a.createdAt || a.startedAt) ?? 0) - (when(b.createdAt || b.startedAt) ?? 0));
}

/** How the level stands, at a glance: what is live, who is at work, what is paused, what waits for you, what last happened. */
export interface Glance {
  live: number;
  apps: number;
  working: Run[];
  paused: Run[];
  waiting: NeedsYou[];
  last: Run | null;
}

export function glanceOf(runs: readonly Run[], apps: { health: string; running: string; archived?: boolean }[], waiting: NeedsYou[]): Glance {
  const shown = apps.filter((a) => !a.archived);
  const ended = runs.filter((r) => isTerminal(r.status)).sort((a, b) => (when(b.finishedAt ?? b.createdAt) ?? 0) - (when(a.finishedAt ?? a.createdAt) ?? 0));
  return {
    live: shown.filter((a) => a.health === "healthy" && a.running !== "paused").length,
    apps: shown.length,
    working: runs.filter((r) => r.status === "running" || r.status === "queued" || r.status === "waiting"),
    paused: runs.filter((r) => r.status === "paused"),
    waiting,
    last: ended[0] ?? null,
  };
}

/** Where a thing that waits for you is answered. */
export function needHref(item: NeedsYou): string {
  switch (item.kind) {
    case "verdict":
      return paths.idea(item.ideaId);
    case "approval":
      return paths.run(item.runId);
    case "hire":
      return paths.hire(item.hireId);
    case "idle":
      return paths.employee(item.employeeId);
  }
}

/** A time ago, in a few words: "just now", "12 minutes ago", "3 hours ago", "2 days ago". */
export function ago(at: string | null | undefined, now = Date.now()): string | null {
  const t = when(at);
  if (t === null) return null;
  const minutes = Math.max(0, Math.round((now - t) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
