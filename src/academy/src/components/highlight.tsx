import { Fragment, type ReactNode } from "react";

/**
 * Marks every occurrence of the search's terms in a run of plain text — as whole words only: a
 * search for "mode" never marks the "mode" inside "model", nor "run" the "run" inside "first-run".
 * A hyphenated term ("god-mode", which the search adds for "god mode") marks the hyphenated word whole.
 */
export function highlight(text: string, terms: string[] | undefined, key = "h"): ReactNode {
  const words = [...new Set((terms ?? []).map((t) => t.trim()).filter((t) => t.length >= 3 || /^\d{2,}$/.test(t)))].sort((a, b) => b.length - a.length);
  if (!words.length) return text;
  const re = new RegExp(`(?<![\\p{L}\\p{N}-])(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}-])`, "giu");
  const parts = text.split(re);
  if (parts.length === 1) return text;
  return parts.map((part, i) => (i % 2 ? <mark key={`${key}-${i}`} className="rounded-xxs bg-primary-tint text-ink">{part}</mark> : <Fragment key={`${key}-${i}`}>{part}</Fragment>));
}
