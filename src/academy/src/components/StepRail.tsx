import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Inline } from "./Inline.tsx";
import { ui } from "./ui.ts";

/** One line of a steps list: its number and its words. */
export interface RailStep {
  n: number;
  text: string;
}

/**
 * The steps beside the console, as tall as the frame and its bar: each step's number and its words
 * in full (code breaks where it must, never sliced), the one being read outlined, each a button to
 * go to it. It scrolls on its own, bringing the step being read into view, and fades at its ends.
 * `head` stands over the list (the flow's title, where the frame leaves it the room); while a
 * branch from "What else can happen" plays, the list is that branch's steps (`branch`), with the
 * way back to the flow's own.
 */
export function StepRail({ steps, self, active, furthest, onSelect, head, branch }: {
  steps: RailStep[];
  /** The flow the words belong to (for its own id in them). */
  self: string;
  active: number;
  furthest: number;
  onSelect: (n: number) => void;
  head?: ReactNode;
  branch?: { title: string; onClose: () => void };
}) {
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
    const top = card.offsetTop;
    if (top < el.scrollTop + 32 || top + card.offsetHeight > el.scrollTop + el.clientHeight - 32) el.scrollTo({ top: Math.max(0, top - 40) });
    measure();
  }, [active, measure, branch?.title]);
  const total = steps.length;
  return (
    <nav aria-label={branch ? `Steps of ${branch.title}` : "Steps"} className="flex min-h-0 min-w-0 flex-1 flex-col" data-print="hide" data-testid="step-rail" data-branch={branch ? "" : undefined}>
      {head}
      <div className="relative min-h-0 flex-1">
        <div ref={box} onScroll={measure} className="absolute inset-0 overflow-y-auto overscroll-contain pr-1">
          {branch ? (
            <div className="flex items-start justify-between gap-2 pt-1">
              <p className="min-w-0 text-sm leading-snug">
                <span className={`block ${ui.eyebrow} text-ink-muted`}>What else can happen</span>
                <span className="font-semibold text-ink">{branch.title}</span>
              </p>
              <button type="button" onClick={branch.onClose} className={`${ui.textLink} inline-flex min-h-touch shrink-0 items-center text-sm`}>Back to the steps</button>
            </div>
          ) : (
            <p className={`${ui.eyebrow} pt-1 text-ink-muted`}>{total === 1 ? "1 step" : `${total} steps`}</p>
          )}
          <ol className="mt-2 space-y-1 pb-4">
            {steps.map((s) => {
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
                    <span className="min-w-0 flex-1 break-words pt-0.5 [&_code]:whitespace-normal [&_code]:break-words">
                      <Inline text={s.text} self={self} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
        <span className={`pointer-events-none absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-surface to-surface/0 transition-opacity ${ends.top ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
        <span className={`pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface to-surface/0 transition-opacity ${ends.bottom ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
      </div>
    </nav>
  );
}
