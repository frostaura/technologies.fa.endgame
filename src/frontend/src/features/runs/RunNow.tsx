import { useMemo } from "react";
import { Avatar } from "@/components/Avatar";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { plural } from "@/lib/format";
import type { Run, RunEvent } from "@/store/types";
import { chargedTo, latestStep, nowOf, pauseOf, posterOf, type Now } from "../conversation/activityModel";
import { NowLine, PauseNotice } from "../conversation/AgentPost";
import { saidAt } from "../conversation/turnModel";
import { deriveWork } from "../conversation/workModel";
import type { Mode } from "./runModel";

/**
 * "Now", under a run's title (ARCH-012): who is working on it, what they are doing right now and the latest step it told
 * you about — so the page shows its progress without scrolling to the step list below. While it is paused it says why and
 * what restarts it. Drawn from the same log the page follows live.
 */
export function RunNow({ run, events, mode }: { run: Run; events: readonly RunEvent[]; mode: Mode }) {
  const tree = useActiveTree().data;
  const work = useMemo(() => deriveWork(events, mode), [events, mode]);
  const now: Now = useMemo(() => nowOf(events, work, mode), [events, work, mode]);
  const pause = useMemo(() => pauseOf(events), [events]);
  const step = useMemo(() => latestStep(events), [events]);
  const lead = posterOf(tree, run, work.workers.filter((w) => w.kind === "employee").map((w) => w.name), chargedTo(events));
  const researching = work.researchers.filter((r) => r.state === "working");
  const others = work.workers.filter((w) => w.kind === "employee" && w.name !== lead.name).map((w) => w.name);
  const when = step ? saidAt(step.at) : null;
  const status = work.run.status ?? run.status;
  return (
    <section aria-label="Now" data-run-now="" className="flex min-w-0 flex-col gap-3 rounded-md border bg-surface px-4 py-3.5 shadow-card sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex shrink-0 -space-x-1.5">
          <Avatar name={lead.name} seed={lead.id ?? run.kind} size="sm" shape={lead.id ? "round" : "square"} className="ring-2 ring-surface" />
          {researching.slice(0, 3).map((r) => (
            <Avatar key={r.id} name="Researcher" seed={r.id} size="sm" className="ring-2 ring-surface" />
          ))}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-xs text-ink-muted" data-now-who="">
            <span className="font-semibold text-ink">{lead.name}</span>
            {lead.role && ` · ${lead.role}`}
            {researching.length > 0 && `, with ${plural(researching.length, "researcher")} at work`}
            {others.length > 0 && researching.length === 0 && `, with ${others.slice(0, 2).join(" and ")}`}
          </p>
          <NowLine now={now} className="text-base font-medium text-ink" />
        </div>
      </div>
      {status === "paused" && pause && <PauseNotice runId={run.id} pause={pause} resumeHere={false} />}
      {step && (
        <p className="border-t pt-2.5 text-sm text-ink-muted" data-latest-step="">
          <span className="font-semibold text-ink-body">Latest:</span> {step.title}
          {step.text && step.text !== step.title && <span> — {step.text}</span>}
          {when && (
            <time dateTime={when.iso} title={when.whole} className="tabular-nums">
              {" "}
              · {when.time}
            </time>
          )}
        </p>
      )}
    </section>
  );
}
