/**
 * Words a run's page prints that a model or the control plane wrote: said as plain text where a line is cut short, and
 * without an offer the page does not make.
 */

/** Markdown's marks taken out, its words kept: `**Court booking**` reads "Court booking", `[x](https://…)` reads "x". */
export function plainMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1");
}

/** True when a line carries Markdown worth drawing: bold, code, a link or a list. */
export function hasMarkdown(text: string): boolean {
  return /\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)]+\)|^\s*(?:[-*]|\d+\.)\s/m.test(text);
}

/**
 * An outcome with its mention of "Try again" taken out, for a page that offers no such control (the work cannot be tried
 * again): the sentence or clause that names it goes, the rest is kept whole.
 */
export function withoutTryAgain(text: string): string {
  if (!/try again/i.test(text)) return text;
  const kept = text
    .split(/(?<=[.;!?])\s+/)
    .filter((part) => !/try again/i.test(part))
    .join(" ")
    .trim();
  if (!kept) return text;
  return kept.replace(/;$/, ".");
}

/**
 * The plan's announcement said in whole sentences: the first ones up to about two lines of the side column, never a sentence
 * cut mid-word ("will live in Learning as a new…", desktop 6) — the rest is the plan itself, a press away.
 */
export function gistOf(detail: string, room = 130): string {
  const sentences = detail.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [detail];
  let gist = sentences[0] ?? detail;
  for (const next of sentences.slice(1)) {
    if (gist.length + 1 + next.length > room) break;
    gist = `${gist} ${next}`;
  }
  return gist;
}
