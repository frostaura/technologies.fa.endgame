import { api, installTransport } from "@/store/api";
import { makeStore, type AppStore } from "@/store";
import { navigate } from "@/lib/router";
import { createControlPlane } from "./server";
import { clock, jump, seek, setClock, tick } from "./server/engine";
import { answerApproval } from "./server/routes/work";
import { WORLD_VERSION, type World } from "./server/world";
import { PERSONAS, buildWorld, resolveRoute, type Persona, type Scenario } from "./world/scenarios";
import "./world/scenarios.s2";
// Scenarios kept per flow file. Imported here, after scenarios.ts has run: they call its defineScenario.
import "./world/scenarios.s1";
import "./world/scenarios.s3";
import "./world/scenarios.s4";
import "./world/scenarios.s5";
import "./world/scenarios.verdicts";
import "./world/scenarios.talk";
import { installDevice } from "./device";
import { pristine } from "./pristine";

/**
 * The demo's host: it owns the world, plugs the fake control plane into the console's transport
 * seam, moves the clock, saves the world to sessionStorage while the page is open, and tells the
 * console's cache what changed so open screens refresh as they would on the live stack.
 */

const KEY = "endgame-demo:world";
export const DEMO_BASE = "https://endgame.demo.invalid/api";
/** The platform's address in the story world, as its apps' addresses already are. */
export const DEMO_ORIGIN = "https://endgame.example";

interface Saved {
  version: number;
  scenario: string;
  persona: string;
  world: World;
}

export interface Session {
  scenario: string;
  persona: string;
  scenarios: Scenario[];
  personaInfo: Persona;
}

let world: World;
let session: Session;
let store: AppStore;
const listeners = new Set<() => void>();

export function getWorld(): World {
  return world;
}

export function getSession(): Session {
  return session;
}

export function getStore(): AppStore {
  return store;
}

export function onHostChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function save() {
  try {
    const saved: Saved = { version: WORLD_VERSION, scenario: session.scenario, persona: session.persona, world: { ...world, changed: [] } };
    sessionStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // A private window or blocked storage: the demo still works, it just forgets on reload.
  }
}

function load(scenario: string, persona: string): World | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (saved.version !== WORLD_VERSION || saved.scenario !== scenario || saved.persona !== persona) return null;
    return { ...saved.world, changed: [] };
  } catch {
    return null;
  }
}

/** Requests the fake control plane is still answering (each takes its latency). */
let inFlight = 0;

/** Whether the console is still waiting on the fake control plane. */
export function answering(): boolean {
  return inFlight > 0;
}

/**
 * Held answers: while set, every request the console makes waits unanswered, so a passing moment
 * a step teaches ("Starting research…", "Signing in…", a skeleton) stays on screen for it. Set by
 * the academy's `clock { hold: true }`; let go by `clock { release: true }` and by the next step
 * (`bridge.ts`), when every held request is answered in order.
 */
let held: { promise: Promise<void>; release: () => void } | null = null;
export function holdAnswers(on: boolean) {
  if (on && !held) {
    let release: () => void = () => undefined;
    const promise = new Promise<void>((r) => {
      release = r;
    });
    held = { promise, release };
  } else if (!on && held) {
    held.release();
    held = null;
  }
}
export function holdingAnswers(): boolean {
  return held !== null;
}
/** Settles when held answers are let go (at once when none are held). */
export function answersReleased(): Promise<void> {
  return held?.promise ?? Promise.resolve();
}

let pending = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** Invalidate the console's cache for what changed, a little later and once, as polling would. */
function changed(tags: string[]) {
  for (const t of tags) pending.add(t);
  if (tags.length) save();
  if (flushTimer || pending.size === 0) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const list = [...pending];
    pending = new Set();
    store.dispatch(api.util.invalidateTags(list as never));
    for (const l of listeners) l();
  }, 120);
}

/** Start a world for a scenario and persona; `fresh` ignores a saved one. */
function begin(scenario: string, persona: string, fresh: boolean) {
  const built = buildWorld(scenario, persona);
  const restored = fresh ? null : load(scenario, built.persona.name);
  world = restored ?? built.world;
  session = { scenario, persona: built.persona.name, scenarios: built.scenarios, personaInfo: built.persona };
  if (!restored) {
    const target = [...built.scenarios].reverse().find((s) => s.seek !== undefined)?.seek;
    if (target !== undefined) seekTo(target, OPENED_AGO_MS);
  }
  save();
}

/**
 * A scenario opens on its moment as it was found: reached a minute and a half before the page opened, so a card waiting
 * there reads a wait of minutes, as the conversation scenarios' stories end (`scenarios.talk.ts`).
 */
const OPENED_AGO_MS = 90_000;
/** An Academy step's jump lands a moment ago: what it shows happened as the learner moved on. */
const JUST_NOW_MS = 1_000;

/**
 * Jump to a named moment, or by script milliseconds. The jump keeps its own clock (`jump`): each event it makes is dated at
 * its script time, laid down so the moment jumped to fell `ago` before now, so work and waits are timed from when they
 * happened in the story, never from the page's opening.
 */
export function seekTo(target: string | number, ago = JUST_NOW_MS) {
  jump(
    world,
    (j) => {
      if (typeof target === "number") {
        // Script milliseconds: every live run moves forward by that much, in steps so approvals stop them.
        const was = { ...clock };
        Object.assign(clock, { playing: true, speed: 1 });
        for (let left = target; left > 0; left -= 250) {
          tick(world, Math.min(250, left));
          j.pass(Math.min(250, left));
        }
        Object.assign(clock, was);
      } else {
        seek(world, target, (w, id) => answerApproval(w, id, "approve", w.users.find((u) => u.id === w.sessionUserId)?.displayName ?? "demo"), j);
      }
    },
    ago,
  );
  changed(["Tree", "Run", "Idea", "App", "Credits", "Notifications", "Employee", "Tasks", "Versions"]);
}

/** The route a scenario opens on, unless the address already names one. */
export function startRoute(): string {
  const route = [...session.scenarios].reverse().find((s) => s.route)?.route ?? "/";
  return resolveRoute(route, session.scenarios);
}

export function resolve(route: string): string {
  return resolveRoute(route, session.scenarios);
}

export function startHost(params: URLSearchParams): AppStore {
  const scenario = params.get("scenario") ?? "default";
  const persona = params.get("persona") ?? "";
  begin(scenario, persona, false);
  const cp = createControlPlane({ base: DEMO_BASE, world: () => world, afterChange: changed, latency: (method) => (method === "GET" ? 90 + Math.floor(Math.random() * 120) : 380 + Math.floor(Math.random() * 200)) });
  // Every address the console prints is the demo world's own host, never the page's (a static site's origin is no Endgame address).
  installTransport({
    base: cp.base,
    fetch: async (input, init) => {
      inFlight += 1;
      try {
        if (held) await held.promise;
        return await cp.fetch(input, init);
      } finally {
        inFlight -= 1;
      }
    },
    publicOrigin: DEMO_ORIGIN,
  });
  Object.defineProperty(window, "EventSource", { value: cp.EventSource, configurable: true, writable: true });
  installDevice(() => world.users.filter((u) => u.passkeys > 0 && world.device.includes(u.id)).map((u) => ({ id: u.id, label: `${u.displayName} · ${u.email}` })));
  store = makeStore();
  // An outage that lasts until the person acts (`untilClick`) ends at their first click after it failed.
  document.addEventListener(
    "click",
    () => {
      for (const o of world.outages ?? []) if (o.untilClick && (o.served ?? 0) > (o.skip ?? 0)) o.clicked = true;
    },
    true,
  );
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(1000, now - last);
    last = now;
    tick(world, dt);
    const tags = world.changed.splice(0);
    if (tags.length) changed(tags);
  }, 100);
  return store;
}

/** Switch persona and/or scenario. A new scenario is a new world; a persona alone keeps it. */
export function goto(next: { route?: string; persona?: string; scenario?: string }) {
  const scenario = next.scenario ?? session.scenario;
  // With no persona named, whoever is signed in now (they may have signed in since) stays signed in.
  const current = [...PERSONAS.values()].find((p) => p.userId !== null && p.userId === world.sessionUserId)?.name;
  const persona = next.persona ?? current ?? session.persona;
  if (scenario !== session.scenario || persona !== session.persona) {
    if (scenario !== session.scenario) {
      // A new world is a first visit to it: nothing kept from the one before.
      pristine();
      begin(scenario, persona, true);
    }
    else {
      const built = buildWorld(scenario, persona);
      // The persona's own edits first: a persona may bring the person it signs in as (first-run, no-role).
      built.persona.apply?.(world);
      world.sessionUserId = built.persona.userId && world.users.some((u) => u.id === built.persona.userId) ? built.persona.userId : null;
      world.entered = [];
      session = { ...session, persona: built.persona.name, personaInfo: built.persona };
      save();
    }
    store = makeStore();
  }
  const url = new URL(window.location.href);
  url.searchParams.set("scenario", session.scenario);
  url.searchParams.set("persona", session.persona);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  navigate(resolve(next.route ?? startRoute()), { replace: true });
  for (const l of listeners) l();
}

export function reset() {
  pristine();
  begin(session.scenario, session.persona, true);
  store = makeStore();
  setClock({ playing: true, speed: 1 });
  navigate(startRoute(), { replace: true });
  for (const l of listeners) l();
}

/** A sleeping app woke on a visit: it is awake and the visit is counted. */
export function markWoken(appId: string) {
  const app = world.apps.find((a) => a.id === appId);
  if (!app) return;
  Object.assign(app, { running: "awake", status: "running", healthSummary: "Awake; it sleeps again after its idle time." });
  if (app.telemetry) app.telemetry.visitsToday += 1;
  changed(["App", "Tree"]);
}

/** Someone the app was shared with registered at it. */
export function registerShare(appId: string, email: string) {
  const share = world.shares.find((s) => s.appId === appId && s.email === email);
  const app = world.apps.find((a) => a.id === appId);
  if (!share || share.registered || !app) return;
  share.registered = true;
  app.endUsers += 1;
  changed(["Shares", "App"]);
}

/** The console session ends (a member signed out at an app on the platform's host): the console asks again who is signed in. */
export function endConsoleSession() {
  world.sessionUserId = null;
  world.entered = [];
  changed(["Me", "Tree", "Credits"]);
}
