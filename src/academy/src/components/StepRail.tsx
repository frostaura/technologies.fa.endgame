import { useCallback, useEffect, useRef, useState } from "react";
import type { Flow } from "../content/types.ts";
import { Inline } from "./Inline.tsx";
import { ui } from "./ui.ts";

/**
 * The flow's steps in a rail beside the console, as tall as the frame and its bar: each step's
 * number and its first words, the one being read outlined (and given more of its words), each a
 * button to go to it. It scrolls on its own, bringing the step being read into view, and fades at
 * its ends; the steps in full are under the player.
 */
export function StepRail({ flow, active, furthest, onSelect }: { flow: Flow; active: number; furthest: number; onSelect: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ top: false, bottom: false });
  const measure = useCallback(() => {
    const el = box.current;
    if (el) setEnds({ top: el.scrollTop > 4, bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 4 });
  }, []);
  // The step being read is brought into the rail's view — the rail alone scrolls, never the page.
  useEffect(() => {
    const el = box.current;
    const card = el?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!el || !card) return;
    // The list's own box is the card's offset parent: its offset is its place in the rail.
    const top = card.offsetTop;
    if (top < el.scrollTop + 32 || top + card.offsetHeight > el.scrollTop + el.clientHeight - 32) el.scrollTo({ top: Math.max(0, top - 40) });
    measure();
  }, [active, measure]);
  const total = flow.steps.length;
  return (
    <nav aria-label="Steps" className="relative min-w-0 flex-1" data-print="hide" data-testid="step-rail">
      <div ref={box} onScroll={measure} className="absolute inset-0 overflow-y-auto overscroll-contain pr-1">
        <p className={`${ui.eyebrow} pt-1 text-ink-muted`}>{total === 1 ? "1 step" : `${total} steps`}</p>
        <ol className="mt-2 space-y-1 pb-4">
          {flow.steps.map((s) => {
            const here = s.n === active;
            const seen = s.n <= furthest;
            return (
              <li key={s.n}>
                <button
                  type="button"
                  onClick={() => onSelect(s.n)}
                  aria-current={here ? "step" : undefined}
                  className={`flex w-full items-start gap-2.5 rounded-md border-2 px-2.5 py-2 text-left text-sm leading-snug transition-colors ${here ? "border-primary bg-surface text-ink shadow-card" : "border-transparent text-ink-body hover:bg-ground"}`}
                >
                  <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${here ? "bg-primary text-primary-ink" : seen ? "bg-primary-tint text-primary-link" : "bg-quiet text-quiet-text"}`}>
                    {s.n}
                    {seen && !here && <span className="sr-only">, seen</span>}
                  </span>
                  <span className={`min-w-0 flex-1 pt-0.5 ${here ? "line-clamp-6" : "line-clamp-3"}`}>
                    <Inline text={s.text} self={flow.id} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <span className={`pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-surface to-surface/0 transition-opacity ${ends.top ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
      <span className={`pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface to-surface/0 transition-opacity ${ends.bottom ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
    </nav>
  );
}
