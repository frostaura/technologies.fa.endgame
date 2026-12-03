import { useId, type ReactNode } from "react";
import { StepTrack } from "./ProgressMarks.tsx";
import { ui } from "./ui.ts";

const Chevron = ({ back = false }: { back?: boolean }) => (
  <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d={back ? "M10 3 5 8l5 5" : "m6 3 5 5-5 5"} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const HAND = "M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.7-2.3L4 15.5a1.6 1.6 0 0 1 2.4-2.1L9 15";
const AGAIN = "M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4";

/**
 * The stage's two actions, each in its own fixed place: disabled on a step where it does not apply,
 * never removed — except from a flow where it applies to no step at all (a flow of requests has no
 * live console to try and nothing to play again), where it is not drawn for any of its steps.
 */
export interface StageActions {
  onTry: () => void;
  canTry: boolean;
  trying: boolean;
  onReplay: () => void;
  canReplay: boolean;
  /** Why each is off on this step, said beside it while it is (a disabled control always says why). */
  tryWhy?: string | null;
  replayWhy?: string | null;
  /** Whether any step of this flow has a live console to hand over, or anything to play again. */
  hasTry?: boolean;
  hasReplay?: boolean;
}

/**
 * The one row of controls a learner needs on every step, its places fixed so nothing in it moves
 * from step to step: Previous · where you are · Try it yourself · Show me again · Next. `inline`,
 * it sits in the bar under a laptop's console, beside the caption, as one group; `bar`, it is fixed
 * to the bottom edge of a phone or a tablet; `side`, it is the strip beside the frame of a phone on
 * its side, and the larger console's foot. `labels` gives Try and Show me again their words where
 * the row has the room (each keeps its accessible name as an icon). On the last step Next becomes
 * `end` (Finish, then the next flow), in the same place and width.
 */
export function StepPager({ active, total, furthest, onPrev, onNext, end, resumed, variant, actions, labels = false }: {
  active: number;
  total: number;
  furthest: number;
  onPrev: () => void;
  onNext: () => void;
  /** What stands in for Next on the last step. */
  end: ReactNode;
  /** Set when the flow opened where the learner left it: offers the beginning. */
  resumed?: { step: number; onRestart: () => void };
  variant: "bar" | "inline" | "side";
  actions?: StageActions;
  labels?: boolean;
}) {
  const steps = total === 1 ? "1 step" : `${total} steps`;
  const where = (
    <div className={variant === "inline" ? "w-where shrink-0" : "min-w-0 flex-1"}>
      <p className="whitespace-nowrap text-center text-sm font-semibold tabular-nums text-ink" aria-live="polite">
        {total > 1 ? `Step ${active} of ${total}` : steps}
      </p>
      <StepTrack total={total} furthest={furthest} active={active} className="mx-auto mt-1.5 max-w-md" />
    </div>
  );
  // "Try it yourself" while it is on reads as pressed (the accent's tint and edge), never as switched off (frame #26).
  // Where the row has no room for the words (a phone's bar, the bar under a 1,280 window's console, the larger
  // console's foot), each action keeps a word under its icon, so it is never a bare symbol (academy #16, #12; frame #24).
  const ids = useId();
  // Off on this step, it says why: as its tooltip (on the place it stands in, since a disabled button takes no pointer)
  // and to a screen reader, which reads the reason after its name (final review A7).
  const action = (label: string, word: string, d: string, onClick: () => void, disabled: boolean, extra: Record<string, unknown> = {}, on = false, why?: string | null) => {
    const reason = disabled && why ? why : null;
    const id = `${ids}-${word}`;
    const button = (
      <button type="button" onClick={onClick} disabled={disabled} className={`${labels ? `${ui.small} shrink-0 whitespace-nowrap px-4` : `${ui.icon} flex-col gap-0.5 rounded-md px-1.5`} ${on ? "border-primary bg-primary-tint text-primary-link hover:bg-primary-tint" : ""}`} aria-label={label} aria-describedby={reason ? id : undefined} {...extra}>
        <Icon d={d} />
        {labels && <span>{label}</span>}
        {!labels && <span className="text-xs font-medium leading-none" aria-hidden="true">{word}</span>}
      </button>
    );
    return reason ? (
      <span className="inline-flex shrink-0" title={reason} data-off-why={reason}>
        {button}
        <span id={id} className="sr-only">{reason}</span>
      </span>
    ) : button;
  };
  const trying = !!actions?.trying;
  const tryIt = actions && actions.hasTry !== false && action("Try it yourself", "Try", HAND, actions.onTry, !actions.canTry && !trying, { "aria-pressed": trying }, trying, actions.tryWhy);
  const again = actions && actions.hasReplay !== false && action("Show me again", "Again", AGAIN, actions.onReplay, !actions.canReplay, {}, false, actions.replayWhy);
  const prev = (
    <button type="button" onClick={onPrev} disabled={active <= 1} className={`${ui.quiet} min-w-touch shrink-0 px-0`} aria-label="Previous step">
      <Chevron back />
    </button>
  );
  const next = (
    <span className={`flex shrink-0 ${variant === "inline" ? "w-next-bar" : "w-next-sm"}`}>
      {active < total ? (
        // While the learner drives, "Back to the lesson" is the one primary in the bar: Next steps back to a quiet edge (academy #11).
        <button type="button" onClick={onNext} className={`${trying ? ui.quiet : ui.primary} w-full !px-3`} aria-label="Next step">
          <span>Next</span>
          <Chevron />
        </button>
      ) : (
        end
      )}
    </span>
  );
  return (
    <div role="group" aria-label="Step controls" className={variant === "bar" ? "border-t bg-surface px-3 pb-safe-b pt-2 shadow-raised" : ""} data-print="hide" data-testid="step-controls">
      {/* In the bar under a laptop's console the offer stands over the steps column instead (FlowPage). */}
      {resumed && variant !== "inline" && (
        <p className="mb-2 flex flex-wrap items-center justify-between gap-x-3 text-sm text-ink-muted">
          <span>Picked up where you left off, at step {resumed.step}.</span>
          <button type="button" onClick={resumed.onRestart} className={`inline-flex min-h-touch items-center ${ui.textLink}`}>
            Start from the beginning
          </button>
        </p>
      )}
      {/* One row everywhere, the two actions beside Previous and Next rather than on a row of their own. */}
      <div className={`flex items-center ${variant === "inline" ? "gap-2" : "gap-1.5"}`}>
        {prev}
        {where}
        {tryIt}
        {again}
        {next}
      </div>
    </div>
  );
}
