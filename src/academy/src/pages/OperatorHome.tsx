import { useState } from "react";
import { REACHES, type Reach } from "../content/types.ts";
import { flow, operatorFlows, track } from "../lib/data.ts";
import { LEVEL_BLURB, REACH_LABEL } from "../lib/labels.ts";
import { href } from "../lib/router.ts";
import { catalogue, useProgress } from "../lib/progress.ts";
import { nextUp } from "../progress/derive.ts";
import { FlowList } from "../components/FlowList.tsx";
import { ListLayout } from "../components/ListLayout.tsx";
import { ProgressRing } from "../components/ProgressMarks.tsx";
import { ui } from "../components/ui.ts";

/**
 * FrostAura's own handbook: God mode and running the platform, kept apart from client navigation.
 * The same light page as the academy; the tag and the header's name say whose it is. The list can be
 * narrowed in place to the flows reached one way.
 */
export function OperatorHome() {
  const ids = track("Operator")?.flows ?? [];
  const flows = ids.flatMap((id) => flow(id) ?? []);
  const reaches = REACHES.filter((r) => operatorFlows.some((f) => f.reach === r));
  const progress = useProgress();
  const next = nextUp(progress, track("Operator"), catalogue);
  const done = flows.filter((f) => progress.flows[f.id]?.done).length;
  const [only, setOnly] = useState<Reach | null>(null);
  const shown = only ? flows.filter((f) => f.reach === only) : flows;
  const choices: [Reach | null, string, number][] = [[null, "All", flows.length], ...reaches.map((r): [Reach, string, number] => [r, REACH_LABEL[r], flows.filter((f) => f.reach === r).length])];
  // The same layout as every path page: the header and its progress in a column beside the list.
  return (
    <ListLayout
      crumbs={[]}
      tag="FrostAura only"
      title="The operator handbook"
      lede={`${withoutTag(LEVEL_BLURB.Operator)} Every God-mode entry into an organisation is logged, and that organisation's Owner can read the log.`}
      aside={
        <>
          <div className="mt-6 flex items-center gap-4" data-testid="operator-progress">
            <ProgressRing done={done} total={flows.length} label={`Operator handbook: ${done} of ${flows.length} flows done`} />
            <div className="min-w-0">
              <p className="font-display text-2xl font-semibold tabular-nums text-ink">{done} of {flows.length}</p>
              <p className="text-sm text-ink-muted">flows done, counted apart from the client paths</p>
            </div>
          </div>
          {next && (
            <div className="mt-6">
              <a href={href(`/flow/${next.flow.id}`)} className={`${ui.primary} whitespace-nowrap px-6`}>{done ? "Continue" : "Begin"} with {next.flow.id}</a>
              <p className="mt-2 text-sm text-ink-muted">Next up: {next.flow.title}</p>
            </div>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <h2 className="font-display text-2xl font-semibold text-ink">In order</h2>
        {/* Real filters: they narrow the list below, in place, and say which one is on. */}
        {/* On a phone the five choices are one select, its own width: never a tray of pills broken over three ragged rows. */}
        <label className="relative flex items-center sm:hidden">
          <span className="sr-only">Show only the flows reached by</span>
          <select
            value={only ?? ""}
            onChange={(e) => setOnly((e.target.value || null) as typeof only)}
            className="min-h-touch w-full appearance-none rounded-full border bg-surface pl-4 pr-10 text-base font-medium text-ink"
            data-testid="reach-select"
          >
            {choices.map(([r, label, n]) => (
              <option key={label} value={r ?? ""}>{label} ({n})</option>
            ))}
          </select>
          <svg aria-hidden="true" viewBox="0 0 16 16" className="pointer-events-none absolute right-4 h-4 w-4 text-ink-muted"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </label>
        <div role="group" aria-label="Show only the flows reached by" className="hidden sm:block">
          <div className="inline-flex gap-1 rounded-full border bg-ground p-1">
            {choices.map(([r, label, n]) => (
              <button
                key={label}
                type="button"
                aria-pressed={only === r}
                onClick={() => setOnly(r)}
                className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors touch:min-h-11 ${only === r ? "bg-surface text-ink shadow-toggle" : "text-ink-body hover:text-ink"}`}
              >
                {label} <span className="tabular-nums text-ink-muted">{n}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="sr-only" role="status">{only ? `${shown.length} flows reached by ${REACH_LABEL[only]}` : ""}</p>
      <div className="mt-4"><FlowList flows={shown} numbered={!only} next={next?.flow.id} hideReach={!!only} /></div>
    </ListLayout>
  );
}

/** The tag beside the title already says "FrostAura only": the lede does not open with it again. */
function withoutTag(text: string): string {
  const rest = text.replace(/^FrostAura only:\s*/, "");
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
