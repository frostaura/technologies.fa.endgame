import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Every academy step script (src/academy/scripts) played against the built demo, as the academy
 * plays it — goto, then per step goto, clock, act, highlight — on BOTH of the consoles the academy
 * frames: a laptop's (1280 × 800, every desktop and tablet window) and a phone's (390 × 640, a
 * phone held either way). Every step of every script, and of every variation ("What else can
 * happen"), is held, at both sizes, to:
 *
 * - it plays: no action errors, a highlight finds what it names (unless allow-listed, below), and a
 *   text spotlight rings what its words name — not a control that deletes or ends something the
 *   step does not name, not a match inside a longer word;
 * - (a) the phone reaches the step's screen exactly as the laptop does: the same address;
 * - (b) a ring is drawn, whole and inside the console, unless the step says it has nothing to ring
 *   (`highlight.none`, with its reason);
 * - (c) nothing is written over the console: no caption bubble (the academy sets a step's words in
 *   a strip under its frame);
 * - (d) it is not the step before again: a step may ring the same thing as the one before only to
 *   say something new about it (its caption differs); the same ring with the same caption fails;
 * - (e) the ring holds what the step names, whole, and its line runs through no words or controls
 *   (a ring that stops on a title's second line reads as a strike-through);
 * - (f) no bar of the console (its header, a phone's bottom bar) is drawn over the ring, and the
 *   step's number hangs on its ring, never apart from it;
 * - (g) the ring is not parked at the foot of the console with what it introduces hidden below:
 *   where its view has more below it, the ring's top is in the upper 60 % of the visible console
 *   and its foot clear of the console's foot (visual review 5, frame #8);
 * - (h) the step's number, measured on the page itself, sits on no words and no control (frame #12),
 *   and never shows without its ring (frame #13);
 * - (i) what the caption quotes is on the screen: each “quoted” phrase of the step's note can be read
 *   in the console when the step ends (frame #14, #16: captions describing a state not shown);
 * - (j) every ring carries its number (visual review 6, frame #2: 71 of 172 phone rings had none); a
 *   region that is the whole screen is ringed by nothing (frame #5), and says so (`whole`);
 * - (k) the number hangs at a corner of its ring (within 12 px), never inside it, and stays there while
 *   the console scrolls under them — ring and number move as one (visual review 8, frame #2, #3, #5);
 * - (m) the ring is on what the caption is about: a ring round a control holds no other control (TALK-23
 *   step 1 rang two header icons), and a ring holding a whole form while its caption names one of its
 *   fields fails (PPL-03 step 1 rang the form for "the name is optional") — final review A3, F6;
 * - (n) a passing state the step rings ("Inviting…") is still what the ringed thing reads when the ring is
 *   read: a caption never describes a moment the console has already passed (final review A1, A2, F7);
 * - (o) round a tab of the phone's bottom bar, the number hangs outside the ring, never on the tab beside its
 *   own count (final review A6, F2: "1" by the bell's "7").
 *
 * And, embedded in a page as the academy embeds it, at a phone's and a tablet's width, the lessons
 * whose console brings things into view by itself never scroll that page (frame #3).
 *
 * And, without playing anything, each script's caption is held to its flow step: a step whose ring
 * names words that the flow's step before or after quotes, and its own step does not, is off by one
 * (the caption beside step N would describe step N + 1).
 *
 * At run time a highlight that finds nothing goes unlit so a lesson never breaks in front of a
 * learner; here it fails, naming flow, step and size, unless tests-demo/academy-allowlist.json lists
 * it with a reason (`{ flow, step, reason, variation?, size? }`); an allow-listed step that passes
 * fails too, so the list stays true.
 *
 * A step is one moment however it is reached: for the flows in SAME_MOMENT the script is played a
 * second time (on the laptop's console), caught up step by step, and each step's state
 * (`endgameDemo.state()`) must equal the state the live play left.
 *
 * `ACADEMY_FLOWS=ID,PPL` plays only the scripts whose flow id starts with one of those prefixes.
 */

/** The flows held to "a step is one moment" (the identity flows first: their passkey sheet used to race a timer). */
const SAME_MOMENT = ["ID-"];

/** The two consoles the academy's frame draws, at their fixed sizes (src/academy/src/theme/tokens.ts `CONSOLE`). */
const SIZES = [
  { name: "laptop", width: 1280, height: 800 },
  { name: "phone", width: 390, height: 640 },
] as const;

interface Highlight {
  selector?: string;
  testId?: string;
  text?: string;
  label?: string;
  note?: string;
  region?: true;
  none?: string;
}
interface Step {
  step: number;
  kind: string;
  goto?: string;
  /** From this step on, someone else is signed in to the same world. */
  persona?: string;
  /** From this step on, another world: its goto opens in this scenario. */
  scenario?: string;
  clock?: Record<string, unknown>;
  act?: unknown[];
  highlight?: Highlight;
  note?: string;
}
interface StepScript {
  flow: string;
  persona: string;
  scenario: string;
  start: string;
  device?: "phone";
  steps: Step[];
  variations?: { title: string; persona: string; scenario: string; start: string; steps: Step[] }[];
}
interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface RingState {
  /** The subject is the whole screen (a region filling the view): no ring is drawn, by design. */
  whole?: boolean;
  /** What is actually drawn, read from the page. */
  drawn?: { ring: boolean; marker: boolean };
  /** How far the view the ringed thing scrolls in could still scroll down. */
  more?: number;
  shown: boolean;
  ring: Box | null;
  visible: Box | null;
  /** What the step named, as the ring measured it. */
  named: Box | null;
  /** The words and controls the ring's line runs through. */
  crossed: Box[];
  /** Where the step's number is drawn. */
  marker: Box | null;
  /** The fixed or sticky bars found under the ring's drawn line. */
  under: string[];
  /** The part of the console the named thing can be seen in (the view less its bars, its scroll area). */
  clip: Box | null;
}

const only = (process.env.ACADEMY_FLOWS ?? "")
  .split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const wanted = (flow: string) => only.length === 0 || only.some((p) => flow === p || flow.startsWith(p.endsWith("-") ? p : `${p}-`));

const dir = path.join(import.meta.dirname, "..", "..", "academy", "scripts");
const scripts: StepScript[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as StepScript)
  .filter((s) => wanted(s.flow))
  .filter((s) => [s, ...(s.variations ?? [])].some((v) => v.steps.some((st) => st.kind === "demo")));
const allow = (JSON.parse(readFileSync(path.join(import.meta.dirname, "academy-allowlist.json"), "utf8")) as { entries: { flow: string; variation?: number; step: number; size?: string; reason: string }[] }).entries;
const allowed = (flow: string, step: number, size: string, variation?: number) => allow.find((a) => a.flow === flow && a.step === step && a.variation === variation && (a.size === undefined || a.size === size));


test("reads the academy's step scripts", () => {
  expect(scripts.length).toBeGreaterThan(only.length ? 0 : 5);
  for (const a of allow) expect(a.reason.length, `${a.flow} step ${a.step} needs a reason`).toBeGreaterThan(10);
  // Every step a demo script plays says what it is about: a target, or `none` with its reason.
  const unmarked = scripts.flatMap((s) => [s, ...(s.variations ?? [])].flatMap((v, i) => v.steps.filter((st) => st.kind === "demo" && !st.highlight).map((st) => `${s.flow}${i ? ` variation ${i}` : ""} step ${st.step}`)));
  expect(unmarked, "demo steps with no highlight and no `none` marker").toEqual([]);
});

/** Each flow's numbered steps, as `docs/flows` writes them (continuation lines included): what the Steps list beside the console shows. */
function flowSteps(): Map<string, Map<number, string>> {
  const docs = path.join(import.meta.dirname, "..", "..", "..", "docs", "flows");
  const out = new Map<string, Map<number, string>>();
  for (const file of readdirSync(docs).filter((f) => /^0\d.*\.md$/.test(f))) {
    let flow: Map<number, string> | null = null;
    let inSteps = false;
    let step = 0;
    for (const line of readFileSync(path.join(docs, file), "utf8").split("\n")) {
      const head = /^###\s+([A-Z]+-\d+)\b/.exec(line);
      if (head?.[1]) {
        flow = new Map();
        out.set(head[1], flow);
        inSteps = false;
        step = 0;
        continue;
      }
      if (!flow) continue;
      if (/^- \*\*Steps:\*\*/.test(line)) {
        inSteps = true;
        continue;
      }
      if (/^- \*\*/.test(line) || /^#/.test(line)) inSteps = false;
      if (!inSteps) continue;
      // A step is a numbered item, or a bullet where a flow lists its steps unnumbered; deeper lines belong to it.
      const n = /^ {2}(\d+)\.\s/.exec(line);
      if (n?.[1]) step = Number(n[1]);
      else if (/^ {2}- /.test(line)) step += 1;
      if (step) flow.set(step, `${flow.get(step) ?? ""} ${line}`);
    }
  }
  return out;
}

/** Words compared as a reader compares them: quotes, emphasis and spacing set aside. */
const plainWords = (s: string) => s.toLowerCase().replace(/[“”"‘’'`*_]/g, "").replace(/\s+/g, " ").trim();

test("every script's caption is about its own flow step, never the one before or after", () => {
  const flows = flowSteps();
  const off: string[] = [];
  for (const s of scripts) {
    const steps = flows.get(s.flow);
    if (!steps) continue;
    for (const st of s.steps) {
      const words = st.highlight?.text ? plainWords(st.highlight.text) : "";
      if (words.length < 6) continue;
      const has = (n: number) => plainWords(steps.get(n) ?? "").includes(words);
      if (has(st.step)) continue;
      // A step that types into or presses what it rings is about that control, whatever its words.
      const acted = JSON.stringify(st.act ?? []);
      if (acted.includes(JSON.stringify(st.highlight?.text))) continue;
      const other = [st.step + 1, st.step - 1].find(has);
      if (other) off.push(`${s.flow} step ${st.step} rings “${st.highlight?.text}”, which flow step ${other} names and step ${st.step} does not: its caption is off by one`);
    }
  }
  expect(off).toEqual([]);
});

/** A script, or one of its variations (numbered from 1), as one thing to play. */
const plays = scripts.flatMap((s) => [
  { script: s, variation: undefined as number | undefined, name: `${s.flow} plays on both consoles (${s.persona}, ${s.scenario})` },
  ...(s.variations ?? []).map((v, i) => ({ script: { ...s, ...v, variations: undefined }, variation: i + 1, name: `${s.flow} variation ${i + 1} "${v.title}" plays on both consoles (${v.persona}, ${v.scenario})` })),
]).filter((p) => p.script.steps.some((st) => st.kind === "demo"));

const near = (a: Box | null, b: Box | null, px = 4) => !!a && !!b && Math.abs(a.left - b.left) <= px && Math.abs(a.top - b.top) <= px && Math.abs(a.right - b.right) <= px && Math.abs(a.bottom - b.bottom) <= px;
const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
const holdsBox = (outer: Box, inner: Box, slack = 2) => outer.left <= inner.left + slack && outer.top <= inner.top + slack && outer.right >= inner.right - slack && outer.bottom >= inner.bottom - slack;
/** The least room a ring keeps from the edge of its view (the demo's `EDGE_MIN`, frame F12). */
const EDGE_INSET = 8;
/**
 * The ring holds what the step names, give or take `slack` on each side — except a side where the ring stands at the
 * view's least inset (`EDGE_INSET` in from the edge, a pixel either way): a subject touching the frame's edge cannot
 * be held from further in, so there, and only there, the ring may sit inside it by that inset.
 */
const ringAround = (ring: Box, named: Box, view: Box, slack = 6) => {
  const atEdge = (ringSide: number, viewSide: number) => Math.abs(Math.abs(ringSide - viewSide) - EDGE_INSET) <= 1;
  return (ring.left <= named.left + slack || (atEdge(ring.left, view.left) && ring.left <= named.left + EDGE_INSET + 1))
    && (ring.top <= named.top + slack || (atEdge(ring.top, view.top) && ring.top <= named.top + EDGE_INSET + 1))
    && (ring.right >= named.right - slack || (atEdge(ring.right, view.right) && ring.right >= named.right - EDGE_INSET - 1))
    && (ring.bottom >= named.bottom - slack || (atEdge(ring.bottom, view.bottom) && ring.bottom >= named.bottom - EDGE_INSET - 1));
};
const intersectBox = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
/**
 * Most of the screen, as the demo's `wholeView` judges it against the console less its bars (about 120 px of a
 * phone's or a laptop's height): over half the console's area, or taller than most of it.
 */
const bigSubject = (named: Box, view: Box) => named.bottom - named.top > 0.62 * (view.bottom - view.top - 120) || area(intersectBox(named, view)) > 0.5 * area(view);
const touching = (a: Box, b: Box, px = 4) => a.left - px < b.right && a.right + px > b.left && a.top - px < b.bottom && a.bottom + px > b.top;

function caller(page: Page) {
  return (op: string, ...args: unknown[]) =>
    page.evaluate(async ([o, a]) => (window as unknown as { endgameDemo: Record<string, (...x: unknown[]) => unknown> }).endgameDemo[o as string]?.(...(a as unknown[])), [op, args] as const);
}

for (const { script, variation, name } of plays) {
  test(name, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    const call = caller(page);
    /** What this play's checks counted: kept on the test (its "steps" annotation), so a run's totals add up across workers and shards. */
    const counted = { steps: 0, rings: 0, marked: 0, routes: 0 };
    const failures: string[] = [];
    const passedButAllowed: string[] = [];
    /** Per size, per step: the address the step ended on. */
    const routes: Record<string, Record<number, string>> = {};
    /** Per size, per step: what failed there (null when it passed); the allow-list is applied once both sizes have played. */
    const results: Record<string, Record<number, string | null>> = {};
    const live: Record<number, string> = {};
    const demoSteps = script.steps.filter((s) => s.kind === "demo");
    const sizes = SIZES.filter((s) => script.device !== "phone" || s.name === "phone");

    for (const size of sizes) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`/technologies.fa.endgame/demo/index.html?embed=1`);
      await page.waitForFunction(() => "endgameDemo" in window);
      // A fresh world for each console: the world is kept in the tab's storage, and the laptop's play
      // has already changed it (an app deleted, a run started again).
      await call("reset");
      await call("goto", { route: script.start, persona: script.persona, scenario: script.scenario });
      const here: Record<number, string> = {};
      routes[size.name] = here;
      const outcome: Record<number, string | null> = {};
      results[size.name] = outcome;
      let previous: { ring: Box | null; note: string | undefined } | null = null;
      for (const step of demoSteps) {
        let failed: string | null = null;
        const marker = step.step;
        try {
          if (step.goto) await call("goto", { route: step.goto, ...(step.persona ? { persona: step.persona } : {}), ...(step.scenario ? { scenario: step.scenario } : {}) });
          if (step.clock) await call("clock", step.clock);
          // The laptop plays each step as the learner watches it; the phone catches up to it, as a
          // link straight to a step does — a step is one moment however it is reached.
          if (step.act) await call("act", step.act, size.name === "phone");
          if (step.highlight && (await call("highlight", { ...step.highlight, marker })) === false) failed = `the highlight ${JSON.stringify(step.highlight)} found nothing on screen`;
          else if (step.highlight?.text) {
            const seen = (await call("inspect", { text: step.highlight.text })) as { found: boolean; tag?: string; text?: string; exact?: boolean; wholeWords?: boolean; destructive?: boolean };
            if (seen.found && seen.destructive && !seen.exact) failed = `the highlight "${step.highlight.text}" rang the ${seen.tag} "${seen.text}", a control that deletes or ends something the step does not name`;
            else if (seen.found && !seen.wholeWords) failed = `the highlight "${step.highlight.text}" matched only part of a word, in the ${seen.tag} "${seen.text}"`;
          }
        } catch (e) {
          failed = `an action failed: ${(e instanceof Error ? e.message : String(e)).split("\n")[0] ?? ""}`;
        }
        counted.steps += 1;
        // The address once what the step started has been answered (a delete, then home): a
        // caught-up play reaches its spotlight before the control plane has.
        let state = (await call("state")) as { route: string; answering: boolean };
        for (let i = 0, still = 0; i < 30 && (state.answering || still < 2); i++) {
          await page.waitForTimeout(100);
          const again = (await call("state")) as { route: string; answering: boolean };
          still = !again.answering && again.route === state.route ? still + 1 : 0;
          state = again;
        }
        here[step.step] = state.route;
        // The ring as the learner sees it a moment later: drawn and still (two reads 150 ms apart agree) — waited for
        // on that state, up to 6 s, so a machine under load does not fail a step whose ring is merely late.
        let ring = (await call("ring")) as RingState;
        for (let i = 0; i < 40 && !step.highlight?.none; i++) {
          await page.waitForTimeout(150);
          const again = (await call("ring")) as RingState;
          const still = again.shown && ring.shown && near(again.visible, ring.visible, 1);
          ring = again;
          if (still) break;
        }
        const note = step.highlight?.note ?? step.note;
        if (!failed && !step.highlight?.none) {
          const view: Box = { left: 0, top: 0, right: size.width, bottom: size.height };
          // (b) a ring, drawn, whole, and inside the console.
          if (ring.whole && step.highlight?.region) counted.rings += 1;
          else if (!ring.shown || !ring.ring || !ring.visible) failed = `no ring is drawn (what it names is out of view or covered)`;
          else if (ring.visible.left < view.left - 1 || ring.visible.top < view.top - 1 || ring.visible.right > view.right + 1 || ring.visible.bottom > view.bottom + 1) failed = `the ring runs outside the console (${JSON.stringify(ring.visible)})`;
          // (F12) a ring rung whole keeps its least room from the frame's edge: never on it, never hugging it.
          else if (ring.visible.left === ring.ring.left && ring.visible.left < view.left + EDGE_INSET - 1) failed = `the ring hugs the console's left edge (${Math.round(ring.visible.left)} px in)`;
          else if (ring.visible.right === ring.ring.right && ring.visible.right > view.right - EDGE_INSET + 1) failed = `the ring hugs the console's right edge (${Math.round(view.right - ring.visible.right)} px in)`;
          else if (ring.visible.top === ring.ring.top && ring.visible.top < view.top + EDGE_INSET - 1) failed = `the ring hugs the console's top edge (${Math.round(ring.visible.top)} px in)`;
          else if (ring.visible.bottom === ring.ring.bottom && ring.visible.bottom > view.bottom - EDGE_INSET + 1) failed = `the ring hugs the console's bottom edge (${Math.round(view.bottom - ring.visible.bottom)} px in)`;
          else if (area(ring.visible) < 0.85 * area(ring.ring)) failed = `only part of the ring shows (${Math.round((100 * area(ring.visible)) / area(ring.ring))}%): what it rings is cut by the edge of its scroll area`;
          // (e) the ring holds what it names, whole, with room: its line never runs through words.
          // (a subject the width of the console is ringed just inside its edge: a few pixels in, never more)
          // A subject that is most of the screen is ringed by its first part, inside it (frame #4, #5): the ring is then owed to lie on it, not to hold it.
          else if (ring.named && bigSubject(ring.named, view) && area(intersectBox(ring.visible, ring.named)) < 0.5 * area(ring.visible)) failed = `the ring (${JSON.stringify(ring.ring)}) is not on the part of what the step names (${JSON.stringify(ring.named)})`;
          else if (ring.named && !bigSubject(ring.named, view) && holdsBox(ring.clip ?? view, ring.named, 0) && !ringAround(ring.ring, ring.named, ring.clip ?? view)) failed = `the ring (${JSON.stringify(ring.ring)}) does not hold what the step names (${JSON.stringify(ring.named)})`;
          else if (ring.crossed.length) failed = `the ring's line runs through ${ring.crossed.length} line(s) of words or controls, first at ${JSON.stringify(ring.crossed[0])}`;
          // (f) no bar of the console stands over the ring, and its number hangs on it.
          else if (ring.under.length) failed = `the ring is drawn over the console's ${ring.under.join(", ")}`;
          else if (ring.marker && !touching(ring.marker, ring.visible, 8)) failed = `the step's number (${JSON.stringify(ring.marker)}) is drawn apart from its ring (${JSON.stringify(ring.visible)})`;
          // (j) no ring without its number.
          else if (!ring.marker || !ring.drawn?.marker) failed = `the ring carries no number`;
          // (d) not the step before again.
          else if (previous && near(previous.ring, ring.visible) && previous.note === note) failed = `the same ring and caption as the step before`;
          // Judged against the console's view under its top bar: a list clipped short inside the page (a run's part) is not the view the learner reads.
          else if (ring.more && parked(ring.visible, { ...view, top: (ring.clip ?? view).top, bottom: Math.max((ring.clip ?? view).bottom, view.bottom - 72) }, ring.more)) failed = `the ring is parked low in the console (${Math.round(ring.visible.top)}–${Math.round(ring.visible.bottom)} of ${Math.round((ring.clip ?? view).top)}–${Math.round((ring.clip ?? view).bottom)}) with what it introduces hidden below`;
          else counted.rings += 1;
        }
        // (h) the number, measured on the page: on nothing, at its ring's corner, and never without its ring.
        if (!failed) failed = await markerProblem(page);
        // (k) the ring and its number move as one: scrolled under them, they stay together in the very next frames (frame #3).
        if (!failed && !step.highlight?.none) failed = await apartWhileScrolling(page);
        // (i) what the caption quotes is on screen.
        if (!failed && note) {
          // A control the step itself pressed (and so left behind) is not owed to the screen.
          const pressed = JSON.stringify(step.act ?? []).toLowerCase();
          const missing = (await unseenQuotes(page, note)).filter((q) => !pressed.includes(JSON.stringify(q.toLowerCase())));
          if (missing.length) failed = `the caption quotes ${missing.map((q) => `“${q}”`).join(", ")}, which the console does not show`;
        }
        if (step.highlight?.none) counted.marked += 1;
        // (l) a caption about someone's row rings that person's row: PPL-03 step 9 said "Sam's row" over Tobi's (visual review 8, frame #1).
        if (!failed && note && ring.ring) {
          const who = /\b([A-Z][a-z]+)['’]s row\b/.exec(note)?.[1];
          // A row the step says has gone ("Lena's row is gone") is about its absence: nothing of it is owed to the ring.
          if (who && !/['’]s row (is gone|goes)\b/.test(note) && !(await ringHolds(page, ring.ring, who))) failed = `the caption is about ${who}'s row, and the ring holds no “${who}”`;
        }
        // (m), (n), (o): the ring is on what the caption is about, at the moment the caption describes.
        if (!failed && !step.highlight?.none && ring.shown) failed = await aboutTheCaption(page, step.highlight ?? {}, note ?? "");
        // (c) nothing over the console.
        if (!failed && (await page.locator("[data-demo-note]").count()) > 0) failed = "a caption bubble is drawn over the console";
        previous = { ring: step.highlight?.none ? null : ring.visible, note };
        outcome[step.step] = failed;
        if (size.name === "laptop" && SAME_MOMENT.some((p) => script.flow.startsWith(p))) live[step.step] = await steady(page);
      }
    }

    // (a) the phone reaches each step's screen as the laptop does.
    if (routes.laptop && routes.phone) {
      for (const step of demoSteps) {
        counted.routes += 1;
        // A record made during the lesson (a run started again) has a new id on each play: the screen is what is compared.
        const screen = (r: string | undefined) => (r ?? "").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "{id}");
        const [a, b] = [screen(routes.laptop[step.step]), screen(routes.phone[step.step])];
        const phone = results.phone ?? {};
        if (a !== b) phone[step.step] = [phone[step.step], `the laptop ends at ${a}, the phone at ${b}`].filter(Boolean).join("; ");
      }
    }
    // The allow-list, once, per step and size: an excused step must still fail, or it leaves the list.
    for (const [size, outcome] of Object.entries(results)) {
      for (const [n, failed] of Object.entries(outcome)) {
        const where = `${script.flow}${variation ? ` variation ${variation}` : ""} step ${n} (${size})`;
        const ok = allowed(script.flow, Number(n), size, variation);
        if (failed && !ok) failures.push(`${where}: ${failed}`);
        if (!failed && ok) passedButAllowed.push(`${where} is on the allow-list ("${ok.reason}") but now passes: remove it`);
      }
    }

    if (Object.keys(live).length) {
      // Caught up, as a link to each step and its captured picture reach it.
      await page.setViewportSize({ width: SIZES[0].width, height: SIZES[0].height });
      await call("reset");
      await call("goto", { route: script.start, persona: script.persona, scenario: script.scenario });
      for (const step of demoSteps) {
        try {
          if (step.goto) await call("goto", { route: step.goto, ...(step.persona ? { persona: step.persona } : {}), ...(step.scenario ? { scenario: step.scenario } : {}) });
          if (step.clock) await call("clock", step.clock);
          if (step.act) await call("act", step.act, true);
        } catch {
          // The live play above names an action that fails.
        }
        const caught = await steady(page);
        if (caught !== live[step.step]) failures.push(`${script.flow}${variation ? ` variation ${variation}` : ""} step ${step.step}: played, it ends at ${live[step.step]}; reached directly (a link, its picture), at ${caught}`);
      }
    }
    test.info().annotations.push({ type: "steps", description: JSON.stringify(counted) });
    expect([...failures, ...passedButAllowed, ...errors.map((e) => `${script.flow}: console error: ${e}`)]).toEqual([]);
  });
}

/** A ring that starts below the upper 60 % of its view, where scrolling what is left below would have brought it up there. */
function parked(ring: Box, view: Box, more: number): boolean {
  const h = view.bottom - view.top;
  // A short scroll area (a list over a phone's composer, a menu, a short sheet) holds the subject and little else: judged only where it is a real view.
  if (h < 360) return false;
  // Parked: it starts in the view's lower part. A subject that starts high and fills the rest of the view is not parked.
  return ring.top > view.top + 0.6 * h && ring.top - more <= view.top + 0.6 * h;
}

/**
 * The step's number as drawn on the page: what it sits on (a run of words, a control — in the
 * console or an Edge page's frame), and whether it shows with no ring. Measured from the page, not
 * from what the overlay meant to draw.
 */
async function markerProblem(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const shownEl = (el: Element | null) => {
      if (!el) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 4 && r.height > 4 ? r : null;
    };
    const mark = document.querySelector("[data-demo-marker]");
    const m = shownEl(mark);
    if (!m) return null;
    const ringBox = shownEl(document.querySelector("[data-demo-spotlight]"));
    if (!ringBox) return "the step's number shows with no ring";
    const meets = (r: DOMRect | { left: number; top: number; right: number; bottom: number }) => Math.min(r.right, m.right) - Math.max(r.left, m.left) > 1 && Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top) > 1;
    // It hangs at a corner of its ring (within 12 px), never inside it and never along an edge (visual review 8, frame #2, #3, #5).
    const corner = Math.min(...[[ringBox.left, ringBox.top], [ringBox.right, ringBox.top], [ringBox.left, ringBox.bottom], [ringBox.right, ringBox.bottom]].map(([x, y]) => Math.hypot(Math.max(0, m.left - (x ?? 0), (x ?? 0) - m.right), Math.max(0, m.top - (y ?? 0), (y ?? 0) - m.bottom))));
    if (corner > 12) return `the step's number is ${Math.round(corner)} px from its ring's nearest corner`;
    // Inside the line only in the ring's very corner, and then on empty ground (the words and controls below): never deeper in.
    const inner = { left: ringBox.left + 34, top: ringBox.top + 34, right: ringBox.right - 34, bottom: ringBox.bottom - 34 };
    if (inner.right > inner.left && inner.bottom > inner.top && meets(inner)) return "the step's number is drawn inside its ring";
    const hits: string[] = [];
    // Words and controls a dialog's scrim stands over are not seen: a number over them sits on the scrim.
    const covered = (doc: Document, el: Element, r: DOMRect) => {
      if (doc !== document) return false;
      const hit = document.elementFromPoint(Math.min(Math.max((r.left + r.right) / 2, 0), innerWidth - 1), Math.min(Math.max((r.top + r.bottom) / 2, 0), innerHeight - 1));
      return !!hit && !(hit === el || el.contains(hit) || hit.contains(el)) && !!hit.closest("[role=dialog], [aria-modal=true], [data-demo-device]") && !hit.closest("[role=dialog], [aria-modal=true], [data-demo-device]")?.contains(el);
    };
    // Where the number meets them, words and controls a bar of the console stands over (a phone's bottom bar over the
    // page's last card) are not seen there: a number on the bar is on the bar, not on what it hides (NOTE-05 step 1).
    const underBar = (doc: Document, el: Element, r: { left: number; top: number; right: number; bottom: number }) => {
      if (doc !== document) return false;
      const x = (Math.max(r.left, m.left) + Math.min(r.right, m.right)) / 2;
      const y = (Math.max(r.top, m.top) + Math.min(r.bottom, m.bottom)) / 2;
      const hit = document.elementFromPoint(Math.min(Math.max(x, 0), innerWidth - 1), Math.min(Math.max(y, 0), innerHeight - 1));
      if (!hit || hit === el || el.contains(hit) || hit.contains(el)) return false;
      for (let p: Element | null = hit; p && p !== document.body; p = p.parentElement) {
        if (p.contains(el)) return false;
        if (/fixed|sticky/.test(getComputedStyle(p).position)) return true;
      }
      return false;
    };
    // The box of the line that ends an element's words with an ellipsis (it, or the line it runs in), where they stop being drawn.
    const ended = (el: Element): DOMRect | null => {
      for (let p: Element | null = el; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.textOverflow === "ellipsis" && /(hidden|clip)/.test(s.overflowX)) return p.getBoundingClientRect();
        if (!/^inline/.test(s.display)) return null;
      }
      return null;
    };
    const visit = (doc: Document, dx: number, dy: number) => {
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      const range = doc.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!n.nodeValue?.trim() || !el || el.closest("[data-demo-chrome], script, style") || !el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
        // Words for a screen reader only (clipped to a pixel, as `sr-only` does) are not seen.
        const box = el.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1 || (getComputedStyle(el).clip || "auto") !== "auto" || covered(doc, el, box)) continue;
        range.selectNodeContents(n);
        // A line ended with an ellipsis reports the words it would have run on to: only what shows of it is seen.
        const ends = ended(el);
        for (const r0 of range.getClientRects()) {
          const r = ends ? { left: Math.max(r0.left, ends.left), top: Math.max(r0.top, ends.top), right: Math.min(r0.right, ends.right), bottom: Math.min(r0.bottom, ends.bottom) } : r0;
          if (r.right - r.left < 1 || r.bottom - r.top < 1) continue;
          if (meets({ left: r.left + dx, top: r.top + dy, right: r.right + dx, bottom: r.bottom + dy }) && !underBar(doc, el, r)) hits.push(`the words “${n.nodeValue.trim().slice(0, 40)}”`);
        }
      }
      for (const el of doc.querySelectorAll("button, a[href], input, select, textarea, [role=button], [role=link], [role=tab]")) {
        if (el.closest("[data-demo-chrome]") || !(el as HTMLElement).checkVisibility?.()) continue;
        // The control the ring goes round (a row drawn as one button), the number in its corner: on what it marks, not on a neighbour.
        const ringed = doc.querySelector("[data-demo-ringed]");
        if (ringed && (el === ringed || el.contains(ringed) || ringed.contains(el)) && el.getBoundingClientRect().width * el.getBoundingClientRect().height >= 0.5 * ringBox.width * ringBox.height) continue;
        const r = el.getBoundingClientRect();
        // A control is sat on when the number covers a real part of it (a fifth of the number or more): a corner over the
        // padded edge of a neighbouring row, its words clear, is not on it — its words are held strictly above.
        const cut = { left: Math.max(r.left + dx, m.left), top: Math.max(r.top + dy, m.top), right: Math.min(r.right + dx, m.right), bottom: Math.min(r.bottom + dy, m.bottom) };
        const share = (Math.max(0, cut.right - cut.left) * Math.max(0, cut.bottom - cut.top)) / (m.width * m.height);
        if (r.width * r.height > 0 && !covered(doc, el, r) && !underBar(doc, el, r) && share >= 0.2) hits.push(`the ${el.tagName.toLowerCase()} “${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 40)}”`);
      }
      for (const f of doc.querySelectorAll("iframe")) {
        const inner = f.contentDocument;
        const r = f.getBoundingClientRect();
        if (inner?.body) visit(inner, dx + r.left + f.clientLeft, dy + r.top + f.clientTop);
      }
    };
    visit(document, 0, 0);
    return hits.length ? `the step's number sits on ${hits[0]}` : null;
  });
}

/**
 * The ring and its number scrolled together: the ringed thing's scroll area (or the page) is moved
 * 40 px, and three frames later the number is still at its ring's corner; then it is moved back. A
 * ring eased into place trailed its number by up to 260 px through a smooth scroll and was left on
 * empty space (visual review 8, frame #3: EMP-02 step 3, RUN-08 step 2).
 */
async function apartWhileScrolling(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const frames = (n: number) => new Promise<void>((done) => { const tick = (k: number) => (k <= 0 ? done() : requestAnimationFrame(() => tick(k - 1))); tick(n); });
    const el = document.querySelector("[data-demo-ringed]");
    if (!el) return null;
    let area: Element | null = el.parentElement;
    while (area && area !== document.body && !(/(auto|scroll)/.test(getComputedStyle(area).overflowY) && area.scrollHeight > area.clientHeight + 40)) area = area.parentElement;
    const scroller = area && area !== document.body ? area : document.scrollingElement;
    if (!scroller) return null;
    const room = scroller.scrollHeight - scroller.clientHeight;
    if (room < 40) return null;
    const by = scroller.scrollTop + 40 <= room ? 40 : -40;
    const apart = () => {
      const ring = document.querySelector<HTMLElement>("[data-demo-spotlight]");
      const mark = document.querySelector<HTMLElement>("[data-demo-marker]");
      if (!ring || !mark || ring.style.display === "none" || mark.style.display === "none") return 0;
      const r = ring.getBoundingClientRect();
      const m = mark.getBoundingClientRect();
      return Math.min(...[[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].map(([x, y]) => Math.hypot(Math.max(0, m.left - (x ?? 0), (x ?? 0) - m.right), Math.max(0, m.top - (y ?? 0), (y ?? 0) - m.bottom))));
    };
    let worst = 0;
    for (const step of [by, -by]) {
      scroller.scrollBy({ top: step, behavior: "instant" });
      await frames(3);
      worst = Math.max(worst, apart());
    }
    // 16 px of slack: a ring the scroll has cut is placed on the part still shown, its element box unchanged.
    return worst > 16 ? `scrolled 40 px, the step's number stood ${Math.round(worst)} px from its ring's corner` : null;
  });
}

/** Words that say nothing about which field a caption is about. */
const FILLER = new Set(["the", "their", "your", "its", "his", "her", "this", "that", "what", "where", "with", "from", "for", "and", "you", "optional"]);

/**
 * (m), (n), (o), measured on the page once the ring rests: what the caption is about is what is ringed.
 * - A control named by its words is ringed alone: its ring holds no other control.
 * - A form rung by its title, round three or more fields, whose caption names exactly one of them by its label's
 *   words, has rung the form, not the field.
 * - A text highlight that names a passing state (it ends in "…") still finds those words on what it rang.
 * - Round a tab of the bottom bar, the number's middle is outside the ring.
 */
async function aboutTheCaption(page: Page, highlight: Highlight, note: string): Promise<string | null> {
  return page.evaluate(([h, caption, filler]) => {
    const ringEl = document.querySelector<HTMLElement>("[data-demo-spotlight]");
    const named = document.querySelector<HTMLElement>("[data-demo-ringed]");
    if (!ringEl || !named || ringEl.style.display === "none") return null;
    const r = ringEl.getBoundingClientRect();
    // Seen: drawn, and on top where it stands (not behind a sheet or a dialog over the page).
    const shown = (el: Element) => {
      const b = el.getBoundingClientRect();
      if (!(b.width > 2 && b.height > 2 && (el as HTMLElement).checkVisibility?.({ visibilityProperty: true }) !== false)) return false;
      const hit = document.elementFromPoint(Math.min(Math.max((b.left + b.right) / 2, 0), innerWidth - 1), Math.min(Math.max((b.top + b.bottom) / 2, 0), innerHeight - 1));
      return !!hit && (hit === el || el.contains(hit) || hit.contains(el) || !!hit.closest("[data-demo-spotlight], [data-demo-marker], [data-demo-cursor]"));
    };
    const inside = (el: Element) => {
      const b = el.getBoundingClientRect();
      return b.left >= r.left - 1 && b.top >= r.top - 1 && b.right <= r.right + 1 && b.bottom <= r.bottom + 1;
    };
    const CONTROLS = "button, a[href], input, select, textarea, [role=button], [role=link], [role=tab]";
    const nb = named.getBoundingClientRect();
    if (!h.region && (h.text || h.label) && named.matches(CONTROLS) && nb.width * nb.height * 4 >= r.width * r.height) {
      const other = [...document.querySelectorAll(CONTROLS)].find((c) => c !== named && !named.contains(c) && !c.contains(named) && !c.closest("[data-demo-chrome]") && shown(c) && inside(c));
      if (other) return `the ring round the control “${(named.getAttribute("aria-label") ?? named.textContent ?? "").trim().slice(0, 40)}” holds another, “${(other.getAttribute("aria-label") ?? other.textContent ?? "").trim().slice(0, 40)}”`;
    }
    const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter((w) => w.length >= 3 && !(filler as string[]).includes(w));
    const said = new Set(words(caption));
    const fields = [...document.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea")].filter((f) => shown(f) && inside(f) && !f.closest("[data-demo-chrome]"));
    // Judged where the step named the form by its own title (PPL-03 step 1 named "Invite someone"): a caption may name
    // a field in passing while it rings words under the form.
    if (!h.region && fields.length >= 3 && named.matches("h1, h2, h3, h4, h5, h6, legend, [role=heading]")) {
      const labelOf = (f: HTMLElement) => (f.id ? document.querySelector(`label[for="${CSS.escape(f.id)}"]`)?.textContent : null) ?? f.getAttribute("aria-label") ?? f.closest("label")?.textContent ?? "";
      const matched = fields.map(labelOf).filter((l) => { const w = words(l); return w.length > 0 && w.every((x) => said.has(x)); });
      if (matched.length === 1) return `the caption is about the field “${matched[0]?.trim()}”, and the ring holds the whole form (${fields.length} fields)`;
    }
    if (h.text && /…$/.test(h.text.trim())) {
      const reads = `${named.innerText ?? ""} ${named.getAttribute("aria-label") ?? ""}`;
      if (!reads.includes(h.text.trim())) return `the step rings “${h.text}”, a passing moment the console has already left: what it rang now reads “${reads.trim().slice(0, 40)}”`;
    }
    const mark = document.querySelector<HTMLElement>("[data-demo-marker]");
    if (mark && mark.style.display !== "none" && named.closest("[data-bottom-nav]")) {
      const m = mark.getBoundingClientRect();
      const x = (m.left + m.right) / 2;
      const y = (m.top + m.bottom) / 2;
      if (x > r.left && x < r.right && y > r.top && y < r.bottom) return "the step's number sits inside the ring round a tab of the bottom bar, where it reads as the tab's count";
    }
    return null;
  }, [highlight, note, [...FILLER]] as const);
}

/** Whether words drawn inside the ring's box include these. */
async function ringHolds(page: Page, ring: Box, words: string): Promise<boolean> {
  return page.evaluate(([r, w]) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue?.includes(w)) continue;
      range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      if (b.left >= r.left - 2 && b.right <= r.right + 2 && b.top >= r.top - 2 && b.bottom <= r.bottom + 2) return true;
    }
    return false;
  }, [ring, words] as const);
}

/** The phrases a caption quotes (“…” or "…", three characters or more) that cannot be read on the console's screen. */
async function unseenQuotes(page: Page, note: string): Promise<string[]> {
  // A quote the caption says is absent ("offers no “Continue without a passkey”", "There is no “waking up” page") is not owed to the screen.
  const quotes = [...note.matchAll(/[“"]([^”"]{3,}?)[”"]/g)].filter((q) => !/\b(no|not|never|without)\s+(an?\s+|the\s+)?$/i.test(note.slice(Math.max(0, (q.index ?? 0) - 16), q.index))).map((q) => q[1] ?? "").filter((q) => !/[{}]/.test(q));
  if (!quotes.length) return [];
  const text = await page.evaluate(() => {
    const read = (doc: Document): string => `${doc.body?.innerText ?? ""}\n${[...doc.querySelectorAll("input, textarea")].map((el) => `${(el as HTMLInputElement).value} ${el.getAttribute("placeholder") ?? ""}`).join("\n")}\n${[...doc.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label")).join("\n")}\n${[...doc.querySelectorAll("iframe")].map((f) => (f.contentDocument ? read(f.contentDocument) : "")).join("\n")}`;
    return read(document);
  });
  const flat = (s: string) => s.toLowerCase().replace(/[‘’']/g, "'").replace(/[…]/g, "...").replace(/\s+/g, " ");
  const seen = flat(text);
  return quotes.filter((q) => !seen.includes(flat(q).trim()));
}

/** The demo's state once what the step started has been answered and nothing still changes (two reads 400 ms apart agree; at most 8 s). */
async function steady(page: Page) {
  const call = caller(page);
  const read = async () => {
    const { answering, ...rest } = (await call("state")) as { answering: boolean; heading?: string | null };
    // A heading that is only a figure (the credits balance) moves with the live clock: where a step ends is the page, not the figure.
    if (typeof rest.heading === "string" && /^[\d,.\s]+$/.test(rest.heading)) rest.heading = "<figure>";
    return answering ? null : JSON.stringify(rest);
  };
  let last = await read();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(400);
    const now = await read();
    if (now !== null && now === last) return now;
    last = now;
  }
  return last ?? "still answering";
}

/** The lessons whose console scrolls something into view by itself (a chosen graph's tabs, a key, a chart), as visual review 6 found them scrolling the academy's page. */
const EMBEDDED = ["ONT-02", "ONT-04", "ORG-19"].filter(wanted);

for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }]) {
  test(`embedded at ${viewport.width} wide, the console never scrolls the page around it, at any step of ${EMBEDDED.join(", ") || "(none)"} (frame #3)`, async ({ page }) => {
    test.skip(EMBEDDED.length === 0);
    await page.setViewportSize(viewport);
    // A page of the demo's own origin, as the academy is, taller than the window, with the console in a phone's frame part-way down.
    await page.route("**/demo/academy-host.html", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset="utf-8"><body style="margin:0"><div style="height:160px">Lesson title</div><iframe id="f" src="./index.html?embed=1" style="width:390px;height:640px;border:0"></iframe><div style="height:3000px"></div></body>`,
      }),
    );
    await page.goto("/technologies.fa.endgame/demo/academy-host.html");
    const frame = page.frameLocator("#f");
    await expect(frame.locator("body")).toBeAttached();
    const inner = page.frames().find((f) => f.url().includes("embed=1"));
    if (!inner) throw new Error("the demo frame did not load");
    await inner.waitForFunction(() => "endgameDemo" in window);
    const call = (op: string, ...args: unknown[]) => inner.evaluate(async ([o, a]) => (window as unknown as { endgameDemo: Record<string, (...x: unknown[]) => unknown> }).endgameDemo[o as string]?.(...(a as unknown[])), [op, args] as const);
    const moved: string[] = [];
    for (const flow of EMBEDDED) {
      const s = scripts.find((x) => x.flow === flow);
      if (!s) continue;
      await call("reset");
      await call("goto", { route: s.start, persona: s.persona, scenario: s.scenario });
      for (const st of s.steps.filter((x) => x.kind === "demo")) {
        if (st.goto) await call("goto", { route: st.goto, ...(st.persona ? { persona: st.persona } : {}), ...(st.scenario ? { scenario: st.scenario } : {}) });
        if (st.clock) await call("clock", st.clock);
        if (st.act) await call("act", st.act, false, st.step).catch(() => undefined);
        if (st.highlight) await call("highlight", { ...st.highlight, marker: st.step });
        await page.waitForTimeout(400);
        const y = await page.evaluate(() => window.scrollY);
        if (y !== 0) moved.push(`${flow} step ${st.step}: the page scrolled to ${y}`);
      }
    }
    expect(moved).toEqual([]);
  });
}

/**
 * A ring holds while the clock plays on: a step is read for as long as the learner likes, and the live demo keeps moving
 * under it. The ring is sampled every 100 ms for four seconds once it has come to rest, and every sample shows it, whole.
 * Read once, as the play above reads it, these passed or failed by when the read fell (the full gate run, 2026-12-03):
 * - BLD-05 step 1 rings "Estimated the cost again" in the run's "Getting ready", which the run page folds a second later
 *   as part 1 begins: the ring went for good (it now opens the fold again, `unfoldAround` in src/demo/bridge.ts);
 * - TALK-21 step 4 on a phone rings the work card a few seconds after the person's own send, while the thread still
 *   kept to its foot whenever the answer grew: the card was pulled out of view and back, its ring cut to 12 % between
 *   (the thread now leaves the person's hands when anything else moves it: `useFollowOwnSend`).
 */
for (const { flow, step, size } of [
  { flow: "BLD-05", step: 1, size: SIZES[0] },
  { flow: "BLD-05", step: 1, size: SIZES[1] },
  { flow: "TALK-21", step: 4, size: SIZES[1] },
  { flow: "TALK-21", step: 4, size: SIZES[0] },
].filter((c) => wanted(c.flow))) {
  test(`${flow} step ${step} (${size.name}): the ring stays drawn and whole while the clock plays on`, async ({ page }) => {
    const script = JSON.parse(readFileSync(path.join(dir, `${flow}.json`), "utf8")) as StepScript;
    const call = caller(page);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`/technologies.fa.endgame/demo/index.html?embed=1`);
    await page.waitForFunction(() => "endgameDemo" in window);
    await call("reset");
    await call("goto", { route: script.start, persona: script.persona, scenario: script.scenario });
    for (const st of script.steps.filter((s) => s.kind === "demo" && s.step <= step)) {
      if (st.goto) await call("goto", { route: st.goto, ...(st.persona ? { persona: st.persona } : {}), ...(st.scenario ? { scenario: st.scenario } : {}) });
      if (st.clock) await call("clock", st.clock);
      if (st.act) await call("act", st.act, size.name === "phone");
      if (st.highlight) await call("highlight", { ...st.highlight, marker: st.step });
    }
    // At rest first, as the play reads it: two reads 150 ms apart agree.
    let ring = (await call("ring")) as RingState;
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(150);
      const again = (await call("ring")) as RingState;
      const still = again.shown && ring.shown && near(again.visible, ring.visible, 1);
      ring = again;
      if (still) break;
    }
    const gone: string[] = [];
    const cut: string[] = [];
    for (let t = 0; t < 4000; t += 100) {
      const r = (await call("ring")) as RingState;
      if (!r.shown || !r.ring || !r.visible) gone.push(`${t} ms`);
      else if (area(r.visible) < 0.85 * area(r.ring)) cut.push(`${t} ms: ${Math.round((100 * area(r.visible)) / area(r.ring))}% of the ring shows`);
      await page.waitForTimeout(100);
    }
    // Never cut by the edge of its scroll area while it rests.
    expect(cut, "the ring cut").toEqual([]);
    // A fold opened again takes a frame or two to draw: one sample may fall in it, never more.
    expect(gone.length, `no ring at ${gone.join(", ")}`).toBeLessThanOrEqual(1);
  });
}

/**
 * The first ring comes with the page, and is laid out once (final review F10, A9). Played as the academy plays a step —
 * its actions with their number, then its spotlight — the first ring is drawn within a second of the console settling
 * (nothing on it still loading), where it took 2.4–3.5 s for the whole of the step's actions; and from the moment the
 * spotlight is asked for, the ring takes at most two places and never vanishes once drawn, where TALK-07 step 5 on a
 * phone took four places in 2.4 s, twice vanishing and once without its number.
 */
for (const { flow, step, size } of [
  { flow: "HIRE-02", step: 1, size: SIZES[0] },
  { flow: "EMP-04", step: 1, size: SIZES[0] },
  { flow: "TALK-06", step: 1, size: SIZES[0] },
  { flow: "TALK-07", step: 5, size: SIZES[1] },
].filter((c) => wanted(c.flow))) {
  test(`${flow} step ${step} (${size.name}): the first ring comes with the page and is laid out once`, async ({ page }) => {
    const script = JSON.parse(readFileSync(path.join(dir, `${flow}.json`), "utf8")) as StepScript;
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto(`/technologies.fa.endgame/demo/index.html?embed=1`);
    await page.waitForFunction(() => "endgameDemo" in window);
    const seen = await page.evaluate(async ([s, n]) => {
      type Demo = { reset: () => void; goto: (a: object) => Promise<void>; act: (a: unknown[], instant?: boolean, marker?: number) => Promise<void>; clock: (a: object) => void; highlight: (a: object) => Promise<unknown> };
      const d = (window as unknown as { endgameDemo: Demo }).endgameDemo;
      d.reset();
      await d.goto({ route: s.start, persona: s.persona, scenario: s.scenario });
      for (const st of s.steps.filter((x) => x.kind === "demo" && x.step < n)) {
        if (st.goto) await d.goto({ route: st.goto });
        if (st.clock) d.clock(st.clock);
        if (st.act) await d.act(st.act, true);
      }
      const t0 = performance.now();
      const samples: { t: number; busy: boolean; ring: string | null; marked: boolean }[] = [];
      const read = () => {
        const r = document.querySelector<HTMLElement>("[data-demo-spotlight]");
        const m = document.querySelector<HTMLElement>("[data-demo-marker]");
        const b = r && r.style.display !== "none" ? r.getBoundingClientRect() : null;
        samples.push({ t: performance.now() - t0, busy: !!document.querySelector('.animate-shimmer, [aria-busy="true"]'), ring: b ? [b.left, b.top, b.right, b.bottom].map((v) => Math.round(v / 4)).join(",") : null, marked: !!m && m.style.display !== "none" });
      };
      const timer = setInterval(read, 25);
      const st = s.steps.find((x) => x.step === n) as Step;
      if (st.goto) await d.goto({ route: st.goto });
      if (st.clock) d.clock(st.clock);
      if (st.act) await d.act(st.act, false, n);
      const asked = performance.now() - t0;
      if (st.highlight) await d.highlight({ ...st.highlight, marker: n });
      await new Promise((r) => setTimeout(r, 2500));
      clearInterval(timer);
      return { samples, asked };
    }, [script, step] as const);
    const first = seen.samples.find((x) => x.ring);
    expect(first, "a ring is drawn").toBeTruthy();
    // Settled: the last moment the console was still loading before the first ring.
    const quietAt = Math.max(0, ...seen.samples.filter((x) => x.busy && x.t < (first?.t ?? 0)).map((x) => x.t));
    expect((first?.t ?? Infinity) - quietAt, "ms from the console settling to the first ring").toBeLessThanOrEqual(1000);
    // From the spotlight on: at most two places (where the actions played, then what the step names), never gone once drawn.
    const after = seen.samples.filter((x) => x.t >= seen.asked);
    const drawnFrom = after.findIndex((x) => x.ring);
    const places = new Set(after.filter((x) => x.ring).map((x) => x.ring));
    const gone = after.slice(Math.max(0, drawnFrom)).filter((x, i, all) => !x.ring && all.slice(i).some((y) => y.ring));
    expect(places.size, `ring places: ${[...places].join(" | ")}`).toBeLessThanOrEqual(2);
    expect(gone.length, "samples with no ring between rings").toBeLessThanOrEqual(1);
  });
}

/**
 * A step's field is found by its own label before one whose label merely starts with the same words:
 * PPL-04 chose "Builder" in "Role for Lena Fischer" (a member's row, above the form) and left the
 * invitation's own "Role" at Viewer, so its caption said Builder over a console that said Viewer
 * (visual review 7, frame #3). Played as the script plays it, the invitation holds the role its
 * caption names, and the member row above it is untouched.
 */
test("PPL-04: the invitation is sent with the role its caption names, not a member row's (frame #3)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/technologies.fa.endgame/demo/index.html?embed=1`);
  await page.waitForFunction(() => "endgameDemo" in window);
  const script = JSON.parse(readFileSync(path.join(dir, "PPL-04.json"), "utf8")) as StepScript;
  const results = await page.evaluate(async (s) => {
    const d = (window as unknown as { endgameDemo: { reset: () => void; goto: (a: object) => Promise<void>; act: (a: unknown[]) => Promise<void> } }).endgameDemo;
    d.reset();
    await d.goto({ route: s.start, persona: s.persona, scenario: s.scenario });
    const lena = () => [...document.querySelectorAll("label")].find((l) => l.textContent?.trim() === "Role for Lena Fischer");
    const lenaRole = () => (document.getElementById(lena()?.getAttribute("for") ?? "") as HTMLSelectElement | null)?.value;
    for (let i = 0; i < 100 && (!lena() || !document.querySelector("input[type=email], input[name=email]")); i++) await new Promise((r) => setTimeout(r, 100));
    const before = lenaRole();
    for (const step of s.steps) if (step.act) await d.act(step.act);
    return { before, after: lenaRole(), text: document.body.innerText };
  }, script);
  expect(results.text).toMatch(/now hold Builder at Learning/);
  expect(results.before).toBe("builder");
  expect(results.after).toBe(results.before);
});
