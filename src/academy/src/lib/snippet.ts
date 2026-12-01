import { plain, sentence } from "../content/text.ts";

/** What a result may show of its flow: its on-screen labels, the text of its steps and branches, and what it teaches. */
export interface Snippable {
  labels: string[];
  whatYouLearn: string;
  variationsText: string;
  title: string;
  workedWhen?: string;
  steps?: { text: string }[];
  who?: string;
  startsAt?: string;
  needs?: string;
}

/** The most a result's line shows: long enough for a sentence, short enough to read at a glance. */
const MOST = 180;

const words = (terms: string[]) => [...new Set(terms.map((t) => t.toLowerCase()).filter((t) => t.length >= 3 || /^\d{2,}$/.test(t)))];

/** How many of the searched-for words a line has, each as a whole word (so "mode" is not in "model", nor "run" in "first-run"). */
function score(line: string, terms: string[]): number {
  const lower = line.toLowerCase();
  return terms.filter((t) => new RegExp(`(?<![\\p{L}\\p{N}-])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}-])`, "u").test(lower)).length;
}

/**
 * Quotation marks that open and close inside the line: a cut that leaves one half of a pair gets
 * the other, so a snippet never starts `instead." Not…` nor ends `“Sign in…`.
 */
function balance(line: string, cutStart: boolean): string {
  let out = line;
  const opens = (out.match(/“/g) ?? []).length;
  const closes = (out.match(/”/g) ?? []).length;
  if (closes > opens) out = `“${out}`;
  else if (opens > closes) out = `${out}”`;
  if ((out.match(/"/g) ?? []).length % 2) out = cutStart ? `"${out}` : `${out}"`;
  return out;
}

/**
 * A sentence cut to `MOST` characters around its first match, with an ellipsis where it was cut.
 * The cut starts where a clause starts (after a comma, a semicolon, a colon or a dash) when one is
 * near enough, else at a word, and never leaves a quotation half open.
 */
function around(line: string, terms: string[]): string {
  if (line.length <= MOST) return balance(line, false);
  const lower = line.toLowerCase();
  const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), line.length);
  let start = 0;
  if (at > MOST - 60) {
    // The nearest clause start before the match, within reach; else a word boundary 40 characters back.
    const window = line.slice(Math.max(0, at - 90), at);
    const clause = Math.max(-1, ...([[", ", 2], ["; ", 2], [": ", 2], [" — ", 3], [" – ", 3]] as const).map(([sep, n]) => { const i = window.lastIndexOf(sep); return i < 0 ? -1 : i + n; }));
    start = clause > 0 ? Math.max(0, at - 90) + clause : line.indexOf(" ", Math.max(0, at - 40)) + 1 || Math.max(0, at - 40);
  }
  let end = Math.min(line.length, start + MOST);
  if (end < line.length) end = line.lastIndexOf(" ", end) > start ? line.lastIndexOf(" ", end) : end;
  const body = line.slice(start, end).replace(/[\s,;:]+$/, "");
  return `${start > 0 ? "…" : ""}${balance(body, start > 0)}${end < line.length ? "…" : ""}`;
}

/**
 * The line of a flow that shows why it matched: the on-screen label the query names, else the
 * sentence of its steps, its branches, what it teaches, who it is for, where it starts or what it
 * needs that holds the most of the words searched for — so every result shows its match, wherever
 * in the flow it was found — else what the flow teaches.
 */
export function snippet(f: Snippable, terms: string[]): string {
  const want = words(terms);
  const label = want.length ? f.labels.map((l) => ({ l, n: score(l, want) })).sort((a, b) => b.n - a.n)[0] : undefined;
  const sentences = [f.whatYouLearn, ...(f.steps ?? []).map((s) => s.text), f.workedWhen ?? "", f.variationsText, f.who ?? "", f.startsAt ?? "", f.needs ?? ""]
    // A sentence ends at its full stop, and at the closing quotation mark after it: `…instead." Not…` is two.
    .flatMap((t) => plain(t).split(/(?<=[.!?][”"’)]?)\s+(?=[A-Z“"‘(])/))
    .map((s) => s.trim())
    .filter(Boolean);
  const best = want.length ? sentences.map((s) => ({ s, n: score(s, want) })).reduce<{ s: string; n: number } | undefined>((a, b) => (!a || b.n > a.n ? b : a), undefined) : undefined;
  if (label && label.n > 0 && label.n >= (best?.n ?? 0)) return `“${label.l}”`;
  if (best && best.n > 0) return sentence(around(best.s, want));
  return sentence(plain(f.whatYouLearn)) || f.title;
}
