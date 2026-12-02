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
      <div className="relative">
        <div ref={ref} onScroll={measure} className="h-full overflow-x-auto overscroll-x-contain" data-testid="side-scroll">
          {children}
        </div>
        {more && <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-surface to-surface/0" aria-hidden="true" />}
      </div>
      {/* Under the pane, never laid over its lines (visual review 8, frame #19: it sat on code and on "More below"). */}
      {more && (
        <div className="flex justify-end pt-1" aria-hidden="true" data-testid="scroll-right">
          <span className="whitespace-nowrap rounded-full border bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-muted">Scroll →</span>
        </div>
      )}
    </div>
  );
}
