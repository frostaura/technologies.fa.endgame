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
  /** The words to mark in what the result shows: the query's words and the forms of them the flow was found by. */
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
export interface Unit {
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
 * The forms of a word that are the same word: "approve" is found as "approves", "approved" and
 * "approving", "build" as "builds" and "building" — but never as "builder", and "mode" never as
 * "model". A word is matched whole, or in one of these forms; anything looser (a prefix while the
 * last word is still being typed, a typo) counts only when nothing matches whole.
 */
export function forms(word: string): string[] {
  const w = word.toLowerCase();
  const stem = w.endsWith("e") ? w.slice(0, -1) : w;
  const out = new Set([w, `${w}s`, `${w}es`, `${stem}ed`, `${stem}ing`]);
  if (w.endsWith("s") && w.length > 3) out.add(w.slice(0, -1));
  if (/[^aeiou]y$/.test(w)) out.add(`${w.slice(0, -1)}ies`);
  return [...out];
}

/**
 * How many of a query's words a result must match. Every one, as a reader expects from a search box;
 * a long query (a message pasted from the screen, six words or more) may miss one, so a single word
 * worded differently on the page than in the flow does not lose the flow that explains it.
 */
export function required(units: number): number {
  return units >= 6 ? units - 1 : units;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The query's words, in order and next to each other ("god mode", "God-mode"), as one pattern. */
function phrase(units: Unit[]): RegExp | null {
  if (units.length < 2) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])${units.map((u) => escape(u.whole)).join("[\\s-]+")}(?![\\p{L}\\p{N}])`, "iu");
}

/**
 * Searches for flows that match every meaningful word of the query (see `required`), ranked:
 *
 * 1. the flow the query names by its id;
 * 2. flows whose title, then whose text, has the query's words as one phrase ("God mode");
 * 3. flows that match more of the words, then by relevance.
 *
 * A word counts when the flow has it whole or in one of its `forms`. Prefix and typo matches are
 * used only when no flow matches every word that way — so a word half typed still finds something,
 * but "mode" never pulls in every flow that says "model", nor "build" every flow for a Builder. A
 * hyphenated word (an id, "invite-only") matched in its parts alone is the same kind of loose match.
 *
 * `text`, where given, is each flow's title and full text, for the phrase ranking.
 */
export function search(index: MiniSearch<SearchDoc>, query: string, allow: (id: string) => boolean, limit = 12, text?: (id: string) => { title: string; body: string } | undefined): Hit[] {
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
    tokenize: (t) => t.split(" ").filter(Boolean),
  });
  const need = required(units.length);
  const exact = q.toUpperCase();
  const whole = units.map((u) => new Set(forms(u.whole)));
  const marks = [...new Set(units.flatMap((u) => [u.whole, ...u.parts]).flatMap(forms))];
  const scored = results.map((r) => {
    const docTerms = r.terms.map((t) => t.toLowerCase());
    const hit = new Set(r.queryTerms);
    const strict = units.filter((_, i) => docTerms.some((t) => whole[i]?.has(t))).length;
    const loose = units.filter((u) => hit.has(u.whole) || (u.parts.length > 0 && u.parts.every((p) => hit.has(p)))).length;
    return { r, strict, loose, docTerms };
  });
  const strictOnes = scored.filter((x) => x.strict >= need);
  const kept = strictOnes.length ? strictOnes : scored.filter((x) => x.loose >= need);
  const re = phrase(units);
  const rank = (id: string) => {
    if (!re || !text) return 0;
    const t = text(id);
    return t ? (re.test(t.title) ? 2 : re.test(t.body) ? 1 : 0) : 0;
  };
  const ranked = kept.map((x) => ({ ...x, phrase: rank(String(x.r.id)) }));
  ranked.sort(
    (a, b) =>
      Number(String(b.r.id) === exact) - Number(String(a.r.id) === exact) ||
      b.phrase - a.phrase ||
      b.strict - a.strict ||
      b.loose - a.loose ||
      b.r.score - a.r.score,
  );
  return ranked.slice(0, limit).map(({ r, docTerms }) => ({
    id: String(r.id),
    score: r.score,
    // Strict results mark the query's words in every form; a loose one also marks what it was found by.
    terms: strictOnes.length ? marks : [...new Set([...marks, ...docTerms])],
  }));
}
