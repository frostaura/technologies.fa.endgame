import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge, type BadgeTone } from "./badge";

/**
 * The one status vocabulary (ARCH-011, founder decision v17): every status tag the console draws — a run, a part of its
 * plan, a task, an app, a hire, an employee, a verdict, a notification, a request — says one of eight states, in that
 * state's one colour, in a word from that state's closed list. The same state is the same word and the same colour on
 * every page: work that ended well is "Done" everywhere, never "Finished" on one page and "Passed its check" on another;
 * a failure is "Did not pass", never "Did not succeed"; work a person stopped is the grey "Stopped", never red.
 *
 * Pages never spell a status word or pick a tag's colour: they call the mapping for their domain below and draw the
 * result with {@link StatusTag}. `status.test.ts` fails the build if a page renders a tag with a word of its own.
 *
 * A few tags are not statuses but plain facts — where a setting was made, who can open an app, a role, a verdict's kind.
 * They are {@link fact}s: grey or the accent, never green, amber or red (a verdict's kind is the one documented
 * exception, a single tag on a white hero).
 */
export const WORDS = {
  /** Waits on a person: an answer, a decision, a look. Amber. */
  waiting: ["Waiting for you", "Needs a look", "Over budget", "At zero", "Below zero"],
  /** Held, and will go on once what holds it is fixed. Amber. */
  paused: ["Paused", "Paused by its budget", "Stopped by its budget", "Waiting for budget"],
  /** Under way: the work is moving. The accent. A factory step may name what it is doing. */
  working: ["Working", "Starting", "Being fixed", "Researching", "Planning", "Building", "Checking", "Security review", "Publishing"],
  /** Ended well. Green. */
  done: ["Done", "Hired", "Agreed", "Registered", "Built"],
  /** Running and serving. Green. */
  live: ["Live", "Active", "In credit"],
  /** Failed or refused. Red. */
  failed: ["Did not pass", "Down", "Refused", "At its limit"],
  /** Ended before it finished, by a person, a decision or its own end — not a failure. Grey. */
  stopped: ["Stopped", "Declined by you", "Not reached", "Let go", "Expired"],
  /** Nothing is happening, and nothing is wrong. Grey. */
  idle: ["Not started", "Asleep", "Nothing to do", "Not built yet", "Not published", "Waiting for FrostAura", "Archived", "Idea", "Invited"],
} as const;

export type StatusState = keyof typeof WORDS;
export type StatusWord<S extends StatusState = StatusState> = (typeof WORDS)[S][number];

/** Each state's one colour. */
export const STATE_TONE: Record<StatusState, BadgeTone> = {
  waiting: "warn",
  paused: "warn",
  working: "info",
  done: "good",
  live: "good",
  failed: "bad",
  stopped: "neutral",
  idle: "neutral",
};

/** The plain facts a tag may carry: never a status, never green, amber or red. */
export const FACT_WORDS = [
  "Set here",
  "Said here",
  "Public",
  "Private",
  "Shared",
  "Always on",
  "Working in it now",
  "FrostAura operator",
  "Current version",
  "Fits the budget",
  "Researched again",
  "Overruled",
  "Dropped",
  "Update available",
] as const;
export type FactWord = (typeof FACT_WORDS)[number];

/** What a tag says: a status (a state and one of its words) or a plain fact. */
export interface Tag {
  readonly kind: "status" | "fact";
  readonly state: StatusState | null;
  readonly label: string;
  readonly tone: BadgeTone;
  /** A count or a reason after the word ("Being fixed · round 2"); the word itself stays the vocabulary's. */
  readonly more?: string;
}

/** A status tag: the state, and a word from its list (its first word by default). */
export function status<S extends StatusState>(state: S, word?: StatusWord<S>, more?: string): Tag {
  return { kind: "status", state, label: word ?? WORDS[state][0], tone: STATE_TONE[state], ...(more ? { more } : {}) };
}

/** A plain fact: grey by default, the accent when it marks something set here or in use. */
export function fact(word: FactWord, tone: "neutral" | "info" = "neutral"): Tag {
  return { kind: "fact", state: null, label: word, tone };
}

/** An app built on an older version of a shared service it uses: a fact in the accent, never a warning — it rebuilds only on request. */
export function updateTag(): Tag {
  return fact("Update available", "info");
}

/** Whether a tag says this state (and, given one, this word). */
export function says(tag: Tag, state: StatusState, word?: string): boolean {
  return tag.state === state && (word === undefined || tag.label === word);
}

/** The words a tag shows, its count or reason after them. */
export function tagText(tag: Tag): string {
  return tag.more ? `${tag.label} · ${tag.more}` : tag.label;
}

/**
 * The status tag. It takes a {@link Tag} from this module — never words — so no page can say a status its own way.
 * `lead` is a mark before the words (the live dot), never text.
 */
export function StatusTag({ tag, className, title, lead, ...data }: { tag: Tag; className?: string; title?: string; lead?: ReactNode } & { [k: `data-${string}`]: string | boolean | undefined }) {
  const text = tagText(tag);
  return (
    <Badge tone={tag.tone} className={cn(lead ? "gap-1.5" : undefined, className)} title={title ?? text} data-state={tag.state ?? "fact"} {...data}>
      {lead}
      <span className="truncate">{text}</span>
    </Badge>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// One mapping per domain. Each takes the domain's own state and returns its tag.
// ---------------------------------------------------------------------------------------------------------------------

export type RunState = "queued" | "running" | "waiting" | "paused" | "finished" | "failed" | "cancelled";

/** A run (a piece of work), whatever page shows it: its page, its card in the conversation, a row that names it. */
export function runStatus(state: RunState | null, how: { declined?: boolean; budgetStopped?: boolean; failedPart?: boolean; needsLook?: boolean; waitingForBudget?: boolean } = {}): Tag {
  if (how.declined) return status("stopped", "Declined by you");
  if (how.waitingForBudget && state === "paused") return status("paused", "Waiting for budget");
  if (how.budgetStopped) return status("paused", "Stopped by its budget");
  if (how.needsLook) return status("waiting", "Needs a look");
  if (how.failedPart) return status("failed");
  switch (state) {
    case "running":
      return status("working");
    case "waiting":
      return status("waiting");
    case "paused":
      return status("paused");
    case "finished":
      return status("done");
    case "failed":
      return status("failed");
    case "cancelled":
      return status("stopped");
    default:
      return status("idle", "Not started");
  }
}

/** Approvals waiting on the owner: one, or how many. */
export function approvalsWaiting(count = 1): Tag {
  return status("waiting", "Waiting for you", count > 1 ? `${count} approvals` : undefined);
}

/** An approval: waiting for an answer, or closed by the work's end before anyone answered. */
export function approvalStatus(expired: boolean): Tag {
  return expired ? status("stopped", "Expired") : status("waiting");
}

/** A plan: agreed, waiting for the owner to agree it, or ended without being agreed. */
export function planStatus(accepted: boolean, ended: boolean): Tag {
  if (accepted) return status("done", "Agreed");
  return ended ? status("stopped") : status("waiting");
}

export type PartOutcome = "passed" | "carried" | "failed" | "sent-back" | "working" | "waiting" | "paused" | "stopped" | "not-reached" | "to-do" | "checking" | "needs-look";

/** A part of a plan, or a piece of the work inside it: one word for each outcome on every page (the run page, the conversation card). */
export function partStatus(outcome: PartOutcome, repairs = 0): Tag {
  switch (outcome) {
    case "passed":
    case "carried":
      return status("done");
    case "failed":
      return status("failed");
    case "sent-back":
      return status("working", "Being fixed", repairs > 0 ? `round ${repairs}` : undefined);
    case "working":
      return status("working");
    case "checking":
      return status("working", "Checking");
    case "waiting":
      return status("waiting");
    case "needs-look":
      return status("waiting", "Needs a look");
    case "paused":
      return status("paused");
    case "stopped":
      return status("stopped");
    case "not-reached":
      return status("stopped", "Not reached");
    default:
      return status("idle", "Not started");
  }
}

export type TaskState = "open" | "working" | "done" | "failed";

/** A task inside a run. */
export function taskStatus(state: TaskState): Tag {
  return state === "working" ? status("working") : state === "done" ? status("done") : state === "failed" ? status("failed") : status("idle", "Not started");
}

/** A piece of work on an employee's record, whether a task it took or a run it led, by the control plane's status word. */
export function workStatus(raw: string): Tag {
  switch (raw) {
    case "todo":
    case "queued":
    case "blocked":
      return status("idle", "Not started");
    case "in_progress":
    case "running":
      return status("working");
    case "waiting_approval":
    case "waiting":
      return status("waiting");
    case "paused":
      return status("paused");
    case "done":
    case "finished":
    case "succeeded":
      return status("done");
    case "failed":
      return status("failed");
    case "cancelled":
      return status("stopped");
    default:
      return status("idle", "Not started");
  }
}

export type AppHealthState = "healthy" | "degraded" | "down" | "unknown" | "paused";
export type AppPower = "asleep" | "awake" | "always-on" | "starting" | "paused";

/**
 * An app's one status: live and serving, asleep, waking, paused, down, struggling, or not built. Its health and whether it
 * is awake are one tag, not two ("Healthy" beside "Awake" said the same thing twice).
 */
export function appStatus(app: { health: AppHealthState; running: AppPower; paused?: boolean; notBuilt?: boolean; neverBuilt?: boolean }): Tag {
  if (app.notBuilt) return status("stopped");
  if (app.neverBuilt) return status("idle", "Not built yet");
  if (app.paused) return status("paused");
  if (app.health === "down") return status("failed", "Down");
  if (app.health === "degraded") return status("waiting", "Needs a look");
  if (app.running === "starting") return status("working", "Starting");
  if (app.running === "asleep") return status("idle", "Asleep");
  return status("live");
}

/** An app's health as its page's figure says it: the same words as its tag, or nothing measured. */
export function appHealth(health: AppHealthState, paused: boolean): Tag | null {
  if (paused) return status("paused");
  if (health === "down") return status("failed", "Down");
  if (health === "degraded") return status("waiting", "Needs a look");
  if (health === "healthy") return status("live");
  return null;
}

/** An app that has no version out yet: being built, or not published. */
export function appUnpublished(building: boolean): Tag {
  return building ? status("working", "Building") : status("idle", "Not published");
}

/** A version in an app's history: the one serving, or the current one not yet serving. */
export function versionStatus(serving: boolean): Tag {
  return serving ? status("live") : fact("Current version");
}

/** Who can open an app. */
export function accessTag(access: "private" | "shared" | "public", sharedWith = 0): Tag {
  if (access === "public") return fact("Public", "info");
  if (access === "shared") return sharedWith > 0 ? { ...fact("Shared", "info"), label: `Shared with ${sharedWith}` } : fact("Shared", "info");
  return fact("Private");
}

/** An app that stays awake: a setting, said beside its status. */
export function alwaysOnTag(): Tag {
  return fact("Always on", "info");
}

/** A person an app is shared with: signed up, or invited and not yet. */
export function shareStatus(registered: boolean, invited: string): Tag {
  return registered ? status("done", "Registered") : status("idle", "Invited", invited);
}

export type StageState = "idea" | "researching" | "verdict" | "planning" | "building" | "evaluating" | "reviewing" | "publishing" | "live" | "paused" | "dropped" | "not-built";

/** A project's stage on the chart: the factory step it is in, in the working state's words. */
export function stageStatus(stage: StageState): Tag {
  switch (stage) {
    case "idea":
      return status("idle", "Idea");
    case "researching":
      return status("working", "Researching");
    case "verdict":
      return status("waiting");
    case "planning":
      return status("working", "Planning");
    case "building":
      return status("working", "Building");
    case "evaluating":
      return status("working", "Checking");
    case "reviewing":
      return status("working", "Security review");
    case "publishing":
      return status("working", "Publishing");
    case "live":
      return status("live");
    case "paused":
      return status("paused");
    default:
      return status("stopped");
  }
}

/** A division, project or app in Manage: archived, or in use. */
export function nodeStatus(archived: boolean): Tag {
  return archived ? status("idle", "Archived") : status("live", "Active");
}

export type EmployeeState = "idle" | "working" | "paused" | "released";

/** An employee or a contractor. A contractor is never let go: it finishes its brief. */
export function employeeStatus(state: EmployeeState, contractor = false): Tag {
  if (state === "working") return status("working");
  if (state === "paused") return status("paused");
  if (state === "released") return contractor ? status("done") : status("stopped", "Let go");
  return status("idle", "Nothing to do");
}

/** An employee with nothing to do for long enough that someone should look. */
export function idleFlag(days: string): Tag {
  return status("waiting", "Needs a look", `nothing to do for ${days}`);
}

/** A proposed hire: waiting for a decision, hired, declined, or withdrawn. */
export function hireStatus(hire: { status: string; withdrawn?: boolean }): Tag {
  if (hire.withdrawn) return status("stopped");
  if (hire.status === "accepted") return status("done", "Hired");
  if (hire.status === "declined") return status("stopped", "Declined by you");
  return status("waiting");
}

/** Whether a waiting hire fits its budget: a plain fact when it does, a question for a person when it does not. */
export function hireBudget(withinBudget: boolean): Tag {
  return withinBudget ? fact("Fits the budget") : status("waiting", "Over budget");
}

/** What the owner decided on a verdict: their own decision, so said plainly, never green or red. */
export function decisionTag(choice: "change" | "overrule" | "drop"): Tag {
  return fact(({ change: "Researched again", overrule: "Overruled", drop: "Dropped" } as const)[choice]);
}

/**
 * The build a "build it" decision started, as it stands now — never "Built" while it has only begun or waits (the founder's
 * first real run read "Built" on a build that was paused): starting, building, waiting for you, paused (waiting for budget),
 * built, did not pass, stopped; "Not built yet" before its work is known.
 */
export function buildDecisionStatus(state: RunState | null, how: { waitingForBudget?: boolean; budgetStopped?: boolean } = {}): Tag {
  if (how.budgetStopped) return status("paused", "Stopped by its budget");
  switch (state) {
    case "queued":
      return status("working", "Starting");
    case "running":
      return status("working", "Building");
    case "waiting":
      return status("waiting");
    case "paused":
      return status("paused", how.waitingForBudget ? "Waiting for budget" : "Paused");
    case "finished":
      return status("done", "Built");
    case "failed":
      return status("failed");
    case "cancelled":
      return status("stopped");
    default:
      return status("idle", "Not built yet");
  }
}

/** A verdict's kind on its hero: build, change, do not build — the one tag that may carry its outcome's colour. */
export function verdictKind(outcome: "build" | "change" | "do-not-build" | string, words: string): Tag {
  const tone: BadgeTone = outcome === "build" ? "good" : outcome === "change" ? "info" : "bad";
  return { kind: "fact", state: null, label: words, tone };
}

/** Research with no verdict yet: under way, stopped by a person, held by its budget, or failed. */
export function researchStatus(how: "running" | "cancelled" | "budget" | "failed"): Tag {
  if (how === "cancelled") return status("stopped");
  if (how === "budget") return status("paused", "Stopped by its budget");
  if (how === "failed") return status("failed");
  return status("working", "Researching");
}

export type NeedKind = "verdict" | "approval" | "hire" | "idle";

/** Something on home that waits on the owner. A red line's refusal waits on nobody. */
export function needStatus(kind: NeedKind, refused = false): Tag {
  if (refused) return status("failed", "Refused");
  return kind === "idle" ? status("idle", "Nothing to do") : status("waiting");
}

/** A notification's kind (a closed list in its model), and whether it is a refusal. */
export function noticeKind(words: string, refused: boolean): Tag {
  return refused ? status("failed", "Refused") : { kind: "fact", state: null, label: words, tone: "neutral" };
}

/** A notification's state: an app working again, something still waiting on the reader, or settled. */
export function noticeStatus(n: { recovered: boolean; waiting: boolean; resolved: boolean; closed: boolean }): Tag | null {
  if (n.recovered) return status("live");
  if (n.waiting) return status("waiting");
  if (n.resolved) return n.closed ? status("stopped", "Expired") : status("done");
  return null;
}

/** A request for more credits, as its organisation sees it — or, for FrostAura's operator, as the one who answers it. */
export function topUpStatus(state: "open" | "fulfilled" | "declined", operator = false): Tag {
  if (state === "fulfilled") return status("done");
  if (state === "declined") return status("stopped");
  return operator ? status("waiting") : status("idle", "Waiting for FrostAura");
}

/** An organisation's standing with its credits. */
export function standingStatus(standing: "in-credit" | "at-zero" | "overdrawn" | "at-limit"): Tag {
  return { "in-credit": status("live", "In credit"), "at-zero": status("waiting", "At zero"), overdrawn: status("waiting", "Below zero"), "at-limit": status("failed", "At its limit") }[standing];
}

/** An access token for an assistant. */
export function tokenStatus(t: { revoked: boolean; active: boolean }): Tag {
  if (t.revoked) return status("stopped");
  if (!t.active) return status("stopped", "Expired");
  return status("live", "Active");
}

/** A suggestion: taken, or set aside by the owner. */
export function suggestionStatus(taken: boolean): Tag {
  return taken ? status("done") : status("stopped", "Declined by you");
}

/** One of Endgame's own parts, or the whole of it, on System status. */
export function systemStatus(healthy: boolean, whole = false): Tag {
  if (healthy) return status("live");
  return whole ? status("waiting", "Needs a look") : status("failed", "Down");
}

/** Where a setting, a secret or a piece of context comes from: set at this level, or inherited (said in words beside it). */
export function setHere(word: "Set here" | "Said here" = "Set here"): Tag {
  return fact(word, "info");
}

/** A setting inherited from above, with where it was made. */
export function fromAbove(place: string): Tag {
  return { kind: "fact", state: null, label: `From ${place}`, tone: "neutral" };
}

/** A person's own standing in an organisation: the operator, or the organisation they are working in now. */
export function personTag(which: "operator" | "current"): Tag {
  return which === "operator" ? fact("FrostAura operator") : fact("Working in it now", "info");
}
