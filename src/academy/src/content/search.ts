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

/** One word of the query: itself, and its parts when it is hyphenated ("invite-only" → invite, only) — never an id's (`ID_SHAPE`). */
export interface Unit {
  whole: string;
  parts: string[];
}

/**
 * A word shaped like a flow id ("KIT-12", "ops-12"): letters, a hyphen, a number. It is the id, matched whole, and never
 * its parts — "KIT-12" is not a search for "kit" and "12" (round eight, academy 10: it listed a flow for its word "kit").
 */
export const ID_SHAPE = /^[a-z]{2,5}-\d{1,3}$/i;

export function queryUnits(query: string): Unit[] {
  const units: Unit[] = [];
  const seen = new Set<string>();
  for (const raw of query.split(SPLIT)) {
    const whole = raw.replace(/^-+|-+$/g, "").toLowerCase();
    if (!whole || seen.has(whole) || STOPWORDS.has(whole)) continue;
    seen.add(whole);
    const parts = whole.includes("-") && !ID_SHAPE.test(whole) ? whole.split("-").filter((p) => p && !STOPWORDS.has(p)) : [];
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

/** Not a letter, a digit or a hyphen: a whole word ends here ("run" is not a word of "first-run", nor "13" of "KIT-13"). */
const EDGE = "[\\p{L}\\p{N}-]";

/** A word in any of its `forms`, standing whole: never inside a longer word or a hyphenated one. */
export function wholeWord(word: string): RegExp {
  return new RegExp(`(?<!${EDGE})(?:${forms(word).map(escape).join("|")})(?!${EDGE})`, "iu");
}

/** The start of a word still being typed: it opens a whole word ("passke" opens "passkey"). */
function wordStart(word: string): RegExp {
  return new RegExp(`(?<!${EDGE})${escape(word)}`, "iu");
}

/** The query's words, in order and next to each other ("god mode", "God-mode"), as one pattern. */
function phrase(units: Unit[]): RegExp | null {
  if (units.length < 2) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])${units.map((u) => escape(u.whole)).join("[\\s-]+")}(?![\\p{L}\\p{N}])`, "iu");
}

/**
 * Searches for flows that match every meaningful word of the query (see `required`), ranked:
 *
 * 1. the flow the query names by its id — typed whole ("RUN-13") or as words ("run 13");
 * 2. flows whose title has the query's words as one phrase ("God mode");
 * 3. flows whose section is named by more of the words ("credits": the credits section's flows), then
 *    flows whose title has more of them — in the academy's own reading order, so a section's
 *    overview comes before its details (round seven, academy 29: "credits" put CRED-01 sixth, under
 *    flows that only mention credits);
 * 4. flows whose text has the words as one phrase;
 * 5. flows that match more of the words, then by relevance.
 *
 * A word counts only where the flow's text has it as a whole word, or in one of its `forms`: "run"
 * is not found in "first-run", nor "13" in another flow's id "AST-13", nor "mode" in "model". Only
 * when no flow has every word that way is the last word read as the start of a word still being
 * typed ("passke"). `text` is each flow's title and full text; without it (a bare index) the words
 * the index matched stand in for it.
 */
export interface SearchText {
  title: string;
  body: string;
  /** The title of the section the flow sits in ("Credits, budgets and the overdraft (CRED)"). */
  section?: string;
  /** Its place in the academy's reading order. */
  order?: number;
}

export function search(index: MiniSearch<SearchDoc>, query: string, allow: (id: string) => boolean, limit = 12, text?: (id: string) => SearchText | undefined): Hit[] {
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
  // The flow the query names: typed as its id, or as the id's words ("run 13" names RUN-13).
  const named = new Set([q.toUpperCase(), units.map((u) => u.whole).join("-").toUpperCase()]);
  const whole = units.map((u) => new Set(forms(u.whole)));
  const exactRe = units.map((u) => wholeWord(u.whole));
  const lastRe = wordStart(units[units.length - 1]?.whole ?? "");
  // The words to mark: each in its forms, and the words joined by hyphens ("God-mode"), marked whole.
  const marks = [...new Set([...units.flatMap((u) => [u.whole, ...u.parts]).flatMap(forms), ...(units.length > 1 ? [units.map((u) => u.whole).join("-")] : [])])];
  const re = phrase(units);
  const scored = results.map((r) => {
    const id = String(r.id);
    const docTerms = r.terms.map((t) => t.toLowerCase());
    const t = text?.(id);
    const all = t ? `${t.title} ${t.body}` : "";
    // The words side by side ("God-mode") count as every word.
    const strict = t ? (re?.test(all) ? units.length : exactRe.filter((w) => w.test(all)).length) : units.filter((_, i) => docTerms.some((d) => whole[i]?.has(d))).length;
    // Every word but the last whole, and the last at least the start of a word.
    const last = units[units.length - 1]?.whole ?? "";
    const typing = t
      ? exactRe.slice(0, -1).filter((w) => w.test(all)).length + (lastRe.test(all) ? 1 : 0)
      : units.slice(0, -1).filter((_, i) => docTerms.some((d) => whole[i]?.has(d))).length + (docTerms.some((d) => d.startsWith(last)) ? 1 : 0);
    return { r, id, strict: named.has(id) ? units.length : strict, typing: named.has(id) ? units.length : typing, docTerms };
  });
  const strictOnes = scored.filter((x) => x.strict >= need);
  const kept = strictOnes.length ? strictOnes : scored.filter((x) => x.typing >= need);
  const rank = (id: string) => {
    if (!re || !text) return 0;
    const t = text(id);
    return t ? (re.test(t.title) ? 2 : re.test(t.body) ? 1 : 0) : 0;
  };
  // How many of the query's words a heading has: its title's or its section's words, hyphenated ones split.
  const hits = (heading: string | undefined) => {
    if (!heading) return 0;
    const said = new Set(tokenize(heading).map((w) => w.toLowerCase()));
    return whole.filter((f) => [...f].some((w) => said.has(w))).length;
  };
  const ranked = kept.map((x) => {
    const t = text?.(x.id);
    return { ...x, phrase: rank(x.id), section: hits(t?.section), title: hits(t?.title), order: t?.order ?? 0 };
  });
  ranked.sort(
    (a, b) =>
      Number(named.has(b.id)) - Number(named.has(a.id)) ||
      Number(b.phrase === 2) - Number(a.phrase === 2) ||
      b.section - a.section ||
      b.title - a.title ||
      (a.section + a.title > 0 ? a.order - b.order : 0) ||
      b.phrase - a.phrase ||
      b.strict - a.strict ||
      b.typing - a.typing ||
      b.r.score - a.r.score,
  );
  return ranked.slice(0, limit).map(({ id, r }) => ({
    id,
    score: r.score,
    // The query's words in every form; while the last is being typed, the words it starts.
    terms: strictOnes.length ? marks : [...new Set([...marks, ...r.terms.map((t) => t.toLowerCase()).filter((t) => t.startsWith(units[units.length - 1]?.whole ?? ""))])],
  }));
}
