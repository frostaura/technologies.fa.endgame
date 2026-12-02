import type { ReactNode } from "react";
import type { Flow } from "../content/types.ts";
import { href } from "../lib/router.ts";
import { stateOf, useProgress } from "../lib/progress.ts";
import { plain, sentence } from "../content/text.ts";
import { ProgressDot, ReachChip } from "./Chips.tsx";
import { ui } from "./ui.ts";

/**
 * A list of flows as rows: progress, id, title, what it teaches, how it is reached. A flow begun
 * and not finished says how far in it is; `next` marks the one to learn next — the only row tinted.
 *
 * On a phone each row is a short line of its marks (number, progress, id, and a "Learn first" or
 * "Next up" label) with the title and what it teaches under it, the row's full width (round seven,
 * academy 16: titles started 100 px in and wrapped at four words). From a tablet up the id has a
 * column of its own, so every title starts at the same edge. How a flow is reached is said beside
 * its title only when it is not on a screen — the usual way — so the chip means something where it
 * appears.
 */
export function FlowList({ flows, numbered = false, next, first, hideReach = false }: { flows: Flow[]; numbered?: boolean; next?: string; first?: Flow; hideReach?: boolean }) {
  const progress = useProgress();
  return (
    <ol className="divide-y overflow-hidden rounded-lg border bg-surface shadow-card">
      {first && (
        // A flow from another path that this one needs first: named as such, ahead of the path's own.
        <Row
          f={first}
          numbered={numbered}
          isNext={next === first.id}
          label={<span className="whitespace-nowrap text-eyebrow font-semibold uppercase text-ink-muted" data-testid="learn-first-label">Learn first</span>}
          about={`From the ${first.level} path; the flows below build on it.`}
          state={stateOf(progress, first.id)}
          hideReach={hideReach}
        />
      )}
      {flows.map((f, i) => {
        const p = progress.flows[f.id];
        return (
          <Row
            key={f.id}
            f={f}
            n={i + 1}
            numbered={numbered}
            isNext={next === f.id}
            state={f.steps.length ? stateOf(progress, f.id) : null}
            about={f.whatYouLearn ? sentence(plain(f.whatYouLearn)) : f.stepsNote ? sentence(plain(f.stepsNote)) : undefined}
            at={p && !p.done && f.steps.length > 0 ? `Step ${p.step} of ${f.steps.length}` : undefined}
            hideReach={hideReach}
          />
        );
      })}
    </ol>
  );
}

/** One row, laid out the same whatever it carries. `state` null: a reference entry (no steps), a note rather than a lesson, its mark's place kept. */
function Row({ f, n, numbered, isNext, label, about, at, state, hideReach }: { f: Flow; n?: number; numbered: boolean; isNext: boolean; label?: ReactNode; about?: string; at?: string; state: ReturnType<typeof stateOf> | null; hideReach: boolean }) {
  const reach = !hideReach && f.reach !== "screen";
  return (
    <li>
      <a href={href(`/flow/${f.id}`)} className={`group block px-4 py-4 transition-colors hover:bg-ground focus-visible:ring-inset focus-visible:ring-offset-0 sm:flex sm:items-start sm:gap-4 sm:px-6 ${isNext ? "bg-primary-tint/60 hover:bg-primary-tint" : ""}`} data-next={isNext || undefined}>
        {/* The row's marks: on a phone one line over the title; from a tablet up, columns beside it. */}
        <span className="flex min-h-6 items-center gap-3 sm:contents">
          {numbered && <span className="w-6 shrink-0 text-right text-sm font-medium leading-6 tabular-nums text-ink-muted sm:self-start" aria-hidden={n ? undefined : true}>{n ?? ""}</span>}
          {state === null ? <span className="h-5 w-5 shrink-0" aria-hidden="true" /> : <ProgressDot state={state} className="sm:mt-0.5" />}
          <span className={`${ui.id} text-xs leading-6 sm:w-16 sm:shrink-0`}>{f.id}</span>
          {/* Labels on the marks' line on a phone, never inline with the title. */}
          {(label || isNext || reach) && (
            <span className="flex min-w-0 flex-wrap items-center gap-2 sm:hidden">
              {label}
              {isNext && <NextUp />}
              {reach && <ReachChip reach={f.reach} />}
            </span>
          )}
        </span>
        <span className="mt-1 block min-w-0 sm:mt-0 sm:flex-1 3xl:grid 3xl:grid-cols-2 3xl:gap-x-8">
          <span className="block 3xl:self-start">
            {label && <span className="mb-0.5 hidden sm:block">{label}</span>}
            <span className="break-words text-base font-medium leading-6 text-ink group-hover:text-primary-link">{f.title}</span>
            {/* "Next up" follows the title's last word like one more word, so every row places it alike. */}
            {isNext && <span className="ml-3 hidden align-middle sm:inline-flex"><NextUp /></span>}
          </span>
          {about && <span className="mt-1 block text-sm text-ink-muted 3xl:mt-0.5">{about}</span>}
          {at && <span className="mt-1 block text-xs font-medium tabular-nums text-primary-link">{at}</span>}
        </span>
        {/* How it is reached, in a column of its own at the row's end: never a chip wrapped alone under a long title (round seven, academy 19). */}
        {reach && <span className="hidden shrink-0 justify-end sm:flex sm:w-36"><ReachChip reach={f.reach} /></span>}
      </a>
    </li>
  );
}

function NextUp() {
  return <span className="inline-flex whitespace-nowrap rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-ink">Next up</span>;
}
