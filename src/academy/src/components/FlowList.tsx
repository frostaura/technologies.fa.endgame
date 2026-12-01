import type { Flow } from "../content/types.ts";
import { href } from "../lib/router.ts";
import { stateOf, useProgress } from "../lib/progress.ts";
import { plain, sentence } from "../content/text.ts";
import { ProgressDot, ReachChip } from "./Chips.tsx";

/**
 * A list of flows as rows: progress, id, title, what it teaches, how it is reached. A flow begun
 * and not finished says how far in it is; `next` marks the one to learn next.
 *
 * The id has a column of its own from a tablet up, so every title starts at the same edge; on a phone
 * it always sits on its own line above the title, so neighbouring rows never switch layout. How a
 * flow is reached is said beside its title only when it is not on a screen — the usual way — so the
 * chip means something where it appears, and it appears on a phone too.
 */
export function FlowList({ flows, numbered = false, next, first, hideReach = false }: { flows: Flow[]; numbered?: boolean; next?: string; first?: Flow; hideReach?: boolean }) {
  const progress = useProgress();
  return (
    <ol className="divide-y overflow-hidden rounded-lg border bg-surface shadow-card">
      {first && (
        // A flow from another path that this one needs first: named as such, ahead of the path's own.
        <li>
          <a href={href(`/flow/${first.id}`)} className="group flex items-start gap-3 bg-primary-tint/60 px-4 py-4 transition-colors hover:bg-primary-tint focus-visible:ring-inset focus-visible:ring-offset-0 sm:gap-4 sm:px-6">
            {numbered && <span className="w-6 shrink-0" aria-hidden="true" />}
            <ProgressDot state={stateOf(progress, first.id)} className="mt-0.5" />
            <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:gap-3">
              <span className="whitespace-nowrap font-mono text-xs font-semibold leading-6 text-primary-link sm:w-16 sm:shrink-0">{first.id}</span>
              {/* The same two columns as every row under it on a very wide screen: the title, and beside it what it is. */}
              <span className="min-w-0 flex-1 3xl:grid 3xl:grid-cols-2 3xl:gap-x-8">
                <span className="block 3xl:self-start">
                  <span className="mr-3 text-eyebrow font-semibold uppercase text-primary-link">Learn first</span>
                  <span className="break-words text-base font-medium leading-6 text-ink group-hover:text-primary-link">{first.title}</span>
                </span>
                <span className="mt-1 block text-sm text-ink-muted 3xl:mt-0.5">From the {first.level} path; the flows below build on it.</span>
              </span>
            </span>
          </a>
        </li>
      )}
      {flows.map((f, i) => {
        const p = progress.flows[f.id];
        const isNext = next === f.id;
        return (
          <li key={f.id}>
            <a href={href(`/flow/${f.id}`)} className={`group flex items-start gap-3 px-4 py-4 transition-colors hover:bg-ground focus-visible:ring-inset focus-visible:ring-offset-0 sm:gap-4 sm:px-6 ${isNext ? "bg-primary-tint/60" : ""}`}>
              {/* Number, mark and title share the title's first line. */}
              {numbered && <span className="w-6 shrink-0 text-right text-sm font-medium leading-6 tabular-nums text-ink-muted">{i + 1}</span>}
              {/* A reference entry (no steps) is a note, not a lesson: no done mark, its place kept so titles align. */}
              {f.steps.length ? <ProgressDot state={stateOf(progress, f.id)} className="mt-0.5" /> : <span className="h-5 w-5 shrink-0" aria-hidden="true" />}
              <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:gap-3">
                <span className="whitespace-nowrap font-mono text-xs font-semibold leading-6 text-primary-link sm:w-16 sm:shrink-0">{f.id}</span>
                {/* On a very wide screen what it teaches sits beside the title, so the row uses its width. */}
                <span className="min-w-0 flex-1 3xl:grid 3xl:grid-cols-2 3xl:gap-x-8">
                  {/* The chips follow the title's last word like one more word, so every row places them alike: never on a line of their own while a sibling's sits inline. */}
                  <span className="block 3xl:self-start">
                    <span className="break-words text-base font-medium leading-6 text-ink group-hover:text-primary-link">{f.title}</span>
                    {isNext && <span className="ml-3 inline-flex whitespace-nowrap rounded-full bg-primary px-2 py-0.5 align-middle text-xs font-semibold text-primary-ink">Next up</span>}
                    {!hideReach && f.reach !== "screen" && <span className="ml-3 inline-flex align-middle"><ReachChip reach={f.reach} /></span>}
                  </span>
                  {f.whatYouLearn ? <span className="mt-1 block text-sm text-ink-muted 3xl:mt-0.5">{sentence(plain(f.whatYouLearn))}</span> : f.stepsNote ? <span className="mt-1 block text-sm text-ink-muted 3xl:mt-0.5">{sentence(plain(f.stepsNote))}</span> : null}
                  {p && !p.done && f.steps.length > 0 && <span className="mt-1 block text-xs font-medium tabular-nums text-primary-link">Step {p.step} of {f.steps.length}</span>}
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
