import { plain, sentence } from "../content/text.ts";

/** What a result may show of its flow: its on-screen labels, the text of its steps and branches, and what it teaches. */
export interface Snippable {
  labels: string[];
  whatYouLearn: string;
  variationsText: string;
  title: string;
  workedWhen?: string;
  steps?: { text: string }[];
}

/** The most a result's line shows: long enough for a sentence, short enough to read at a glance. */
const MOST = 180;

const words = (terms: string[]) => [...new Set(terms.map((t) => t.toLowerCase()).filter((t) => t.length >= 3))];

/** How many of the searched-for words a line has, each as a whole word (so "mode" is not in "model"). */
function score(line: string, terms: string[]): number {
  const lower = line.toLowerCase();
  return terms.filter((t) => new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(lower)).length;
}

/** A sentence cut to `MOST` characters around its first match, with an ellipsis where it was cut. */
function around(line: string, terms: string[]): string {
  if (line.length <= MOST) return line;
  const lower = line.toLowerCase();
  const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), line.length);
  let start = Math.max(0, at - 40);
  if (start > 0) start = line.indexOf(" ", start) + 1 || start;
  let end = Math.min(line.length, start + MOST);
  if (end < line.length) end = line.lastIndexOf(" ", end) > start ? line.lastIndexOf(" ", end) : end;
  return `${start > 0 ? "…" : ""}${line.slice(start, end).replace(/[\s,;:]+$/, "")}${end < line.length ? "…" : ""}`;
}

/**
 * The line of a flow that shows why it matched: the on-screen label the query names, else the
 * sentence of its steps, its branches or what it teaches that holds the most of the words searched
 * for — so every result shows its match — else what the flow teaches.
 */
export function snippet(f: Snippable, terms: string[]): string {
  const want = words(terms);
  const label = want.length ? f.labels.map((l) => ({ l, n: score(l, want) })).sort((a, b) => b.n - a.n)[0] : undefined;
  const sentences = [f.whatYouLearn, ...(f.steps ?? []).map((s) => s.text), f.workedWhen ?? "", f.variationsText]
    .flatMap((t) => plain(t).split(/(?<=[.!?])\s+(?=[A-Z“"‘(])/))
    .map((s) => s.trim())
    .filter(Boolean);
  const best = want.length ? sentences.map((s) => ({ s, n: score(s, want) })).reduce<{ s: string; n: number } | undefined>((a, b) => (!a || b.n > a.n ? b : a), undefined) : undefined;
  if (label && label.n > 0 && label.n >= (best?.n ?? 0)) return `“${label.l}”`;
  if (best && best.n > 0) return sentence(around(best.s, want));
  return sentence(plain(f.whatYouLearn)) || f.title;
}
