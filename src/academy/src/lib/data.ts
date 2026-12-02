import contentJson from "../generated/content.json";
import scriptsJson from "../generated/scripts.json";
import siteJson from "../generated/site.json";
import indexJson from "../generated/search-index.json";
import shotsJson from "../generated/shots.json";
import printsJson from "../generated/prints.json";
import { CLIENT_LEVELS, type Content, type Flow, type Level, type Reach, type Role } from "../content/types.ts";
import type { StepScript } from "../content/scripts.ts";
import { curly } from "../content/text.ts";
import { documentOf, loadIndex, search as runSearch, type Hit, type SearchText } from "../content/search.ts";

/**
 * Everything the site knows, built from docs/flows by `tools/build-content.ts` and bundled, so the
 * academy makes no request beyond its own files and still works from file://.
 */

export const content = contentJson as unknown as Content;
// Titles are set in the display face, which draws a straight double quote as a closing one: every
// title, and every section heading, is shown with typographer's quotes ("needs you" → “needs you”).
for (const f of content.flows) f.title = curly(f.title);
for (const a of content.areas) for (const s of a.sections) s.title = curly(s.title);
export const scripts = scriptsJson as unknown as Record<string, StepScript>;

/** Captured images (`make academy-shots`): "<FLOW-ID>/<step>" or "<FLOW-ID>/v<n>" → a file under ./shots/. */
export const shots = shotsJson as Record<string, string>;

/** The image of a step: the script's own `shot`, or the one captured for it. */
export function shotFor(flowId: string, key: number | string): string | undefined {
  return shots[`${flowId}/${key}`];
}
/** A step's print picture: a detail around what it rings, or the whole screen (`make academy-shots`). */
const prints = printsJson as unknown as Record<string, [string, number, number, number, number, number, number?]>;
export interface PrintPicture {
  file: string;
  whole: boolean;
  width: number;
  height: number;
  font: number;
  /** Its pixels across (twice its CSS width, as captured). */
  pixels: number;
  /** Lines of words its edge cuts: none, by the crop's rules; `tools/print-check.ts` fails the print on any. */
  cuts: number;
}
export function printFor(flowId: string, key: number | string): PrintPicture | undefined {
  const p = prints[`${flowId}/${key}`];
  if (!p) return undefined;
  const [name, whole, width, height, font, pixels, cuts] = p;
  // A bare name is a `print/<hash>.png` (tools/build-content.ts packPrints).
  return { file: name.includes("/") || name.includes(".") ? name : `print/${name}.png`, whole: whole === 1, width, height, font, pixels, cuts: cuts ?? 0 };
}

export const site = siteJson as {
  siteUrl: string;
  qr: { size: number; path: string };
  coverage: { flows: number; flowsWithScript: number; steps: number; stepsWithMedia: number; byKind: Record<string, number>; scripted: string[]; variations: number };
  builtFrom: string[];
};

const byId = new Map<string, Flow>();
for (const f of content.flows) {
  byId.set(f.id, f);
  for (const a of f.aliases) byId.set(a, f);
}

export function flow(id: string): Flow | undefined {
  return byId.get(id.toUpperCase());
}

export function isOperator(f: Flow): boolean {
  return f.level === "Operator";
}

/** What client-facing navigation shows: everything but the operator handbook. */
export const clientFlows = content.flows.filter((f) => !isOperator(f));
export const operatorFlows = content.flows.filter(isOperator);

const stepsOf = (flows: Flow[]) => flows.reduce((n, f) => n + f.steps.length, 0);

/**
 * The flows the four client paths teach — what progress is counted against, and what "flows" means
 * wherever the academy gives a figure. A handful of reference entries sit outside every path (a
 * behaviour with no steps of its own); they are browsable, and counted apart as `reference`.
 */
export const pathFlows: Flow[] = [...new Set(content.tracks.filter((t) => CLIENT_LEVELS.includes(t.level)).flatMap((t) => t.flows))].flatMap((id) => byId.get(id) ?? []);

/**
 * The academy's headline figures, counted once and shown the same on every page: the cover, your
 * progress and About all read these. The operator handbook is counted apart, and never mixed in.
 */
export const figures = {
  flows: pathFlows.length,
  steps: stepsOf(pathFlows),
  reference: clientFlows.length - pathFlows.length,
  areas: content.areas.length,
  paths: CLIENT_LEVELS.length,
  operatorFlows: operatorFlows.length,
  operatorSteps: stepsOf(operatorFlows),
} as const;

export function track(level: Level) {
  return content.tracks.find((t) => t.level === level);
}

export function area(id: string) {
  return content.areas.find((a) => a.id === id);
}

export function flowsForRole(role: Role, operator = false): Flow[] {
  return (operator ? operatorFlows : clientFlows).filter((f) => f.roles.includes(role));
}

export function flowsForReach(reach: Reach, operator = false): Flow[] {
  return (operator ? operatorFlows : clientFlows).filter((f) => f.reach === reach);
}

/** The flow after this one on its path, if any. */
export function nextInPath(f: Flow): Flow | undefined {
  if (!f.level) return undefined;
  const ids = track(f.level)?.flows ?? [];
  const at = ids.indexOf(f.id);
  return at >= 0 && at + 1 < ids.length ? flow(ids[at + 1] ?? "") : undefined;
}

let index: ReturnType<typeof loadIndex> | null = null;
const texts = new Map<string, SearchText>();
/** A flow's title, the rest of its searchable text, its section's title and its place, for ranking (`search`). */
export function textOf(id: string): SearchText | undefined {
  const f = byId.get(id);
  if (!f) return undefined;
  let t = texts.get(f.id);
  if (!t) {
    const d = documentOf(f);
    const section = area(f.area)?.sections.find((x) => x.id === f.section)?.title;
    t = { title: d.title, body: [d.code, d.labels, d.steps, d.refusals, d.about].join(" "), ...(section ? { section } : {}), order: f.order };
    texts.set(f.id, t);
  }
  return t;
}

export function searchFlows(query: string, scope: "client" | "operator" | "all" = "client", limit = 12): (Hit & { flow: Flow })[] {
  index ??= loadIndex(indexJson as unknown as Parameters<typeof loadIndex>[0]);
  const allow = (id: string) => {
    const f = byId.get(id);
    if (!f) return false;
    return scope === "all" || (scope === "operator" ? isOperator(f) : !isOperator(f));
  };
  return runSearch(index, query, allow, limit, textOf).flatMap((h) => {
    const f = byId.get(h.id);
    return f ? [{ ...h, flow: f }] : [];
  });
}
