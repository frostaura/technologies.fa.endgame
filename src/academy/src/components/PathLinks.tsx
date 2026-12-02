import { CLIENT_LEVELS } from "../content/types.ts";
import { track } from "../lib/data.ts";
import { LEVEL_BLURB } from "../lib/labels.ts";
import { href } from "../lib/router.ts";
import { pathStart, useProgress } from "../lib/progress.ts";
import { trackStats } from "../progress/derive.ts";
import { ui } from "./ui.ts";

/**
 * The four client paths as link cards, for a page that sends the learner on (Not found, the closing
 * page): the number and the name on one line, how many flows (and how many done) on its own line
 * under them — so a count never wraps beside a long name — then what the path covers.
 * `cols` is the grid the page gives them. With `progress` (the closing page) each card also carries a
 * bar of how far along the path is and the flow it goes on with, so every card is a way on.
 */
export function PathLinks({ cols = "sm:grid-cols-2", className = "", progress: withProgress = false }: { cols?: string; className?: string; progress?: boolean }) {
  const progress = useProgress();
  return (
    <ul className={`grid grid-cols-1 gap-3 ${cols} ${className}`} data-testid="path-links">
      {CLIENT_LEVELS.map((l, i) => {
        const t = track(l);
        const s = t ? trackStats(progress, t) : undefined;
        return (
          <li key={l} className="min-w-0">
            <a href={href(`/path/${l}`)} className={ui.cardLink}>
              <span className="flex items-baseline gap-3">
                <span className="text-sm font-semibold tabular-nums text-ink-muted">0{i + 1}</span>
                <span className="font-display text-lg font-semibold text-ink group-hover:text-primary-link">{l}</span>
              </span>
              <span className="mt-1 whitespace-nowrap text-xs font-medium tabular-nums text-ink-muted" data-testid="path-count">
                {t?.flows.length ?? 0} flows{s?.done ? ` · ${s.complete ? "complete" : `${s.done} done`}` : ""}
              </span>
              <span className="mt-2 text-sm text-ink-muted">{LEVEL_BLURB[l]}</span>
              {withProgress && s && <PathFoot level={l} done={s.done} total={s.total} />}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** A path card's foot: how far along it is, and the flow it goes on with (the same one the path page names). */
function PathFoot({ level, done, total }: { level: (typeof CLIENT_LEVELS)[number]; done: number; total: number }) {
  const progress = useProgress();
  const start = pathStart(progress, track(level));
  return (
    <span className="mt-auto block pt-4" data-testid="path-foot">
      <span className="block h-1.5 overflow-hidden rounded-full bg-quiet" aria-hidden="true">
        <span className="block h-full rounded-full bg-success" style={{ width: `${total && done ? Math.max(4, (100 * done) / total) : 0}%` }} />
      </span>
      <span className="mt-3 flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 whitespace-nowrap text-ink-muted">{start ? <NextIds start={start} /> : "Path complete"}</span>
        <span className="shrink-0 whitespace-nowrap font-semibold text-primary-link" aria-hidden="true">{done ? "Continue" : "Begin"} →</span>
      </span>
      {/* The title on its own lines, two kept for it on every card so their feet line up. */}
      <span className="mt-0.5 line-clamp-2 min-h-10 text-sm text-ink-body">{start ? (start.then ?? start.flow).title : ""}</span>
    </span>
  );
}

/**
 * A path's next flow as a card names it: its own next flow, and — while a "Learn first" of it is not
 * done — that prerequisite after it ("ID-08, after ID-01"), so each path names its own flow and none
 * starts past what it needs (round seven, academy 18; the path page's button opens the prerequisite).
 */
export function NextIds({ start }: { start: NonNullable<ReturnType<typeof pathStart>> }) {
  const own = start.then ?? start.flow;
  return (
    <>
      Next: <span className={`${ui.id} text-xs`}>{own.id}</span>
      {start.then && <>, after <span className={`${ui.id} text-xs`}>{start.flow.id}</span></>}
    </>
  );
}
