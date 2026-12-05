import type { AppDetail, AppHealth, AppPaused, BudgetLine, Credits, Idea, Me, Membership, NeedsYou, NotBuilt, NotificationItem, OperatorOrganisation, Pricing, RunningCost, Tree, TreeApp, TreeDivision, TreeProject, Worker } from "@/store/types";
import { updateOf } from "./appUpdates";
import { formatCredits, roundShown } from "@/lib/format";
import { highestIn, homeOrganisation, roleAt } from "./access";
import { ideaState } from "./tryAgain";
import { DEFAULT_PRICING, appAt, attachedTo, chain, levelOf, node, orgOf, organisation, spentBelow, within, type DemoApp, type DemoNotification, type DemoUser, type World } from "./world";

/**
 * The control plane's views, built from the world: what `ConsoleViews.cs` and the endpoint files
 * project for the console. Handlers call these so every screen reads the same numbers.
 */

export function meView(world: World, u: DemoUser): Me {
  const memberships: Membership[] = world.memberships
    .filter((m) => m.userId === u.id)
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((m) => {
      const org = organisation(world, orgOf(m.path));
      return { id: m.id, scope: m.path, level: levelOf(m.path), role: m.role, organisationId: org?.id ?? "", organisationSlug: org?.slug ?? "", organisationName: org?.name ?? "" };
    });
  const home = homeOrganisation(world, u.id);
  const org = home ? organisation(world, home) : undefined;
  return {
    user: { id: u.id, displayName: u.displayName, email: u.email },
    organisation: org ? { id: org.id, slug: org.slug, name: org.name } : null,
    isOperator: u.isOperator,
    passkeys: u.passkeys,
    memberships,
  };
}

/** A worker's activity while the run it works in waits on a person's approval (`ReadModels.WaitingForYou`). */
export const WAITING_FOR_YOU = "Waiting for you";

function workersAt(world: World, path: string): Worker[] {
  const out: Worker[] = [];
  for (const e of world.employees) {
    if (e.scope !== path || e.status === "released") continue;
    if (e.kind === "contractor" && e.status !== "working") continue;
    // A worker whose run waits on a person's approval is waiting, not at work: "Waiting for you", paused — as
    // `ReadModels.TreeAsync` says it (conversation #28). Their own pause (an owner's) still reads "Paused".
    const waiting = e.status !== "paused" && !!e.currentRun && world.runs.some((x) => x.run.id === e.currentRun?.id && x.run.status === "waiting");
    out.push({
      id: e.id,
      name: e.name,
      role: e.role,
      kind: e.kind,
      activity: waiting ? WAITING_FOR_YOU : e.currentRun ? activityOf(world, e.currentRun.id, e.kind) : null,
      status: waiting ? "paused" : e.status === "working" ? "working" : e.status === "paused" ? "paused" : "idle",
      idle: e.idle.flagged,
      standing: e.standing,
      briefedBy: e.briefedBy?.id ?? null,
    });
  }
  return out;
}

function activityOf(world: World, runId: string, kind: "employee" | "contractor"): string {
  const r = world.runs.find((x) => x.run.id === runId);
  if (!r) return "working";
  if (kind === "contractor") return r.run.kind === "research" ? "researching" : "on a brief";
  return r.run.kind === "research" ? "researching an idea" : r.run.kind === "build" ? "building" : r.run.kind === "conversation" ? "answering you" : "working";
}

/** The viewer's effective role at a node, as the server resolves it; null where they hold none. */
function roleOf(world: World, userId: string, path: string) {
  return roleAt(world, userId, path)?.role ?? null;
}

/** `PausedView`: why Edge serves the holding page, as the routing table says it (D66). */
function pausedOf(a: DemoApp): AppPaused | null {
  if (a.running !== "paused" || !a.pausedReason) return null;
  return a.pausedReason === "overdraft"
    ? { reason: "overdraft_limit", note: "Paused: the organisation reached its overdraft limit. A top-up restores it at once." }
    : { reason: "budget_exhausted", note: "Paused: a monthly budget above it is spent. Raising the budget or the new month restores it." };
}

/** `ReadModels.NotBuilt`: an app never published whose latest build stopped (D81). */
function notBuiltOf(world: World, a: DemoApp): NotBuilt | null {
  if (a.publishedAt || (a.status !== "draft" && a.status !== "building")) return null;
  const project = a.path.split("/").slice(0, 3).join("/");
  const build = world.runs.filter((x) => x.run.kind === "build" && (x.run.scope === project || x.run.scope === a.path)).sort((x, y) => y.run.createdAt.localeCompare(x.run.createdAt))[0];
  if (!build || (build.run.status !== "failed" && build.run.status !== "cancelled")) return null;
  const reason = build.run.status === "cancelled" ? "cancelled" : build.run.budgetExhausted ? "budget" : build.run.summary?.startsWith("The owner rejected the plan") ? "plan-declined" : "failed";
  const notes: Record<string, string> = { cancelled: "Not built — the build was cancelled.", budget: "Not built — the build stopped when the budget ran out.", "plan-declined": "Not built — the plan was declined." };
  const note = notes[reason] ?? "Not built — the build stopped before it finished.";
  return { reason, note, runId: build.run.id, ideaId: build.run.ideaId };
}

/** An app's health as the control plane reads it: `paused` while Edge serves its holding page. */
function healthOf(a: DemoApp): AppHealth {
  return pausedOf(a) ? "paused" : a.health;
}

function treeApp(world: World, a: DemoApp, userId: string): TreeApp {
  const n = node(world, a.path);
  return {
    id: a.id,
    slug: n?.slug ?? a.path.split("/").pop() ?? "",
    name: a.name,
    health: healthOf(a),
    running: a.running,
    access: a.access,
    sharedWith: world.shares.filter((s) => s.appId === a.id).length,
    visitsToday: a.telemetry ? a.telemetry.visitsToday : null,
    lastVisitAt: a.telemetry?.lastVisitAt ?? null,
    spend: { monthCredits: total(world, a.path) },
    workers: workersAt(world, a.path),
    role: roleOf(world, userId, a.path),
    archived: a.status === "archived",
    paused: pausedOf(a),
    notBuilt: notBuiltOf(world, a),
    status: a.status,
    ...deletion(world, a.path, "app"),
    address: appAddresses(a).subdomain,
  };
}

/**
 * `TreeService.KeptBecause` over a trial delete: whether `DELETE` would succeed now, and why not, in the words Manage and an
 * app's page both say (real-stack 8 #34). A node holding others is held by them.
 */
export function deletion(world: World, path: string, level: "division" | "project" | "app"): { deletable: boolean; keptBecause: string | null } {
  if (!attachedTo(world, path)) return { deletable: true, keptBecause: null };
  const children = world.nodes.filter((n) => n.path !== path && within(n.path, path) && n.path.split("/").length === path.split("/").length + 1).length;
  if (children > 0 && level !== "app") {
    const held = level === "division" ? (children === 1 ? "1 project" : `${children} projects`) : children === 1 ? "1 app" : `${children} apps`;
    return { deletable: false, keptBecause: `Only an empty ${level} can be deleted, and this one holds ${held}. Archive it instead.` };
  }
  return { deletable: false, keptBecause: `Only an empty ${level} can be deleted, and this one has work, history or credits of its own. Archive it instead.` };
}

/** An app's two addresses (`TreeService.Addresses`): on the platform's host, and on its organisation's own. */
function appAddresses(a: DemoApp): { path: string; subdomain: string } {
  const [org, ...rest] = a.path.split("/");
  return { path: `https://endgame.example/${a.path}/`, subdomain: `https://${org}.endgame.example/${rest.join("/")}/` };
}

/** A project whose apps were never published and whose latest build stopped: its stage is "not-built" (D81). */
function projectNotBuilt(world: World, projectPath: string): NotBuilt | null {
  const apps = world.apps.filter((a) => a.path.startsWith(`${projectPath}/`));
  if (apps.length === 0 || apps.some((a) => a.publishedAt || (a.status !== "draft" && a.status !== "building"))) return null;
  return apps.map((a) => notBuiltOf(world, a)).find((x) => x !== null) ?? null;
}

function total(world: World, path: string): number {
  const s = spentBelow(world, path);
  return s.ai + s.hosting;
}

/** Progress of a project's live run: the step it is on of the factory's stages. */
function progressOf(world: World, projectPath: string): TreeProject["progress"] {
  const r = world.runs.find((x) => x.run.kind === "build" && x.run.scope === projectPath && (x.run.status === "running" || x.run.status === "waiting" || x.run.status === "paused" || x.run.status === "queued"));
  if (!r) return null;
  const steps = ["placement", "plan", "build", "evaluate", "review", "publish"];
  const marks = r.events.map((e) => String(e.payload.step ?? e.payload.milestone ?? ""));
  let step = 1;
  // Placed, the work is planning (`ProgressView.Counting` counts the step under way): never "Placing it, step 1" over a run
  // that has placed the project, hired and is drawing up its plan (desktop 9).
  if (marks.some((m) => m === "plan" || m === "placed" || m === "placement") || r.events.some((e) => e.type.startsWith("plan."))) step = 2;
  if (marks.some((m) => m.startsWith("item:"))) step = 3;
  if (r.events.some((e) => e.type.startsWith("evaluation."))) step = 4;
  if (marks.some((m) => m.startsWith("security"))) step = 5;
  if (marks.some((m) => m === "publish")) step = 6;
  const labels = ["Placing it", "Planning", "Building", "Checking the work", "Security review", "Publishing"];
  // `ProgressView.Counting`: the step under way from 1, and the steps finished before it, which fill the bar.
  return { runId: r.run.id, label: labels[step - 1] ?? "Working", step, of: steps.length, done: step - 1, spentCredits: round(r.run.spentCredits), estimatedCredits: r.run.estimateCredits };
}

function round(n: number) {
  return Math.round(n * 1_000_000) / 1_000_000;
}

export function treeView(world: World, userId: string, org: string): Tree {
  const o = organisation(world, org);
  const held = roleAt(world, userId, org);
  const now = new Date().toISOString();
  if (!o) return { generatedAt: now, viewerRole: "none", organisation: null, divisions: [], needsYou: [], firstRun: world.organisations.length === 0 };
  const visible = (path: string) => {
    if (held) return true;
    return world.memberships.some((m) => m.userId === userId && (within(path, m.path) || within(m.path, path)));
  };
  const divisions: TreeDivision[] = world.nodes
    .filter((n) => n.level === "division" && orgOf(n.path) === org && visible(n.path))
    .map((d) => ({
      id: d.id,
      slug: d.slug,
      name: d.name,
      spend: { monthCredits: total(world, d.path) },
      workers: workersAt(world, d.path),
      role: roleOf(world, userId, d.path),
      archived: d.status === "archived",
      ...deletion(world, d.path, "division"),
      projects: world.nodes
        .filter((p) => p.level === "project" && p.path.startsWith(`${d.path}/`) && visible(p.path))
        .map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.name,
          // ReadModels.ProjectStage: an archived project is "paused", with the note "Archived.".
          stage: p.status === "archived" ? "paused" : projectNotBuilt(world, p.path) ? "not-built" : (p.stage ?? "live"),
          ideaId: p.ideaId,
          note: p.status === "archived" ? "Archived." : (projectNotBuilt(world, p.path)?.note ?? p.note),
          notBuilt: projectNotBuilt(world, p.path),
          progress: progressOf(world, p.path),
          spend: { monthCredits: total(world, p.path) },
          workers: workersAt(world, p.path),
          apps: world.apps.filter((a) => a.path.startsWith(`${p.path}/`)).map((a) => treeApp(world, a, userId)),
          role: roleOf(world, userId, p.path),
          archived: p.status === "archived",
          ...deletion(world, p.path, "project"),
        })),
    }));
  const projects = divisions.reduce((n, d) => n + d.projects.length, 0);
  // ReadModels.TreeAsync: the summary counts the apps shown, and someone granted part of the tree
  // sees no organisation-level workers, spend summed from the divisions they see, and only the
  // needs on what their grants cover.
  const apps = divisions.reduce((n, d) => n + d.projects.reduce((m, p) => m + p.apps.length, 0), 0);
  const covered = (path: string) => !!held || world.memberships.some((m) => m.userId === userId && within(path, m.path));
  const people = world.employees.filter((e) => orgOf(e.scope) === org && e.kind === "employee" && e.status !== "released").length;
  const summary = `${divisions.length} ${divisions.length === 1 ? "division" : "divisions"} · ${projects} ${projects === 1 ? "project" : "projects"} · ${apps} ${apps === 1 ? "app" : "apps"} · ${people} ${people === 1 ? "employee" : "employees"}`;
  const viewerRole = held?.role ?? highestIn(world, userId, org) ?? "none";
  return {
    generatedAt: now,
    viewerRole,
    organisation: { id: o.id, slug: o.slug, name: o.name, summary, spend: { monthCredits: held ? total(world, org) : divisions.reduce((n, d) => n + d.spend.monthCredits, 0) }, workers: held ? workersAt(world, org) : [], role: roleOf(world, userId, org), neverToppedUp: neverToppedUp(world, org) },
    divisions,
    needsYou: needsYou(world, org).filter((n) => covered(needScope(world, n))),
    firstRun: false,
  };
}

/** Where a need sits in the tree: the idea's, the run's, the hire's or the employee's level. */
function needScope(world: World, n: NeedsYou): string {
  if (n.kind === "verdict") return world.ideas.find((i) => i.id === n.ideaId)?.scope ?? "";
  if (n.kind === "approval") return world.runs.find((r) => r.run.id === n.runId)?.run.scope ?? "";
  if (n.kind === "hire") return n.scope;
  return world.employees.find((e) => e.id === n.employeeId)?.scope ?? "";
}

function needsYou(world: World, org: string): NeedsYou[] {
  const out: NeedsYou[] = [];
  for (const i of world.ideas) {
    if (i.status !== "verdict" || !i.verdict || orgOf(world.runs.find((r) => r.run.id === i.runId)?.run.scope ?? org) !== org) continue;
    out.push({ kind: "verdict", id: i.id, ideaId: i.id, title: i.title, verdict: i.verdict.outcome, detail: i.verdict.summary, scope: i.scope ?? world.runs.find((r) => r.run.id === i.runId)?.run.scope ?? org });
  }
  for (const a of world.approvals) {
    const r = world.runs.find((x) => x.run.id === a.runId);
    if (a.answer || !r || orgOf(r.run.scope) !== org) continue;
    out.push({ kind: "approval", id: a.id, runId: a.runId, approvalId: a.id, title: a.title, detail: a.detail, technical: a.technical ?? null, scope: r.run.scope });
  }
  const questions = hireQuestions(world, org);
  for (const h of world.hires) {
    if (h.status !== "proposed" || orgOf(h.scope) !== org) continue;
    out.push({ kind: "hire", id: h.id, hireId: h.id, title: questions.get(h.id) ?? hireQuestion(h.name, h.role), detail: hireReason(world, h), scope: h.scope, expectedMonthlyCredits: h.expectedMonthlyCredits });
  }
  for (const e of world.employees) {
    if (!e.idle.flagged || e.status === "released" || orgOf(e.scope) !== org) continue;
    out.push({ kind: "idle", id: `idle-${e.id}`, employeeId: e.id, title: `${e.name} has had no work for ${e.idle.afterDays} days`, detail: "Keep them on, give them work, or release them; released employees keep their memory archived.", scope: e.scope });
  }
  return out;
}

export function ideaView(world: World, idea: Idea): Idea {
  const org = orgOf(world.runs.find((r) => r.run.id === idea.runId)?.run.scope ?? idea.scope ?? "");
  const decided = world.ideas.filter((i) => i.verdict && orgOf(world.runs.find((r) => r.run.id === i.runId)?.run.scope ?? i.scope ?? "") === org);
  return {
    ...idea,
    ...ideaState(world, idea),
    history: idea.history ?? [],
    // What research has cost so far, read from its run while no verdict is recorded.
    research: idea.verdict ? idea.research : { ...idea.research, spentCredits: Math.round((world.runs.find((r) => r.run.id === idea.runId)?.run.spentCredits ?? idea.research.spentCredits) * 100) / 100 },
    record: {
      total: decided.length,
      build: decided.filter((i) => i.verdict?.outcome === "build").length,
      change: decided.filter((i) => i.verdict?.outcome === "change").length,
      doNotBuild: decided.filter((i) => i.verdict?.outcome === "do-not-build").length,
      overruled: decided.filter((i) => i.decision?.overruled).map((i) => ({ ideaId: i.id, title: i.title, verdict: i.verdict?.outcome ?? "do-not-build", outcome: appBuiltFrom(world, i.id) ? "built and running" : "building" })),
    },
  };
}

function appBuiltFrom(world: World, ideaId: string): boolean {
  const p = world.nodes.find((n) => n.ideaId === ideaId);
  return !!p && world.apps.some((a) => a.path.startsWith(`${p.path}/`) && a.status !== "building");
}

export function appView(world: World, a: DemoApp): AppDetail {
  return {
    id: a.id,
    name: a.name,
    scope: a.path,
    health: { state: healthOf(a), summary: notBuiltOf(world, a)?.note ?? a.healthSummary },
    running: a.running,
    addresses: appAddresses(a),
    telemetry: a.telemetry,
    cost: { monthCredits: total(world, a.path), capCredits: world.budgets.find((b) => b.path === a.path)?.cap ?? null },
    settings: { running: a.runningSetting, access: a.access },
    runningCost: pricedRunningCost(world, a.runningCost),
    sharedWith: world.shares.filter((s) => s.appId === a.id).length,
    endUsers: a.endUsers,
    status: a.status,
    version: a.version,
    publishedAt: a.publishedAt,
    idleMinutes: a.idleMinutes,
    idleMinutesSetAt: idleSetAt(world, a),
    paused: pausedOf(a),
    notBuilt: notBuiltOf(world, a),
    // `TreeService.DeletableAsync`: the delete the page would ask for, as the database would answer it.
    ...deletion(world, a.path, "app"),
    // "Update available" (v17): the shared services it uses that moved on since it was built.
    update: updateOf(world, a),
  };
}

/** `DEFAULT_IDLE_MINUTES` (`TreeService.DefaultIdleMinutes`). */
const DEFAULT_IDLE_MINUTES = 15;

/**
 * Where an app's idle minutes were set (`PublicAppView.IdleMinutesSetAt`): the nearest level above that set the value it has,
 * the app itself when it differs from that, or null for the default nobody set (real-stack 7 #11).
 */
function idleSetAt(world: World, a: DemoApp): string | null {
  const above = chain(a.path)
    .filter((p) => p !== a.path)
    .reverse()
    .map((p) => world.settings.find((s) => s.path === p && s.key === "sleep.idle_minutes"))
    .find((s) => !!s);
  if (above && Number(above.value) === a.idleMinutes) return above.path;
  return a.idleMinutes === DEFAULT_IDLE_MINUTES && !above ? null : a.path;
}

/** A month of hosting for one way of running, in credits at the given prices (`PricingService`). */
function hostingCredits(p: Pricing, awakeHours: number, m: NonNullable<RunningCost["measured"]>): number {
  const h = p.hosting;
  const usd = awakeHours * h.usdPerAwakeHour + (m.memoryMb / 1024) * awakeHours * h.usdPerGbHourMemory + (m.storageMb / 1024) * h.usdPerGbMonthStorage + (m.requestsPerMonth / 1e6) * h.usdPerMillionRequests;
  return usd * p.creditsPerUsd * p.margin;
}

/**
 * An app's running cost at today's prices: a price change (OP-09) moves every app's monthly figures
 * and the rates it quotes at once, by what changed for that app's own use. At the default prices
 * the figures are the world's own.
 */
export function pricedRunningCost(world: World, rc: RunningCost): RunningCost {
  const p = world.pricing.pricing;
  const n = (v: number) => String(Number(v.toFixed(4)));
  const prices = `Today's prices: ${n(p.hosting.usdPerAwakeHour * p.creditsPerUsd)} credits an awake hour, ${n(p.hosting.usdPerGbHourMemory * p.creditsPerUsd)} per GB of memory an awake hour, ${n(p.hosting.usdPerGbMonthStorage * p.creditsPerUsd)} per GB stored a month and ${n(p.hosting.usdPerMillionRequests * p.creditsPerUsd)} per million requests.`;
  const measured = rc.measured;
  if (!measured) return { ...rc, prices };
  const scale = <T extends { credits: number; awakeHoursPerMonth: number }>(choice: T | null): T | null => {
    if (!choice) return null;
    const before = hostingCredits(DEFAULT_PRICING, choice.awakeHoursPerMonth, measured);
    return before > 0 ? { ...choice, credits: round(choice.credits * (hostingCredits(p, choice.awakeHoursPerMonth, measured) / before)) } : choice;
  };
  return { ...rc, prices, sleep: scale(rc.sleep), alwaysOn: scale(rc.alwaysOn) };
}

export function creditsView(world: World, scope: string): Credits {
  const org = orgOf(scope);
  const o = organisation(world, org);
  const spent = spentBelow(world, scope);
  const lines: BudgetLine[] = [];
  const depthOf = (p: string) => p.split("/").length - 1;
  // `ReadModels.BudgetLinesAsync`: every node in tree order (by name at each level), each followed by its employees with a cap.
  const nodes = world.nodes.filter((x) => within(x.path, scope));
  const parentOf = (p: string) => p.split("/").slice(0, -1).join("/");
  const walk = (n: (typeof nodes)[number]) => {
    const s = spentBelow(world, n.path);
    const cap = world.budgets.find((b) => b.path === n.path)?.cap ?? null;
    lines.push({ scope: n.path, name: n.name, level: n.level, depth: depthOf(n.path), spentCredits: round(s.ai + s.hosting), capCredits: cap, appId: appAt(world, n.path)?.id ?? null });
    for (const e of world.employees.filter((x) => x.kind === "employee" && x.scope === n.path && x.status !== "released" && x.jobDescription.monthlyCreditLimit !== null).sort((a, b) => a.name.localeCompare(b.name))) {
      const tr = world.trackRecords.find((t) => t.employeeId === e.id);
      lines.push({ scope: e.scope, name: e.name, level: "employee", depth: depthOf(e.scope) + 1, spentCredits: tr?.cost.monthCredits ?? 0, capCredits: e.jobDescription.monthlyCreditLimit, appId: null, employeeId: e.id });
    }
    for (const c of nodes.filter((x) => parentOf(x.path) === n.path).sort((a, b) => a.name.localeCompare(b.name))) walk(c);
  };
  const top = nodes.find((x) => x.path === scope);
  if (top) walk(top);
  // `BudgetLineView.Effective`: the cap that really holds each row — the smallest of its own and every cap above it (an
  // employee's row also its node's), on a tie its own, then the nearest — where it is set, and whether its own can be reached.
  for (const line of lines) {
    const above = chain(line.scope)
      .filter((p) => line.level === "employee" || p !== line.scope)
      .map((p) => ({ cap: world.budgets.find((b) => b.path === p)?.cap ?? null, path: p }));
    let cap = line.capCredits;
    let from: string | null = null;
    for (const a of [...above].reverse()) if (a.cap !== null && (cap === null || a.cap < cap)) [cap, from] = [a.cap, a.path];
    Object.assign(line, { effectiveCapCredits: cap, effectiveCapFrom: from, capUnreachable: line.capCredits !== null && cap !== null && cap < line.capCredits });
  }
  const balance = o?.balance ?? 0;
  const limit = o ? (o.ownLimit !== null ? Math.min(o.ownLimit, o.frostauraLimit) : o.frostauraLimit) : 0;
  const held = world.runs.filter((r) => orgOf(r.run.scope) === org && (r.run.status === "running" || r.run.status === "waiting")).reduce((n, r) => n + Math.max(0, (r.run.estimateCredits ?? 0) - r.run.spentCredits) * 0.1, 0);
  const monthSpent = spent.ai + spent.hosting;
  // `CreditWindows`: the pace is the average daily spend over the last 30 days (the demo's world holds one month of spend,
  // read as those 30 days), and the projection the balance ÷ that average, in 30-day months.
  const daily = monthSpent > 0 ? monthSpent / 30 : null;
  const pace = daily !== null ? balance / daily / 30 : null;
  const today = new Date();
  const nc = world.notCharged[org] ?? { credits: 0, repairs: 0 };
  return {
    scope,
    balance: round(balance),
    month: { spent: round(monthSpent), ai: round(spent.ai), hosting: round(spent.hosting) },
    monthsLeftAtPace: pace !== null && balance > 0 ? Math.round(pace * 10) / 10 : balance <= 0 ? 0 : null,
    monthFrom: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)).toISOString(),
    paceDays: 30,
    dailyAtPace: daily !== null ? Math.round(daily * 100) / 100 : null,
    budgets: lines,
    estimates: estimatesIn(world, scope),
    notCharged: nc,
    overdraft: o
      ? {
          frostauraLimit: o.frostauraLimit,
          ownLimit: o.ownLimit,
          limits: world.overdraftLimits
            .filter((l) => within(l.path, org))
            .map((l) => ({ scope: l.path, name: node(world, l.path)?.name ?? l.path, level: levelOf(l.path) as "division" | "project" | "app", credits: l.credits, setAt: l.setAt, setBy: l.setBy, setByName: world.users.find((u) => u.id === l.setBy)?.displayName ?? null })),
        }
      : null,
    topUps: world.topUps.filter((t) => t.organisation === org).map((t) => ({ at: t.at, credits: t.credits, note: t.note })),
    heldCredits: round(held),
    available: round(balance + limit),
    // `CreditText.SumShown`: the balance and the overdraft each as the console shows them, then summed (real-stack 8 #45).
    availableShown: roundShown(balance) + roundShown(limit),
    neverToppedUp: neverToppedUp(world, org),
    research: researchRecord(world, scope),
  };
}

/**
 * `ReadModels.ResearchRecordAsync`: the market researcher whose place reaches the scope (the nearest), with every estimate they
 * were scored for — the figures their own page shows, so New idea counts the same pieces (real #45). Null while nobody researches.
 */
export function researchRecord(world: World, scope: string): Credits["research"] {
  const reaching = world.employees
    .filter((e) => e.kind === "employee" && e.status !== "released" && e.role === "Market researcher" && (scope === e.scope || scope.startsWith(`${e.scope}/`)))
    .sort((a, b) => b.scope.split("/").length - a.scope.split("/").length);
  const r = reaching[0];
  if (!r) return null;
  const estimates = world.trackRecords.find((t) => t.employeeId === r.id)?.estimates ?? null;
  return { employeeId: r.id, name: r.name, estimates: estimates && estimates.pieces > 0 ? asScored(estimates) : null };
}

/**
 * The estimates scored in a scope, from the work of the employees in it (`ReadModels.EstimatesAsync` reads the scored
 * pieces of the scope's own runs): never another organisation's record (console-desktop 6 #31). Null before any.
 */
export function estimatesIn(world: World, scope: string): Credits["estimates"] {
  const records = world.employees
    .filter((e) => within(e.scope, scope))
    .map((e) => world.trackRecords.find((t) => t.employeeId === e.id)?.estimates)
    .filter((x): x is NonNullable<typeof x> => !!x && x.pieces > 0);
  const pieces = records.reduce((n, r) => n + r.pieces, 0);
  if (pieces === 0) return null;
  const weighted = (f: (r: (typeof records)[number]) => number) => Math.round((records.reduce((n, r) => n + f(r) * r.pieces, 0) / pieces) * 10) / 10;
  const gap = weighted((r) => r.typicalGapPercent ?? 0);
  return asScored({
    pieces,
    withinPercent: weighted((r) => r.withinPercent),
    under: records.reduce((n, r) => n + r.under, 0),
    over: records.reduce((n, r) => n + r.over, 0),
    largestMissPercent: Math.max(...records.map((r) => r.largestMissPercent)),
    typicalGapPercent: gap,
    typically: Math.abs(gap) <= 10 ? "within" : gap < 0 ? "under" : "over",
    enoughToSay: true,
  });
}

/** `EstimatesView.MinimumPieces`: the fewest scored pieces a "usually" may be said of. */
export const MINIMUM_PIECES = 5;

/**
 * `ReadModels.Estimates`: below {@link MINIMUM_PIECES} scored pieces nothing is typical yet — the counts stand, the typical gap
 * and its word are null, and `enoughToSay` is false (real-stack 7 #10).
 */
export function asScored<T extends Credits["estimates"]>(e: T): T {
  if (!e) return e;
  const enoughToSay = e.pieces >= MINIMUM_PIECES;
  return enoughToSay ? { ...e, enoughToSay } : { ...e, typicalGapPercent: null, typically: null, enoughToSay };
}

/** `RecurringRoleFigures.PromotionReason`: one unit, one window, one rounding wherever the role's history is told. */
export function promotionReason(role: string, briefings: number, credits: number): string {
  return `${contractorsOf(role)} were briefed ${briefings} ${briefings === 1 ? "time" : "times"} here in the last 30 days, costing ${formatCredits(credits)}. Standing work is cheaper, and better remembered, done by an employee.`;
}

/** "Data contractor" → "Data contractors"; "Researcher" → "Researcher contractors". */
export function contractorsOf(role: string): string {
  return /contractor$/i.test(role.trim()) ? `${role.trim()}s` : `${role.trim()} contractors`;
}

/** `RecurringRoleFigures.ReasonAsync`: a promotion still waiting reads its role's figures as they stand, so its page, Home and the Hiring panel agree. */
export function hireReason(world: World, h: { status: string; trigger: string; contractorRole: string | null; scope: string; reason: string; raisedBy?: string }): string {
  if (h.status !== "proposed" || h.trigger !== "promotion" || h.raisedBy === "person" || !h.contractorRole) return h.reason;
  const role = world.recurringRoles.find((r) => r.scope === h.scope && r.role.toLowerCase() === h.contractorRole?.toLowerCase());
  return role && role.contractors > 0 ? promotionReason(h.contractorRole, role.contractors, role.costCredits) : h.reason;
}

/**
 * `HireText.Question`: a proposal named after its role is asked once ("Hire a Data contractor?"); with `place`, the place it
 * is for is named too ("Hire Theo as software engineer for Dive Seat Sheet?"), so proposals for one role in several places
 * never read as one card shown four times (real-stack 7 #3).
 */
export function hireQuestion(name: string, role: string, place: string | null = null): string {
  const at = place?.trim() ? ` for ${place.trim()}` : "";
  if (name.trim().toLowerCase() === role.trim().toLowerCase()) return `Hire ${article(role)} ${role.trim()}${at}?`;
  return `Hire ${name} as ${role.toLowerCase()}${at}?`;
}

function article(word: string): string {
  return /^[aeiou]/i.test(word.trim()) ? "an" : "a";
}

/**
 * `HireText.PlacesToName` + `NotificationService.HireQuestionsAsync`: what each proposal still waiting in an organisation
 * asks — the place named only where the same role waits in more than one place (never the organisation itself).
 */
export function hireQuestions(world: World, org: string): Map<string, string> {
  const open = world.hires.filter((h) => h.status === "proposed" && orgOf(h.scope) === org);
  const placeOf = (scope: string) => (scope.includes("/") ? (node(world, scope)?.name ?? null) : null);
  const byRole = new Map<string, typeof open>();
  for (const h of open) byRole.set(h.role.trim().toLowerCase(), [...(byRole.get(h.role.trim().toLowerCase()) ?? []), h]);
  const out = new Map<string, string>();
  for (const same of byRole.values()) {
    const several = new Set(same.map((h) => (placeOf(h.scope) ?? "").toLowerCase())).size > 1;
    for (const h of same) out.set(h.id, hireQuestion(h.name, h.role, several ? placeOf(h.scope) : null));
  }
  return out;
}

/**
 * `HireText.Outcome`: what became of a proposal, said as its question was — "Theo was hired as Software engineer", "Hiring a
 * Gap researcher was withdrawn", "A Gap researcher was not hired" — never "Gap researcher as Gap researcher" (real-stack 7 #19).
 */
export function hireOutcome(name: string, role: string, accepted: boolean, withdrawn: boolean): string {
  if (name.trim().toLowerCase() !== role.trim().toLowerCase())
    return accepted ? `${name} was hired as ${role}` : withdrawn ? `Hiring ${name} as ${role} was withdrawn` : `${name} was not hired as ${role}`;
  const one = `${article(role)} ${role.trim()}`;
  const cap = `${one.charAt(0).toUpperCase()}${one.slice(1)}`;
  return accepted ? `${cap} was hired` : withdrawn ? `Hiring ${one} was withdrawn` : `${cap} was not hired`;
}

/** `HireService.IsWithdrawn`: declined by the platform, not a person. */
export function hireWithdrawn(h: { status: string; withdrawn?: boolean; decision: { via: string } | null }): boolean {
  return h.status === "declined" && (h.withdrawn === true || h.decision?.via === "auto-mode");
}

/** The organisation has never been topped up (`CreditsView.NeverToppedUp`, D63). */
export function neverToppedUp(world: World, org: string): boolean {
  return !world.topUps.some((t) => t.organisation === org) && (organisation(world, org)?.balance ?? 0) <= 0;
}

export function operatorOrganisationView(world: World, slug: string): OperatorOrganisation {
  const o = organisation(world, slug);
  if (!o) throw new Error(`no organisation ${slug}`);
  const effective = o.ownLimit !== null ? Math.min(o.ownLimit, o.frostauraLimit) : o.frostauraLimit;
  // `OperatorOverview.Standing`: in credit only above zero, at its limit with nothing left to spend.
  const standing = o.balance > 0 ? "in-credit" : o.balance + effective <= 0 ? "at-limit" : o.balance < 0 ? "overdrawn" : "at-zero";
  return {
    id: o.id,
    slug: o.slug,
    name: o.name,
    status: o.status,
    createdAt: o.createdAt,
    balance: round(o.balance),
    standing,
    overdraft: { frostauraLimit: o.frostauraLimit, ownLimit: o.ownLimit, effective },
    apps: world.apps.filter((a) => orgOf(a.path) === slug).length,
    lastActivityAt: o.lastActivityAt,
    openTopUpRequests: world.topUpRequests.filter((r) => r.organisation === slug && r.status === "open").length,
  };
}

/** The nodes on a path's chain, for breadcrumbs and messages. */
export function namesOn(world: World, path: string): string[] {
  return chain(path).map((p) => node(world, p)?.name ?? p);
}

/**
 * A notification as the feed sends it (`NotificationService.AnsweredAsync`): a verdict decided or a hire answered
 * comes back resolved and read, titled with what happened, and is not counted unread.
 */
export function noticeAsNow(world: World, n: DemoNotification, viewer: DemoUser): NotificationItem {
  const { organisation: _organisation, answered, approvalId: _approvalId, recoveredAt: _recoveredAt, ...rest } = n;
  void _organisation;
  void _approvalId;
  void _recoveredAt;
  const recovered = recovery(world, n);
  if (recovered) return { ...rest, title: recovered.title, read: true, resolved: true, resolvedAt: recovered.at };
  const outcome = noticeOutcome(world, n, viewer);
  if (outcome !== null) return { ...rest, title: outcome, read: true, resolved: true, resolvedAt: null };
  // A proposal still waiting asks what Home asks, whenever its notice was raised (`NotificationService.FeedAsync`, real-stack 7 #3, #19).
  const asked = n.kind === "hire" && n.subject?.kind === "hire" ? hireQuestions(world, n.organisation).get(n.subject.id) : undefined;
  if (asked) return { ...rest, title: asked, read: n.read || answered === true, resolved: answered === true, resolvedAt: null };
  return { ...rest, read: n.read || answered === true, resolved: answered === true, resolvedAt: null };
}

/**
 * `NotificationService.RecoveredAsync`: a crash notice whose app has recovered is settled, titled so, with when it recovered —
 * recorded when the app reported itself running again, or unknown (null) for one whose app is simply running now
 * (real-stack 7). An app that is down again leaves it open.
 */
function recovery(world: World, n: DemoNotification): { title: string; at: string | null } | null {
  if (n.kind !== "app.crashed" || n.subject?.kind !== "app") return null;
  const app = world.apps.find((a) => a.id === n.subject?.id);
  const upNow = !!app && (app.status === "running" || app.status === "sleeping");
  if (!n.recoveredAt && !upNow) return null;
  return { title: `${app?.name ?? "The app"} stopped working, and has recovered`, at: n.recoveredAt ?? null };
}

/** `NotificationService.AppRecoveredAsync`: an app running again records the moment on each of its crash notices still open. */
export function appRecovered(world: World, appId: string): void {
  const at = new Date().toISOString();
  world.notifications = world.notifications.map((n) => (n.kind === "app.crashed" && n.subject?.kind === "app" && n.subject.id === appId && !n.recoveredAt ? { ...n, recoveredAt: at } : n));
  world.changed.push("Notifications");
}

function noticeOutcome(world: World, n: DemoNotification, viewer: DemoUser): string | null {
  if (n.kind === "approval" && n.approvalId) {
    const a = world.approvals.find((x) => x.id === n.approvalId);
    if (!a || a.answer === null) return null;
    const who = a.answeredBy && a.answeredBy !== viewer.displayName ? a.answeredBy : a.answeredBy ? "You" : "Someone";
    if (a.answer === "approved") return `${who} approved “${a.title}”`;
    if (a.answer === "rejected") return `${who} declined “${a.title}”`;
    return `No longer waiting: “${a.title}” — the work ended before it was answered`;
  }
  const id = n.subject?.id;
  if (!id) return null;
  if (n.kind === "verdict" && n.subject?.kind === "idea") {
    const i = world.ideas.find((x) => x.id === id);
    if (!i || i.status === "verdict") return null;
    // A verdict auto-mode acted on has no person as its decider: it says so (`NotificationService`, "Auto-mode chose to build").
    const who = i.decision?.via === "person" ? (i.decision.by === viewer.displayName ? "You" : i.decision.by) : i.decision?.via === "auto-mode" ? "Auto-mode" : "Someone";
    if (i.status === "decided" && i.decision?.choice === "build") return `${who} chose to build: ${i.title}`;
    if (i.status === "decided" && i.decision?.choice === "drop") return `${who} dropped: ${i.title}`;
    return `Being researched again: ${i.title}`;
  }
  if (n.kind === "hire" && n.subject?.kind === "hire") {
    const h = world.hires.find((x) => x.id === id);
    if (!h || h.status === "proposed") return null;
    return hireOutcome(h.name, h.role, h.status === "accepted", hireWithdrawn(h));
  }
  return null;
}
