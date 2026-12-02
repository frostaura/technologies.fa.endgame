import { formatCredits, formatNumber, tidyCreditAmounts } from "@/lib/format";
import { firstSentence, plainDetail, shortTitle } from "@/lib/plain";
import { covers } from "@/lib/roles";
import type { NeedsYou, Tree, VerdictOutcome } from "@/store/types";
import type { Selection } from "@/store/uiSlice";

const SAYS: Record<VerdictOutcome, string> = { build: "build", change: "change", "do-not-build": "do not build" };

/** Opening phrases research writes before the substance; they say nothing on their own. */
const PREAMBLE = /^(the case against(,)? (argued )?first\.?|verdict:\s*)/i;

/** A figure written to six places ("277.323824 credits") read the way the console writes figures ("277 credits") (D44). */
export function tidyFigures(text: string): string {
  return text.replace(/(?<![\d.])\d+\.\d{3,}(?![\d.])/g, (n) => formatNumber(Number(n)));
}

/** The first sentence that says something, skipping research's own preamble. */
export function meaningfulLine(detail: string | null, max = 150): string | null {
  if (!detail) return null;
  let rest = tidyCreditAmounts(tidyFigures(detail)).replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3 && PREAMBLE.test(rest); i++) rest = rest.replace(PREAMBLE, "").trim();
  return rest ? firstSentence(rest, max) : null;
}

/**
 * What a "needs you" card says: one headline and one line, never more. A verdict's whole summary
 * belongs on the verdict page; the card only says what research concluded and why, in a line.
 */
export function needLines(item: NeedsYou, redLine: string | null = null): { headline: string; line: string; technical: string | null } {
  // A card raised before the plain-detail fix may carry a raw tool line as its detail: technical mode only (R2-5).
  const { detail, technical } = plainDetail(item.detail, item.kind === "approval" ? item.technical : null);
  const lines = item.kind === "verdict" && redLine ? refusedLines(item) : cardLines({ ...item, detail } as NeedsYou);
  return { headline: apostrophes(lines.headline), line: apostrophes(lines.line), technical: item.kind === "verdict" && redLine ? null : technical };
}

/**
 * Apostrophes set as the typographic mark beside the curly quotes around them, so "“the kids' club”" never mixes the two
 * (desktop 5): inside a word ("kids’s", "don’t") and after a plural's s ("the kids’ club").
 */
export function apostrophes(text: string): string {
  return text.replace(/(\p{L})'(?=\p{L})/gu, "$1’").replace(/(\p{L}s)'(?=[\s,.;:!?”)]|$)/gu, "$1’");
}

/** The headline of a verdict research refused over a red line: nothing waits to be decided but dropping or changing it. */
export const RED_LINE_HEADLINE = "Research refused this idea: it crosses a red line";

function refusedLines(item: Extract<NeedsYou, { kind: "verdict" }>): { headline: string; line: string } {
  // What to do first, then the idea whole within its quote: the line ends on a closing mark, never on "…” — drop it,…" (real-stack 19).
  return { headline: RED_LINE_HEADLINE, line: `Drop it, or change it: “${quotedIdea(item.title.replace(/^a verdict is waiting:\s*/i, ""), 70)}”` };
}

/**
 * A hire's question as the control plane writes it, "Hire {name} as {role}?". A proposed employee with no name of their
 * own is named for the role ("Hire Product researcher as Product researcher?"): that reads "Hire a Product researcher?".
 */
export function hireQuestion(title: string): string {
  const m = /^Hire (.+?) as (?:an? )?(.+?)\?$/i.exec(title.trim());
  if (!m || (m[1] ?? "").trim().toLowerCase() !== (m[2] ?? "").trim().toLowerCase()) return title;
  const role = (m[2] ?? "").trim();
  return `Hire ${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}?`;
}

/**
 * An idea's text short enough to quote in a headline. A long one is cut at its first clause break ("Allergen labels for
 * the kitchen: pick a dish…" becomes "Allergen labels for the kitchen"), so the quote ends on a whole thought with no
 * ellipsis inside the marks (console-desktop 7); only text with no such break is cut at a word, with an ellipsis.
 */
export function quotedIdea(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, " ").replace(/\.{3,}$|…$/, "").trim();
  if (clean.length <= max) return clean.replace(/[.\s]+$/, "");
  const head = clean.slice(0, max + 1);
  const breaks = [...head.matchAll(/\s*(?:[:;,.(]|\s[—–-]\s)/g)].map((m) => m.index ?? 0).filter((i) => i >= 16);
  const at = breaks[0];
  return at !== undefined ? clean.slice(0, at).trim() : shortTitle(clean, max);
}

function cardLines(item: NeedsYou): { headline: string; line: string } {
  switch (item.kind) {
    case "verdict": {
      const headline = /^research says/i.test(item.title) ? shortTitle(item.title, 90) : `Research says ${SAYS[item.verdict]} “${quotedIdea(item.title.replace(/^a verdict is waiting:\s*/i, ""), 72)}”`;
      return { headline, line: meaningfulLine(item.detail) ?? (item.verdict === "do-not-build" ? "Read it, or overrule." : "Read it, then decide.") };
    }
    case "hire":
      return { headline: shortTitle(hireQuestion(item.title), 90), line: `About ${formatCredits(item.expectedMonthlyCredits)} a month.${item.detail ? ` ${meaningfulLine(item.detail, 110) ?? ""}` : ""}`.trim() };
    case "approval":
      return { headline: shortTitle(tidyFigures(item.title), 90), line: meaningfulLine(item.detail) ?? "It waits until you answer." };
    case "idle":
      return { headline: shortTitle(item.title, 90), line: meaningfulLine(item.detail) ?? "Let it go, or give it work." };
  }
}

/**
 * What home shows as waiting at a place: at the top, everything; below it, what waits at the place and beneath it, by each
 * need's own `scope` (desktop 7 #2) — or, from a control plane whose needs do not say where they wait, everything, labelled
 * "Needs you across {organisation}".
 */
export function waitingAt(tree: Tree, at: Selection | null): { items: NeedsYou[]; across: string | null; here: string | null } {
  const org = tree.organisation;
  if (!at || !org) return { items: tree.needsYou, across: null, here: null };
  if (tree.needsYou.some((n) => !n.scope)) return { items: tree.needsYou, across: org.name, here: null };
  return { items: tree.needsYou.filter((n) => !!n.scope && covers(at.scope, n.scope)), across: null, here: at.trail[at.trail.length - 1] ?? null };
}
