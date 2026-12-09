/**
 * Step scripts: `src/academy/scripts/<FLOW-ID>.json`, one per flow, saying what each numbered step
 * shows beside its text. The JSON Schema is `schema/step-script.schema.json`; these types are its
 * TypeScript twin and `tools/validate-scripts.ts` holds the two together at build.
 */

/** Who the embedded console is signed in as. */
export const PERSONAS = ["owner", "admin", "builder", "viewer", "operator", "signed-out", "end-user", "assistant", "host-admin", "division-admin", "invited", "first-run", "two-organisations", "no-role"] as const;
export type Persona = (typeof PERSONAS)[number];

/**
 * The mock worlds the demo can load. Each is a named, fixed dataset on the demo's side; routes in a
 * script may name its records as `{idea}`, `{run}`, `{app}`, `{employee}` and `{hire}`, which the
 * demo resolves inside the scenario.
 */
export const SCENARIOS = ["fresh-install", "first-idea", "established", "researching", "verdict-build", "verdict-change", "building", "app-live", "low-credits", "god-mode", "account", "two-organisations", "app-asleep", "app-paused", "app-crashed", "app-update-available", "at-overdraft-limit", "s1-app-made-private", "s1-app-not-published", "s1-app-private", "s1-app-public", "s1-app-unshared", "s1-development-apps", "s1-development-sign-in", "s1-keys-at-limit", "s1-session-check-fails", "quiet", "hire-pending", "employee-memory", "employee-released", "screening-offline", "build-running", "s4-hiring", "s4-hires-all-decided", "s4-recurring-unproposed", "s4-hire-manager-gone", "s4-contractor-working", "s4-contractor-finishes", "s4-employee-working", "s4-employee-record", "s4-employee-team", "s4-employee-at-cap", "s4-idle-sweep", "s4-released-with-memory", "s4-memory-to-tidy", "s4-never-topped-up", "s4-credits-at-zero", "s4-below-zero", "s4-top-ups-waiting", "s4-operator-log", "s4-operator-log-empty", "default", "empty-organisation", "research-running", "research-verdict", "verdict-do-not-build", "verdict-red-line", "build-plan", "build-sent-back", "build-security-finding", "build-published", "build-waiting-on-plan", "build-failed", "app-busy", "app-never-measured", "budget-spent", "manage-tree", "archived-division", "employee-let-go", "tree-unreachable", "tree-refresh-fails", "ontology-unreachable", "notifications-unreachable", "notifications-refresh-fails", "status-unhealthy", "status-no-services", "status-unreachable", "status-refresh-fails", "session-unreachable", "operator-no-organisation", "ask-unavailable", "app-private", "app-public", "app-shared-empty", "app-restore-fails", "app-rebuild-fails", "app-not-published", "app-wake-slow", "app-wake-busy", "app-unreachable", "outage", "no-secrets", "dashboard-full", "dashboard-question-broken", "app-long-history", "wake-failures", "s3-research-failed", "s3-research-cancelled", "s3-checkpoints", "s3-start-checkpoint", "s3-waiting-for-budget", "s3-checkpoints-waiting-for-budget", "s3-build-waiting-for-budget", "s3-budget-runs-out", "s3-change-running", "s3-change-failed", "s3-stage-rules", "s3-suggestions", "s3-employee-paused", "talk-agents-at-work", "talk-paused-for-budget", "talk-level-at-rest", "talk-budget-stopped", "talk-card-cancelled", "talk-card-failed", "talk-long-history", "talk-many-parts", "talk-midreply", "talk-not-sent", "talk-over-estimate", "talk-part-states", "talk-plan-approval-app", "talk-plan-approval-employee", "talk-plan-approval", "talk-reply-interrupted", "talk-retry-carried", "talk-rich-replies-app", "talk-rich-replies-employee", "talk-rich-replies", "talk-text-only-employee", "talk-web-search-approval"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** Where a spotlight lands: a CSS selector, a `data-testid`, or the visible text of a control. */
export interface Target {
  selector?: string;
  testId?: string;
  text?: string;
}

export type Action =
  | { click: Target }
  /** The pointer comes to rest on it: what the page shows on hover appears. */
  | { hover: Target }
  | { type: { into: Target; text: string } }
  | { select: { into: Target; value: string } }
  | { press: string }
  | { wait: number | Target }
  | { clock: ClockOp }
  /** Files added to the conversation's composer (text, or bytes in base64), as a person picking them would. */
  | { attach: { files: { name: string; text?: string; base64?: string }[] } };

/** `seek` takes script milliseconds or a named moment such as "build:plan"; `speed` plays live runs faster (ARCH-009). */
export type ClockOp = { play: true } | { pause: true } | { seek: number | string } | { speed: number } | { hold: true } | { release: true };

export interface DemoStep {
  step: number;
  kind: "demo";
  /** Navigate first. */
  goto?: string;
  /** From this step on, someone else is signed in to the same world; needs a `goto`. */
  persona?: Persona;
  /**
   * From this step on, another world: the step opens its `goto` in this scenario, built fresh (a
   * state the flow's own world cannot reach, such as a long history or a reply that never came).
   */
  scenario?: Scenario;
  /**
   * What the step is about, ringed in the console, with the caption shown under the frame.
   * `region`: the target is a region that shows the step's state (ringed as it is, not as the card
   * around it); `none`: the step has nothing to ring at all, and why.
   */
  highlight?: Target & { note?: string; region?: true; none?: string };
  /** Perform these, in order, with visible motion. */
  act?: Action[];
  /** Move the demo's clock (live progress, timers). */
  clock?: ClockOp;
  /** The caption shown under the frame. */
  note?: string;
  /** A captured image of this step: shown in print, and whenever the live console cannot load. */
  shot?: { file: string; alt: string };
}

export interface TerminalStep {
  step: number;
  kind: "terminal";
  /** The working directory shown in the prompt. */
  cwd?: string;
  command: string;
  /** What the command prints, line for line. */
  output: string[];
  note?: string;
}

export interface RequestStep {
  step: number;
  kind: "request";
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  response: { status: number; body?: unknown };
  note?: string;
}

export interface EmailStep {
  step: number;
  kind: "email";
  from: string;
  to: string;
  subject: string;
  /** Paragraphs of the message body. */
  body: string[];
  note?: string;
}

export interface ImageStep {
  step: number;
  kind: "image";
  /** A file under `src/academy/public/shots/`. */
  file: string;
  alt: string;
  note?: string;
}

/** Code the step is about ("the app calls X"), shown like the terminal, with what it prints or returns. */
export interface CodeStep {
  step: number;
  kind: "code";
  language: "csharp" | "typescript" | "tsx" | "javascript" | "json" | "http" | "bash" | "sql" | "yaml" | "text";
  code: string;
  /** What running it prints or returns, line for line. */
  output?: string[];
  note?: string;
}

export type ScriptStep = DemoStep | TerminalStep | RequestStep | EmailStep | ImageStep | CodeStep;
export type ScriptKind = ScriptStep["kind"];

export interface StepScript {
  $schema?: string;
  flow: string;
  persona: Persona;
  scenario: Scenario;
  /** The console address the frame opens at before step 1. */
  start: string;
  /** The console this flow is taught on at every window size: `phone` for a flow about the phone itself. */
  device?: "phone";
  steps: ScriptStep[];
  /** What else can happen: refusals and branches, each played from its own start (shown under the steps). */
  variations?: Variation[];
}

/** One branch of a flow, played on its own: its steps are numbered 1, 2, … within it. */
export interface Variation {
  /** The branch in a few words, as the learner picks it. */
  title: string;
  persona: Persona;
  scenario: Scenario;
  start: string;
  steps: ScriptStep[];
}

/** A variation as a script of its own, so the stage and the player play it like any flow. */
export function variationScript(script: StepScript, index: number): StepScript | undefined {
  const v = script.variations?.[index];
  return v ? { flow: script.flow, persona: v.persona, scenario: v.scenario, start: v.start, steps: v.steps } : undefined;
}
