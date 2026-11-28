import { forwardRef } from "react";
import { ui } from "./ui.ts";

const TICK = "m5 12.5 4.5 4.5L19 7.5";

/** The one tick: a filled success disc, set beside a flow's title once it is done, and in the done toggle. */
export function DoneTick({ className = "size-6", label }: { className?: string; label?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-success text-primary-ink ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 24 24" className="size-3/5" aria-hidden="true"><path d={TICK} fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}

/**
 * Marking a flow done, and taking it back: one control in one place, the same shape either way. Not
 * done, an outlined pill with an empty circle; done, the circle filled with the tick and the pill in
 * the success tint — pressed, so a screen reader hears its state, and pressing it again undoes it.
 */
export const DoneToggle = forwardRef<HTMLButtonElement, { done: boolean; onChange: (done: boolean) => void; className?: string }>(function DoneToggle({ done, onChange, className = "" }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={done}
      onClick={() => onChange(!done)}
      title={done ? "Mark as not done" : undefined}
      data-testid="done-toggle"
      className={`${ui.quiet} shrink-0 whitespace-nowrap pl-3 pr-4 ${done ? "border-success bg-success-tint text-success-text hover:bg-success-tint" : ""} ${className}`}
    >
      {done ? <DoneTick className="size-5" /> : <span className="size-5 shrink-0 rounded-full border-2 border-border-strong" aria-hidden="true" />}
      {done ? "Done" : "Mark as done"}
    </button>
  );
});
