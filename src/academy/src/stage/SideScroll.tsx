import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A pane of code or JSON wider than its card (a phone's frame): it scrolls sideways inside its card
 * and says so — a fade at its right edge and "Scroll →" while more is to the right, gone once its
 * end is in view — as `ScrollPane` says "More below" (visual review 6, frame #18, academy #15).
 */
export function SideScroll({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [measure]);
  return (
    <div className={`relative min-w-0 ${className}`}>
      <div ref={ref} onScroll={measure} className="h-full overflow-x-auto overscroll-x-contain" data-testid="side-scroll">
        {children}
      </div>
      {more && (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex w-20 items-end justify-end bg-gradient-to-l from-surface via-surface/80 to-surface/0 p-2" aria-hidden="true" data-testid="scroll-right">
          <span className="whitespace-nowrap rounded-full border bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-muted shadow-card">Scroll →</span>
        </div>
      )}
    </div>
  );
}
