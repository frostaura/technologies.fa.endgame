import { useLayoutEffect, useRef, useState } from "react";

/**
 * The longest start of `text`, cut at a word boundary, that `fits` with an ellipsis after it — never mid-word and never with
 * a space or a comma before the "…" (final review small #23: "…title, author and …", "…a new project of i…"). Null when the
 * whole text fits. A single first word too long to fit is kept whole: the element wraps it.
 */
export function wordCut(text: string, fits: (candidate: string) => boolean): string | null {
  if (fits(text)) return null;
  // Word boundaries: the end of each word, so a cut always ends on a whole word.
  const ends: number[] = [];
  for (const m of text.matchAll(/\S+/g)) ends.push((m.index ?? 0) + m[0].length);
  const at = (n: number) => `${text.slice(0, ends[n - 1]).replace(/[\s,;:.—–-]+$/, "")}…`;
  let lo = 1;
  let hi = ends.length - 1;
  let best = 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fits(at(mid))) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at(best);
}

/**
 * Words held to `lines` lines, cut at a word boundary (`wordCut`), measured on a hidden copy of the element at its own width
 * and type. The one way the console shortens a paragraph or heading to a few lines: CSS `line-clamp` puts its ellipsis
 * wherever the line ran out, mid-word or after a space. `active` false shows the text whole (a "Show all of it" pressed, or a
 * layout that does not clamp). Returns the ref for the element, the words to draw, and whether they were cut.
 */
export function useWordClamp<T extends HTMLElement>(text: string, lines: number, active: boolean) {
  const ref = useRef<T>(null);
  const [cut, setCut] = useState<string | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active || typeof ResizeObserver === "undefined" || !el.parentElement) {
      setCut(null);
      return;
    }
    const measure = () => {
      const width = el.getBoundingClientRect().width;
      if (width <= 0 || !el.parentElement) return;
      const probe = el.cloneNode(false) as HTMLElement;
      probe.removeAttribute("id");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;left:-99999px;top:0;margin:0;box-sizing:border-box;width:${width}px;height:auto;max-height:none;`;
      el.parentElement.appendChild(probe);
      const style = getComputedStyle(el);
      const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 24;
      const room = line * lines + 1;
      const fits = (s: string) => {
        probe.textContent = s;
        return probe.scrollHeight <= room;
      };
      const next = wordCut(text, fits);
      probe.remove();
      setCut((was) => (was === next ? was : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, lines, active]);
  const shown = active && cut !== null ? cut : text;
  return { ref, shown, cut: active && cut !== null };
}
