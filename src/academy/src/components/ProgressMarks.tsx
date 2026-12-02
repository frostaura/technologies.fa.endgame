import { percent } from "../lib/format.ts";

/**
 * How progress is drawn: a ring for a count, a medal for a badge. Both say what they show in words
 * beside them or to a screen reader — never by colour alone — and both have a fixed size, so they
 * take their place before progress is read and nothing moves when it is.
 */

const R = 15.9155; // a circle whose circumference is 100, so a percentage is a dash length

export function ProgressRing({ done, total, size = "md", label }: { done: number; total: number; size?: "md" | "lg"; label?: string }) {
  // Any progress draws an arc long enough to see, not a speck at twelve o'clock; the track is a visible grey, never a placeholder.
  const pct = total && done ? Math.max(8, Math.min(100, (100 * done) / total)) : 0;
  const box = size === "lg" ? "h-ring-lg w-ring-lg" : "h-ring w-ring";
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${box}`} role="img" aria-label={label ?? `${done} of ${total} done`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={R} fill="none" strokeWidth={size === "lg" ? 2.6 : 3.4} className="stroke-border-strong" />
        {pct > 0 && (
          <circle cx="18" cy="18" r={R} fill="none" strokeWidth={size === "lg" ? 2.6 : 3.4} strokeLinecap="round" strokeDasharray={`${pct} 100`} className="stroke-success" />
        )}
      </svg>
      <span aria-hidden="true" className={`relative font-sans font-semibold tabular-nums ${size === "lg" ? "text-lg" : "text-xs"} text-ink`}>
        {percent(done, total)}
      </span>
    </span>
  );
}

/** Each milestone's own emblem (24-unit strokes), so no two badges look alike: a locked one is the same emblem in grey. */
const EMBLEM: Record<string, string> = {
  /** The first flow: a figure one, never a burst of rays that reads as a loading spinner (round eight, academy 13). */
  "flows-1": "M9.5 7.5 13 5v14M9.5 19h7",
  /** Ten: a star. */
  "flows-10": "M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.5l-5.1 2.7 1-5.6-4.1-4 5.7-.8z",
  /** Twenty-five: two rank chevrons. */
  "flows-25": "M6 12.5l6-5 6 5M6 18l6-5 6 5",
  /** Fifty: three. */
  "flows-50": "M6 9l6-4.5L18 9M6 14l6-4.5 6 4.5M6 19l6-4.5 6 4.5",
  /** A hundred: a cut gem. */
  "flows-100": "M7.5 4.5h9L20 9l-8 10.5L4 9zM4 9h16M9.6 4.5 8.4 9 12 19.5 15.6 9l-1.2-4.5",
  /** A whole path: a flag planted. */
  "path-1": "M6.5 20.5v-16M6.5 4.5H17l-2.2 4 2.2 4H6.5",
  /** Every path: a cup. */
  "path-all": "M8 4.5h8v4.5a4 4 0 0 1-8 0zM8 6.5H5.5a2.5 2.5 0 0 0 2.6 3.6M16 6.5h2.5a2.5 2.5 0 0 1-2.6 3.6M12 13v3.5M9 20h6M10.2 16.5h3.6",
};

/**
 * A badge, always one size and one inset, earned or not. Earned: the emblem in the success colour,
 * a full ring round it. Not yet: the same emblem in quiet grey, its ring a track — with an arc of how
 * far there is to go where that is known (`progress`, 0–1). A path's badge carries its number (`mark`).
 */
export function Medal({ earned, emblem, mark, label, progress, size = "md" }: { earned: boolean; emblem?: string; mark?: string; label: string; progress?: number; size?: "md" | "lg" }) {
  const glyph = emblem ? EMBLEM[emblem] : undefined;
  const arc = !earned && progress && progress > 0 ? Math.max(6, Math.min(100, progress * 100)) : 0;
  return (
    <span role="img" aria-label={label} data-earned={earned || undefined} className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold tabular-nums ${size === "lg" ? "h-ring-lg w-ring-lg text-2xl" : "h-ring w-ring text-base"} ${earned ? "bg-success-tint text-success-text" : "bg-quiet text-quiet-text"}`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={R} fill="none" strokeWidth="2" className={earned ? "stroke-success" : "stroke-border-strong"} />
        {arc > 0 && <circle cx="18" cy="18" r={R} fill="none" strokeWidth="2.4" strokeLinecap="round" strokeDasharray={`${arc} 100`} className="stroke-primary" />}
      </svg>
      {glyph ? (
        <svg viewBox="0 0 24 24" className={`relative ${size === "lg" ? "size-10" : "size-6"}`} aria-hidden="true"><path d={glyph} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
      ) : mark ? (
        <span className="relative" aria-hidden="true">{mark}</span>
      ) : (
        <svg viewBox="0 0 24 24" className="relative size-6" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      )}
    </span>
  );
}

/** One bar segment per step: the steps seen are filled, the step being read is marked. */
export function StepTrack({ total, furthest, active, className = "" }: { total: number; furthest: number; active: number; className?: string }) {
  return (
    <span className={`flex gap-0.5 ${className}`} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-1 flex-1 rounded-full ${i + 1 === active ? "bg-primary" : i < furthest ? "bg-primary-line" : "bg-quiet"}`} />
      ))}
    </span>
  );
}
