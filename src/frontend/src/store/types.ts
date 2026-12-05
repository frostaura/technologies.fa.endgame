/**
 * The console's reading of the control plane's public API (ARCH-004), checked field by field
 * against what the control plane returns (`src/backend/Endgame.Infrastructure/Tree/ConsoleViews.cs`,
 * `Endgame.ControlPlane/Endpoints/*`). Where the two differed, the control plane won. Every field
 * is camelCase JSON; GUIDs and timestamps arrive as strings, decimals as numbers.
 */

// ---------------------------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------------------------

/** A role, from the least to the most. */
export type MemberRole = "viewer" | "builder" | "admin" | "owner";

export interface Membership {
  id: string;
  /** Path of slugs to where the role is held. */
  scope: string;
  level: "organisation" | "division" | "project" | "app";
  role: MemberRole;
  organisationId: string;
  organisationSlug: string;
  organisationName: string;
}

export interface Me {
  user: { id: string; displayName: string; email: string | null };
  /** Null on first run: signed in, no organisation named yet. */
  organisation: OrganisationRef | null;
  /** A FrostAura operator (God mode). */
  isOperator: boolean;
  passkeys: number;
  memberships: Membership[];
}

/** Where a passkey lives, from what its authenticator reported (`PasskeyService.KindOf`). */
export type PasskeyKind = "synced" | "device" | "security-key" | "phone" | "unknown";

/** One of your passkeys (`GET /api/me/passkeys`, console-desktop #27). `id` is the credential id, base64url. */
export interface Passkey {
  id: string;
  /** The name you gave it; null until you give one. */
  name: string | null;
  kind: PasskeyKind;
  createdAt: string;
  /** When it last signed you in; null before its first sign-in. */
  lastUsedAt: string | null;
}

export interface OrganisationRef {
  id: string;
  slug: string;
  name: string;
}

/** `GET /api/auth/options` — what sign-in methods this deployment offers. */
export interface AuthOptions {
  passkey: boolean;
  /** True only in development. The console shows the development sign-in only when this is true. */
  developmentSignIn: boolean;
}

// ---------------------------------------------------------------------------------------------
// Tree
// ---------------------------------------------------------------------------------------------

export type AppHealth = "healthy" | "degraded" | "down" | "unknown" | "paused";

/** Why Edge serves an app's holding page instead of it (D66): the routing table's reason, and the line to show. */
export interface AppPaused {
  reason: "budget_exhausted" | "overdraft_limit" | string;
  note: string;
}

/** A build that stopped before anything was published (D81): kept, so "Try again" works, and said plainly. */
export interface NotBuilt {
  reason: "cancelled" | "failed" | "budget" | "plan-declined" | string;
  /** "Not built — the build was cancelled." */
  note: string;
  runId: string;
  ideaId: string | null;
}
export type AppRunning = "asleep" | "awake" | "always-on" | "starting" | "paused";
export type AppAccess = "private" | "shared" | "public";
export type ProjectStage = "idea" | "researching" | "verdict" | "planning" | "building" | "evaluating" | "reviewing" | "publishing" | "live" | "paused" | "dropped" | "not-built";

export interface Worker {
  id: string;
  name: string;
  role: string;
  kind: "employee" | "contractor";
  /** What it is doing right now, in plain language, or null when idle. */
  activity: string | null;
  /** `idle`, `working` or `paused`. */
  status: "idle" | "working" | "paused";
  /** True when it has had no work for longer than the organisation's idle setting. */
  idle: boolean;
  /** A standing hire's role (`security-reviewer`), never released. */
  standing: string | null;
  /** A contractor's briefing employee. */
  briefedBy: string | null;
}

export interface Spend {
  /** Credits spent at this node and beneath it this calendar month. */
  monthCredits: number;
}

export interface TreeApp {
  id: string;
  slug: string;
  name: string;
  health: AppHealth;
  running: AppRunning;
  access: AppAccess;
  /** How many people it is shared with; meaningful when access is "shared". */
  sharedWith: number;
  /** Null until the app has reported anything: not measured, never zero. */
  visitsToday: number | null;
  lastVisitAt: string | null;
  spend: Spend;
  workers: Worker[];
  /** The viewer's effective role here, as the server resolves it; null where they hold none. Absent from an older control plane. */
  role?: MemberRole | null;
  /** Archived: kept, but not served. */
  archived?: boolean;
  paused?: AppPaused | null;
  notBuilt?: NotBuilt | null;
  /** The app's own status: draft, building, running, sleeping, stopped, failed or archived. */
  status?: string | null;
  /** Whether `DELETE` would succeed now (one trial delete, rolled back), and why not in words: Manage and the app's page read one answer. */
  deletable?: boolean | null;
  keptBecause?: string | null;
  /** Where people open it, never the slug path it is filed under (real-stack 8 #35). */
  address?: string | null;
}

export interface ProjectProgress {
  runId: string;
  label: string;
  step: number;
  of: number;
  spentCredits: number;
  estimatedCredits: number | null;
  /** The steps finished, which fill the bar; `step` is the one under way. Absent from an older control plane. */
  done?: number;
}

export interface TreeProject {
  id: string;
  slug: string;
  name: string;
  stage: ProjectStage;
  /** The idea this project came from, when it is still waiting on or carrying a verdict. */
  ideaId: string | null;
  /** Plain-language line under the name, e.g. why it is paused. */
  note: string | null;
  progress: ProjectProgress | null;
  spend: Spend;
  workers: Worker[];
  apps: TreeApp[];
  /** The viewer's effective role here, as the server resolves it; null where they hold none. Absent from an older control plane. */
  role?: MemberRole | null;
  /** Archived: kept, but its apps are not served. */
  archived?: boolean;
  /** Its build stopped before anything was published; `stage` is "not-built". */
  notBuilt?: NotBuilt | null;
  /** Whether `DELETE` would succeed now (one trial delete, rolled back), and why not in words: Manage and the app's page read one answer. */
  deletable?: boolean | null;
  keptBecause?: string | null;
}

export interface TreeDivision {
  id: string;
  slug: string;
  name: string;
  spend: Spend;
  workers: Worker[];
  projects: TreeProject[];
  /** The viewer's effective role here, as the server resolves it; null where they hold none. Absent from an older control plane. */
  role?: MemberRole | null;
  /** Archived: kept, but its apps are not served. */
  archived?: boolean;
  /** Whether `DELETE` would succeed now (one trial delete, rolled back), and why not in words: Manage and the app's page read one answer. */
  deletable?: boolean | null;
  keptBecause?: string | null;
}

/**
 * What waits on a person. Every kind carries `scope`, the path where it waits (null from an older control plane), so home
 * shows only what waits at the place chosen (console-desktop 7 #2).
 */
export type NeedsYou =
  | { kind: "verdict"; id: string; ideaId: string; title: string; verdict: VerdictOutcome; detail: string | null; scope?: string | null }
  | { kind: "approval"; id: string; runId: string; approvalId: string; title: string; detail: string | null; technical?: string | null; scope?: string | null }
  | { kind: "hire"; id: string; hireId: string; title: string; detail: string | null; scope: string; expectedMonthlyCredits: number }
  | { kind: "idle"; id: string; employeeId: string; title: string; detail: string | null; scope?: string | null };

export interface Tree {
  generatedAt: string;
  /** The signed-in person's role over the whole tree as shown; "none" on first run. */
  viewerRole: MemberRole | "none";
  /** Null on first run. `role` is the viewer's role at the organisation itself: null when their grants all sit lower. */
  organisation: (OrganisationRef & { summary: string | null; spend: Spend; workers: Worker[]; role?: MemberRole | null; neverToppedUp?: boolean }) | null;
  divisions: TreeDivision[];
  needsYou: NeedsYou[];
  /** With no organisation: true only while none exists anywhere, so this person may name the first. */
  firstRun?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Ideas and verdicts
// ---------------------------------------------------------------------------------------------

export type VerdictOutcome = "build" | "change" | "do-not-build";
export type DecisionChoice = "build" | "change" | "overrule" | "drop";

export interface IdeaEstimate {
  credits: number;
  /** One plain sentence on what the estimate covers. */
  basis: string;
}

export interface CreateIdeaRequest {
  text: string;
  constraints: string[];
  /** Where the idea goes: the organisation, or one division. The estimate and the idea name the same one. */
  scope?: string;
}

/** A product research found that already does this, with what it does and where that was read. */
export interface ExistingProduct {
  name: string;
  /** What it does, in the research's words. */
  does: string | null;
  sources: string[];
}

/** One strand of the research: what it looked into, how hard, and how sure it is. */
export interface Strand {
  id: string;
  title: string;
  searches: number | null;
  sources: number | null;
  confidence: string | null;
}

/** One piece of evidence that people want this (or do not), with where it was read. */
export interface Signal {
  text: string;
  source: string | null;
}

/**
 * The verdict document as the console reads it, normalised by `normaliseVerdict` from whatever
 * research wrote (ARCH-004, the verdict schema). Every list is a list, every text is text.
 */
export interface Verdict {
  outcome: VerdictOutcome;
  headline: string;
  summary: string;
  /** The case against the idea, argued first, as separate points. */
  against: string[];
  existing: { evidence: string[]; products: ExistingProduct[] };
  gap: { paragraphs: string[] };
  demand: { paragraphs: string[]; signals: Signal[]; evidenceFound: boolean };
  /** What to change: set exactly when the outcome is "change" (ARCH-004, the verdict document). */
  suggestedChange: string | null;
  /** What evidence would change the verdict, or null when nothing would. */
  wouldChange: { text: string; changeLabel: string | null; estimateCredits: number | null } | null;
  /** Where research suggests the idea lives once built. */
  placement: { division: string | null; project: string | null; app: string | null; name: string | null } | null;
  /** The red-line screen. Null when research did not record one. */
  redLines: { breached: boolean; line: string | null; reasoning: string | null } | null;
  method: { summary: string | null; argued: string | null; strands: Strand[]; sources: string[]; searches: string[]; searchCount: number | null; confidence: string | null; contractors: number | null };
  /** Rules code applied over the judge's word (e.g. no demand found, so do not build). */
  rulesApplied: string[];
}

export interface VerdictRecord {
  total: number;
  build: number;
  change: number;
  doNotBuild: number;
  overruled: { ideaId: string; title: string; verdict: VerdictOutcome; outcome: string }[];
}

export interface Idea {
  id: string;
  title: string;
  text: string;
  constraints: string[];
  status: "researching" | "verdict" | "decided" | "failed";
  runId: string;
  /** Path of slugs to where the idea is placed, once placed. */
  scope: string | null;
  research: { estimatedCredits: number; spentCredits: number; by: string | null };
  verdict: Verdict | null;
  decision: { choice: DecisionChoice; at: string; by: string; overruled: boolean; runId: string | null; via: "person" | "auto-mode" } | null;
  record: VerdictRecord;
  /** The red line the verdict found breached; nothing can be built over it. */
  redLine: string | null;
  /** Decisions taken on earlier rounds of research, oldest first, kept after a new verdict cleared them. */
  history: IdeaDecisionHistory[];
  /** Work on this idea that stopped and can be tried again, or null. */
  tryAgain: TryAgainOffer | null;
}

/** A decision taken on an earlier verdict: "change" (researched again with a note) or "retry" (research that did not finish, started again). */
export interface IdeaDecisionHistory {
  verdict: VerdictOutcome | null;
  headline: string | null;
  choice: "change" | "retry";
  note: string | null;
  by: string;
  at: string;
  /** The research that followed. */
  runId: string;
}

/** Stopped work on an idea that can be started again, and why it stopped. */
export interface TryAgainOffer {
  runId: string;
  what: "research" | "build";
  why: "failed" | "cancelled" | "budget" | "plan-declined" | "start-declined";
}

/** What trying a stopped piece of work again costs, and how much of it is already done and kept. */
export interface RetryEstimate {
  runId: string;
  what: "research" | "build" | "change";
  credits: number;
  basis: string;
  /** Parts already built and checked; null when no plan was agreed. */
  partsDone: number | null;
  parts: number | null;
}

/** What a requested change to an app is expected to cost, before it starts. */
export interface ChangeEstimate {
  credits: number;
  basis: string;
}

/** What one message in the conversation is expected to cost, and the most it can. */
export interface ConversationEstimate {
  credits: number;
  ceiling: number | null;
  basis: string;
}

// ---------------------------------------------------------------------------------------------
// Runs and their event stream
// ---------------------------------------------------------------------------------------------

export type RunStatus = "queued" | "running" | "waiting" | "paused" | "finished" | "failed" | "cancelled";

export interface Run {
  id: string;
  kind: "research" | "conversation" | "build" | "factory" | "task" | "review" | "suggest";
  title: string;
  scope: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  /** The last sequence number written; the stream resumes after it. */
  lastSeq: number;
  ideaId: string | null;
  estimateCredits: number | null;
  spentCredits: number;
  /** Set when the run is one employee's. */
  employeeId: string | null;
  /** Set when the run is a turn of a docked conversation. */
  conversationId: string | null;
  /** True once a budget on the run's chain was spent while it ran. */
  budgetExhausted: boolean;
  outcome: string | null;
  summary: string | null;
  createdAt: string;
  /** The latest attempt at research, a build or a change, stopped without finishing: it can be tried again. */
  canTryAgain: boolean;
  /** Why it finished (`declined_at_start`), from its `run.finished`. */
  reason?: string | null;
  /** `run.finished`'s technical detail: technical mode only. */
  detail?: string | null;
  /** The estimate shown before the work began (R2-8); absent from an older control plane, null when none was made. */
  firstEstimateCredits?: number | null;
  /** The re-estimate from the plan, null until the plan is made (R2-8). `estimateCredits` is the latest of the two. */
  planEstimateCredits?: number | null;
  /**
   * How far a run that stopped before finishing got (failed, its budget ran out, cancelled), said by the control plane as
   * the page shows its figures: "Stopped after 19 credits (estimate 15)". Null for any other run; absent from an older one.
   */
  stopped?: RunStopped | null;
}

export interface RunStopped {
  how: "failed" | "budget" | "cancelled";
  spentCredits: number;
  estimateCredits: number | null;
  overEstimate: boolean;
  words: string;
}

export interface RunEvent {
  seq: number;
  type: string;
  at: string;
  payload: Record<string, unknown>;
}

export interface ConversationRequest {
  scope: string;
  message: string;
  /** Set when the conversation is with one employee rather than a node. */
  employeeId?: string;
  /** Continue a given conversation; by default the latest one at the scope is continued. */
  conversationId?: string;
  /** Files uploaded with `POST /api/conversations/attachments`, sent with this message (ARCH-012). */
  attachmentIds?: string[];
  /** Narrowings for this one message; never a widening. Enforced by the Runner. */
  narrow?: MessageNarrowing;
}

/** What one message may be asked not to do (ARCH-012). */
export interface MessageNarrowing {
  /** Do not search the web for this one. */
  noWebSearch?: boolean;
  /** Answer only: start no work, change nothing. */
  answerOnly?: boolean;
}

/** A file attached to a conversation message (`POST /api/conversations/attachments`). */
export interface ConversationAttachment {
  id: string;
  name: string;
  contentType: string;
  kind: "image" | "pdf" | "text";
  bytes: number;
  /** A PDF's page count. */
  pages: number | null;
  /** Characters of text read from a PDF or a text file. */
  characters: number | null;
  /** Set once it was sent with a message. */
  runId: string | null;
}

/** The limits and kinds of files a message may carry (ARCH-012). */
export interface AttachmentLimits {
  maxFiles: number;
  maxFileBytes: number;
  maxMessageBytes: number;
  /** Whether whoever answers here can look at images; when false an image is refused before sending. */
  images: boolean;
  /** Accepted file name extensions, lower case, with the dot. */
  extensions: string[];
}

/** `GET /api/conversations/capabilities?scope=&employeeId=`: what whoever answers here can use (ARCH-012). */
export interface ConversationCapabilities {
  scope: string;
  answerer: {
    kind: "assistant" | "employee";
    /** The employee's name; null for Endgame's own assistant. */
    name: string | null;
    role: string | null;
    employeeId: string | null;
    /** The model tier it answers with (a route key: chat, research, build…). */
    tier: string;
  };
  /** Tool ids it may use in this conversation (`read_organisation`, `start_idea`, …). */
  tools: string[];
  /** Of those, the ones that ask the person first. */
  asks: string[];
  /** The work a message can start at this scope: tool ids, in the "/" menu's order. */
  actions: string[];
  /** Skills the builders and reviewers here load. */
  skills: { name: string; trigger: string; usedBy: string }[];
  /** The platform services the apps at and beneath this scope have, each with a live fact when one is known. */
  services: { id: PlatformService; detail: string | null }[];
  /** Apps at and beneath this scope. */
  apps: number;
  webSearch: {
    /** Whether whoever answers here can search the web at all. */
    available: boolean;
    /** The autonomy rule for `web_search` at this scope's conversation stage. */
    rule: "may" | "asks" | "may-not";
    /** Where the rule was set, or null for the default. */
    setAtPath: string | null;
  };
  /** The organisation's active AI assistant keys (MCP); each reaches every level its role allows. */
  assistants: { id: string; name: string; role: TokenRole; prefix: string; lastUsedAt: string | null }[];
  /** Which one-message narrowings apply here. */
  narrowing: { noWebSearch: boolean; answerOnly: boolean };
  attachments: AttachmentLimits;
}

/** One run of a conversation, as the history lists it, so a card is restored after a reload. */
export interface ConversationTurn {
  runId: string;
  status: RunStatus;
  toolCalls: number;
  /** Work this turn started: an idea's research, a change, a try again. */
  started: { runId: string; kind: string; title: string }[];
  /** Whether the turn has a reply (an assistant message). Absent from an older control plane. */
  replied?: boolean;
  /** The turn ended (failed, cancelled, its worker lost) with no reply and no notice saying why. */
  endedWithoutReply?: boolean;
  /** Why it ended without a reply, in a sentence, when that is known. */
  interruption?: string | null;
}

/** One message of a docked conversation, in the order it was written. */
export interface ConversationMessage {
  runId: string;
  seq: number;
  at: string;
  /** "owner" for a person's own messages; otherwise who answered ("assistant", or "runner" for Endgame's own notices). */
  from: string;
  text: string;
  /** Who said it, by name: the person who sent it, or the employee who answered. */
  by: string | null;
  /** A notice's reason, such as "budget_exhausted". */
  code: string | null;
  /** The files sent with an owner's message. */
  attachments: ConversationAttachment[];
}

/** `GET /api/conversations?scope=&employeeId=`: oldest first, at most the last 200 messages. */
export interface ConversationHistory {
  scope: string;
  /** Null when nothing has been said at this scope yet. */
  conversationId: string | null;
  employeeId: string | null;
  messages: ConversationMessage[];
  /** Each run of the conversation, oldest first, with its tool count and the work it started. */
  turns: ConversationTurn[];
}

// ---------------------------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------------------------

export interface AppDetail {
  id: string;
  name: string;
  scope: string;
  health: { state: AppHealth; summary: string };
  running: AppRunning;
  addresses: { path: string; subdomain: string | null };
  /** From the app's own telemetry (today is the UTC day). Null until it has measured anything. */
  telemetry: AppTelemetry | null;
  cost: { monthCredits: number; capCredits: number | null };
  settings: { running: "sleep" | "always-on"; access: AppAccess };
  /** What each running choice would cost a month, from this app's own measured use and today's prices — or why not yet. */
  runningCost: RunningCost;
  sharedWith: number;
  /** How many end users have registered for it (members who open it are not counted). */
  endUsers: number;
  /** The app's own lifecycle word (draft, building, running, sleeping, failed, stopped, archived). */
  status: string;
  version: string | null;
  publishedAt: string | null;
  /** Minutes idle before it sleeps. */
  idleMinutes: number;
  /** The path of the level that set `idleMinutes`; null when it is the default (real-stack 7 #11). */
  idleMinutesSetAt?: string | null;
  paused?: AppPaused | null;
  notBuilt?: NotBuilt | null;
  /** Whether deleting it would succeed now: the control plane's own answer; null from an older one (console-small 15). */
  deletable?: boolean | null;
  /** Why it cannot be deleted, in the words Manage uses; null when it can (real-stack 8 #34). */
  keptBecause?: string | null;
  /** "Update available": the shared services it uses that moved on since its running version was built; null when none did. */
  update?: AppUpdate | null;
}

/** One shared service an app uses that has a newer version than the one the app was built against. */
export interface ServiceUpdate {
  /** The graph's key ("identity", "email"…), named by `serviceName`. */
  service: string;
  builtWith: string;
  current: string;
  /** What changed in each release since, oldest first. */
  changes: string[];
}

export interface AppUpdate {
  services: ServiceUpdate[];
}

/** One running choice's monthly figure and what it assumes. */
export interface RunningChoiceCost {
  credits: number;
  awakeHoursPerMonth: number;
  basis: string;
}

/**
 * `runningCost` of `GET /api/apps/{id}`: from the app's own hosting over the last `windowDays`, at today's
 * prices. Under `minimumHours` of measured time it is `not-enough-history` and both choices are null.
 */
export interface RunningCost {
  state: "estimated" | "not-enough-history";
  windowDays: number;
  minimumHours: number;
  measuredHours: number;
  /** What was measured, or why there is no estimate yet. */
  basis: string;
  /** Today's hosting prices, in credits. */
  prices: string;
  sleep: RunningChoiceCost | null;
  alwaysOn: RunningChoiceCost | null;
  measured: { awakeHours: number; memoryMb: number; storageMb: number; requestsPerMonth: number } | null;
}

/** A narrower overdraft limit set at a division, project or app, from `GET /api/credits`'s `overdraft.limits`. */
export interface OverdraftLimit {
  scope: string;
  name: string;
  level: "division" | "project" | "app";
  credits: number;
  setAt: string;
  setBy: string | null;
  setByName: string | null;
}

export interface AppTelemetry {
  visitsToday: number;
  requestsToday: number;
  errorsToday: number;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  lastVisitAt: string | null;
}

export type AppSettingsUpdate = Partial<AppDetail["settings"]> & { idleMinutes?: number };

/** `GET /api/apps/{id}/shares`: an address the app is shared with. */
export interface AppShare {
  email: string;
  invitedAt: string;
  /** True once the person has registered with the app. */
  registered: boolean;
}

/** `POST /api/apps/{id}/shares` → the one-time code, returned once and never again. */
export interface AppShareCreated {
  email: string;
  invitationCode: string;
  expiresAt: string;
  /** The code was e-mailed too (only when a mail server is configured). */
  emailed?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Secrets — names and where they were set, never a value
// ---------------------------------------------------------------------------------------------

export type ScopeLevel = "organisation" | "division" | "project" | "app";

export interface SecretName {
  name: string;
  setAtLevel: ScopeLevel;
  setAtPath: string;
  setAt: string;
  /** True when it was set above this scope. */
  inherited: boolean;
  /** The paths of higher levels whose secret of the same name this one replaces. */
  overrides: string[];
}

/** `GET /api/secrets?scope=` */
export interface SecretList {
  scope: string;
  effective: SecretName[];
  setBelow: { name: string; setAtPath: string }[];
}

// ---------------------------------------------------------------------------------------------
// Operator access — God mode's audit trail, for the Owner
// ---------------------------------------------------------------------------------------------

export interface OperatorAction {
  id: string;
  at: string;
  /** e.g. organisation.entered, organisation.provisioned, credits.top_up */
  action: string;
  operator: { id: string; email: string | null; displayName: string };
  detail: Record<string, unknown> | null;
}

// ---------------------------------------------------------------------------------------------
// Credits
// ---------------------------------------------------------------------------------------------

export interface BudgetLine {
  scope: string;
  name: string;
  level: "organisation" | "division" | "project" | "app" | "employee";
  depth: number;
  spentCredits: number;
  capCredits: number | null;
  appId: string | null;
  /** On an employee's row: the employee, whose cap is set on its record. Its spend counts the contractors it briefs. */
  employeeId?: string | null;
  /** The cap that really holds the row: the smallest of its own and every cap above it (an employee's, its node's too). */
  effectiveCapCredits?: number | null;
  /** The path whose cap that is; null when it is the row's own. Absent from an older control plane. */
  effectiveCapFrom?: string | null;
  /** Its own cap is larger than one above it, so it can never be reached. */
  capUnreachable?: boolean;
}

export interface Credits {
  scope: string;
  balance: number;
  month: { spent: number; ai: number; hosting: number };
  monthsLeftAtPace: number | null;
  budgets: BudgetLine[];
  estimates: Estimates | null;
  notCharged: { credits: number; repairs: number };
  overdraft: { frostauraLimit: number; ownLimit: number | null; limits: OverdraftLimit[] } | null;
  topUps: { at: string; credits: number; note: string }[];
  /** Credits reserved for work in flight across the organisation. */
  heldCredits: number;
  /** What can still be spent: the balance plus the overdraft limit. */
  available: number;
  /**
   * The same, as the console shows it: the balance and the overdraft each rounded by the one rule, then summed — so a total
   * beside them is their sum. Absent from an older control plane.
   */
  availableShown?: number;
  /** True while the organisation has never been topped up: it has no credits until FrostAura adds them (D63). */
  neverToppedUp?: boolean;
  /**
   * Who researches ideas here and how their estimates have scored, every piece: the figures their own page shows (real #45).
   * Null while nobody researches here; absent from an older control plane.
   */
  research?: { employeeId: string; name: string; estimates: Estimates | null } | null;
  /** Where "this month" starts (the calendar month, UTC): spent, the budgets, the repairs and the estimates are read from it. */
  monthFrom?: string | null;
  /** The days the pace averages over: `monthsLeftAtPace` is the balance ÷ the daily average over them. */
  paceDays?: number;
  /** The average daily spend over those days; null when there is no pace to read yet. */
  dailyAtPace?: number | null;
}

// ---------------------------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------------------------

export type HealthState = "healthy" | "unhealthy";

export interface ServiceHealth {
  key: string;
  name: string;
  state: HealthState;
  latencyMs: number;
  detail: string | null;
}

export interface SystemStatus {
  overall: HealthState;
  checkedAt: string;
  services: ServiceHealth[];
}

// ---------------------------------------------------------------------------------------------
// The workforce (ARCH-004, Workforce) — `GET /api/employees*`, `/api/hires*`
// ---------------------------------------------------------------------------------------------

export type PlatformService = "identity" | "models" | "secrets" | "email" | "schedules" | "webhooks" | "telemetry";

export interface PersonRef {
  id: string;
  name: string;
}

export interface JobDescription {
  mandate: string;
  /** Path of slugs to where in the cascade it works. */
  scope: string;
  tools: string[];
  services: string[];
  monthlyCreditLimit: number | null;
  /** A routing-table task type; shown in plain words in normal mode. */
  modelTier: string | null;
}

export type EmployeeStatus = "idle" | "working" | "paused" | "released";

export interface Employee {
  id: string;
  kind: "employee" | "contractor";
  name: string;
  role: string;
  status: EmployeeStatus;
  standing: string | null;
  scope: string;
  reportsTo: PersonRef | null;
  briefedBy: PersonRef | null;
  jobDescription: JobDescription;
  idle: { flagged: boolean; since: string | null; afterDays: number };
  currentRun: { id: string; title: string } | null;
  lastRunId: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  releasedAt: string | null;
  memoryEntries: number;
  /** A contractor's brief. */
  brief: string | null;
}

export interface Estimates {
  pieces: number;
  /** The share of pieces that came within 10% of their estimate. */
  withinPercent: number;
  under: number;
  over: number;
  largestMissPercent: number;
  /** The median of (cost − estimate) / estimate, in percent: −84 is "usually 84% under the estimate". */
  typicalGapPercent: number | null;
  typically: "under" | "over" | "within" | null;
  /**
   * Whether enough pieces are scored to say what is usual (`EstimatesView.MinimumPieces`, 5): below it the counts stand,
   * the typical gap and its word are null, and the console says how few were scored (real-stack 7 #10).
   */
  enoughToSay: boolean;
}

export interface TrackRecord {
  employeeId: string;
  /** `judged`: judgements it made of other employees' work, as the evaluator. */
  work: { accepted: number; sentBack: number; acceptedPercent: number | null; judged: number };
  runs: { finished: number; succeeded: number; failed: number; cancelled: number };
  repairsNotCharged: { credits: number; calls: number };
  /** Its own spend and that of the contractors it briefs, as its cap counts them; `own…` is its share alone. */
  cost: { toDateCredits: number; monthCredits: number; ownToDateCredits?: number; ownMonthCredits?: number };
  contractors: { engaged: number; working: number; toDateCredits: number; monthCredits: number };
  estimates: Estimates | null;
}

/** `GET /api/employees/{id}` */
export interface EmployeeDetail {
  employee: Employee;
  trackRecord: TrackRecord;
  /** Contractors it has briefed that are working now. */
  contractors: Employee[];
  reports: Employee[];
  /** The runs it led, newest first (up to 12). */
  recentRuns?: LedRun[];
}

export interface LedRun {
  id: string;
  title: string;
  kind: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface JobDescriptionInput {
  mandate?: string;
  tools?: string[];
  services?: string[];
  monthlyCreditLimit?: number;
  modelTier?: string;
}

export interface EmployeePatch {
  name?: string;
  role?: string;
  jobDescription?: JobDescriptionInput;
  reportsTo?: string;
  clearReportsTo?: boolean;
  clearMonthlyCreditLimit?: boolean;
  status?: "paused" | "idle";
}

export type MemoryKind = "fact" | "practice" | "preference" | "lesson";

export interface MemoryEntry {
  id: string;
  employeeId: string;
  scope: string;
  title: string;
  body: string;
  kind: MemoryKind;
  sourceRunId: string | null;
  createdAt: string;
  updatedAt: string;
  lastReviewedAt: string | null;
  archived: boolean;
  /** How many times it was learned: a lesson learned again is counted here, not written twice. Absent from older servers. */
  times?: number;
  /** What it says in one plain line, for Normal mode (`MemoryText.Gist`). Absent from older servers: worked out on read. */
  gist?: string;
}

export type MemoryAction = "added" | "corrected" | "merged" | "removed" | "archived" | "restored" | "reviewed" | "repeated";

export interface MemoryChange {
  id: string;
  memoryId: string | null;
  action: MemoryAction;
  /** `employee`, `person`, `review` or `platform`. */
  by: string;
  userId: string | null;
  runId: string | null;
  detail: unknown;
  at: string;
}

export type HireStatus = "proposed" | "accepted" | "declined";
export type HireTrigger = "division" | "stage" | "recurring" | "promotion" | "owner";

export interface Hire {
  id: string;
  status: HireStatus;
  trigger: HireTrigger;
  needKey: string | null;
  scope: string;
  reason: string;
  name: string;
  role: string;
  jobDescription: JobDescription;
  reportsTo: PersonRef | null;
  expectedMonthlyCredits: number;
  withinBudget: boolean;
  headroomCredits: number;
  contractorRole: string | null;
  raisedBy: "person" | "runner";
  raisedByRunId: string | null;
  decision: { via: string; by: string; at: string; note: string | null } | null;
  employeeId: string | null;
  createdAt: string;
  /** Declined by the platform, not a person: the work it was for stopped before anything was built. `decision.note` says why. */
  withdrawn?: boolean;
  /** On an open proposal the platform raised for a recurring contractor role: the days a decline holds — it is not proposed again here before then (R5-3). */
  holdDays?: number | null;
  /** On such a proposal a person declined: when the platform may propose it again. */
  proposedAgainFrom?: string | null;
}

export interface HireEdit {
  reason?: string;
  name?: string;
  role?: string;
  jobDescription?: JobDescriptionInput;
  expectedMonthlyCredits?: number;
  reportsTo?: string;
  clearReportsTo?: boolean;
  /** Removes the budget the proposal carried: the hire would have none of its own. */
  clearMonthlyCreditLimit?: boolean;
}

export interface HireProposalRequest {
  scope: string;
  name: string;
  role: string;
  reason: string;
  jobDescription: JobDescriptionInput;
  expectedMonthlyCredits: number;
  trigger?: HireTrigger;
  needKey?: string;
  reportsTo?: string;
  /** For a promotion: the contractor role that keeps recurring. The server derives the need key from it. */
  contractorRole?: string;
}

/** `GET /api/employees/recurring-roles?scope=`: a contractor role that keeps coming back. */
export interface RecurringRole {
  scope: string;
  role: string;
  contractors: number;
  windowDays: number;
  costCredits: number;
  lastBriefedBy: string;
  lastBrief: string;
}

// ---------------------------------------------------------------------------------------------
// Autonomy, checkpoints and stage rule sets — `GET/PUT/DELETE /api/autonomy*`
// ---------------------------------------------------------------------------------------------

export interface CheckpointSetting {
  on: boolean;
  /** Where it was set; null when nowhere, so off. */
  setAtPath: string | null;
}

export interface RuleSet {
  stage: string;
  deny: string[];
  ask: string[];
  allow: string[];
  checkpoints: string[];
  setAtPath: string;
  /** Higher levels whose rule set for this stage this one replaces. */
  overrides: string[];
}

export interface Autonomy {
  scope: string;
  autonomy: "auto" | "checkpoints";
  autonomySetAtPath: string | null;
  checkpoints: Record<string, CheckpointSetting>;
  ruleSets: RuleSet[];
  stages: string[];
}

export interface RuleSetRequest {
  scope: string;
  stage: string;
  deny: string[];
  ask: string[];
  allow: string[];
  checkpoints: string[];
}

// ---------------------------------------------------------------------------------------------
// The ontology — `GET /api/ontology?scope=&view=`
// ---------------------------------------------------------------------------------------------

export type OntologyEdgeType = "owns" | "works-on" | "reports-to" | "depends-on" | "data-flows-to";

export interface OntologyNode {
  id: string;
  /** organisation, division, project, app, employee, contractor, person, secret, service, webhook, schedule */
  type: string;
  name: string;
  scope: string | null;
  status: string | null;
  attributes: Record<string, unknown> | null;
}

export interface OntologyEdge {
  from: string;
  to: string;
  type: string;
  label: string | null;
}

export interface Ontology {
  scope: string;
  generatedAt: string;
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  views: Record<string, string[]>;
}

// ---------------------------------------------------------------------------------------------
// Tasks — `GET /api/tasks?scope=&status=&limit=`
// ---------------------------------------------------------------------------------------------

export interface TaskItem {
  id: string;
  scope: string;
  runId: string | null;
  parentTaskId: string | null;
  title: string;
  description: string;
  status: "todo" | "in_progress" | "blocked" | "done" | "failed" | "cancelled";
  holderRunId: string | null;
  holderEmployeeId: string | null;
  /** Who claimed it last; kept once it is finished, when nobody holds it. */
  employeeId: string | null;
  claimedAt: string | null;
  estimateCredits: number | null;
  actualCredits: number | null;
  dependsOn: string[];
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Ask about this app — `POST /api/apps/{id}/ask*`, `GET/POST/DELETE /api/apps/{id}/dashboard`
// ---------------------------------------------------------------------------------------------

export interface AskEstimate {
  credits: number;
  basis: string;
}

export type ChartKind = "line" | "bar" | "number" | "table";

export interface AskChart {
  kind: ChartKind;
  /** The column on the horizontal axis; null for a single number. */
  x: string | null;
  y: string[];
  series: { name: string; points: { x: unknown; y: number | null }[] }[];
}

export interface AskAnswer {
  question: string;
  answer: string;
  chart: AskChart;
  /** The query that answered it. Technical mode only. */
  sql: string;
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
  credits: { estimate: number; charged: number };
}

/**
 * What went wrong underneath a question, for technical mode only: the last query tried and the
 * guard's or the database's message. A refused ask carries it as the problem's `technical`.
 */
export interface AskTechnical {
  sql: string | null;
  error: string;
}

/** A question kept on the dashboard, re-run on every read at no model cost. */
export interface SavedQuestion {
  id: string;
  question: string;
  answer: string;
  sql: string;
  chart: AskChart | null;
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
  askedAt: string;
  ranAt: string;
  /** Why the saved question no longer works out, in plain words, when it does not. */
  error: string | null;
  /** The query and the message behind `error`. Technical mode only. */
  technical: AskTechnical | null;
}

// ---------------------------------------------------------------------------------------------
// Versions and export — `GET /api/apps/{id}/versions`, `…/restore`, `…/export`
// ---------------------------------------------------------------------------------------------

export interface AppVersion {
  /** The version's id; technical mode only. */
  commit: string;
  message: string;
  at: string;
  author: { kind: "employee" | "person" | "factory"; id: string | null; name: string };
  live: boolean;
  /**
   * The version's plain title, for normal mode (R2-4): null for a saved step that is not a change a person would look
   * for. Absent from an older control plane, which sends only the raw message; `plainTitle` is read as the same field.
   */
  title?: string | null;
  plainTitle?: string | null;
  /** Whether this version was ever published; absent from an older control plane. */
  published?: boolean;
  /** The build or change that published it. */
  runId?: string | null;
  /** The app's newest version. */
  current?: boolean;
}

export interface AppVersions {
  appId: string;
  live: string | null;
  versions: AppVersion[];
  hasMore: boolean;
}

export interface RestoreResult {
  version: AppVersion;
  published: boolean;
  /** A public app becomes private when an earlier version is brought back. */
  madePrivate: boolean;
  publishError: string | null;
}

// ---------------------------------------------------------------------------------------------
// People — `GET/POST/PATCH/DELETE /api/members`
// ---------------------------------------------------------------------------------------------

/** `DELETE /api/members/{id}`: the revoked grant, and whether the person's unused invitation code was cancelled with it (their last grant, no passkey yet). */
export interface RoleRevoked {
  revoked: string;
  invitationCancelled: boolean;
}

export interface Member {
  membershipId: string;
  userId: string;
  email: string;
  displayName: string;
  /** Where the grant was set. */
  scope: string;
  role: MemberRole;
  hasPasskey: boolean;
  grantedAt: string;
  /** For someone with no passkey yet: until when their invitation code works. */
  invitationExpiresAt: string | null;
}

/** `POST /api/members` → the one-time code, shown once and never stored. */
export interface MemberInvitation {
  member: Member;
  invitationCode: string | null;
  expiresAt: string | null;
  /** The code was e-mailed too (only when a mail server is configured). */
  emailed: boolean;
}

// ---------------------------------------------------------------------------------------------
// AI assistant access — `GET/POST/DELETE /api/tokens`
// ---------------------------------------------------------------------------------------------

export type TokenRole = "admin" | "builder" | "viewer";

export interface AccessToken {
  id: string;
  name: string;
  organisation: string;
  role: TokenRole;
  /** The first characters of the token, to recognise it by. */
  prefix: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

/** `POST /api/tokens` → the token itself, this once. */
export interface AccessTokenCreated {
  token: string;
  accessToken: AccessToken;
}

// ---------------------------------------------------------------------------------------------
// Notifications — `GET /api/notifications`, `POST …/{id}/read`, `POST …/read-all`
// ---------------------------------------------------------------------------------------------

export interface NotificationItem {
  id: string;
  /** verdict, approval, hire, budget.80, budget.cap, credits.zero, overdraft.half, overdraft.limit, app.crashed, security.finding, topup.requested (operators only) */
  kind: string;
  severity: "info" | "urgent";
  title: string;
  detail: string;
  scope: string;
  /** What needs the person: an idea, a run, a hire, an app… */
  subject: { kind: string; id: string } | null;
  createdAt: string;
  read: boolean;
  emailedAt: string | null;
  /**
   * True when what it asked is already answered (a verdict decided, an approval given or declined, a hire accepted or
   * declined): its title then says what happened, `read` is true and it is not counted unread.
   */
  resolved: boolean;
  /** Technical mode's detail (an approval's tool line), beside the plain `detail`. */
  technical?: string | null;
  /**
   * When what it reported stopped being true, where that is known: an app that stopped working and has since recovered
   * (`NotificationView.ResolvedAt`; its notice is then `resolved`, titled "… stopped working, and has recovered").
   */
  resolvedAt?: string | null;
}

export interface NotificationFeed {
  organisation: string;
  unread: number;
  notifications: NotificationItem[];
}

// ---------------------------------------------------------------------------------------------
// Ideas from the portfolio — `/api/ideas/suggestions*`
// ---------------------------------------------------------------------------------------------

export interface Suggestion {
  id: string;
  scope: string;
  runId: string;
  title: string;
  idea: string;
  /** The gap in the portfolio it fills. */
  gap: string;
  /** Why this organisation is placed to build it. */
  whyUs: string;
  /** What it would reuse of what the organisation already holds. */
  reuses: string[];
  status: "open" | "taken" | "dismissed";
  ideaId: string | null;
  createdAt: string;
}

export interface SuggestionsStarted {
  run: Run;
  estimate: IdeaEstimate;
}

// ---------------------------------------------------------------------------------------------
// Top-ups and the overdraft — `/api/credits/top-up-requests`, `PUT /api/credits/overdraft`
// ---------------------------------------------------------------------------------------------

export interface TopUpRequest {
  id: string;
  organisation: string;
  organisationName: string;
  credits: number;
  note: string;
  status: "open" | "fulfilled" | "declined";
  requestedBy: string;
  requestedByEmail: string | null;
  requestedAt: string;
  closedAt: string | null;
  closeNote: string | null;
  topUpEntryId: string | null;
}

// ---------------------------------------------------------------------------------------------
// God mode — `/api/operator/*`, `POST /api/organisations`, `POST /api/credits/top-ups`
// ---------------------------------------------------------------------------------------------

export interface OperatorOrganisation {
  id: string;
  slug: string;
  name: string;
  status: string;
  createdAt: string;
  balance: number;
  standing: "in-credit" | "at-zero" | "overdrawn" | "at-limit";
  overdraft: { frostauraLimit: number; ownLimit: number | null; effective: number };
  apps: number;
  lastActivityAt: string | null;
  openTopUpRequests: number;
}

/** `POST /api/operator/organisations/{slug}/enter`: `logged` says where the Owner reads it. */
export interface OperatorEntry {
  organisationId: string;
  organisation: string;
  role: string;
  enteredAt: string;
  logged: string;
}

export interface OperatorTopUp {
  id: string;
  /** The organisation's address name (slug): technical mode and links only. */
  organisation: string;
  /** Its display name: what normal mode shows. */
  organisationName: string;
  credits: number;
  note: string;
  at: string;
  by: string | null;
  byEmail: string | null;
}

export interface Pricing {
  creditsPerUsd: number;
  /** A factor: 1.0 is no margin. */
  margin: number;
  hosting: { usdPerAwakeHour: number; usdPerGbHourMemory: number; usdPerGbMonthStorage: number; usdPerMillionRequests: number };
  defaultAppModelMonthlyCredits: number;
}

export interface PricingView {
  pricing: Pricing;
  source: "defaults" | "stored";
  updatedAt: string | null;
  updatedBy: string | null;
  history: { at: string; by: string; byEmail: string | null; before: unknown; after: unknown }[];
}

/** `POST /api/organisations` with an owner: the Owner's one-time code, returned once. */
export interface OrganisationProvisioned {
  id: string;
  slug: string;
  name: string;
  ownerEmail: string;
  ownerInvitationCode: string | null;
  invitationExpiresAt: string | null;
  invitationEmailed: boolean;
  nameCheck: { slug: string; source: string; note: string | null } | null;
  /** How what it does was screened against the red lines: by the model, or by the operator when no model answered. */
  screening: { method: "model" | "manual"; result: "clear"; reason: string } | null;
  /** Its credits: 0 until it is topped up. */
  balance: number;
  /** The reminder to show with the result: no credits until it is topped up, so its first work waits. */
  creditsNote: string | null;
}

/** An operator's own red-line screening, sent only when no model could be reached. */
export interface ManualScreening {
  decision: "clear" | "breach";
  reason: string;
}

// ---------------------------------------------------------------------------------------------
// Managing the tree and the cascade — `POST/PATCH/DELETE /api/{divisions|projects|apps}`,
// `PATCH /api/organisations/{id}`, `GET/PUT/DELETE /api/cascade`, `POST /api/apps/{id}/republish`
// ---------------------------------------------------------------------------------------------

/** The kinds of value the cascade carries. */
export type CascadeKind = "permission" | "secret" | "budget" | "rule_set" | "context" | "setting";

/** One effective value at a scope, with the level that set it and the higher levels it replaces. */
export interface CascadeValue {
  kind: string;
  key: string;
  value: unknown;
  setAtLevel: ScopeLevel;
  setAtPath: string;
  setAt: string;
  overrides: string[];
}

/** A node as the tree endpoints answer: `{id, level, slug, name, path, status, createdAt}`. */
export interface TreeNode {
  id: string;
  level: ScopeLevel;
  slug: string;
  name: string;
  path: string;
  /** `active` or `archived` for a division or project; an app's own lifecycle word. */
  status: string;
  createdAt: string;
}

/** The levels a person creates, renames, archives and deletes; the organisation is renamed only. */
export type ManagedLevel = "division" | "project" | "app";
