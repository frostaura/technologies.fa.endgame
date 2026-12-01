import { CLIENT_LEVELS } from "../content/types.ts";
import { track } from "../lib/data.ts";
import { LEVEL_BLURB } from "../lib/labels.ts";
import { href } from "../lib/router.ts";
import { useProgress } from "../lib/progress.ts";
import { trackStats } from "../progress/derive.ts";
import { ui } from "./ui.ts";

/**
 * The four client paths as link cards, for a page that sends the learner on (Not found, the closing
 * page): the number and the name on one line, how many flows (and how many done) on its own line
 * under them — so a count never wraps beside a long name — then what the path covers.
 * `cols` is the grid the page gives them.
 */
export function PathLinks({ cols = "sm:grid-cols-2", className = "" }: { cols?: string; className?: string }) {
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
            </a>
          </li>
        );
      })}
    </ul>
  );
}
