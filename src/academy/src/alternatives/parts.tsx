import type { ReactNode } from "react";
import type { AppState } from "./world.ts";

/** The parts every concept shares: a meter, a person's initial, an app's state as a word with a dot. */

export function Meter({ value, label }: { value: number; label: string }) {
  const tone = value >= 90 ? "bg-attention" : value >= 75 ? "bg-warn" : "bg-success";
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} className="h-2 w-full overflow-hidden rounded-full bg-quiet">
      <div className={`h-full rounded-full ${tone} transition-all`} style={{ width: `${value}%` }} />
    </div>
  );
}

const FILLS = ["bg-avatar-a", "bg-avatar-b", "bg-avatar-c", "bg-avatar-d", "bg-avatar-e", "bg-avatar-f"];

export function Initial({ name, small = false }: { name: string; small?: boolean }) {
  const fill = FILLS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % FILLS.length];
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-primary-ink ${fill} ${small ? "h-6 w-6 text-xs" : "h-9 w-9 text-sm"}`}>
      {name.slice(0, 1)}
    </span>
  );
}

const DOT: Record<AppState, string> = { live: "bg-success", asleep: "bg-quiet-text", building: "bg-warn", idea: "bg-primary" };

export function StateDot({ state }: { state: AppState }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${DOT[state]}`} />;
}

/** The frame a concept is played in: a plain window with the concept's name, and a way to start it again. */
export function ConceptFrame({ name, onReset, children }: { name: string; onReset: () => void; children: ReactNode }) {
  return (
    <section aria-label={`${name}, a concept you can try`} className="overflow-hidden rounded-lg border border-border-strong bg-ground shadow-card">
      <div className="flex items-center gap-3 border-b bg-surface px-4 py-2">
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink-muted">Concept · {name} · sample business</span>
        <button type="button" onClick={onReset} className="inline-flex min-h-touch items-center rounded-full px-3 text-sm font-medium text-primary-link hover:bg-primary-tint">
          Start again
        </button>
      </div>
      {children}
    </section>
  );
}
