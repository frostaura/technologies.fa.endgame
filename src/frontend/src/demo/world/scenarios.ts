import { IDS, ORG, PEOPLE, defaultWorld } from "./default";
import { DEFAULT_PRICING, WORLD_VERSION, uuidFor, type World } from "../server/world";

/**
 * Scenarios and personas: named presets of the world and of who is signed in. A scenario is one
 * function that edits the default world, so adding one is a few lines; scenarios compose with
 * `+` (`?scenario=build-running+low-credits`), applied left to right. Each may name the route it
 * opens on, a moment its live runs jump to, and the things it features (what `{idea}`, `{run}`,
 * `{app}`, `{employee}` and `{hire}` in an academy route stand for).
 */

export interface Featured {
  idea?: string;
  run?: string;
  app?: string;
  employee?: string;
  hire?: string;
}

export interface Scenario {
  name: string;
  /** One line for the demo strip's menu. */
  title: string;
  apply?: (world: World) => void;
  route?: string;
  /** A named moment (`build:plan`) or script milliseconds to move every live run forward by. */
  seek?: string | number;
  featured?: Featured;
  /** The persona this scenario is meant for, used when none is given. */
  persona?: string;
}

export const SCENARIOS = new Map<string, Scenario>();
const ALIASES = new Map<string, string>();

export function defineScenario(s: Scenario, ...aliases: string[]) {
  SCENARIOS.set(s.name, s);
  for (const a of aliases) ALIASES.set(a, s.name);
}

export function scenarioNamed(name: string): Scenario | undefined {
  return SCENARIOS.get(ALIASES.get(name) ?? name);
}

const BASE_FEATURED: Featured = { idea: IDS.ideaAllergen, run: IDS.runBuildReadingList, app: IDS.tableBookings, employee: uuidFor(`employee:${ORG}/technologies/court-booking:engineer`), hire: uuidFor("hire:analyst") };

/**
 * At the overdraft limit new model calls are refused (402 overdraft_limit), but a run is not marked failed (CRED-08): live
 * work holds where it is, paused, and carries on once it is resumed after a top-up.
 */
function holdLiveRuns(w: World) {
  for (const r of w.runs) {
    if (!r.playback) continue;
    r.run.status = "paused";
    r.events.push({ seq: r.events.length + 1, type: "run.paused", at: new Date().toISOString(), payload: { by: "runner", reason: "overdraft_limit" } });
    r.run.lastSeq = r.events.length;
  }
}

function emptyWorld(w: World) {
  const fresh: World = { ...w, sessionUserId: null, entered: [], device: [], users: [], organisations: [], nodes: [], memberships: [], apps: [], ideas: [], runs: [], approvals: [], conversations: [], employees: [], trackRecords: [], memory: [], memoryChanges: [], hires: [], recurringRoles: [], tasks: [], spend: [], budgets: [], overdraftLimits: [], notCharged: {}, secrets: [], shares: [], dashboard: [], versions: {}, notifications: [], suggestions: [], tokens: [], settings: [], ruleSets: [], topUpRequests: [], topUps: [], operatorLog: [], pricing: { pricing: DEFAULT_PRICING, source: "defaults", updatedAt: null, updatedBy: null, history: [] }, counter: 0, changed: [], version: WORLD_VERSION };
  Object.assign(w, fresh);
}

defineScenario({ name: "default", title: "Northwind, busy: research and a build playing live", featured: BASE_FEATURED }, "established");

defineScenario({ name: "quiet", title: "Northwind with nothing running", apply: (w) => (w.runs = w.runs.filter((r) => !r.playback)), featured: BASE_FEATURED });

defineScenario({ name: "fresh-install", title: "A fresh install: nobody has registered yet", apply: emptyWorld, route: "/sign-in", persona: "signed-out" });

defineScenario(
  {
    name: "empty-organisation",
    title: "An organisation with nothing in it yet",
    apply: (w) => {
      const keepUsers = new Set([PEOPLE.owner.id, PEOPLE.operator.id]);
      const org = w.organisations.find((o) => o.slug === ORG);
      emptyWorld(w);
      const base = defaultWorld();
      w.users = base.users.filter((u) => keepUsers.has(u.id));
      w.organisations = org ? [{ ...org, balance: 500, ownLimit: null }] : [];
      w.nodes = base.nodes.filter((n) => n.path === ORG);
      w.memberships = base.memberships.filter((m) => m.userId === PEOPLE.owner.id);
      w.employees = base.employees.filter((e) => e.scope === ORG && e.standing);
      w.trackRecords = base.trackRecords.filter((t) => w.employees.some((e) => e.id === t.employeeId));
      w.topUps = base.topUps.filter((t) => t.organisation === ORG).slice(0, 1).map((t) => ({ ...t, credits: 500 }));
      w.device = [PEOPLE.owner.id, PEOPLE.operator.id];
      w.sessionUserId = PEOPLE.owner.id;
    },
  },
  "first-idea",
);

defineScenario({ name: "research-running", title: "Research playing live", route: "/runs/{run}", featured: { ...BASE_FEATURED, run: IDS.runResearchTides, idea: IDS.ideaTides } }, "researching");
defineScenario({ name: "research-verdict", title: "Research just reached its verdict", route: "/ideas/{idea}", seek: "research:verdict", featured: { ...BASE_FEATURED, run: IDS.runResearchTides, idea: IDS.ideaTides } });
defineScenario({ name: "verdict-build", title: "A verdict: build", route: "/ideas/{idea}", featured: { ...BASE_FEATURED, idea: IDS.ideaAllergen } });
defineScenario({ name: "verdict-change", title: "A verdict: change it", route: "/ideas/{idea}", featured: { ...BASE_FEATURED, idea: IDS.ideaCookery } });
defineScenario({ name: "verdict-do-not-build", title: "A verdict: do not build", route: "/ideas/{idea}", featured: { ...BASE_FEATURED, idea: IDS.ideaVans } });
defineScenario({ name: "verdict-red-line", title: "A verdict: a red line is crossed", route: "/ideas/{idea}", featured: { ...BASE_FEATURED, idea: IDS.ideaLocator } });
defineScenario({ name: "build-running", title: "A build playing live", route: "/runs/{run}", featured: BASE_FEATURED });
defineScenario({ name: "build-plan", title: "A build, at its plan", route: "/runs/{run}", seek: "build:plan", featured: BASE_FEATURED }, "building");
defineScenario({ name: "build-sent-back", title: "A build, a part sent back", route: "/runs/{run}", seek: "build:sent-back", featured: BASE_FEATURED });
defineScenario({ name: "build-security-finding", title: "A build, the security review's finding", route: "/runs/{run}", seek: "build:security-finding", featured: BASE_FEATURED });
defineScenario({ name: "build-published", title: "A build, just published privately", route: "/runs/{run}", seek: "build:published", featured: { ...BASE_FEATURED, app: IDS.readingList } });
defineScenario({
  name: "build-waiting-on-plan",
  title: "A build waiting for you to agree its plan",
  route: "/runs/{run}",
  seek: "build:waiting-on-plan",
  apply: (w) => w.settings.push({ path: ORG, key: "checkpoint.plan", value: "true" }, { path: `${ORG}/learning`, key: "autonomy", value: "checkpoints" }),
  featured: BASE_FEATURED,
});
defineScenario({
  name: "build-failed",
  title: "A build that did not succeed",
  route: "/runs/{run}",
  seek: "build:failed",
  apply: (w) => {
    const r = w.runs.find((x) => x.run.id === IDS.runBuildReadingList);
    if (r?.playback) r.playback.params = { ...r.playback.params, fail: true };
  },
  featured: BASE_FEATURED,
});
defineScenario({ name: "app-busy", title: "A healthy, busy app", route: "/apps/{app}", featured: BASE_FEATURED }, "app-live");
defineScenario({ name: "app-asleep", title: "An app asleep", route: "/apps/{app}", featured: { ...BASE_FEATURED, app: IDS.courseNotes } });
defineScenario({ name: "app-paused", title: "An app paused: its budget is spent", route: "/apps/{app}", featured: { ...BASE_FEATURED, app: IDS.stockCounter } });
defineScenario({ name: "app-crashed", title: "An app that crashed", route: "/apps/{app}", featured: { ...BASE_FEATURED, app: IDS.shiftRota } });
defineScenario({
  name: "app-update-available",
  title: "An app built on an older Sign-in: an update is available",
  // Court booking's running version was built on Sign-in 1.0, before 1.1 (v17): the owner rebuilds it, estimate first.
  apply: (w) => {
    const a = w.apps.find((x) => x.id === IDS.tableBookings);
    if (a) a.builtWith = { identity: "1.0", data: "1.0", models: "1.0", email: "1.0", webhooks: "1.0", schedules: "1.0", telemetry: "1.0" };
  },
  route: "/apps/{app}",
  featured: BASE_FEATURED,
});
defineScenario({ name: "app-never-measured", title: "An app with nothing measured yet", route: "/apps/{app}", featured: { ...BASE_FEATURED, app: IDS.tutorMatch } });
defineScenario({ name: "employee-memory", title: "An employee with a history", route: "/employees/{employee}", featured: BASE_FEATURED });
defineScenario({ name: "hire-pending", title: "A hire waiting for an answer", route: "/hires/{hire}", featured: BASE_FEATURED });

defineScenario({
  name: "low-credits",
  title: "Credits nearly gone",
  apply: (w) => {
    const o = w.organisations.find((x) => x.slug === ORG);
    if (o) o.balance = 38.4;
    w.notifications = w.notifications.filter((n) => n.kind !== "credits.zero");
  },
  route: "/credits",
  featured: BASE_FEATURED,
});

defineScenario({
  name: "at-overdraft-limit",
  title: "At the overdraft limit: work stopped, apps paused",
  apply: (w) => {
    const o = w.organisations.find((x) => x.slug === ORG);
    if (!o) return;
    o.balance = -(o.ownLimit ?? o.frostauraLimit);
    for (const a of w.apps) if (a.path.startsWith(`${ORG}/`) && a.status !== "failed") Object.assign(a, { running: "paused", status: "stopped", pausedReason: "overdraft", health: "unknown", healthSummary: "Paused: the organisation reached its overdraft limit. A top-up restores it at once." });
    holdLiveRuns(w);
    w.notifications.unshift({ id: uuidFor("notification:overdraft.limit:northwind"), kind: "overdraft.limit", severity: "urgent", title: "The overdraft limit is reached: work has stopped and apps are paused", detail: `The balance is ${o.balance} credits. Nothing is deleted; a top-up restores everything at once.`, scope: ORG, subject: null, createdAt: new Date().toISOString(), read: false, emailedAt: new Date().toISOString(), organisation: ORG });
  },
  route: "/credits",
  featured: BASE_FEATURED,
});

defineScenario({
  name: "budget-spent",
  title: "Technologies has spent its monthly budget",
  apply: (w) => {
    const b = w.budgets.find((x) => x.path === `${ORG}/technologies`);
    const spent = w.spend.filter((s) => s.path.startsWith(`${ORG}/technologies`)).reduce((n, s) => n + s.ai + s.hosting, 0);
    if (b) b.cap = Math.floor(spent);
    const app = w.apps.find((a) => a.id === IDS.tableBookings);
    if (app) Object.assign(app, { running: "paused", status: "stopped", pausedReason: "budget", health: "unknown", healthSummary: "Paused: a monthly budget above it is spent. Raising the budget or the new month restores it." });
    w.notifications.unshift({ id: uuidFor("notification:budget.cap:tech"), kind: "budget.cap", severity: "urgent", title: "Technologies reached its monthly budget", detail: `${Math.floor(spent)} of ${Math.floor(spent)} credits spent in ${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })} at ${ORG}/technologies. Work there stops until the budget is raised or the month turns.`, scope: `${ORG}/technologies`, subject: null, createdAt: new Date().toISOString(), read: false, emailedAt: null, organisation: ORG });
  },
  route: "/credits",
  featured: BASE_FEATURED,
});

defineScenario({ name: "manage-tree", title: "Managing the tree: an archived division, one that cannot be deleted, one that can", route: "/tree?scope=northwind", featured: BASE_FEATURED }, "archived-division");
/**
 * Real data is messier than Northwind: a division with a long name and a dozen projects, some of them named in
 * full sentences, so the chart and Manage are seen with names that run long and columns that run unequal.
 */
defineScenario({
  name: "messy-tree",
  title: "A messy tree: long names, a division with a dozen projects",
  route: "/",
  featured: BASE_FEATURED,
  apply: (w) => {
    const at = new Date().toISOString();
    const division = `${ORG}/community-programmes`;
    w.nodes.push({ id: uuidFor(`node:${division}`), path: division, slug: "community-programmes", name: "Community programmes, outreach and partnerships", level: "division", createdAt: at, stage: null, ideaId: null, note: null });
    const names = [
      "Junior squash ladder and coaching sign-ups for the autumn term",
      "Volunteers",
      "Partner clubs' shared court calendar",
      "Sponsorship tracker",
      "Members' newsletter, written and sent every fortnight",
      "Kit swap",
      "Disability access audit and the changes that follow from it",
      "Tournament draws",
      "Lost property",
      "Coaches' availability",
      "Café loyalty card",
      "Summer camp registrations with medical forms and photo consent",
    ];
    names.forEach((name, i) => {
      const slug = `programme-${i + 1}`;
      w.nodes.push({ id: uuidFor(`node:${division}/${slug}`), path: `${division}/${slug}`, slug, name, level: "project", createdAt: at, stage: i % 3 === 0 ? "planning" : "idea", ideaId: null, note: null });
    });
    const tech = w.nodes.find((n) => n.path === `${ORG}/technologies`);
    if (tech) tech.name = "Technologies and the club's own digital services";
  },
});
/**
 * The real stack's shape (real-stack 1, 6, 9, 36): one live division holding six projects, each one app of the same name,
 * and an engineer pair on each — so two people go by every name, some reporting to the lead and some to no one. Home, its
 * two graphs and Manage are checked against it at every width, since the default world's four divisions hide what one does.
 */
defineScenario({
  name: "one-division",
  title: "One division of six one-app projects, as the real stack has",
  route: "/",
  featured: BASE_FEATURED,
  apply: (w) => {
    const gone = [`${ORG}/learning`, `${ORG}/operations`, `${ORG}/events`];
    const kept = (path: string) => !gone.some((g) => path === g || path.startsWith(`${g}/`));
    w.nodes = w.nodes.filter((n) => kept(n.path));
    w.apps = w.apps.filter((a) => kept(a.path));
    w.spend = w.spend.filter((s) => kept(s.path));
    w.budgets = w.budgets.filter((b) => kept(b.path));
    w.employees = w.employees.filter((e) => kept(e.scope));
    const ids = new Set(w.employees.map((e) => e.id));
    w.trackRecords = w.trackRecords.filter((t) => ids.has(t.employeeId));
    const template = w.apps.find((a) => a.path === `${ORG}/technologies/court-booking/web`);
    const lead = w.employees.find((e) => e.scope === `${ORG}/technologies` && e.role === "Division lead");
    const engineer = w.employees.find((e) => e.scope === `${ORG}/technologies/court-booking` && e.role === "Software engineer");
    if (!template || !lead || !engineer) return;
    const at = new Date().toISOString();
    const names = ["Dive Trip Ready", "Compressor Service Log", "Dive Seat Sheet", "Club Reading List", "Lost and Found", "Gear Locker"];
    names.forEach((name, i) => {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const path = `${ORG}/technologies/${slug}`;
      w.nodes.push({ id: uuidFor(`node:${path}`), path, slug, name, level: "project", createdAt: at, stage: "live", ideaId: null, note: null });
      w.nodes.push({ id: uuidFor(`node:${path}/web`), path: `${path}/web`, slug: "web", name, level: "app", createdAt: at, stage: null, ideaId: null, note: null });
      const visits = [42, 7, 118, 3, 0, 19][i] ?? 0;
      w.apps.push({
        ...structuredClone(template),
        id: uuidFor(`app:${path}/web`),
        path: `${path}/web`,
        name,
        access: "private",
        endUsers: 0,
        running: i % 3 === 0 ? "always-on" : "asleep",
        telemetry: template.telemetry ? { ...template.telemetry, visitsToday: visits } : null,
      });
      w.spend.push({ path: `${path}/web`, ai: [12.4, 1.65, 33.1, 0.4, 0, 8.25][i] ?? 0, hosting: 0.6 });
      // A pair on every project, alike in name across projects: the first three pairs report to the lead, the rest to no one.
      for (const [key, who, role] of [["engineer", "Theo", "Software engineer"], ["qa", "Nadia", "QA engineer"]] as const) {
        const id = uuidFor(`employee:${path}:${key}`);
        w.employees.push({ ...structuredClone(engineer), id, name: who, role, scope: path, reportsTo: i < 3 ? { id: lead.id, name: lead.name } : null, jobDescription: { ...engineer.jobDescription, scope: path, mandate: `Look after ${name}.` } });
        const record = w.trackRecords.find((t) => t.employeeId === engineer.id);
        if (record) w.trackRecords.push({ ...structuredClone(record), employeeId: id });
      }
    });
  },
});
defineScenario({ name: "account", title: "Your account: passkeys and roles", route: "/account", featured: BASE_FEATURED });
defineScenario({ name: "employee-released", title: "An employee who was let go", route: "/employees/{employee}", featured: { ...BASE_FEATURED, employee: uuidFor(`employee:${ORG}/operations/stock-counter:engineer`) } }, "employee-let-go");
defineScenario({ name: "two-organisations", title: "A person in two organisations", route: "/", persona: "two-organisations", featured: BASE_FEATURED });
defineScenario({ name: "screening-offline", title: "God mode with no model to screen a new organisation", apply: (w) => (w.modelsOffline = true), route: "/operator", persona: "operator", featured: BASE_FEATURED });
defineScenario({ name: "god-mode", title: "God mode: every organisation", route: "/operator", persona: "operator", featured: BASE_FEATURED });

// ---------------------------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------------------------

export interface Persona {
  name: string;
  title: string;
  /** Who is signed in, or null. */
  userId: string | null;
  /** Edits the world for this persona (after the scenario). */
  apply?: (world: World) => void;
  /** Who this persona is when they open a hosted app. */
  visitor?: "member" | "member-without-access" | "invited" | "end-user" | "signed-out";
}

export const PERSONAS = new Map<string, Persona>();
const PERSONA_ALIASES = new Map<string, string>();

export function definePersona(p: Persona, ...aliases: string[]) {
  PERSONAS.set(p.name, p);
  for (const a of aliases) PERSONA_ALIASES.set(a, p.name);
}

export function personaNamed(name: string): Persona | undefined {
  return PERSONAS.get(PERSONA_ALIASES.get(name) ?? name);
}

definePersona({ name: "owner", title: `${PEOPLE.owner.displayName} · Owner`, userId: PEOPLE.owner.id }, "assistant", "host-admin");
definePersona({ name: "admin", title: `${PEOPLE.admin.displayName} · Admin`, userId: PEOPLE.admin.id });
definePersona({ name: "builder", title: `${PEOPLE.builder.displayName} · Builder`, userId: PEOPLE.builder.id });
definePersona({ name: "viewer", title: `${PEOPLE.viewer.displayName} · Viewer`, userId: PEOPLE.viewer.id, visitor: "member" });
definePersona({ name: "division-admin", title: `${PEOPLE.divisionAdmin.displayName} · Admin of Technologies`, userId: PEOPLE.divisionAdmin.id, visitor: "member-without-access" });
definePersona({ name: "operator", title: `${PEOPLE.operator.displayName} · FrostAura operator`, userId: PEOPLE.operator.id, visitor: "member-without-access" });
definePersona({ name: "two-organisations", title: `${PEOPLE.twoOrganisations.displayName} · in Northwind and Quayside Bakery`, userId: PEOPLE.twoOrganisations.id, visitor: "member" }, "two-orgs");
definePersona({ name: "invited", title: `${PEOPLE.invited.displayName} · invited, not yet registered`, userId: null, visitor: "invited" });
definePersona({ name: "end-user", title: "An end user of a shared app", userId: null, visitor: "end-user" });
definePersona({ name: "signed-out", title: "Signed out", userId: null, visitor: "signed-out" });
definePersona({
  name: "first-run",
  title: "Signed in on a fresh install, no organisation yet",
  userId: uuidFor("user:kit"),
  apply: (w) => {
    emptyWorld(w);
    w.users.push({ id: uuidFor("user:kit"), displayName: "Kit Marlow", email: "kit@northwind.example", passkeys: 1, isOperator: false, invitation: null });
    w.device = [uuidFor("user:kit")];
  },
});

/** Build a world for a scenario (or a `+` list of them) and a persona. */
export function buildWorld(scenario: string, persona: string): { world: World; scenarios: Scenario[]; persona: Persona } {
  const names = scenario.split("+").map((s) => s.trim()).filter(Boolean);
  const list = (names.length ? names : ["default"]).map((n) => scenarioNamed(n)).filter((s): s is Scenario => !!s);
  if (list.length === 0) list.push(SCENARIOS.get("default") as Scenario);
  const chosen = personaNamed(persona) ?? personaNamed(list.find((s) => s.persona)?.persona ?? "owner") ?? (PERSONAS.get("owner") as Persona);
  const world = defaultWorld(scenario, chosen.name);
  for (const s of list) s.apply?.(world);
  chosen.apply?.(world);
  world.sessionUserId = chosen.userId && world.users.some((u) => u.id === chosen.userId) ? chosen.userId : null;
  return { world, scenarios: list, persona: chosen };
}

/** The route a scenario list opens on, with its featured things filled in. */
export function resolveRoute(route: string, scenarios: Scenario[]): string {
  const featured: Featured = Object.assign({}, BASE_FEATURED, ...scenarios.map((s) => s.featured ?? {}));
  return route.replace(/\{(idea|run|app|employee|hire)\}/g, (_m, key: keyof Featured) => featured[key] ?? "");
}

