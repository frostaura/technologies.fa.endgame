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

/**
 * A line under a part of the plan with the part's own words taken out, since the part's heading says them once: "Theo took
 * on: {part}" reads "Theo took on the build", "Checked and failed: {part}" reads "Checked — did not pass", "Sent back for
 * repair, at no charge: {part} (3 of 4 …)" reads "Sent back for repair, at no charge (3 of 4 …)" (real 16). Straight and
 * typographic quotes are one; a part named in fewer than 12 characters is left as it is, as a line naming it may mean more.
 */
export function underPart(text: string, label: string | null): string {
  if (!label) return text;
  const flat = (x: string) => x.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
  const bare = flat(label).trim().replace(/[.!?]+$/, "");
  if (bare.length < 12) return text;
  const part = bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const q = `(?:"${part}"|${part})[.!?]?`;
  const said = flat(text)
    .replace(new RegExp(`took on: (?:Check: |the check of )${q}`, "g"), "took on the check")
    .replace(new RegExp(`took on: ${q}`, "g"), "took on the build")
    .replace(new RegExp(`Taken on: (?:Check: |the check of )${q}`, "g"), "The check was taken on")
    .replace(new RegExp(`Checked and failed: ${q}`, "g"), "Checked — did not pass")
    .replace(new RegExp(`Checked and passed: ${q}`, "g"), "Checked — passed")
    .replace(new RegExp(`(?:Check: |[Tt]he check of )${q}`, "g"), (m) => (m.startsWith("T") ? "The check" : "the check"))
    .replace(new RegExp(`: ${q}(?=\\s*\\()`, "g"), "")
    .replace(new RegExp(`: ${q}$`, "gm"), "");
  return said === flat(text) ? text : said;
}
