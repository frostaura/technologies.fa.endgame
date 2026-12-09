import { GENERIC_APP } from "../conversation/replyModel";
import { accessTag, alwaysOnTag, appHealth, appStatus, says, stageStatus, type Tag } from "@/components/ui/status";
import { capitalise, formatNumber, plural } from "@/lib/format";
import { treeSpendShown } from "@/lib/spend";
import type { AppHealth, AppRunning, EmployeeDetail, ProjectStage, Tree, TreeApp, Worker } from "@/store/types";
import type { Selection } from "@/store/uiSlice";

/** A tag on the chart: always from the status vocabulary (`components/ui/status`). */
export type Chip = Tag;

/**
 * An app's tags on the chart: its one status, "Always on" when it never sleeps, and who can open it. One the tree reports as
 * starting with nothing ever measured has never been built (a draft, or its first build under way): it is "Not built yet",
 * not "Starting" (D30). Its build stopped before anything was published (D81): "Stopped", with the reason said beside it
 * (`notBuilt.note`). Paused for budget or the overdraft, it serves nobody: "Live" beside it would be untrue (D66); a crashed
 * app is also not running, and stays "Down".
 */
export function appChips(app: Pick<TreeApp, "health" | "running" | "access" | "sharedWith" | "visitsToday" | "lastVisitAt"> & Partial<Pick<TreeApp, "paused" | "notBuilt" | "status">>): Chip[] {
  if (app.notBuilt) return [appStatus({ health: app.health, running: app.running, notBuilt: true })];
  const neverBuilt = app.status ? app.status === "draft" || app.status === "building" : app.running === "starting" && app.health === "unknown" && app.visitsToday === null && app.lastVisitAt === null;
  if (neverBuilt) return [appStatus({ health: app.health, running: app.running, neverBuilt: true })];
  const tag = appStatus({ health: app.health, running: app.running, paused: isPaused(app) });
  return [tag, ...(says(tag, "live") && app.running === "always-on" ? [alwaysOnTag()] : []), accessTag(app.access, app.sharedWith)];
}

/** Paused behind Edge's holding page: the control plane says so (`health: paused`, `paused`); an older one only by `running`. */
function isPaused(app: { health: AppHealth; running: AppRunning; paused?: unknown }): boolean {
  return app.health === "paused" || !!app.paused || (app.running === "paused" && app.health !== "down" && app.health !== "unknown");
}

/** An app's health as its page's figure says it: paused outranks whatever it measured before it was paused (D66). */
export function appHealthTag(health: AppHealth, running: AppRunning, paused?: unknown): Chip | null {
  return appHealth(health, isPaused({ health, running, paused }));
}

/** The line under an app on the chart: why it is paused, or why it was never built — the control plane's own words. */
export function appNote(app: Partial<Pick<TreeApp, "paused" | "notBuilt">>): string | null {
  return app.notBuilt?.note ?? app.paused?.note ?? null;
}

/**
 * Whether two notes give the same reason: both open with the same state before a colon ("Paused: its monthly budget is
 * spent." and "Paused: a monthly budget above it is spent. …"), or one is the other.
 */
export function saysSame(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const head = (s: string) => /^([^:.]{2,30}):/.exec(s.trim())?.[1]?.trim().toLowerCase() ?? null;
  const x = head(a);
  return a.trim() === b.trim() || (x !== null && x === head(b));
}

/** A project's stage on the chart, in the status vocabulary. */
export function stageChip(stage: ProjectStage): Chip {
  return stageStatus(stage);
}

export interface OrgCounts {
  divisions: number;
  projects: number;
  apps: number;
  /** Of the apps, those never built: counted, and said so (real-stack 4). */
  notBuilt?: number;
  employees: number;
}

/** Distinct named employees across the whole tree; contractors are not staff and are not counted. */
export function countTree(tree: Tree): OrgCounts {
  const employees = new Set<string>();
  const add = (workers: Worker[]) => workers.forEach((w) => w.kind === "employee" && employees.add(w.id));
  add(tree.organisation?.workers ?? []);
  let projects = 0;
  let apps = 0;
  let notBuilt = 0;
  for (const d of tree.divisions) {
    add(d.workers);
    for (const p of d.projects) {
      projects += 1;
      add(p.workers);
      for (const a of p.apps) {
        apps += 1;
        if (a.notBuilt) notBuilt += 1;
        add(a.workers);
      }
    }
  }
  return { divisions: tree.divisions.length, projects, apps, notBuilt, employees: employees.size };
}

export function findApp(tree: Tree | undefined, appId: string): { app: TreeApp; trail: { label: string; scope: string }[] } | null {
  if (!tree?.organisation) return null;
  const org = tree.organisation;
  for (const d of tree.divisions) {
    for (const p of d.projects) {
      for (const a of p.apps) {
        if (a.id === appId) {
          return {
            app: a,
            trail: [
              { label: org.name, scope: org.slug },
              { label: d.name, scope: `${org.slug}/${d.slug}` },
              { label: p.name, scope: `${org.slug}/${d.slug}/${p.slug}` },
            ],
          };
        }
      }
    }
  }
  return null;
}

/** Names for a slug path, read from the tree; unknown segments fall back to the slug itself (an app, to its project). */
export function namesFor(tree: Tree | undefined, scope: string | null): string[] {
  if (!scope) return [];
  const [orgSlug, divSlug, projSlug, appSlug] = scope.split("/");
  const names: string[] = [];
  const org = tree?.organisation;
  names.push(org && org.slug === orgSlug ? org.name : (orgSlug ?? ""));
  if (!divSlug) return names;
  const d = tree?.divisions.find((x) => x.slug === divSlug);
  names.push(d?.name ?? divSlug);
  if (!projSlug) return names;
  const p = d?.projects.find((x) => x.slug === projSlug);
  names.push(p?.name ?? projSlug);
  if (!appSlug) return names;
  // An app is never said by its slug ("web" — the factory's default): by its name, or, where that is only what it is
  // ("Web") or the tree does not hold it yet, by its project's — the name the founder knows it by.
  const app = p?.apps.find((x) => x.slug === appSlug);
  names.push(app && !GENERIC_APP.test(app.name.trim()) ? app.name : (p?.name ?? (GENERIC_APP.test(appSlug) ? projSlug : appSlug)));
  return names;
}

/**
 * The names more than one person in the organisation goes by: wherever one of them is shown, it says where they work
 * (`PersonChip place`), so two Theos are told apart by more than their colour.
 */
export function sharedNames(tree: Tree | undefined): Set<string> {
  const ids = new Map<string, Set<string>>();
  const add = (workers: readonly Worker[]) => {
    for (const w of workers) if (w.kind === "employee") ids.set(w.name, (ids.get(w.name) ?? new Set()).add(w.id));
  };
  add(tree?.organisation?.workers ?? []);
  for (const d of tree?.divisions ?? []) {
    add(d.workers);
    for (const p of d.projects) {
      add(p.workers);
      for (const a of p.apps) add(a.workers);
    }
  }
  return new Set([...ids].filter(([, who]) => who.size > 1).map(([name]) => name));
}

/** Contractors on a node, grouped into one line: they are a burst, not a roster. */
export function splitWorkers(workers: Worker[]): { employees: Worker[]; contractors: { count: number; activity: string | null } | null } {
  const employees = workers.filter((w) => w.kind === "employee");
  const contractors = workers.filter((w) => w.kind === "contractor");
  if (contractors.length === 0) return { employees, contractors: null };
  return { employees, contractors: { count: contractors.length, activity: contractors.find((c) => c.activity)?.activity ?? null } };
}

export function contractorsLabel(c: { count: number; activity: string | null }): string {
  return c.activity ? `${plural(c.count, "contractor")} · ${c.activity}` : plural(c.count, "contractor");
}

export function organisationSelection(tree: Tree): Selection | null {
  const org = tree.organisation;
  return org ? { scope: org.slug, kind: "organisation", trail: [org.name] } : null;
}

/** Who is working anywhere in the tree right now, for the typing line under the conversation. */
export function activeWork(tree: Tree): { id: string; name: string; activity: string; waiting: boolean }[] {
  const out: { id: string; name: string; activity: string; waiting: boolean }[] = [];
  const seen = new Set<string>();
  const visit = (workers: Worker[]) => {
    for (const w of workers) {
      if (w.kind === "employee" && w.activity && !seen.has(w.id)) {
        seen.add(w.id);
        // Paused with an activity other than its own pause: its run waits on a person's yes ("Waiting for you").
        out.push({ id: w.id, name: w.name, activity: w.activity, waiting: w.status === "paused" && w.activity !== "Paused" });
      }
    }
  };
  visit(tree.organisation?.workers ?? []);
  for (const d of tree.divisions) {
    visit(d.workers);
    for (const p of d.projects) {
      visit(p.workers);
      for (const a of p.apps) visit(a.workers);
    }
  }
  return out;
}

/**
 * A level's spend this month as a figure: the label is one short word like its neighbours' ("credits"), and the period is
 * its caption, so the label never wraps to two lines beside one-word labels and pushes its value under theirs (console-small
 * 12, real-stack 29), and the figure still names its period.
 */
export function monthFigure(credits: number): { value: string; label: string; caption?: string } {
  // Spending, said as such: "Credits 777" beside the header's "Credits 1,840" read as a second balance (desktop 3). One label
  // and no caption, as every figure beside it, so the row's tiles are one height (small 13).
  return { value: formatNumber(credits), label: "spent this month" };
}

export function orgFigures(counts: OrgCounts, monthCredits: number): { value: string; label: string; caption?: string }[] {
  return [
    { value: formatNumber(counts.divisions), label: counts.divisions === 1 ? "division" : "divisions" },
    { value: formatNumber(counts.projects), label: counts.projects === 1 ? "project" : "projects" },
    // An app never built is counted with the rest, and said so, so "6 apps" never sits beside a chart of 5 running (real-stack 4).
    { value: formatNumber(counts.apps), label: counts.apps === 1 ? "app" : "apps", ...(counts.notBuilt ? { caption: `${formatNumber(counts.notBuilt)} not built yet` } : {}) },
    { value: formatNumber(counts.employees), label: counts.employees === 1 ? "employee" : "employees" },
    monthFigure(monthCredits),
  ];
}

/**
 * "Kit · Engineer": every employee chip is "name · role". A standing hire named for its job has no name of its own, so its
 * second half says what it is — "Security reviewer · Built in" — rather than the role alone breaking the pattern
 * beside "Wren · Market researcher" (small 7, real-stack 7). A contractor has no name of its own either (the runner names it
 * after its step): it is its role, "Demand researcher · contractor" (D51).
 */
export const STANDING_ROLE = "Built in";

export function workerLabel(w: { name: string; role: string; kind?: Worker["kind"] }): string {
  if (isContractor(w)) return `${capitalise(w.role.trim() || "Contractor")} · contractor`;
  return w.name.trim().toLowerCase() === w.role.trim().toLowerCase() ? `${w.name} · ${STANDING_ROLE}` : `${w.name} · ${w.role}`;
}

function isContractor(w: { name: string; kind?: Worker["kind"] }): boolean {
  return w.kind === "contractor" || /\(contractor\)\s*$/i.test(w.name);
}

/** What a worker is doing: its activity, or for a contractor the step it was named after ("Looked for evidence people will pay"). */
export function workerActivity(w: { name: string; activity: string | null; kind?: Worker["kind"] }): string | null {
  if (w.activity) return w.activity;
  return isContractor(w) ? w.name.replace(/\s*\(contractor\)\s*$/i, "").trim() || null : null;
}

/** A run's title prefix ("Change: …") as what a person is doing with it. */
const DOING: Record<string, string> = { build: "building", change: "making a change", research: "researching", "memory review": "reviewing what it remembers" };

/**
 * A worker's activity as a sentence (D82). An activity is usually a run's title ("Change: Show how many books…"), which
 * is no verb: "Theo is change: …" read wrongly. A known prefix becomes what they are doing, a gerund keeps "is", and
 * anything else follows the name ("Theo: …").
 */
export function activityLine(name: string, activity: string): string {
  const text = activity.trim();
  const prefixed = /^([A-Za-z][A-Za-z ]*?):\s+(.+)$/.exec(text);
  const doing = prefixed ? DOING[(prefixed[1] ?? "").toLowerCase()] : undefined;
  if (prefixed && doing) return `${name} is ${doing}: ${prefixed[2]}`;
  if (/^[A-Za-z]+ing\b/.test(text) && !/^(nothing|something|everything|thing)\b/i.test(text)) return `${name} is ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
  return `${name}: ${text}`;
}

/**
 * A project's work under way: its title, and its step only once a step of a plan has begun — never
 * "step 0 of 0" (D82) nor "step 0 of 4" before the first part starts (R2-9).
 */
export function progressLine(progress: { label: string; step: number; of: number }): string {
  return progress.of > 0 && progress.step > 0 ? `${progress.label}, step ${progress.step} of ${progress.of}` : progress.label;
}

/** What the home banner says about the level selected: its kind and where it sits, its name, and its figures. */
export interface ScopeSummary {
  kind: string;
  name: string;
  figures: { value: string; label: string; caption?: string }[];
  /** A line under the name: an employee's role and what they are doing. */
  line: string | null;
}

/** Distinct employees among some workers and everyone beneath them. */
function employeesIn(groups: Worker[][]): number {
  const ids = new Set<string>();
  for (const g of groups) for (const w of g) if (w.kind === "employee") ids.add(w.id);
  return ids.size;
}

/**
 * The banner follows the selection (console-desktop 4): the organisation's five figures at the top; a division's projects,
 * apps, people and month; a project's apps, people and month; an app's visits and month; an employee's role and work.
 */
export function scopeSummary(tree: Tree, selection: Selection | null): ScopeSummary | null {
  const org = tree.organisation;
  if (!org) return null;
  const [, divSlug, projSlug, appSlug] = (selection?.scope ?? org.slug).split("/");
  const d = divSlug ? tree.divisions.find((x) => x.slug === divSlug) : undefined;
  const p = d && projSlug ? d.projects.find((x) => x.slug === projSlug) : undefined;
  const a = p && appSlug ? p.apps.find((x) => x.slug === appSlug) : undefined;
  const count = (n: number, one: string, many: string) => ({ value: formatNumber(n), label: n === 1 ? one : many });
  // Every level's spending as shown, by the one rule the Credits page reads (`treeSpendShown`, console-desktop 7 #37).
  const shown = treeSpendShown(tree);
  const month = (credits: number) => monthFigure(credits);

  if (selection?.kind === "employee" && selection.employeeId) {
    const pool = [...org.workers, ...tree.divisions.flatMap((x) => [...x.workers, ...x.projects.flatMap((y) => [...y.workers, ...y.apps.flatMap((z) => z.workers)])])];
    const w = pool.find((x) => x.id === selection.employeeId);
    const place = selection.trail[selection.trail.length - 2] ?? org.name;
    return { kind: `Employee in ${place}`, name: w?.name ?? selection.trail[selection.trail.length - 1] ?? "", figures: [], line: w ? [w.role, w.activity ? activityLine(w.name, w.activity) : null].filter(Boolean).join(" · ") || null : null };
  }
  if (a && p) return { kind: `App in the ${p.name} project`, name: a.name, line: null, figures: [{ ...(a.visitsToday !== null ? count(a.visitsToday, "visit", "visits") : { value: "—", label: "visits" }), caption: "today" }, month(shown.of(a))] };
  if (p && d) {
    const people = employeesIn([p.workers, ...p.apps.map((x) => x.workers)]);
    return { kind: `Project in the ${d.name} division`, name: p.name, line: null, figures: [count(p.apps.length, "app", "apps"), count(people, "employee", "employees"), month(shown.of(p))] };
  }
  if (d) {
    const apps = d.projects.reduce((n, x) => n + x.apps.length, 0);
    const people = employeesIn([d.workers, ...d.projects.flatMap((x) => [x.workers, ...x.apps.map((y) => y.workers)])]);
    return { kind: `Division in ${org.name}`, name: d.name, line: null, figures: [count(d.projects.length, "project", "projects"), count(apps, "app", "apps"), count(people, "employee", "employees"), month(shown.of(d))] };
  }
  return { kind: "Organisation", name: org.name, line: null, figures: orgFigures(countTree(tree), shown.organisation ?? org.spend.monthCredits) };
}

/**
 * The tree as the chart shows it below the top (desktop 2, real-stack 13): the division chosen, or the project chosen inside its
 * division (an app or an employee: the place they belong to), never the whole organisation beside a card about one place.
 */
export function scopedTree(tree: Tree, selection: Selection): Tree {
  const [, divSlug, projSlug] = selection.scope.split("/");
  if (!divSlug) return tree;
  const d = tree.divisions.find((x) => x.slug === divSlug);
  if (!d) return tree;
  const projects = projSlug ? d.projects.filter((x) => x.slug === projSlug) : d.projects;
  return { ...tree, divisions: [{ ...d, projects: projects.length > 0 ? projects : d.projects }] };
}

/** A chosen employee's own figures, from their record: what they cost this month, the work they led, and what they remember. */
export function employeeFigures(detail: EmployeeDetail): { value: string; label: string; caption?: string }[] {
  const { trackRecord: t, employee: e } = detail;
  return [
    { value: formatNumber(t.cost.ownMonthCredits ?? t.cost.monthCredits), label: "spent this month" },
    { value: formatNumber(t.runs.finished), label: t.runs.finished === 1 ? "piece of work led" : "pieces of work led" },
    { value: formatNumber(e.memoryEntries), label: e.memoryEntries === 1 ? "memory note" : "memory notes" },
  ];
}
