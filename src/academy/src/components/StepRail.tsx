import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Block } from "../content/types.ts";
import { Blocks } from "./Blocks.tsx";
import { Inline } from "./Inline.tsx";
import { ui } from "./ui.ts";

/** One step of a steps list: its number, its words, and what it carries under them (a list, a table). */
export interface RailStep {
  n: number;
  text: string;
  blocks?: Block[];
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
    const item = card.closest("li") ?? card;
    const top = item.offsetTop;
    if (top < el.scrollTop + 8 || top + item.offsetHeight > el.scrollTop + el.clientHeight - 8) {
      // Landed on a step's edge, never a half line: the step before it shows whole above it (its number at the
      // rail's top), unless that leaves this one below the fold; the first two steps keep the list's head in view (frame #22).
      const before = item.previousElementSibling as HTMLElement | null;
      const shown = before && top + item.offsetHeight - before.offsetTop <= el.clientHeight ? before.offsetTop : top;
      el.scrollTo({ top: !before?.previousElementSibling ? 0 : Math.max(0, shown - 4) });
    }
    measure();
  }, [active, measure, branch?.title]);
  const total = steps.length;
  return (
    <nav aria-label={branch ? `Steps of ${branch.title}` : "Steps"} className="flex min-h-0 min-w-0 flex-1 flex-col" data-print="hide" data-testid="step-rail" data-branch={branch ? "" : undefined}>
      {head}
      <div className="relative min-h-0 flex-1">
        <div ref={box} onScroll={measure} className="absolute inset-0 overflow-y-auto overscroll-contain pr-1">
          {branch ? (
            // The eyebrow on its own line; the branch's title on the row under it with the way back after it (academy #10).
            <div className="pt-1">
              <p className={`${ui.eyebrow} text-ink-muted`}>What else can happen</p>
              <p className="mt-0.5 text-sm font-semibold leading-snug text-ink">{branch.title}</p>
              <button type="button" onClick={branch.onClose} className={`${ui.textLink} inline-flex min-h-touch items-center text-sm`}>Back to the steps</button>
            </div>
          ) : (
            <p className={`${ui.eyebrow} pt-1 text-ink-muted`}>{total === 1 ? "1 step" : `${total} steps`}</p>
          )}
          <ol className="mt-2 space-y-1 pb-4">
            {steps.map((s) => {
              const here = s.n === active;
              const seen = s.n <= furthest;
              return (
                <li key={s.n} className={`rounded-md border-2 transition-colors ${here ? "border-primary bg-surface shadow-card" : "border-transparent hover:bg-ground"}`}>
                  <button
                    type="button"
                    onClick={() => onSelect(s.n)}
                    aria-current={here ? "step" : undefined}
                    className={`flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm leading-snug ${here ? "text-ink" : "text-ink-body"}`}
                  >
                    <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${here ? "bg-primary text-primary-ink" : seen ? "bg-primary-tint text-primary-link" : "bg-quiet text-quiet-text"}`}>
                      {s.n}
                      {seen && !here && <span className="sr-only">, seen</span>}
                    </span>
                    <span className="min-w-0 flex-1 break-words pt-0.5 [&_code]:whitespace-normal [&_code]:break-words">
                      <Inline text={s.text} self={self} />
                    </span>
                  </button>
                  {/* The step whole: its list or table too, so the rail never ends a step on a colon (academy #3). */}
                  {s.blocks && s.blocks.length > 0 && <div className="-mt-1 pb-2 pl-11 pr-2.5 text-sm leading-snug [&_code]:whitespace-normal [&_code]:break-words"><Blocks blocks={s.blocks} self={self} /></div>}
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
