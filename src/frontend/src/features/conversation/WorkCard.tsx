import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronDown, Users, Clock, Eye, History, LockKeyhole, Pause, RotateCcw, Square, TriangleAlert, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Chip, PersonChip } from "@/components/ui/chip";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { curlyQuotes, fullRequest, shortRunName } from "../runs/runHeading";
import { employeeIds } from "./scopeModel";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatCredits, formatNumber, plural } from "@/lib/format";
import { paths } from "@/lib/router";
import { TAP } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useGetAppQuery, useGetMeQuery, useGetRunQuery } from "@/store/api";
import type { RunStatus, Tree } from "@/store/types";
import { TryAgain } from "../runs/TryAgain";
import { isTerminal } from "../runs/runModel";
import { useRunStream } from "../runs/useRunStream";
import { CardApproval } from "./CardApproval";
import { plainWords } from "./replyModel";
import { answeredAt, receiptsOf, type Receipt } from "./turnModel";
import { declinedSentence, deriveWork, partStateLabel, sentenceCase, tallySentence, TASK_ROLE_LABEL, type PartState, type Researcher, type WorkPart, type WorkTask, type WorkView } from "./workModel";

/**
 * Work a message started, live in the conversation (ARCH-012): what it is and who is doing it, how
 * long it has worked and how long it waited for you, the credits it has used against its estimate
 * (and the estimate made again from the plan, said so), the plan as parts with a state each — the
 * part being worked on open, its tasks and what its tools did beneath it — the researchers for
 * research, approvals inside it, and one outcome row. Driven by the run's own event stream; once
 * finished it folds to its outcome, the plan a press away. Never wider than reading width.
 */
export function WorkCard({ runId, kind }: { runId: string; kind?: string }) {
  const log = useRunStream(runId);
  const mode = useAppSelector((s) => s.ui.mode);
  const run = useGetRunQuery(runId).data;
  const tree = useActiveTree().data;
  // One pass over the log per batch of events (the stream stores them every 50 ms), never per event.
  const work = useMemo(() => deriveWork(log.events, mode), [log.events, mode]);
  const status: RunStatus | null = work.run.status ?? run?.status ?? null;
  const done = isTerminal(status);
  const what = kind || (run?.kind === "research" ? "research" : run?.kind ?? "");
  const research = what === "research" || work.researchers.length > 0 || (what === "retry" && run?.kind === "research");
  const title = run?.title ? sentenceCase(plainWords(shortRunName(run.title), tree).replace(/^(Build|Research|Change|Conversation|Task): /, "")) : research ? "Research" : "The work";
  const asked = run?.title ? fullRequest(run.title, log.events) : null;
  const estimate = work.run.plannedEstimateCredits ?? work.run.firstEstimateCredits ?? run?.estimateCredits ?? null;
  const spent = done && run ? run.spentCredits : work.run.settledCredits;
  const card = useRef<HTMLElement>(null);
  const width = useWidth(card);
  const [planShown, setPlanShown] = useState(false);
  const folded = done && !planShown;
  const waiting = work.pending.length > 0 && !done;
  // Finished: the plan folds to its track, its toggle in the same place whether it is open or not (conversation 37).
  const toggle = done ? <PlanToggle open={planShown} onToggle={() => setPlanShown((s) => !s)} /> : null;
  // The answers given, read from the log only when one more is answered — never a second pass over a long log per batch.
  const answeredKey = work.run.approvals
    .filter((a) => a.answer === "approved" || a.answer === "rejected")
    .map((a) => `${a.id}:${a.answer}`)
    .join(",");
  const [held, setHeld] = useState<{ key: string; receipts: Receipt[] }>({ key: "", receipts: [] });
  if (held.key !== answeredKey) setHeld({ key: answeredKey, receipts: answeredKey ? receiptsOf(log.events).filter((r) => r.answer === "approved" || r.answer === "rejected") : [] });
  const receipts = held.receipts;
  const me = useGetMeQuery(undefined).data?.user.displayName ?? null;

  return (
    <article
      ref={card}
      aria-label={`${heading(what, research, done)}: ${title}`}
      data-work-card=""
      data-run={runId}
      data-status={status ?? "queued"}
      className="flex w-full min-w-0 max-w-prose flex-col overflow-clip rounded-md border bg-surface shadow-card"
    >
      <header className="flex flex-col gap-2 border-b px-4 pb-3 pt-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xs bg-ground text-ink-muted">
            <Icon name={research ? "research" : "build"} className="size-4" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {/* The status, once, on the eyebrow's line: the title below it has the card's whole width (conversation 33, 34). */}
            <div className="flex min-h-6 items-center justify-between gap-2">
              <span className="min-w-0 truncate text-eyebrow font-semibold uppercase text-ink-muted">{heading(what, research, done)}</span>
              <StatusChip status={status} waiting={waiting} declined={declinedHere(work, status)} needsLook={status === "failed" && work.parts.some((p) => p.state === "needs-look") && !work.parts.some((p) => p.state === "failed")} failedPart={status === "failed" && work.parts.some((p) => p.state === "failed")} />
            </div>
            <Title title={title} asked={asked} />
            {/* Who, how long and what it cost share the title's left edge: one edge for all of the card's words (conversation 10),
                in ONE order in every state — the people, then the time, then the cost, each on its own row (conversation #11). */}
            <div className="mt-1 flex flex-col items-start gap-1.5 text-xs text-ink-muted empty:hidden" data-card-meta="">
              <Workers work={work} />
              <Timing from={work.firstAt ?? run?.startedAt ?? null} to={done ? (work.lastAt ?? run?.finishedAt ?? null) : null} waitedMs={work.waitedMs} waitingSince={done ? null : work.waitingSince} />
            </div>
            <CreditMeter spent={spent} estimate={estimate} done={done} status={status} reestimate={work.reestimate} />
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-3 px-4 py-3">
        {/* What is happening, in a sentence, only where there is no plan or researchers to show it. */}
        {work.now && !done && work.parts.length === 0 && work.researchers.length === 0 && <p className="text-sm text-ink-body">{work.now}</p>}
        {research && work.researchers.length > 0 && (folded ? <ResearchSummary researchers={work.researchers} toggle={toggle} /> : <Researchers researchers={work.researchers} stacked={width > 0 && width < 400} paused={waiting} toggle={toggle} />)}
        {work.parts.length > 0 && (folded ? <PlanSummary work={work} toggle={toggle} /> : <Plan work={work} technical={mode === "technical"} toggle={toggle} ended={done} />)}
        {work.parts.length === 0 && !research && work.tools.total > 0 && !done && <p className="text-sm text-ink-muted">{tallySentence(work.tools)}</p>}
        {log.stream === "failed" && (
          <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
            {log.streamError} The work goes on; its page has everything.
          </p>
        )}
        {done && <Outcome work={work} runId={runId} status={status} research={research} />}
      </div>

      {/* What was answered here stays said on the card: who answered, how, and the note (conversation 33). */}
      {receipts.length > 0 && (
        <ul aria-label="Answers given" className="flex flex-col gap-1.5 border-t px-4 py-2.5" data-card-receipts="">
          {receipts.map((r) => (
            <CardReceipt key={r.id} receipt={r} me={me} />
          ))}
        </ul>
      )}
      {/* The question the work waits on is the card's own section, under the plan it is about. */}
      {!done &&
        work.pending.map((a) => (
          <CardApproval key={a.id} runId={runId} approval={a} />
        ))}

      {!done && (
        <footer className="flex items-center justify-between gap-2 border-t px-4 py-1">
          <WholeRun runId={runId} />
        </footer>
      )}
    </article>
  );
}

/** An answer given on the card: Approved or Declined, by whom (you, when it was you), when, and the note. */
function CardReceipt({ receipt, me }: { receipt: Receipt; me: string | null }) {
  const approved = receipt.answer === "approved";
  const by = receipt.by && receipt.by === me ? "you" : receipt.by;
  const when = answeredAt(receipt.at);
  return (
    <li data-card-receipt={receipt.answer} className="flex items-start gap-2 text-xs text-ink-muted">
      <span aria-hidden className={cn("mt-px flex size-4 shrink-0 items-center justify-center rounded-full", approved ? "bg-success-tint text-success-text" : "bg-quiet text-ink-muted")}>
        {approved ? <Check className="size-3" strokeWidth={3} /> : <X className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="font-semibold text-ink">{approved ? "Approved" : "Declined"}</span>
        {by && ` by ${by}`}
        {when && ` · ${when}`}
        {receipt.note && <span className="italic"> · “{receipt.note}”</span>}
      </span>
    </li>
  );
}

/** "See the whole run": one link, the same on every card, running or finished (conversation 38, 49). */
function WholeRun({ runId }: { runId: string }) {
  return (
    <Link href={paths.run(runId)} className={cn("flex items-center gap-0.5 rounded-xs text-sm font-semibold text-primary-link hover:text-primary-hover", TAP)}>
      {/* It opens in this tab: no new-tab arrow (conversation 25). */}
      See the whole run
    </Link>
  );
}

/** Show or hide the plan of finished work: always at the right of the plan's own header row. */
function PlanToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} data-plan-toggle="" className={cn("flex shrink-0 items-center gap-1 rounded-xs text-sm font-semibold text-primary-link hover:text-primary-hover", TAP)}>
      {open ? "Hide" : "Show"}
      <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
    </button>
  );
}

/** The card's width as drawn, so its insides can stack in a narrow pane. Zero until measured. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? 0));
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

function heading(what: string, research: boolean, done = false): string {
  // A finished try again says it was tried again, not that it is trying (conversation 39c).
  if (what === "retry") return `${done ? "Tried again" : "Trying again"} · ${research ? "Research" : "Build"}`;
  if (research) return "Research";
  if (what === "change") return "A change";
  if (what === "conversation") return "Answering";
  return "Building";
}

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  queued: { label: "Starting", tone: "neutral" },
  running: { label: "Working", tone: "info" },
  waiting: { label: "Waiting for you", tone: "warn" },
  paused: { label: "Paused", tone: "warn" },
  finished: { label: "Finished", tone: "good" },
  failed: { label: "Did not succeed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/** Stopped because a person declined what it asked: a decision, not a failure (conversation 3). */
function declinedHere(work: WorkView, status: RunStatus | null): boolean {
  return status === "failed" && work.run.approvals.some((a) => a.answer === "rejected") && !work.parts.some((p) => p.state === "failed" || p.state === "needs-look");
}

function StatusChip({ status, waiting, declined = false, needsLook = false, failedPart = false }: { status: RunStatus | null; waiting: boolean; declined?: boolean; needsLook?: boolean; failedPart?: boolean }) {
  if (declined)
    return (
      <Badge tone="neutral" data-status-chip="" className="shrink-0">
        Declined
      </Badge>
    );
  // Stopped because a part's check needs a person's look: said in amber, as its part and its outcome say it — never the failure red (conversation 6).
  const s = needsLook ? { label: "Needs a look", tone: "warn" as const } : failedPart ? { label: "Did not pass", tone: "bad" as const } : (STATUS[waiting && !isTerminal(status) ? "waiting" : (status ?? "queued")] ?? STATUS.queued);
  return (
    <Badge tone={s?.tone ?? "neutral"} data-status-chip="" className="shrink-0">
      {status === "running" && !waiting && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />}
      {s?.label}
    </Badge>
  );
}

function Workers({ work }: { work: WorkView }) {
  const idOf = useEmployeeIds();
  const employees = work.workers.filter((w) => w.kind === "employee");
  const contractors = work.workers.filter((w) => w.kind === "contractor");
  if (employees.length === 0 && contractors.length === 0) return null;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5" data-workers="">
      {employees.slice(0, 3).map((w) => (
        <PersonChip key={w.name} name={w.name} id={idOf(w.name)} />
      ))}
      {employees.length > 3 && <Chip>{`${employees.length - 3} more`}</Chip>}
      {contractors.length > 0 && (
        // One mark for the group, not a stack of look-alike initials whose first letters overlap (conversation 4); who they
        // are is the chip's words and its tooltip.
        <Chip
          className="pl-1"
          title={contractors.map((c) => c.name).join(", ")}
          icon={
            <span aria-hidden className="flex size-6 items-center justify-center rounded-full bg-ground text-ink-muted">
              <Users className="size-3.5" />
            </span>
          }
        >
          {plural(contractors.length, contractorRole(contractors[0]?.role ?? null))}
        </Chip>
      )}
    </span>
  );
}

function contractorRole(role: string | null): string {
  // The card's researchers are the same people its section names: one noun for them (conversation 36).
  return role && /research/i.test(role) ? "researcher" : "contractor";
}

function span(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

/**
 * How long the work has taken, in one treatment whether it runs or has finished — working time only — and, apart,
 * how long it waited for a person's answer: the clock never counts a wait for you as work.
 */
function Timing({ from, to, waitedMs, waitingSince }: { from: string | null; to: string | null; waitedMs: number; waitingSince: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (to || !from) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [from, to]);
  if (!from) return null;
  const end = to ? Date.parse(to) : now;
  const waitingNow = waitingSince ? Math.max(0, end - Date.parse(waitingSince)) : 0;
  const waited = waitedMs + (Number.isFinite(waitingNow) ? waitingNow : 0);
  const worked = Math.max(0, end - Date.parse(from) - waited);
  // A figure that says nothing (a card restored with every step at one moment) is left out.
  if (!Number.isFinite(worked) || (to && worked < 1000 && waited < 1000)) return null;
  // Nothing worked yet while it waits for you: only the wait is said, never a "Working 0 s" that reads as a stuck clock (conversation 31).
  // Ended having worked under a second (declined at its plan): "Waited for you", never "Worked 0 s".
  if (worked < 1000)
    return waited >= 1000 ? (
      <span className="flex items-center gap-1 tabular-nums" data-timing="">
        <Clock aria-hidden className="size-3.5 shrink-0" />
        {to ? "Waited for you" : "Waiting for you"} {span(waited)}
      </span>
    ) : null;
  return (
    <span className="flex items-center gap-1 tabular-nums" data-timing="">
      <Clock aria-hidden className="size-3.5 shrink-0" />
      {to ? `Worked ${span(worked)}` : `Working ${span(worked)}`}
      {waited >= 1000 && <span className="text-ink-muted"> · {waitingSince && !to ? "waiting for you" : "waited for you"} {span(waited)}</span>}
    </span>
  );
}

/** A credit figure as the card prints it, rounded as {@link formatNumber} rounds it, so sums of what is shown add up. */
function shown(n: number): number {
  return n >= 10 ? Math.round(n) : Math.round(n * 100) / 100;
}

/**
 * Credits used against the estimate, as a slim meter: the accent while under it; over it, the bar in ink up to a tick at
 * the estimate and the overrun in red past it, with the figures in one precision ("23 of 15 credits · 8 over",
 * conversation 38). Work that stopped or was cancelled is drawn in ink, never green (conversation 39e). A finished card
 * says its cost here and nowhere else (conversation 39f).
 */
function CreditMeter({ spent, estimate, done, status, reestimate }: { spent: number; estimate: number | null; done: boolean; status: RunStatus | null; reestimate: WorkView["reestimate"] }) {
  if (estimate === null || estimate <= 0) {
    if (spent <= 0) return null;
    return (
      <span className="text-xs tabular-nums text-ink-muted" data-cost="">
        {done ? `Cost ${formatCredits(spent)}` : `${formatCredits(spent)} so far`}
      </span>
    );
  }
  const over = shown(spent) > shown(estimate);
  const stopped = status === "failed" || status === "cancelled";
  const reestimated = reestimate && (
    <span className="text-xs text-ink-muted" data-reestimate="">
      {/* The new figure is the meter's own line above: this says only that it moved, and from what, so it stays one short
          line in the narrowest card (conversation 5). */}
      Re-estimated after planning
      {reestimate.from !== null && <span className="whitespace-nowrap"> (was about {formatNumber(reestimate.from)})</span>}
      <span className="sr-only">: about {formatCredits(reestimate.to)}</span>
      {reestimate.reason && <span className="sr-only"> {reestimate.reason}</span>}
    </span>
  );
  // Ended work says what it cost in words, never a bar a few percent full under "Finished" that reads as work barely
  // begun (conversation 8, ARCH-011 “Spent”): the cost, the estimate, and only an overrun in red.
  if (done)
    return (
      <div className="flex flex-col gap-1" data-credit-meter={over ? "over" : stopped ? "stopped" : "spent"}>
        <span className="text-xs tabular-nums text-ink-muted" data-cost="">
          Cost {formatNumber(spent)} · estimate about {formatCredits(estimate)}
          {over && <span className="font-semibold text-attention-text">{` · ${formatNumber(shown(shown(spent) - shown(estimate)))} over`}</span>}
        </span>
        {reestimated}
      </div>
    );
  // One language on every card (conversation 32): the track is the estimate, its tick always drawn where the estimate
  // ends; what was used is one fill — the accent while the work runs or finished, ink once it stopped — and only what
  // went past the tick is red.
  const tick = over ? (estimate / spent) * 100 : 100;
  const used = stopped ? "bg-ink-muted" : "bg-primary";
  return (
    <div className="flex flex-col gap-1" data-credit-meter={over ? "over" : stopped ? "stopped" : ""}>
      {/* The bar the card's whole width on every card, its words under it, so sibling bars are one length (conversation 9). */}
      <div className="flex flex-col gap-1">
        <div
          role="meter"
          aria-label="Credits used against the estimate"
          aria-valuemin={0}
          aria-valuemax={estimate}
          aria-valuenow={Math.round(spent * 100) / 100}
          className="relative flex h-3 w-full items-center"
        >
          <span className="relative h-1.5 w-full overflow-hidden rounded-full bg-quiet">
            <span data-used="" className={cn("absolute inset-y-0 left-0 transition-width duration-500 motion-reduce:transition-none", used)} style={{ width: `${over ? tick : Math.max(2, Math.min(1, spent / estimate) * 100)}%` }} />
            {over && <span data-overrun="" className="absolute inset-y-0 right-0 bg-attention" style={{ width: `${100 - tick}%` }} />}
          </span>
          {/* The track's end is the estimate; a tick marks it only when the bar has run past it (conversation #12). */}
          {over && <span aria-hidden data-estimate-tick="" className="absolute inset-y-1 w-px -translate-x-1/2 rounded-full bg-ink" style={{ left: `${tick}%` }} />}
        </div>
        <span className={cn("text-xs tabular-nums", over ? "font-semibold text-attention-text" : "text-ink-muted")}>
          {formatNumber(spent)} of about {formatCredits(estimate)}
          {over && ` · ${formatNumber(shown(shown(spent) - shown(estimate)))} over`}
        </span>
      </div>
      {reestimated}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------------------------

/** Each part's state in the status vocabulary (ARCH-011): its tag's tone, its step's node, its share of the track. */
const STATE_STYLE: Record<PartState, { dot: string; bar: string; tone: BadgeTone }> = {
  waiting: { dot: "border-border-strong bg-surface text-ink-muted", bar: "bg-quiet", tone: "neutral" },
  working: { dot: "border-primary-line bg-surface text-primary", bar: "bg-primary bg-stripe animate-sheen motion-reduce:animate-none", tone: "info" },
  checking: { dot: "border-primary bg-surface text-primary", bar: "bg-primary-soft", tone: "info" },
  repair: { dot: "border-warn bg-warn-tint text-warn-text", bar: "bg-warn", tone: "warn" },
  passed: { dot: "border-success bg-success text-primary-ink", bar: "bg-success", tone: "good" },
  // Done before: the same green family, but its own segment, pale with an edge, apart from what passed this time (conversation 39d).
  // Solid like any part that is done (conversation #13): a hollow segment read as not done; its tag says "Done before".
  carried: { dot: "border-success bg-success-tint text-success-text", bar: "bg-success", tone: "good" },
  "needs-look": { dot: "border-warn bg-surface text-warn-text", bar: "bg-warn", tone: "warn" },
  failed: { dot: "border-attention bg-attention text-primary-ink", bar: "bg-attention", tone: "bad" },
  // Cancelled part-way: grey, never the failure red (conversation 31).
  stopped: { dot: "border-border-strong bg-quiet text-ink-muted", bar: "bg-border-strong", tone: "neutral" },
};

/** A node's mark: an empty ring waits; a ring with a moving arc works; a tick passed; a clock-back was done before. */
function StateIcon({ state }: { state: PartState }) {
  const cls = "size-3.5";
  switch (state) {
    case "passed":
      return <Check aria-hidden className={cls} strokeWidth={3} />;
    case "carried":
      return <History aria-hidden className={cls} strokeWidth={2.5} />;
    case "working":
      return <span aria-hidden className="absolute -inset-0.5 animate-spin rounded-full border-2 border-transparent border-t-primary motion-reduce:animate-none" />;
    case "checking":
      return <Eye aria-hidden className={cls} strokeWidth={2.5} />;
    case "repair":
      return <RotateCcw aria-hidden className={cls} strokeWidth={2.5} />;
    case "needs-look":
      return <Eye aria-hidden className={cls} />;
    case "failed":
      return <X aria-hidden className={cls} strokeWidth={3} />;
    case "stopped":
      return <Square aria-hidden className="size-2.5 fill-current" />;
    default:
      return null;
  }
}

/**
 * The plan's summary track: one equal segment per part it counts, in order — so "2 of 2 parts done" is two segments
 * (conversation 30). The security review is a step of its own in the stepper, not a part, so it has no segment.
 */
function Track({ work }: { work: WorkView }) {
  // Drawn for every plan, a single part too, so sibling cards look alike; a part that needs a look is its amber segment (conversation 7).
  if (work.parts.length === 0) return null;
  return (
    <div aria-hidden className="flex gap-1" data-plan-track="">
      {work.parts.map((part) => (
        <span key={part.id} data-segment={part.state} className={cn("h-1.5 min-w-0 flex-1 overflow-hidden rounded-full", STATE_STYLE[part.state].bar)} />
      ))}
    </div>
  );
}

function reviewStateOf(work: WorkView): PartState | null {
  return work.review === null ? null : work.review === "passed" ? "passed" : work.review === "repair" ? "repair" : "checking";
}

/** The plan's header row: its name, how far it has got, and (finished work) the toggle — the same row open or folded. */
function PlanHeader({ work, toggle }: { work: WorkView; toggle: ReactNode }) {
  const carried = work.parts.filter((p) => p.state === "carried").length;
  const looks = work.parts.filter((p) => p.state === "needs-look").length;
  return (
    <div className="flex min-h-6 items-center justify-between gap-2">
      <h4 className="text-sm font-semibold text-ink">The plan</h4>
      <span className="flex items-center gap-3">
        <span className="text-xs tabular-nums text-ink-muted" data-parts-done="">
          {work.done} of {plural(work.parts.length, "part")} done{carried > 0 && ` · ${carried} before`}
          {looks > 0 && <span className="font-semibold text-warn-text">{` · ${looks} ${looks === 1 ? "needs" : "need"} a look`}</span>}
        </span>
        {toggle}
      </span>
    </div>
  );
}

/** Finished work's plan, folded: its header and its track, so how it went is seen without opening it (conversation 36). */
function PlanSummary({ work, toggle }: { work: WorkView; toggle: ReactNode }) {
  return (
    <section aria-label="The plan" className="flex flex-col gap-2" data-plan="summary">
      <PlanHeader work={work} toggle={toggle} />
      <Track work={work} />
    </section>
  );
}

/** The plan: its header, the summary track, then each part by name in a stepper, its state at the end of its row. */
function Plan({ work, technical, toggle, ended }: { work: WorkView; technical: boolean; toggle: ReactNode; ended: boolean }) {
  const total = work.parts.length;
  const accepted = work.run.plan?.accepted ?? false;
  const [chosen, setChosen] = useState<string | null>(null);
  // A plan still waiting for its answer opens no part: nothing in it has started (conversation 32).
  const open = chosen ?? work.active ?? (accepted ? (work.parts.find((p) => p.state !== "passed" && p.state !== "carried")?.id ?? null) : null);
  const reviewState = reviewStateOf(work);
  return (
    <section aria-label="The plan" className="flex flex-col gap-2.5" data-plan="stepper">
      <PlanHeader work={work} toggle={toggle} />
      <Track work={work} />
      <ol className="flex flex-col" aria-label="Parts">
        {work.parts.map((part, i) => (
          <StepperRow key={part.id} part={part} index={i} total={total} open={open === part.id} onOpen={() => setChosen(open === part.id ? "" : part.id)} technical={technical} accepted={accepted} last={i === total - 1 && !reviewState} ended={ended} />
        ))}
        {reviewState && <ReviewRow state={reviewState} label={work.review === "passed" ? "Passed" : work.review === "repair" ? "Fixing what it found" : "Being checked"} />}
      </ol>
    </section>
  );
}

/** The work's short name, on at most two lines; the whole of what was asked one tap away. */
function Title({ title, asked }: { title: string; asked: string | null }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <h3 tabIndex={-1} data-card-heading="" className="line-clamp-3 rounded-xs font-sans text-sm font-semibold leading-snug text-ink" title={title}>
        {title}
      </h3>
      {asked && (
        <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all} className="self-start rounded-xs text-xs font-semibold text-primary-link hover:text-primary-hover touch:-my-2.5 touch:min-h-touch">
          {all ? "Hide what was asked" : "Show what was asked"}
        </button>
      )}
      {/* Said as what you asked, in sentence case — never a lowercase fragment (conversation #16). */}
      {asked && all && (
        <p className="max-w-prose whitespace-pre-line text-sm text-ink-body" data-asked="">
          <span className="font-semibold text-ink">You asked: </span>
          {sentenceCase(asked)}
        </p>
      )}
    </>
  );
}

/** A step's node: centred on its row's first line; the line to the next node runs from this centre to that one's. */
function Node({ state, last, line }: { state: PartState; last: boolean; line: string }) {
  return (
    <>
      {!last && <span aria-hidden data-step-line="" className={cn("absolute -bottom-5 left-3 top-5 -ml-px w-0.5", line)} />}
      <span className={cn("relative z-10 mt-2 flex size-6 shrink-0 items-center justify-center rounded-full border-2", STATE_STYLE[state].dot)}>
        <StateIcon state={state} />
      </span>
    </>
  );
}

/** The security review: a step like the parts, with its own node, tag and the same column for the chevron. */
function ReviewRow({ state, label }: { state: PartState; label: string }) {
  return (
    <li className="relative flex gap-3" data-part-state={state} data-review="">
      <Node state={state} last line="" />
      {/* Laid out as a part is: its name, its tag under it (conversation 11). */}
      <div className="flex min-h-touch min-w-0 flex-1 flex-col items-start gap-1 py-1.5 pt-2">
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-ink">
          <LockKeyhole aria-hidden className="size-4 shrink-0 text-ink-muted" />
          Security review
        </span>
        <Badge tone={STATE_STYLE[state].tone} className="max-w-full">
          {label}
        </Badge>
      </div>
    </li>
  );
}

const StepperRow = memo(function StepperRow({ part, index, total, open, onOpen, technical, accepted, last, ended }: { part: WorkPart; index: number; total: number; open: boolean; onOpen: () => void; technical: boolean; accepted: boolean; last: boolean; ended: boolean }) {
  const settled = part.state === "passed" || part.state === "carried";
  return (
    <li className="relative flex gap-3" data-part-state={part.state} data-open-part={open ? "" : undefined}>
      <Node state={part.state} last={last} line={settled ? "bg-success" : "bg-border"} />
      <div className={cn("flex min-w-0 flex-1 flex-col pb-1", open && "pb-3")}>
        {/* The part's name, then its state at the end of the same row: six parts stand as six rows (conversation 35). */}
        {/* The part's name the row's whole width, its tag under it: a tag beside it squeezed names into four-line columns (conversation 11). */}
        <button type="button" onClick={onOpen} aria-expanded={open} className="-ml-1.5 flex min-h-touch w-full items-start gap-2 rounded-xs py-1.5 pl-1.5 text-left focus-visible:ring-offset-0">
          <span className="flex min-w-0 flex-1 flex-col items-start gap-1 pt-0.5">
            <span className={cn("break-words text-sm", open ? "font-semibold text-ink" : "text-ink-body")}>
              <span className="sr-only">
                Part {index + 1} of {total}:{" "}
              </span>
              {part.label}
            </span>
            <Badge tone={STATE_STYLE[part.state].tone} className="max-w-full">
              {partStateLabel(part.state, part.repairs)}
            </Badge>
          </span>
          <ChevronDown aria-hidden className={cn("mt-1 size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        {open && (
          <div className="mt-1 rounded-xs border bg-ground px-3 py-2.5">
            <PartBody part={part} technical={technical} accepted={accepted} ended={ended} />
          </div>
        )}
      </div>
    </li>
  );
});

const TASK_WORD: Record<WorkTask["status"], string> = { open: "Waiting", working: "Working", done: "Done", failed: "Did not succeed" };

/** Who holds a task, in words: a person by name, a role while nobody is hired for it, and "Unassigned" only when nobody has it and nothing is being done. */
function holderOf(t: WorkTask): string {
  if (t.holder) return t.holder;
  return t.status === "working" ? "Being worked on" : t.status === "done" || t.status === "failed" ? "—" : "Unassigned";
}

/**
 * Under a part: its tasks with who holds each and how it went, what the checker said, and what the tools did. A part
 * nothing has happened in yet says so in words, never an empty box (conversation 32). A task's state is a word beside
 * its holder — the part's own tag already says where the part is — and only a failure is a tag.
 */
function PartBody({ part, technical, accepted, ended }: { part: WorkPart; technical: boolean; accepted: boolean; ended: boolean }) {
  const [actions, setActions] = useState(false);
  const idOf = useEmployeeIds();
  const sentence = tallySentence(part.tools);
  const nothingYet = part.tasks.length === 0 && !part.outcome && !sentence;
  return (
    <div className="flex flex-col gap-1.5 text-sm" data-part-body="">
      {nothingYet && <p className="text-ink-muted">{accepted ? "Not started yet: it starts when the parts before it are done." : "Not started: it starts once you accept the plan."}</p>}
      {part.tasks.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Tasks">
          {part.tasks.map((t) => (
            <li key={t.id} className="flex min-w-0 items-center gap-2">
              <span className="w-14 shrink-0 text-xs font-semibold text-ink-muted">{TASK_ROLE_LABEL[t.role]}</span>
              {t.holder ? <Avatar name={t.holder} seed={t.holderKind === "role" ? undefined : idOf(t.holder)} size="xs" /> : null}
              <span className={cn("min-w-0 flex-1 truncate", t.holder ? "text-ink-body" : "text-ink-muted")}>{holderOf(t)}</span>
              {t.status === "failed" && part.state === "needs-look" ? (
                // The task of a part whose check needs a look did not fail: it says what its part says (conversation 6).
                <Badge tone="warn" className="shrink-0">
                  Needs a look
                </Badge>
              ) : t.status === "failed" ? (
                <Badge tone="bad" className="shrink-0">
                  {TASK_WORD.failed}
                </Badge>
              ) : (
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-muted" data-task-state={t.status}>
                  {t.status === "working" && <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />}
                  {t.status === "done" && <Check aria-hidden className="size-3.5 text-success" strokeWidth={3} />}
                  {TASK_WORD[t.status]}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Ended on this part, its reason is the card's outcome callout below: said once, not twice (conversation 12). */}
      {part.outcome && !(ended && (part.state === "needs-look" || part.state === "failed")) && <p className="text-ink-muted">{part.outcome}</p>}
      {sentence && <p className="text-xs text-ink-muted">{sentence}</p>}
      {technical && part.tools.actions.length > 0 && (
        <>
          <button type="button" onClick={() => setActions((a) => !a)} aria-expanded={actions} className="self-start rounded-xs text-xs font-semibold text-primary-link hover:text-primary-hover">
            {actions ? "Hide each action" : `Each action (${part.tools.total})`}
          </button>
          {actions && (
            <ol className="flex max-h-48 flex-col gap-0.5 overflow-y-auto rounded-xs border bg-surface p-2 font-mono text-xs">
              {part.tools.actions.map((a) => (
                <li key={a.seq} className="truncate">
                  {a.name}
                  {a.detail ? `: ${a.detail}` : ""}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------------------------

/** What a researcher is doing, in the present tense while it works: "Looking for existing products". */
const PRESENT: [RegExp, string][] = [
  [/^looked\b/i, "Looking"],
  [/^checked\b/i, "Checking"],
  [/^searched\b/i, "Searching"],
  [/^found\b/i, "Finding"],
  [/^read\b/i, "Reading"],
  [/^compared\b/i, "Comparing"],
  [/^asked\b/i, "Asking"],
];

function lookingFor(title: string): string {
  const t = title.trim();
  for (const [past, now] of PRESENT) if (past.test(t)) return t.replace(past, now);
  if (/^[a-z]+ing\b/i.test(t)) return t;
  return `Looking for ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
}

/** Finished research, folded: how many reported, and the toggle in the same place as when it is open. */
function ResearchSummary({ researchers, toggle }: { researchers: Researcher[]; toggle: ReactNode }) {
  const finished = researchers.filter((r) => r.state !== "working").length;
  return (
    <section aria-label="The researchers" className="flex min-h-6 items-center justify-between gap-2" data-researchers="summary">
      <h4 className="text-sm font-semibold text-ink">{researchers.length === 1 ? "The researcher" : `${researchers.length} researchers`}</h4>
      <span className="flex items-center gap-3">
        <span className="text-xs tabular-nums text-ink-muted">
          {finished} of {researchers.length} reported
        </span>
        {toggle}
      </span>
    </section>
  );
}

function Researchers({ researchers, stacked, paused, toggle }: { researchers: Researcher[]; stacked: boolean; paused: boolean; toggle: ReactNode }) {
  const finished = researchers.filter((r) => r.state !== "working").length;
  // Side by side where there is room; below about 400 px each researcher is a row.
  const columns = stacked ? "grid-cols-1" : researchers.length >= 3 ? "grid-cols-3" : researchers.length === 2 ? "grid-cols-2" : "grid-cols-1";
  return (
    <section aria-label="The researchers" className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-ink">{researchers.length === 1 ? "The researcher" : `${researchers.length} researchers, at the same time`}</h4>
        <span className="flex items-center gap-3">
          <span className="text-xs tabular-nums text-ink-muted">
            {finished} of {researchers.length} reported
          </span>
          {toggle}
        </span>
      </div>
      <ul className={cn("grid gap-x-4 gap-y-1", columns)} data-researchers={stacked ? "rows" : "tiles"}>
        {researchers.map((r) => {
          // While the work waits for an answer nobody is searching: the ring stands still (conversation 39a).
          const spinning = r.state === "working" && !paused;
          return (
            // A row like the plan's steps — a node and its words, no box of its own — so nothing reads as an option to pick (conversation 28).
            <li key={r.id} data-researcher={r.state} className="flex min-w-0 items-start gap-3 py-1">
              <span aria-hidden className={cn("relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2", r.state === "working" ? (spinning ? "border-primary-line bg-surface text-primary" : "border-border-strong bg-quiet text-ink-muted") : r.state === "done" ? "border-success bg-success text-primary-ink" : "border-attention bg-attention text-primary-ink")}>
                {spinning ? <StateIcon state="working" /> : r.state === "working" ? <Pause className="size-3" strokeWidth={3} /> : r.state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : r.state === "stopped" ? <X className="size-3.5" strokeWidth={3} /> : null}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                {/* Never cut to a fragment: two lines in a row, three in a tile (conversation 39j). */}
                <span className={cn("text-sm text-ink", stacked ? "line-clamp-2" : "line-clamp-3")} title={r.title}>
                  {r.state === "working" ? lookingFor(r.title) : r.title}
                </span>
                <span className="text-xs tabular-nums text-ink-muted">
                  {r.state === "working"
                    ? `${paused ? "Paused at " : ""}${r.maxSearches ? `${Math.min(r.searches, r.maxSearches)} of ${r.maxSearches} searches` : plural(r.searches, "search", "searches")}`
                    : `${r.state === "done" ? "Reported" : "Stopped"} · ${plural(r.searches, "search", "searches")}`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// The outcome
// ---------------------------------------------------------------------------------------------

/**
 * How finished work ended, in one treatment on every card: the sentence, then what to do next at natural width — open
 * the app it built or changed, read the verdict — and the whole run, always as the same link (conversation 38, 49).
 * Work that did not pass says which part failed in a titled callout in ink, its tag the card's only red (conversation 36,
 * #14); work that was cancelled says so once (conversation 39g); either can be tried again. Its cost is the meter's, above.
 */
function Outcome({ work, runId, status, research }: { work: WorkView; runId: string; status: RunStatus | null; research: boolean }) {
  const run = useGetRunQuery(runId).data;
  const said = work.run.finishedSummary ?? run?.summary ?? null;
  // A quoted check that ends with its own full stop mid-sentence ("…records it.” stopped before…") reads as two
  // sentences: the stop goes, so the quote is set apart from the words after it (conversation 12).
  const outcome = said ? curlyQuotes(said).replace(/\.”(\s+[a-z])/g, "”$1") : null;
  const failed = status === "failed";
  const cancelled = status === "cancelled";
  const tree = useActiveTree().data;
  // Every finished card that left an app running offers it (conversation #15): a try again carried the earlier run's
  // placement over, so its app is read from where the run sits when its own log never placed one.
  const appId = status === "finished" ? (work.run.app?.id ?? appAt(tree, run?.scope ?? null) ?? appOfIdea(tree, run?.ideaId ?? null)) : null;
  let primary: ReactNode = null;
  if (appId) primary = <OpenApp appId={appId} />;
  else if (research && run?.ideaId && status === "finished")
    primary = (
      <Link href={paths.idea(run.ideaId)} className={buttonVariants({ size: "sm" })}>
        Read the verdict
      </Link>
    );
  const retry = (failed || cancelled) && run?.canTryAgain;
  const failedAt = work.parts.findIndex((p) => p.state === "failed");
  const failedPart = failedAt >= 0 ? work.parts[failedAt] : undefined;
  // A part stopped because its check needs a person's look did not fail: it is said in amber, apart from a failure (conversation 29).
  const lookAt = failedPart ? -1 : work.parts.findIndex((p) => p.state === "needs-look");
  const lookPart = lookAt >= 0 ? work.parts[lookAt] : undefined;
  // "Cancelled." said again under a card whose tag already says Cancelled says nothing.
  const restates = cancelled && !!outcome && /^(?:this work was )?cancelled\.?$/i.test(outcome.trim());
  // Declined by a person: said in the ordinary voice, its first sentence only — the note is the receipt's, said once there —
  // with no red box and no loud retry; the whole run offers it again (conversation 3).
  if (declinedHere(work, status))
    return (
      <section aria-label="How it ended" data-result="declined" className="flex flex-col gap-2.5">
        <p className="text-sm text-ink">{declinedSentence(outcome)} It can be tried again from the whole run.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <WholeRun runId={runId} />
        </div>
      </section>
    );
  return (
    <section aria-label="How it ended" data-result={status ?? ""} className="flex flex-col gap-2.5">
      {failed && lookPart ? (
        <div role="note" data-needs-look="" className="flex gap-2.5 rounded-xs border border-warn bg-warn-tint px-3 py-2.5">
          <Eye aria-hidden className="mt-0.5 size-4 shrink-0 text-warn-text" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-semibold text-warn-text">{`Part ${lookAt + 1} of ${work.parts.length} needs a look: ${lookPart.label}`}</p>
            {outcome && <p className="text-sm text-ink-body">{outcome}</p>}
          </div>
        </div>
      ) : failed ? (
        // The card's one red is its status tag: the callout under it says which part and why in ink, on the quiet ground,
        // so a failed card never carries two reds (conversation #14).
        <div role="note" data-failure="" className="flex gap-2.5 rounded-xs border bg-ground px-3 py-2.5">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-semibold text-ink">{failedPart ? `Part ${failedAt + 1} of ${work.parts.length} did not pass: ${failedPart.label}` : research ? "The research did not finish" : "It stopped before it finished"}</p>
            {outcome && <p className="text-sm text-ink-body">{outcome}</p>}
          </div>
        </div>
      ) : (
        outcome && !restates && <p className="text-sm text-ink">{outcome}</p>
      )}
      {retry && <TryAgain runId={runId} ideaId={run.ideaId} why={run.budgetExhausted ? "budget" : cancelled ? "cancelled" : "failed"} showCredits={run.budgetExhausted} flat />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {primary}
        <WholeRun runId={runId} />
      </div>
    </section>
  );
}

/** The app a scope path names (`org/division/project/app`), from the tree; null above an app's level. */
function appAt(tree: Tree | undefined, scope: string | null): string | null {
  const [, d, p, a] = (scope ?? "").split("/");
  if (!tree || !d || !p || !a) return null;
  return tree.divisions.find((x) => x.slug === d)?.projects.find((x) => x.slug === p)?.apps.find((x) => x.slug === a)?.id ?? null;
}

/** The one app the project an idea became holds (a build tried again places nothing itself: the first try did). */
function appOfIdea(tree: Tree | undefined, ideaId: string | null): string | null {
  if (!tree || !ideaId) return null;
  const apps = tree.divisions.flatMap((d) => d.projects).find((p) => p.ideaId === ideaId)?.apps ?? [];
  return apps.length === 1 ? (apps[0]?.id ?? null) : null;
}

/** The app a build or a change made: open it, by its own name. */
function OpenApp({ appId }: { appId: string }) {
  const app = useGetAppQuery(appId).data;
  if (!app) return null;
  return (
    <a href={app.addresses.subdomain ?? app.addresses.path} target="_blank" rel="noreferrer noopener" className={buttonVariants({ size: "sm" })}>
      Open {app.name}
    </a>
  );
}

/** A person's stable id from their name, read from the organisation, so their avatar is their colour everywhere (ARCH-011). */
function useEmployeeIds(): (name: string) => string {
  const tree = useActiveTree().data;
  const ids = useMemo(() => (tree ? employeeIds(tree) : new Map<string, string>()), [tree]);
  return (name: string) => ids.get(name) ?? name;
}
