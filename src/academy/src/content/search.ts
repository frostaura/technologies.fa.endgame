import MiniSearch, { type AsPlainObject, type Options, type SearchResult } from "minisearch";
import type { Flow } from "./types.ts";
import { plain } from "./text.ts";

/**
 * The academy's search: one MiniSearch index over every flow, built at build time
 * (`tools/build-content.ts`) and loaded as JSON in the browser. Both sides use these options;
 * MiniSearch refuses a serialised index read with different ones.
 *
 * Flow ids and hyphenated words ("invite-only") are kept whole as well as split, so typing an id
 * or a message seen on screen finds the flow that explains it.
 */

export interface SearchDoc {
  id: string;
  code: string;
  title: string;
  labels: string;
  steps: string;
  refusals: string;
  about: string;
}

const SPLIT = /[\s,.;:!?()[\]{}"“”'‘’`*|/\\<>=+…·—–]+/u;

export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(SPLIT)) {
    const word = raw.replace(/^-+|-+$/g, "");
    if (!word) continue;
    out.push(word);
    if (word.includes("-")) out.push(...word.split("-").filter(Boolean));
  }
  return out;
}

export const searchOptions: Options<SearchDoc> = {
  idField: "id",
  fields: ["code", "title", "labels", "steps", "refusals", "about"],
  storeFields: [],
  tokenize,
  processTerm: (term) => term.toLowerCase(),
  searchOptions: {
    boost: { code: 8, title: 4, labels: 2, refusals: 1.5, steps: 1, about: 1 },
    prefix: (term) => term.length > 2,
    fuzzy: (term) => (term.length > 5 ? 0.15 : false),
    combineWith: "AND",
  },
};

export function documentOf(flow: Flow): SearchDoc {
  const steps = flow.steps.map((s) => s.text).join(" ");
  return {
    id: flow.id,
    code: [flow.id, ...flow.aliases].join(" "),
    title: flow.title,
    labels: flow.labels.join(" · "),
    steps: plain(steps + " " + flow.workedWhen),
    refusals: flow.variationsText,
    about: plain([flow.whatYouLearn, flow.who, flow.startsAt, flow.needs].join(" ")),
  };
}

export function buildIndex(flows: Flow[]): MiniSearch<SearchDoc> {
  const index = new MiniSearch<SearchDoc>(searchOptions);
  index.addAll(flows.map(documentOf));
  return index;
}

export function loadIndex(index: AsPlainObject): MiniSearch<SearchDoc> {
  return MiniSearch.loadJS<SearchDoc>(index, searchOptions);
}

export interface Hit {
  id: string;
  score: number;
  terms: string[];
}

/**
 * Words that carry no meaning of their own in a query. They are dropped before matching, so "how do
 * I invite someone" asks for "invite" and "someone", and a sentence pasted from the screen is not
 * matched on its "the" and "you". A query made only of them is searched as typed.
 */
export const STOPWORDS = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have how i if in into is it its " +
    "me my no not of on or our so than that the their them then there these they this to too very was we were " +
    "what when where which who whom why will with would you your yours"
  ).split(" "),
);

/** One word of the query: itself, and its parts when it is hyphenated ("invite-only" → invite, only). */
interface Unit {
  whole: string;
  parts: string[];
}

export function queryUnits(query: string): Unit[] {
  const units: Unit[] = [];
  const seen = new Set<string>();
  for (const raw of query.split(SPLIT)) {
    const whole = raw.replace(/^-+|-+$/g, "").toLowerCase();
    if (!whole || seen.has(whole) || STOPWORDS.has(whole)) continue;
    seen.add(whole);
    const parts = whole.includes("-") ? whole.split("-").filter((p) => p && !STOPWORDS.has(p)) : [];
    units.push({ whole, parts });
  }
  return units;
}

/**
 * How many of a query's words a result must match. Every one, as a reader expects from a search box;
 * a long query (a message pasted from the screen, six words or more) may miss one, so a single word
 * worded differently on the page than in the flow does not lose the flow that explains it.
 */
export function required(units: number): number {
  return units >= 6 ? units - 1 : units;
}

/**
 * Searches for flows that match every meaningful word of the query (see `required`), the flows that
 * match more of them first, a flow named by its id ahead of all, then by relevance.
 */
export function search(index: MiniSearch<SearchDoc>, query: string, allow: (id: string) => boolean, limit = 12): Hit[] {
  const q = query.trim();
  if (!q) return [];
  let units = queryUnits(q);
  const onlyStopwords = !units.length;
  if (onlyStopwords) units = [...new Set(q.toLowerCase().split(SPLIT).filter(Boolean))].map((whole) => ({ whole, parts: [] }));
  if (!units.length) return [];
  const terms = units.flatMap((u) => [u.whole, ...u.parts]);
  const results: SearchResult[] = index.search(terms.join(" "), {
    combineWith: "OR",
    filter: (r) => allow(String(r.id)),
    // The query is already split into its words; keep each whole (an id, a hyphenated word).
    tokenize: (text) => text.split(" ").filter(Boolean),
  });
  const need = required(units.length);
  const exact = q.toUpperCase();
  const scored = results
    .map((r) => {
      const hit = new Set(r.queryTerms);
      const matched = units.filter((u) => hit.has(u.whole) || (u.parts.length > 0 && u.parts.every((p) => hit.has(p)))).length;
      return { r, matched };
    })
    .filter((x) => x.matched >= need);
  scored.sort((a, b) => Number(String(b.r.id) === exact) - Number(String(a.r.id) === exact) || b.matched - a.matched || b.r.score - a.r.score);
  return scored.slice(0, limit).map(({ r }) => ({ id: String(r.id), score: r.score, terms: r.terms }));
}
