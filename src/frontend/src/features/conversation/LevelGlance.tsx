import { Link } from "@/components/Link";
import { LINK } from "@/components/ui/layout";
import { needStatus, runStatus, StatusTag } from "@/components/ui/status";
import { paths } from "@/lib/router";
import { TAP } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { NeedsYou, Run, Tree } from "@/store/types";
import { needLines } from "../home/needsYouModel";
import { shortRunName } from "../runs/runHeading";
import { ago, needHref, type Glance } from "./activityModel";
import { plainWords } from "./replyModel";
import { sentenceCase } from "./workModel";

const NEED_ACTION: Record<NeedsYou["kind"], string> = { verdict: "Decide", approval: "Answer", hire: "Decide", idle: "Give it work" };

function workName(run: Run, tree: Tree | undefined): string {
  return sentenceCase(plainWords(shortRunName(run.title), tree).replace(/^(Build|Research|Change|Task|Review): /, ""));
}

/**
 * How the level stands, at a glance (ARCH-012): what is live, who is at work and what is paused, what waits for you — each
 * a press to where it is answered — and what last happened. The pane opens on it when nothing has been said or posted here,
 * so a person who does not know where to go reads the level first; a thread with content keeps the one-line form.
 */
export function LevelGlance({ glance, name, tree }: { glance: Glance; name: string; tree: Tree | undefined }) {
  const quiet = glance.working.length === 0 && glance.paused.length === 0 && glance.waiting.length === 0;
  return (
    <section aria-label={`How ${name} stands now`} data-glance="" className="flex flex-col gap-3 rounded-md border bg-surface px-4 py-3.5 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Now at {name}</h3>
        <span className="text-xs text-ink-muted" data-glance-apps="">
          {glance.apps === 0 ? "No apps yet" : `${glance.live} of ${glance.apps} app${glance.apps === 1 ? "" : "s"} live`}
        </span>
      </div>
      {quiet && <p className="text-sm text-ink-body">Nothing is under way here and nothing waits for you.</p>}
      {(glance.working.length > 0 || glance.paused.length > 0) && (
        <ul aria-label="Work under way" className="flex flex-col gap-1.5">
          {[...glance.working, ...glance.paused].map((r) => (
            <li key={r.id}>
              <Link href={paths.run(r.id)} className="flex min-h-touch min-w-0 items-center gap-2.5 rounded-xs text-sm text-ink-body hover:text-ink">
                <span className="min-w-0 flex-1 truncate">{workName(r, tree)}</span>
                <StatusTag tag={runStatus(r.status)} className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {glance.waiting.length > 0 && (
        <ul aria-label="Waiting for you" className="flex flex-col gap-1.5 border-t pt-2.5">
          {glance.waiting.map((n) => {
            const lines = needLines(n);
            return (
              <li key={n.id} className="flex min-w-0 items-center gap-2.5 text-sm">
                <StatusTag tag={needStatus(n.kind)} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate text-ink-body" title={lines.headline}>
                  {lines.headline}
                </span>
                <Link href={needHref(n)} className={cn(LINK, "shrink-0 rounded-xs", TAP)}>
                  {NEED_ACTION[n.kind]}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {glance.last && (
        <p className="border-t pt-2.5 text-xs text-ink-muted" data-glance-last="">
          Last:{" "}
          <Link href={paths.run(glance.last.id)} className={cn("rounded-xs text-ink-body hover:underline", TAP)}>
            {workName(glance.last, tree)}
          </Link>
          , {runStatus(glance.last.status).label.toLowerCase()}
          {ago(glance.last.finishedAt ?? glance.last.createdAt) && ` ${ago(glance.last.finishedAt ?? glance.last.createdAt)}`}
        </p>
      )}
    </section>
  );
}
