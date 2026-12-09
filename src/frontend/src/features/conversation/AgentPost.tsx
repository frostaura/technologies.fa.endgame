import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Link } from "@/components/Link";
import { Button, buttonVariants } from "@/components/ui/button";
import { LINK } from "@/components/ui/layout";
import { runStatus, StatusTag } from "@/components/ui/status";
import { formatCredits } from "@/lib/format";
import { describeError } from "@/lib/queryState";
import { paths, useLocation } from "@/lib/router";
import { TAP } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useControlRunMutation, useGetIdeaQuery } from "@/store/api";
import type { NeedsYou, Run, Tree } from "@/store/types";
import { needLines } from "../home/needsYouModel";
import { shortRunName } from "../runs/runHeading";
import { isTerminal } from "../runs/runModel";
import { useRunStream } from "../runs/useRunStream";
import { chargedTo, nowOf, pauseOf, posterOf, type Now, type Pause } from "./activityModel";
import { plainWords } from "./replyModel";
import { saidAt } from "./turnModel";
import { WorkCard } from "./WorkCard";
import { deriveWork, sentenceCase } from "./workModel";

/**
 * A piece of work at the pane's level, posted into the conversation by whoever is doing it (ARCH-012, "agents in the
 * conversation"): their name, role and avatar, what they are doing right now, then the work's own card — researchers side
 * by side, the plan and each part as it starts and finishes, the meter — updated in place from the run's log. A pause says
 * why and offers what restarts it; a verdict waiting for you is said as research's message with its decision under it.
 * Work that has ended folds to one quiet line, opened on demand, so the thread stays readable.
 */
export function AgentPost({ run, tree, verdict }: { run: Run; tree: Tree | undefined; verdict: Extract<NeedsYou, { kind: "verdict" }> | null }) {
  return isTerminal(run.status) ? <EndedPost run={run} tree={tree} verdict={verdict} /> : <LivePost run={run} tree={tree} verdict={verdict} />;
}

/** Who posts it: their avatar, name and role (or the work's own kind), and when the work began. */
function PostHead({ run, tree, working = [], charged = [], children }: { run: Run; tree: Tree | undefined; working?: readonly string[]; charged?: readonly string[]; children?: ReactNode }) {
  const who = posterOf(tree, run, working, charged);
  const when = saidAt(run.createdAt || run.startedAt);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={who.name} seed={who.id ?? run.kind} size="xs" shape={who.id ? "round" : "square"} />
      <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 text-xs text-ink-muted" data-poster="">
        {who.id ? (
          <Link href={paths.employee(who.id)} className={cn("rounded-xs font-semibold text-ink hover:underline", TAP)}>
            {who.name}
          </Link>
        ) : (
          <span className="font-semibold text-ink">{who.name}</span>
        )}
        {who.role && <span>· {who.role}</span>}
        {when && (
          <time dateTime={when.iso} title={when.whole} className="tabular-nums">
            · {when.time}
          </time>
        )}
      </p>
      {children}
    </div>
  );
}

/** Work under way, paused or waiting on you: followed live, its card in full. */
function LivePost({ run, tree, verdict }: { run: Run; tree: Tree | undefined; verdict: Extract<NeedsYou, { kind: "verdict" }> | null }) {
  const log = useRunStream(run.id);
  const mode = useAppSelector((s) => s.ui.mode);
  const work = useMemo(() => deriveWork(log.events, mode), [log.events, mode]);
  const now = useMemo(() => nowOf(log.events, work, mode), [log.events, work, mode]);
  const pause = useMemo(() => pauseOf(log.events), [log.events]);
  const charged = useMemo(() => chargedTo(log.events), [log.events]);
  const status = work.run.status ?? run.status;
  return (
    <article aria-label={`${sentenceCase(shortRunName(run.title))}: ${now.text}`} data-agent-post="" data-run={run.id} data-status={status} className="flex w-full min-w-0 max-w-prose flex-col gap-2">
      <PostHead run={run} tree={tree} working={work.workers.filter((w) => w.kind === "employee").map((w) => w.name)} charged={charged} />
      <NowLine now={verdict ? { text: "The verdict is ready, and waits for your decision", tone: "waiting" } : now} />
      {status === "paused" && pause && <PauseNotice runId={run.id} pause={pause} />}
      {verdict && <VerdictMessage item={verdict} />}
      <div data-card-slot="" className="w-full">
        <WorkCard runId={run.id} kind={run.kind} />
      </div>
    </article>
  );
}

/** What the work is doing now: a moving dot while it works, a still amber one while it waits on you or is paused. */
export function NowLine({ now, className }: { now: Now; className?: string }) {
  const moving = now.tone === "working";
  return (
    <p data-now={now.tone} className={cn("flex min-w-0 items-start gap-2 text-sm text-ink-body", className)}>
      <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", moving ? "animate-pulse bg-primary motion-reduce:animate-none" : now.tone === "ended" ? "bg-border-strong" : "bg-warn")} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{now.text}</span>
    </p>
  );
}

/**
 * Why the work is paused, and what restarts it: waiting for budget — credits, where a top-up is asked for, and trying again
 * now (a top-up or a budget raise restarts it at once on its own); paused by a person or with its employee — Resume.
 */
export function PauseNotice({ runId, pause, resumeHere = true }: { runId: string; pause: Pause; resumeHere?: boolean }) {
  const [control, state] = useControlRunMutation();
  const [error, setError] = useState<string | null>(null);
  const resume = async () => {
    setError(null);
    try {
      await control({ id: runId, action: "resume" }).unwrap();
    } catch (e) {
      setError(describeError(e as never));
    }
  };
  const budget = pause.why === "budget";
  return (
    <div role="status" data-pause={pause.why} className="flex w-full flex-col gap-2.5 rounded-md border border-attention-line bg-attention-wash px-3.5 py-3 text-sm text-ink-body">
      <p className="min-w-0">
        <span className="font-semibold text-attention-text">{budget ? "Waiting for budget." : pause.why === "employee" ? "Waiting for its employee." : "Paused."}</span>{" "}
        {pause.text ?? (budget ? "It has not started: its estimate is more than is left." : "Nothing more happens until it is resumed.")}
        {budget && !/starts it again/.test(pause.text ?? "") && " A top-up or a budget raise starts it again at once."}
      </p>
      {/* Where the page has its own Resume beside the title (a run's page), only the way to credits is offered here. */}
      {(budget || resumeHere) && (
        <div className="flex flex-wrap items-center gap-2">
          {budget && (
            <Link href={paths.credits()} className={buttonVariants({ size: "sm" })}>
              Top up or raise the budget
            </Link>
          )}
          {resumeHere && (
            <Button size="sm" variant={budget ? "secondary" : "primary"} onClick={() => void resume()} disabled={state.isLoading}>
              {budget ? "Try it now" : "Resume"}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-attention-text">
          It was not resumed: {error}
        </p>
      )}
    </div>
  );
}

/** The verdict page's own decision, loaded with that page's code (which the console loads on demand). */
const VerdictDecisions = lazy(() => import("../verdict/VerdictView").then((m) => ({ default: m.VerdictDecisions })));

/** Research's verdict, said in the conversation as its message, with the decision under it — taken here, in place. */
function VerdictMessage({ item }: { item: Extract<NeedsYou, { kind: "verdict" }> }) {
  const idea = useGetIdeaQuery(item.ideaId).data;
  // On the verdict's own page its decision is the page's: the pane never offers a second one.
  const here = useLocation().pathname === paths.idea(item.ideaId);
  const lines = needLines(item, idea?.redLine ?? null);
  return (
    <div data-verdict-message="" className="flex w-full flex-col gap-3 rounded-md rounded-bl-xs bg-ground px-4 py-3.5">
      <p className="text-sm">
        <span className="font-semibold text-ink">{lines.headline}</span>
        {lines.line && <span className="text-ink-body"> {lines.line}</span>}
      </p>
      {here ? (
        <p className="text-sm text-ink-muted">Its decision is on this page.</p>
      ) : (
        idea?.verdict && (
        <Suspense fallback={<p className="text-sm text-ink-muted">Reading the choices…</p>}>
          <VerdictDecisions idea={idea} verdict={idea.verdict} onDecided={() => undefined} />
        </Suspense>
        )
      )}
      {!here && <Link href={paths.idea(item.ideaId)} className={cn(LINK, "self-start rounded-xs text-sm", TAP)}>
        Read the whole verdict
      </Link>}
    </div>
  );
}

/** Work that has ended: one quiet line — who, what, how it ended, what it cost — its card one press away. */
function EndedPost({ run, tree, verdict }: { run: Run; tree: Tree | undefined; verdict: Extract<NeedsYou, { kind: "verdict" }> | null }) {
  const [open, setOpen] = useState(false);
  const title = sentenceCase(plainWords(shortRunName(run.title), tree).replace(/^(Build|Research|Change|Task|Review): /, ""));
  const tag = runStatus(run.status, { budgetStopped: run.stopped?.how === "budget" });
  return (
    <article aria-label={`${title}: ${verdict ? "its verdict waits for you" : "ended"}`} data-agent-post={verdict ? "verdict" : "ended"} data-run={run.id} data-status={run.status} className="flex w-full min-w-0 max-w-prose flex-col gap-2">
      <PostHead run={run} tree={tree} />
      {/* Research that ended with a verdict waiting: the verdict is its message, the decision under it; the work folds. */}
      {verdict && <NowLine now={{ text: "The verdict is ready, and waits for your decision", tone: "waiting" }} />}
      {verdict && <VerdictMessage item={verdict} />}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border bg-surface px-3.5 py-2.5 text-sm">
        <span className="min-w-0 flex-1 truncate text-ink" title={title}>
          {title}
        </span>
        <StatusTag tag={tag} className="shrink-0" />
        {run.spentCredits > 0 && <span className="shrink-0 text-xs tabular-nums text-ink-muted">{formatCredits(run.spentCredits)}</span>}
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cn(LINK, "flex shrink-0 items-center gap-0.5 rounded-xs text-sm", TAP)}>
          {open ? "Hide the work" : "Show the work"}
          <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div data-card-slot="" className="w-full">
          <WorkCard runId={run.id} kind={run.kind} />
        </div>
      )}
    </article>
  );
}
