import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, CircleAlert, XCircle } from "lucide-react";
import { ConfirmCard } from "@/components/ui/confirm";
import { Disclosure, Fold } from "@/components/Fold";
import { useViewport } from "@/lib/useViewport";
import { useActiveOrganisation } from "@/lib/useActiveOrganisation";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Markdown } from "@/components/Markdown";
import { Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Alert, STATES, StatusTag } from "@/components/ui/alert";
import { NO_VALUE, Stat, StatRow } from "@/components/ui/stat";
import { SECTION, SideCard, TITLE, useShowAll } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { LINK } from "@/components/ui/layout";
import { capitalise, formatCredits, formatDate, headlineCredits, formatNumber, formatTime, plural, roundShown, share } from "@/lib/format";
import { ESTIMATE_FLOOR, spentAgainst } from "@/lib/estimates";
import { addShown, partTotals } from "./partTotals";
import { RISE } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { plainOrNull } from "@/lib/plain";
import { breakpoints } from "@/lib/tokens";
import { cn } from "@/lib/utils";
import { useWordClamp } from "@/lib/wordClamp";
import { useAppDispatch, useAppSelector } from "@/store";
import { api, useControlRunMutation, useGetAppQuery, useGetIdeaQuery, useGetRunQuery } from "@/store/api";
import { decidedSentence } from "@/features/verdict/verdictModel";
import type { Run, RunEvent, RunStatus } from "@/store/types";
import type { StreamStatus } from "@/store/runsSlice";
import { AppShell } from "../shell/AppShell";
import { usePageConversation } from "../conversation/pageConversation";
import { deriveRun, onePageScored, scoredWords, EXPIRED, isStartDeclined, isTerminal, lastSeq, planItemLabel, type DerivedApproval, type DerivedPlan, type DerivedRun, type DerivedTask, type Mode, type PlanItem, type StepTone } from "./runModel";
import { distinctReplies } from "../home/conversationModel";
import { actionCount, buildTimeline, groupCredits, PART_FINISH, PART_START, type Timeline, type TimelineGroup, type TimelineItem, type TimelineStep } from "./timeline";
import { useRunStream } from "./useRunStream";
import { askDeclinedEnd, planState, stoppedAfterParts } from "./runEnd";
import { ApprovalCard } from "./ApprovalCard";
import { ANSWER_CUT_OFF } from "./retryModel";
import { TryAgain } from "./TryAgain";
import { curlyQuotes, fullRequest, kindWord, shortRunName } from "./runHeading";
import { hasMarkdown, plainMarkdown, underPart, withoutTryAgain } from "./runWords";
import { hasLooseTasks, partOfTask, partTasks, taskPhrases, taskState } from "./runTasks";

const STATUS: Record<RunStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: "Waiting to start", tone: "neutral" },
  running: { label: "Working", tone: "info" },
  // Waiting on an approval wears the approval's own tone (STATES), so the run's tag and the card's "Needs you" agree (small 18).
  waiting: { label: "Waiting for you", tone: STATES["approval-asked"].tone as BadgeTone },
  paused: { label: "Paused", tone: "warn" },
  finished: { label: "Finished", tone: "good" },
  failed: { label: "Did not succeed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/** Work the owner declined at its start: not a failure, and said in the same neutral voice as a pause (D19). */
const DECLINED = { label: "You declined to start this", tone: "neutral" as BadgeTone };
/** A plan the owner declined: their own decision, never a red "did not succeed". */
const PLAN_DECLINED = { label: "Declined by you", tone: "neutral" as BadgeTone };
/** Work its budget stopped: held, as a budget pause is (ARCH-011), never the red a real failure wears. */
const BUDGET_STOPPED = { label: "Stopped by its budget", tone: STATES["paused-by-budget"].tone as BadgeTone };


/** The events that change a run's state: once one arrives after a control, the log is the status again. */
const STATE_EVENTS = new Set(["run.paused", "run.resumed", "run.finished"]);

/** How many of a section's latest steps are drawn at first; earlier ones on request, this many at a time. */
const STEPS_AT_ONCE = 200;
/** On a phone: a screenful or two, so a long run's page opens short. */
const PHONE_STEPS_AT_ONCE = 12;

/** One quiet ink for every step's mark; only a refusal or a failure is marked in red. */
const TONE_CLASS: Record<StepTone, string> = {
  structure: "bg-ground text-ink-body",
  people: "bg-ground text-ink-body",
  factory: "bg-ground text-ink-body",
  money: "bg-ground text-ink-body",
  attention: "bg-attention-tint text-attention-text",
  // A question put to the owner: the waiting tone of an approval (STATES["approval-asked"]), never the alarm.
  approval: "bg-primary-tint text-primary-hover",
  quiet: "bg-ground text-ink-muted",
};

/**
 * Every row of the timeline is one grid — mark | who and what | cost | time — so cost and time sit in the same two columns
 * on every row, and a column can be read straight down. On a phone the words take the whole width beside the mark, and the
 * time and the cost are one quiet line under them (`MetaLine`), rather than a column that leaves the words a third of it.
 */
const ROW = "grid grid-cols-lead-grow items-start gap-x-3 sm:grid-cols-step-wide";
/**
 * A step's words on a phone: the title beside its mark, and everything under the title — its detail, "Show all of it", when
 * and what it cost — across the whole row, under the mark too, so two levels of indent never leave a step's detail a 170 px
 * column (final review small #20). The indent itself stays: it is the hierarchy, and the academy's step number sits in it
 * (4fd58a58, BLD-09). Parts and pieces of work, which are buttons the academy rings, keep their words in one column, so the
 * ring and its number land where BLD-09 holds them. From `sm` a step's words are one column beside the mark, as before.
 */
const WORDS = "flex min-w-0 flex-col";
/** Pulled back under the mark (its 2 rem and the 0.75 rem gap): the boxes the academy rings stay where they were. */
const UNDER = "max-sm:-ml-11";
/** The title beside the mark keeps at least the mark's height on a phone, so what is pulled under the mark starts below it. */
const BESIDE = "max-sm:min-h-8";
/**
 * "Show all of it" / "Show less" under words: a thumb's height where worked by touch, but pulled into the lines around it
 * (`-my-3`), so the time under it sits as close as it does under a step with no such link (final review small #21).
 */
const MORE = "self-start rounded-xs text-sm font-semibold text-primary-link hover:text-primary-hover touch:min-h-touch touch:-my-3";

/**
 * Whether the element with `id` has been on screen and nothing has scrolled it away yet: true while it is first in view, false
 * from the first time it leaves the screen on (so what replaces it, once shown, stays put while it is used). False where it
 * cannot be watched (no IntersectionObserver), so what depends on it is shown rather than lost.
 */
function useStillInView(id: string, watch: boolean): boolean {
  const [state, setState] = useState<"in" | "gone">("in");
  useEffect(() => {
    if (!watch || typeof IntersectionObserver === "undefined") return;
    const el = document.getElementById(id);
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setState((was) => (was === "gone" ? was : entry?.isIntersecting ? "in" : "gone")));
    io.observe(el);
    return () => io.disconnect();
  }, [id, watch]);
  return watch && typeof IntersectionObserver !== "undefined" && state === "in";
}

/** A media query as state: the side panel is beside the page only where the page keeps room for itself. */
function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (listener) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
      const q = window.matchMedia(query);
      q.addEventListener("change", listener);
      return () => q.removeEventListener("change", listener);
    },
    () => (typeof window === "undefined" || typeof window.matchMedia !== "function" ? true : window.matchMedia(query).matches),
    () => true,
  );
}

export function RunView({ runId }: { runId: string }) {
  const query = useGetRunQuery(runId);
  const view = viewOf(query);
  // The active organisation: the entered one in God mode, the person's own otherwise.
  const org = useActiveOrganisation().organisation;
  // Beside the page from 1280: below it the page needs the whole width (a 1024 laptop, a phone on its side), and the
  // tasks are drawn in the page instead.
  const beside = useMinWidth(breakpoints.xl);
  const name = view.kind === "loaded" ? shortRunName(view.data.title) : "Work";
  // The trail runs through the division and project the work is in (desktop 19): the shell builds it from the work's scope
  // (organisation / division / project), and the page adds only its own tail.
  // The trail's last step is the page's whole name, cut by the room the row has rather than at a fixed length (desktop 24); the
  // run's whole title is its tooltip.
  const crumbs: { label: string; short?: string; href?: string }[] = [view.kind === "loaded" ? { label: view.data.title, short: curlyQuotes(name) } : { label: name }];
  const scope = view.kind === "loaded" ? view.data.scope : (org?.slug ?? null);
  // The conversation at the level the work belongs to (its app, project or division), docked beside it (ARCH-012).
  const talk = usePageConversation(view.kind === "loaded" && view.data.scope ? { scope: view.data.scope } : null);
  // Beside the page: the tasks the plan does not show, when there are any; otherwise the page has the width to itself.
  const events = useAppSelector((s) => s.runs[runId]?.events);
  const asideDerived = useMemo(() => deriveRun(events ?? []), [events]);
  const aside = view.kind === "loaded" && beside && hasLooseTasks(asideDerived) ? <TasksCard derived={asideDerived} /> : undefined;
  return (
    <AppShell scope={scope ?? undefined} crumbs={crumbs} aside={aside} talk={talk}>
      {view.kind === "loading" && <RunSkeleton />}
      {view.kind === "failed" && (
        <Failed title={view.status === 404 ? "This work could not be found" : "This work could not be loaded"} reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />
      )}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          <RunBody run={view.data} refetch={() => void query.refetch()} inline={!beside} />
        </>
      )}
    </AppShell>
  );
}

function RunSkeleton() {
  return (
    <Loading label="Loading the work" className="flex flex-col gap-6">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-24 rounded-md" />
      <Skeleton className="h-64 rounded-md" />
    </Loading>
  );
}

function RunBody({ run, refetch, inline }: { run: Run; refetch: () => void; inline: boolean }) {
  const [retry, setRetry] = useState(0);
  const log = useRunStream(run.id, retry);
  const mode = useAppSelector((s) => s.ui.mode);
  // Derived once per batch of events, not once per render: a long build carries thousands of them.
  const derived = useMemo(() => deriveRun(log.events), [log.events]);
  const [control, controlState] = useControlRunMutation();
  const [controlError, setControlError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  // What a pause, resume or cancel just did, and how far the log had got then: until the log itself records a change
  // of state after it, the screen keeps the answer, so a button never flips back to what it was before it was pressed.
  const [settled, setSettled] = useState<{ status: RunStatus; seq: number } | null>(null);
  const logMoved = settled !== null && log.events.some((e) => e.seq > settled.seq && STATE_EVENTS.has(e.type));

  // The log speaks for the run only once it has caught up with what the run's own read saw: while an old run's log is
  // still arriving, its first events ("started") would say "Working" about work that ended long ago.
  const caughtUp = lastSeq(log.events) >= run.lastSeq || log.stream === "failed";
  const fromLog = caughtUp ? derived.status : null;
  // While a control request is in flight the optimistic status wins; then what it did; afterwards the log.
  const status: RunStatus = controlState.isLoading ? run.status : settled && !logMoved ? settled.status : (fromLog ?? run.status);
  const terminal = isTerminal(status);
  // What the page knows of the run beyond its log (whether it can be tried again) was read while it ran: once the log
  // says it ended, read it again, so "Try again" is offered here as it is on the idea's page (D20).
  const logEnded = isTerminal(derived.status);
  useEffect(() => {
    if (logEnded && !isTerminal(run.status)) refetch();
  }, [logEnded, run.status, refetch]);
  // Once the work is placed its scope moves to the project it now lives in: read the run again, so the trail and the
  // conversation beside it follow it there rather than staying on the organisation (desktop 4).
  const placed = log.events.some((e) => e.payload?.milestone === "placed" || (e.payload?.kind === "workflow.step" && e.payload?.step === "placement"));
  // Once, and through the cache (the run's tag), never `refetch`: that is a new function on every render, so keyed on it the
  // run was read over and over, and called before its query had started it threw (RTK 38) and blanked the page.
  const dispatch = useAppDispatch();
  const readAfterPlacing = useRef(false);
  useEffect(() => {
    if (!placed || readAfterPlacing.current) return;
    readAfterPlacing.current = true;
    dispatch(api.util.invalidateTags([{ type: "Run", id: run.id }]));
  }, [placed, dispatch, run.id]);
  // A declined start finishes cancelled with reason declined_at_start (older runs: failed, known by the summary).
  const declined = (status === "failed" || status === "cancelled") && (isStartDeclined(derived.finishedSummary, derived.finishedReason) || isStartDeclined(run.summary, run.reason));
  const planDeclined = status === "failed" && !declined && [run.summary, derived.finishedSummary].some((s) => s?.startsWith("The owner rejected the plan"));
  // run.finished's summary may be technical (ARCH-004); normal mode says the closing message instead. A conversation's
  // outcome is its reply, as written (D13).
  const reply = run.kind === "conversation" ? (distinctReplies(derived.messages).at(-1)?.text ?? null) : null;
  const lastPlain = [...derived.messages].reverse().find((m) => m.from !== "owner" && plainOrNull(m.text))?.text ?? null;
  const said = reply ?? plainOrNull(derived.finishedSummary) ?? (derived.finishedSummary ? lastPlain : null);
  const outcome = mode === "technical" ? [derived.finishedSummary, derived.finishedDetail ?? run.detail].filter(Boolean).join("\n\n") || null : said && curlyQuotes(said);
  const budgetStopped = terminal && status !== "finished" && !!run.budgetExhausted;
  // A conversation whose every ask was declined did not do what it was asked: its reply says so, and a green "Finished"
  // beside "…was not done" contradicted it (real-stack 4). It reads as the owner's own decision, never as a failure.
  const askDeclined = status === "finished" && askDeclinedEnd(run.kind, derived.approvals);
  const badge = declined ? DECLINED : planDeclined || askDeclined ? PLAN_DECLINED : budgetStopped ? BUDGET_STOPPED : STATUS[status];
  const kind = kindWord(run);
  const live = log.stream === "open" && (status === "running" || status === "queued");
  // The figure shown before the work began, and the plan's re-estimate beside it (R2-8); a log with no estimate yet
  // leaves the run's own single figure standing in.
  // The server gives both (firstEstimateCredits, planEstimateCredits); an older one only the latest, so the log is read.
  const estimate = run.firstEstimateCredits ?? derived.firstEstimateCredits ?? run.estimateCredits;
  const planned = run.planEstimateCredits !== undefined ? run.planEstimateCredits : derived.plannedEstimateCredits;
  // One figure, from one source: the log's billable settlements, as the ledger counts them, so it is the run's own
  // cost (spentCredits); the run's figure stands in until the log has caught up.
  const spent = log.events.length > 0 && caughtUp ? derived.settledCredits : run.spentCredits;
  const request = useMemo(() => fullRequest(run.title, log.events), [run.title, log.events]);
  // When it started: the control plane's start, which is never after its first step (`RunService.StartedAtFirstEventAsync`,
  // real-stack 8) — one source, so the run's page and every list of runs agree.
  const startedAt = run.startedAt;

  const act = async (action: "pause" | "resume" | "cancel") => {
    setControlError(null);
    setConfirmCancel(false);
    try {
      const answered = await control({ id: run.id, action }).unwrap();
      setSettled({ status: answered.status, seq: lastSeq(log.events) });
    } catch (e) {
      setControlError(`Could not ${action}: ${describeError(e as never)}`);
    }
  };

  const actions =
    status === "finished" && derived.app && (run.kind === "build" || run.kind === "task") ? (
      // A build or change that finished leads to what it built: the app itself, and its page here (R7-2).
      <BuiltAppActions appId={derived.app.id} />
    ) : !terminal ? (
      <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === "paused" ? (
          <Button onClick={() => void act("resume")} disabled={controlState.isLoading}>
            Resume
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => void act("pause")} disabled={controlState.isLoading}>
            Pause
          </Button>
        )}
        <Button variant="danger-outline" aria-expanded={confirmCancel} onClick={() => setConfirmCancel(true)} disabled={controlState.isLoading}>
          Cancel
        </Button>
      </div>
      </div>
    ) : null;
  // The confirmation opens under the row that holds "Cancel", anchored to its right edge and beside the request: the actions
  // stay where they were, rather than wrapping to make room for the card.
  const cancelCard =
    !terminal && confirmCancel ? (
      <ConfirmCard
        label="Confirm cancelling"
        question="Stop this work for good?"
        confirm="Yes, cancel it"
        cancel="Keep going"
        busy={controlState.isLoading}
        onConfirm={() => void act("cancel")}
        onCancel={() => setConfirmCancel(false)}
      />
    ) : null;

  const stopped = terminal && status !== "finished" && (run.budgetExhausted || run.canTryAgain);
  // A cancel or a decline is said once, by the offer to start again: its closing line ("Cancelled.") adds nothing.
  // A budget stop is said once, by its panel; an outcome that offers "Try again" says so only where the control is.
  const shownOutcome = stopped && (declined || planDeclined || status === "cancelled" || budgetStopped) ? null : outcome && !run.canTryAgain && mode !== "technical" ? withoutTryAgain(outcome) : outcome;
  const tasks = hasLooseTasks(derived) ? <TasksCard derived={derived} /> : null;
  // Only research ends in a verdict: a build run started from an idea carries its ideaId too, and offers none. Research that
  // stopped has no verdict to read, so the link says what is there: the idea (D59). It closes the card that says how the work
  // ended, rather than standing above it as a second card saying the same.
  // Once the verdict is answered, the research's end says what was decided and leads to what followed, never "the verdict waits
  // for your decision" over a build already running (real-stack 5): the idea is the one source of the decision.
  const researchEnded = terminal && run.kind === "research" && !!run.ideaId;
  const decision = useGetIdeaQuery(run.ideaId ?? "", { skip: !researchEnded || status !== "finished" }).data?.decision ?? null;
  const decidedOutcome = researchEnded && status === "finished" && decision && mode !== "technical" ? `Research finished. ${decidedSentence(decision)} on ${formatDate(decision.at)}.` : null;
  const ideaLink =
    researchEnded && run.ideaId && decision && status === "finished" ? (
      <Link href={decision.runId ? paths.run(decision.runId) : paths.idea(run.ideaId)} className="group flex flex-wrap items-center justify-between gap-3 font-semibold text-ink touch:min-h-touch">
        <span className="flex items-center gap-2">
          <Icon name="research" className="text-ink" />
          {decision.runId ? "The work that followed" : "The verdict and what was decided"}
        </span>
        <span className="text-primary-link group-hover:text-primary-hover">{decision.runId ? "Watch it" : "Open it"}</span>
      </Link>
    ) : researchEnded && run.ideaId ? (
      <Link href={paths.idea(run.ideaId)} className="group flex flex-wrap items-center justify-between gap-3 font-semibold text-ink touch:min-h-touch">
        <span className="flex items-center gap-2">
          <Icon name="research" className="text-ink" />
          {status === "finished" ? "The verdict is ready" : "See the idea"}
        </span>
        <span className="text-primary-link group-hover:text-primary-hover">{status === "finished" ? "Read it" : "Open it"}</span>
      </Link>
    ) : null;

  const endOutcome = decidedOutcome ?? shownOutcome;
  const endCard =
    endOutcome || stopped || ideaLink ? (
      <EndCard tone={status === "failed" && !declined && !planDeclined && !run.budgetExhausted ? "bad" : "plain"} outcome={endOutcome} technical={mode === "technical"} after={ideaLink}>
        {stopped && <StoppedPanel run={run} derived={derived} declined={declined} />}
      </EndCard>
    ) : null;
  const read = useSections(log.events, mode, derived, status, declined || planDeclined);
  // The figures beside the steps are the sums of what the steps show, so the card, the line over the steps and the parts can
  // never be a hundredth (or a repair) apart (desktop 21, real-stack 3); before the parts are read, the run's own figures.
  const partsShown = read.sections && caughtUp && log.events.length > 0 && read.sections.some((x) => x.credits > 0 || x.freeCredits > 0);
  // A log that carries no call of its own (an older run) has only its score to say what it cost.
  const spentShown = roundShown(partsShown && read.sections ? addShown(read.sections.map((x) => x.credits)) : spent === 0 && derived.scored ? derived.scored.actual : spent);
  const notChargedShown = partsShown && read.sections ? addShown(read.sections.map((x) => x.freeCredits)) : derived.notCharged;
  // The score is said from the same spent figure, in the card and in the step that scored it (real-stack 1).
  const scored = useMemo(() => (derived.scored ? onePageScored(derived.scored, spentShown) : null), [derived.scored, spentShown]);
  const saidStopped = run.stopped?.words ?? null;
  const { timeline, sections } = useMemo(() => withScoredSentence(read, scored, planDeclined, saidStopped), [read, scored, planDeclined, saidStopped]);
  const cost = (
    <div className="flex flex-col gap-2">
      <CostPanel estimate={estimate} planned={planned} spent={spentShown} reserved={terminal ? 0 : derived.reservedCredits} scored={scored} notCharged={notChargedShown} declined={declined} unbuilt={planDeclined} finished={terminal} stopped={terminal && status !== "finished"} said={saidStopped} />
      <CreditsNote />
    </div>
  );
  // Work that failed after every part passed its check failed in what came after the parts (its review): the plan says where,
  // so a failed build's plan never reads as all green under the red banner (real-stack 3).
  const stoppedAfter = status === "failed" && !declined && !planDeclined && !budgetStopped && derived.plan ? stoppedAfterParts(derived.plan, sections) : null;
  // One state per part of the plan, read from the steps: the plan's tag says what the step list says (final review D1).
  const partStates = useMemo(() => (sections && derived.plan ? new Map(withPartsAhead(sections, derived.plan, mode, terminal).map((x) => [x.key, x.state])) : null), [sections, derived.plan, mode, terminal]);
  const planInView = useStillInView("the-plan", !!derived.plan);
  const plan = derived.plan ? (
    <Fold title="The plan" summary={planSummary(derived.plan, stoppedAfter, terminal)} icon={<Icon name="plan" />}>
      <PlanPanel plan={derived.plan} mode={mode} publicOnlyNote={derived.publicOnlyNote} terminal={terminal} tasks={derived.tasks} stoppedAfter={stoppedAfter} states={partStates} />
    </Fold>
  ) : null;
  const trace = <Trace timeline={timeline} sections={sections} mode={mode} stream={log.stream} status={status} replaying={!caughtUp} />;
  // Beside a long page, the parts as an index: where the work is, or where it stopped, a press away from anywhere on the page.
  // Only while the plan itself is out of sight: beside the plan it only said the plan again (real-stack 22).
  const index = caughtUp && sections && derived.plan && sections.length > 1 && !planInView ? <PartsIndex sections={withPartsAhead(sections, derived.plan, mode, terminal)} /> : null;
  const closedAsks = derived.approvals.some((a) => a.answer === EXPIRED);
  const lead = !!endCard || closedAsks;
  const waiting = derived.approvals.some((a) => a.answer === null);

  return (
    <>
      {/* The status and the title, with the controls on the title's row from a page column of 48 rem (narrower they come under
          the title rather than squeeze it, small 33). Cancel's confirmation is the one ConfirmCard, in the flow directly under
          that row (ARCH-011): nothing above it moves; the request and what follows make room. A phone puts the heading first,
          what waits for an answer straight under it, then the controls (the order classes: the header lets go of its box there,
          so its parts take their own places in the page). */}
      <header className={cn("flex flex-col gap-2 max-sm:contents", RISE)}>
        {/* Pause and Cancel are small and sit beside the title; what a finished build leads to (two buttons naming the app) sits
            under it, so a long title is never squeezed into a third of the row beside them (real-stack 22). */}
        {/* Narrower than the controls' row, the heading lets go of its box so one order holds at every width: the title, what
            was asked, then the controls (small 18, real-stack 47). */}
        <div data-run-heading="" className={cn("contents gap-x-6 gap-y-3", terminal ? "" : "page-medium:flex page-medium:flex-row page-medium:items-end page-medium:justify-between")}>
          <div className="flex min-w-0 flex-col gap-2 max-sm:-order-3 page-medium:flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {/* Followed live: the breathing dot sits inside the status it belongs to, never loose beside it (desktop 6, small 17). */}
              {live ? (
                <Badge tone={badge.tone} title={`${badge.label}, followed live`} className="gap-1.5">
                  <span aria-hidden data-live="" className="size-1.5 shrink-0 animate-pulse rounded-full bg-current motion-reduce:animate-none" />
                  <span className="truncate">{badge.label}</span>
                  <span className="sr-only">, followed live</span>
                </Badge>
              ) : (
                <Badge tone={badge.tone}>{badge.label}</Badge>
              )}
              {kind && <span className="text-sm text-ink-muted">{kind}</span>}
              <StreamBadge stream={log.stream} status={status} />
            </div>
            <h1 className={cn(TITLE, "break-words [text-wrap:balance] max-sm:[text-wrap:pretty]")} title={run.title}>
              {curlyQuotes(shortRunName(run.title))}
            </h1>
          </div>
          {actions && <div data-run-controls="" className={cn("order-2 shrink-0 max-sm:-order-1", !terminal && "page-medium:order-none")}>{actions}</div>}
        </div>
        {/* The request and Cancel's confirmation share a row from a page column of 48 rem: the card sits under Cancel, beside the
            request, so asking never opens an empty band the width of the page under the title (desktop 2). Narrower, the row lets
            go of its box and the card comes after the controls. */}
        <div data-run-request-row="" className="contents page-medium:flex page-medium:flex-row page-medium:items-start page-medium:justify-between page-medium:gap-6">
        <div data-run-request="" className="order-1 flex min-w-0 max-w-prose flex-col gap-2 max-sm:-order-3 max-sm:-mt-4 page-medium:flex-1">
          {request && <Request text={curlyQuotes(request)} />}
          <p className="text-sm text-ink-muted">
            Started {formatDate(startedAt)}, {formatTime(startedAt)}
            {terminal && run.finishedAt && ` · ended ${sameDay(startedAt, run.finishedAt) ? "" : `${formatDate(run.finishedAt)}, `}${formatTime(run.finishedAt)}`}
          </p>
          {mode === "technical" && (
            // Each fact kept whole on its line: "last event" never leaves its number alone on the next (desktop 22).
            <code className="flex flex-wrap gap-x-1 break-words font-mono text-xs text-ink-muted">
              {[`${run.kind} run ${run.id}`, `scope ${run.scope}`, run.employeeId ? `employee ${run.employeeId}` : null, `last event #${run.lastSeq}`]
                .filter((x): x is string => !!x)
                .map((x, i) => (
                  <span key={x} className="whitespace-nowrap">
                    {i > 0 ? "· " : ""}
                    {x}
                  </span>
                ))}
            </code>
          )}
        </div>
        {/* Beside the request, the card's column is the row's right half — the card that column's width, never the whole row:
            full width it squeezed the request to a sliver (round nine: the shared lane's full-width card met the work lane's
            placement). Narrower, the column lets go of its box and the card comes after the controls. */}
        {cancelCard && <div data-confirm-column="" className="order-3 max-sm:-order-1 page-medium:order-last page-medium:min-w-0 page-medium:flex-1">{cancelCard}</div>}
        </div>
      </header>

      {controlError && (
        <p role="alert" className="rounded-xs bg-attention-tint px-4 py-3 text-attention-text">
          {controlError} The work carries on as it was.
        </p>
      )}

      {log.stream === "failed" && (
        <div role="alert" data-state="failed" className="flex flex-wrap items-center gap-3 rounded-md border border-attention-line bg-surface px-5 py-4 text-attention-text">
          {log.streamError} What is shown is everything received so far.
          <Button size="sm" onClick={() => setRetry((n) => n + 1)}>
            Reconnect
          </Button>
        </div>
      )}

      {/* Where the page has the room (the page column's own width — the container query `page-split:`, `pageAt.split`, not the
          window's), two columns. The main one LEADS with what waits for an answer and how the work ended — a failure is never
          read beside a green plan (real-stack 44) — then the plan and the steps, where their words have the width they need.
          Beside them, in view while the page scrolls however long the steps run: the figures, and the parts as an index to jump
          to (desktop 1). Narrower, one column in the order of reading — what waits, how it ended, the figures, the plan, the
          steps — kept by the order classes, as the columns let go of their boxes there (desktop 32). */}
      <div data-split="" className="flex flex-col gap-6 max-sm:contents page-split:grid page-split:grid-cols-run-wide page-split:grid-rows-lead-rest page-split:items-start">
        {lead && (
          <div data-split-lead="" className="contents page-split:col-start-1 page-split:row-start-1 page-split:flex page-split:min-w-0 page-split:flex-col page-split:gap-6">
            {endCard && <div className="order-1 flex min-w-0 flex-col">{endCard}</div>}
            {closedAsks && <Approvals runId={run.id} approvals={derived.approvals} only="expired" />}
          </div>
        )}
        {/* What waits for an answer heads the column that stays in view, so Approve and Decline never scroll away while the
            figures stay (desktop 25); narrower, it is still first. */}
        <div data-split-side="" className="contents page-split:sticky page-split:top-chrome page-split:-mt-6 page-split:pt-6 page-split:col-start-2 page-split:row-span-2 page-split:row-start-1 page-split:flex page-split:min-w-0 page-split:flex-col page-split:gap-6">
          {waiting && (
            <div data-split-decision="" className="contents page-split:flex page-split:min-w-0 page-split:flex-col page-split:gap-6">
              <Approvals runId={run.id} approvals={derived.approvals} planBelow={!!derived.plan && !derived.plan.accepted} only="pending" />
            </div>
          )}
          <div className="order-2 flex min-w-0 flex-col">{cost}</div>
          {index && <div className="order-5 hidden min-w-0 flex-col page-split:flex">{index}</div>}
          {inline && tasks && <div className="order-5 flex min-w-0 flex-col">{tasks}</div>}
        </div>
        <div data-split-main="" className={cn("contents page-split:col-start-1 page-split:flex page-split:min-w-0 page-split:flex-col page-split:gap-6", lead ? "page-split:row-start-2" : "page-split:row-span-2 page-split:row-start-1")}>
          {plan && <div id="the-plan" className="order-3 flex min-w-0 scroll-mt-chrome flex-col">{plan}</div>}
          <div className="order-4 flex min-w-0 flex-col">{trace}</div>
        </div>
      </div>
    </>
  );
}

function sameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/** The whole request, under the short name: two lines, and the rest on request. */
function Request({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);
  // Two lines, cut at a word (final review small #23), never mid-word or after a space.
  const { ref, shown, cut } = useWordClamp<HTMLParagraphElement>(text, 2, !whole);
  return (
    <div className="flex flex-col items-start gap-1">
      <p ref={ref} data-testid="run-request" title={cut ? text : undefined} className="break-words text-ink-body">
        {shown}
      </p>
      {(cut || whole) && (
        <button type="button" aria-expanded={whole} onClick={() => setWhole((x) => !x)} className={MORE}>
          {whole ? "Show less" : "Show all of it"}
        </button>
      )}
    </div>
  );
}

/**
 * The way to the app a finished build or change made: "Open {app}" (the app itself, in a new tab, at the address its page
 * shows) and "Manage {app}" (its page in the console). Shown once the app is read; an app that cannot be read offers neither.
 */
export function BuiltAppActions({ appId }: { appId: string }) {
  const app = useGetAppQuery(appId);
  if (!app.data) return null;
  const { name, addresses } = app.data;
  return (
    <div role="group" aria-label="The app it built" className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
      <a href={addresses.subdomain ?? addresses.path} target="_blank" rel="noreferrer noopener" className={cn(buttonVariants(), "max-sm:w-full")}>
        Open {name}
      </a>
      <Link href={paths.app(appId)} className={cn(buttonVariants({ variant: "secondary" }), "max-sm:w-full")}>
        Manage {name}
      </Link>
    </div>
  );
}

/**
 * How the live follow is going when it is not simply open (connecting, reconnecting): the open stream is the dot inside the
 * status tag, only on work that is moving — never on paused or ended work, nor on work waiting for an answer.
 */
function StreamBadge({ stream, status }: { stream: StreamStatus; status: RunStatus }) {
  if (status !== "running" && status !== "queued") return null;
  // Followed live is the dot inside the status tag itself.
  if (stream === "reconnecting") return <span className="text-sm text-attention-text">Reconnecting…</span>;
  if (stream === "connecting") return <span className="text-sm text-ink-muted">Connecting…</span>;
  return null;
}

/**
 * How the work ended, in one card: what it says it did (the outcome), and, when it stopped, why and how to start it again.
 * Never a card inside a card. A failure is edged in red; a cancel, a decline or a finish is a plain card.
 */
function EndCard({ tone, outcome, technical, children, after }: { tone: "bad" | "plain"; outcome: string | null; technical: boolean; children?: ReactNode; after?: ReactNode }) {
  // Each part keeps its own key, not its place: the outcome arrives once the log has caught up, and a part keyed by its
  // place would then be a new part, losing what a person had started in it (a "Try again" already showing its estimate).
  const parts: [string, ReactNode][] = [
    ["outcome", outcome ? (
      <div className="flex flex-col gap-2">
        {tone === "bad" ? (
          // A failure says so first, in its own colour, so it is never read as one more green line.
          <h2 className={cn(SECTION, "flex items-center gap-2 text-attention-text")}>
            <CircleAlert aria-hidden className="size-5 shrink-0" />
            It did not succeed
          </h2>
        ) : (
          <h2 className={SECTION}>Outcome</h2>
        )}
        {/* Technical mode keeps the summary whole, code set as code rather than its backticks printed (real-stack 16). */}
        <Markdown text={outcome} className="max-w-prose text-ink-body" />
      </div>
    ) : null],
    ["children", children ? <div>{children}</div> : null],
    ["after", after ? <div>{after}</div> : null],
  ];
  const shown = parts.filter(([, part]) => part);
  return (
    // Where the page column has the room, what it said and how to start again sit side by side, so a wide card never holds a
    // paragraph in its left half and white beside it; a third part (the way to the idea) runs under both.
    <section aria-label="How it ended" data-tone={tone} className={cn("flex flex-col gap-4 rounded-md border bg-surface p-5 shadow-card max-sm:p-4", outcome && shown.length > 1 && "page-wide:grid page-wide:grid-cols-2 page-wide:items-start page-wide:gap-x-8", tone === "bad" && "border-l-4 border-attention-line")}>
      {shown.map(([key, part], i) => (
        <div key={key} className={cn("flex min-w-0 flex-col", i > 0 && "border-t pt-4", // With nothing said beside it (a cancel says itself by the offer to start again), the way to the idea runs under
          // the offer as a line of its own, never a half-empty second column (real-stack 27).
          outcome && i === 1 && "page-wide:h-full page-wide:border-l page-wide:border-t-0 page-wide:pl-8 page-wide:pt-0", i > 1 && "page-wide:col-span-2",
          // A long technical summary takes the card's width, never squeezed into its left half (real-stack 16).
          technical && key === "outcome" && "page-wide:col-span-2", technical && i === 1 && "page-wide:border-l-0 page-wide:pl-0")}>
          {part}
        </div>
      ))}
    </section>
  );
}

/**
 * Why the work stopped and how to start it again (RUN-10, RUN-11): a budget stop is said plainly with the way to more
 * credits; stopped research, a build or a change offers "Try again", which carries on from where it stopped.
 */
function StoppedPanel({ run, derived, declined }: { run: Run; derived: DerivedRun; declined: boolean }) {
  const cutOff = (derived.finishedReason ?? run.reason) === ANSWER_CUT_OFF;
  const why = run.budgetExhausted ? "budget" : declined ? "start-declined" : cutOff ? "cut-off" : derived.status === "cancelled" || run.status === "cancelled" ? "cancelled" : run.summary?.startsWith("The owner rejected the plan") ? "plan-declined" : "failed";
  if (run.canTryAgain) return <TryAgain runId={run.id} ideaId={run.ideaId} why={why} showCredits={run.budgetExhausted} />;
  // Held by its budget: the amber pause with the way to more credits, never the red crashed panel (ARCH-011).
  return (
    <Alert
      state="paused-by-budget"
      testId="stopped-for-budget"
      title="The credit budget ran out, so this work stopped."
      action={
        <Link href={paths.credits()} className={buttonVariants({ variant: "secondary" })}>
          See credits
        </Link>
      }
    >
      What was finished is kept, and nothing more was charged.
    </Alert>
  );
}

const STOPPED_EARLY = "Stopped early";

/** The timeline and its parts, with the step that scored the estimate said from the page's own figures. */
function withScoredSentence(read: { timeline: Timeline; sections: Section[] | null }, scored: { estimated: number; actual: number } | null, unbuilt = false, said: string | null = null): { timeline: Timeline; sections: Section[] | null } {
  if (!scored) return read;
  // A plan declined before building is not scored, in the step as in the cost's slot (desktop 5).
  const fix = (items: TimelineItem[]): TimelineItem[] =>
    items.map((item) => (item.kind === "group" ? { ...item, items: fix(item.items) } : item.scored ? { ...item, detail: unbuilt ? "Not built, so not scored" : scoredWords(scored, item.scored.stopped, said).sentence } : item));
  return { timeline: { ...read.timeline, items: fix(read.timeline.items) }, sections: read.sections?.map((x) => ({ ...x, items: fix(x.items) })) ?? null };
}

function CostPanel({ estimate, planned, spent, reserved, scored, notCharged, declined, unbuilt = false, finished, stopped = false, said = null }: { said?: string | null; estimate: number | null; planned: number | null; spent: number; reserved: number; scored: { estimated: number; actual: number } | null; notCharged: number; declined: boolean; unbuilt?: boolean; finished: boolean; stopped?: boolean }) {
  // Every figure as it is shown, and every percentage taken between figures as shown, so "65% of 12" is never 7.46 of 11.5
  // (real-stack 1).
  const shownPlan = planned !== null ? roundShown(planned) : null;
  const shownEstimate = estimate !== null ? roundShown(estimate) : null;
  const replanned = shownPlan !== null && shownEstimate !== null && shownPlan !== shownEstimate ? shownPlan : null;
  // Spending is held against the latest figure: the plan's, once there is one.
  const against = replanned ?? shownEstimate;
  const estimateTile = (
    <Stat
      label="Estimate"
      // The big number is the figure the tiles beside it compare against: the plan's, once there is one (real-stack 56).
      value={against !== null ? headlineCredits(against) : NO_VALUE}
      caption={estimate === null ? "Not yet made" : replanned !== null ? `${formatNumber(estimate)} before planning` : "Before it began"}
    />
  );
  // Work declined at its start never began: there is nothing to score its estimate against (D19).
  if (declined)
    return (
      <StatRow cols={2} label="Cost">
        {estimateTile}
        <Stat label="Charged" value={formatCredits(spent)} caption="Never begun" />
      </StatRow>
    );
  // The one rule for a spent figure (spentAgainst): finished work says "Spent" with no bar; under a 1-credit estimate,
  // no percentage and no alarm. Above it, the percentage names which estimate it is held against (R2-8).
  const spentFigure = spentAgainst(spent, against, finished);
  // Captions are one line in a quarter of the row: a few words, with the figure they compare against.
  const spentCaption = against === null ? "Each call at its own cost" : against >= ESTIMATE_FLOOR ? `${share(spent, against)}% of ${formatNumber(against)}${replanned !== null ? " planned" : ""}` : spentFigure.caption;
  const scoredShown = scored ? scoredWords(scored, stopped, said) : null;
  // Four slots, always, in the same order: what was estimated, what is spent, the third figure (held now; scored once done), and what was not charged.
  return (
    // Two by two wherever the page column is narrow (a phone, a 1024 laptop beside the conversation: small 1) and in the side
    // column of a split page; four across only where the page column itself has the room — never the window's width.
    <StatRow cols={2} label="Cost" className="page-wide:grid-cols-4 page-split:grid-cols-2">
      {estimateTile}
      <Stat label={spentFigure.label} value={formatCredits(spent)} caption={spentCaption} meter={spentFigure.meter} />
      {unbuilt ? (
        // A plan declined before building was never built: its estimate is not beaten, and saying "100% under" read as a
        // saving (console-small 19).
        <Stat label="Against estimate" value={NO_VALUE} tone="muted" caption="Not built, so not scored" />
      ) : scored ? (
        // One wording for the slot and the step that scored it (scoredWords): the figure ("79% under", "70% over"); work that
        // stopped under its estimate is not scored, since "99% under" read as a saving (small 35), but over it is (real-stack 2).
        <Stat label="Against estimate" value={scoredShown?.value ?? NO_VALUE} tone={scoredShown?.value && scoredShown.value !== STOPPED_EARLY ? undefined : "muted"} caption={scoredShown?.caption ?? ""} />
      ) : (
        <Stat label="Held for calls" value={formatCredits(reserved)} caption="Until settled" />
      )}
      <Stat label="Not charged" value={formatCredits(notCharged)} caption="Repairs, never billed" />
    </StatRow>
  );
}

/**
 * The approvals the work waits on, each answerable; and those its end closed before anyone answered (R3-2), shown closed
 * with that said, so a question nobody answered is never left looking like one still waiting.
 */
function Approvals({ runId, approvals, planBelow = false, only }: { runId: string; approvals: DerivedApproval[]; planBelow?: boolean; only: "pending" | "expired" }) {
  const pending = only === "pending" ? approvals.filter((a) => a.answer === null) : [];
  const expired = only === "expired" ? approvals.filter((a) => a.answer === EXPIRED) : [];
  const phone = useViewport() === "phone";
  const ref = useRef<HTMLElement>(null);
  const [outOfView, setOutOfView] = useState(false);
  // On a phone, an approval scrolled out of sight leaves a bar pinned at the top until it is answered.
  useEffect(() => {
    const el = ref.current;
    if (!phone || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setOutOfView(!!entry && !entry.isIntersecting && entry.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [phone, pending.length]);
  return (
    <>
      {phone && pending.length > 0 && outOfView && (
        <button
          type="button"
          data-pinned-approval=""
          onClick={() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="fixed inset-x-0 top-0 z-30 flex min-h-touch items-center gap-3 border-b bg-surface px-4 pb-2 pt-safe-t text-left text-ink shadow-raised"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-1 pt-2">
            <StatusTag state="approval-asked" className="self-start">
              {pending.length === 1 ? "Waiting for your approval" : `${formatNumber(pending.length)} approvals wait for you`}
            </StatusTag>
            <span className="truncate text-sm text-ink-body">{pending[0]?.question ?? ""}</span>
          </span>
          {/* A small filled button's face, so the bar reads as an action, not a bare word (small 37). */}
          <span className={cn(buttonVariants({ size: "sm" }), "mt-2 shrink-0")}>Answer</span>
        </button>
      )}
      {pending.length > 0 && (
        <section ref={ref} aria-label="Waiting for your approval" className="flex scroll-mt-4 flex-col gap-3 max-sm:-order-2">
          {pending.map((a) => (
            // Asked to accept the plan drawn right below: the card says it in two lines and leads to the plan, never repeating
            // it whole above itself (desktop 23).
            <ApprovalCard key={a.id} runId={runId} approval={a} seePlan={planBelow && /\bplan\b/i.test(a.question) ? seeThePlan : undefined} />
          ))}
        </section>
      )}
      {/* Asks the work's end closed come after how it ended, and several are one line that opens (real-stack 25): a cancelled
          run never leads with three stale cards above its outcome. */}
      {expired.length > 1 ? (
        <section aria-label="No longer waiting" className="order-1 flex flex-col">
          <Disclosure title={`${formatNumber(expired.length)} asks closed before anyone answered`} summary="The work ended first, so none of them was needed">
            <div className="flex flex-col gap-3">
              {expired.map((a) => (
                <ApprovalCard key={a.id} runId={runId} approval={a} />
              ))}
            </div>
          </Disclosure>
        </section>
      ) : expired.length === 1 ? (
        <section aria-label="No longer waiting" className="order-1 flex flex-col gap-3">
          {expired.map((a) => (
            <ApprovalCard key={a.id} runId={runId} approval={a} />
          ))}
        </section>
      ) : null}
    </>
  );
}

/** Scrolls to the plan, opening its fold on a phone. */
function seeThePlan() {
  const plan = document.getElementById("the-plan");
  if (!plan) return;
  plan.querySelector("[data-fold-body]")?.dispatchEvent(new Event("endgame:reveal"));
  plan.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** What the folded plan says on a phone: how far it has got, and where failed work stopped after its parts. */
function planSummary(plan: DerivedPlan, stoppedAfter: string | null = null, terminal = false): string {
  const passed = plan.items.filter((i) => i.result === "passed").length;
  const state = planState(plan, terminal).label;
  if (stoppedAfter) return `${formatNumber(passed)} of ${plural(plan.items.length, "part")} built · stopped at ${stoppedAfter.toLowerCase()}`;
  return plan.items.length > 0 ? `${state} · ${formatNumber(passed)} of ${plural(plan.items.length, "part")} done` : state;
}

/** A part that passed its check, said the same in the plan and in the step list. */
const PASSED: { label: string; tone: BadgeTone } = { label: "Passed its check", tone: "good" };

/** A part of the plan's state before its steps are read: passed, sent back, or still to do. */
function itemState(item: PlanItem, terminal: boolean): { label: string; tone: BadgeTone } {
  if (item.result === "passed") return PASSED;
  if (item.result === "failed") return terminal ? { label: "Did not pass", tone: "bad" } : { label: "Sent back", tone: "warn" };
  // A part the work ended before reaching is not still to do.
  return terminal ? { label: "Not reached", tone: "neutral" } : { label: "To do", tone: "neutral" };
}

/**
 * The plan as a contract: each item in the owner's words, with whether it passed its check, the tag in one place on every
 * item. The files, endpoints and test commands behind each item are technical detail, shown in technical mode.
 */
function PlanPanel({ plan, mode, publicOnlyNote, terminal, tasks, stoppedAfter = null, states = null }: { plan: DerivedPlan; mode: Mode; publicOnlyNote: string | null; terminal: boolean; tasks: readonly DerivedTask[]; stoppedAfter?: string | null; states?: ReadonlyMap<string, { label: string; tone: BadgeTone }> | null }) {
  const technical = mode === "technical";
  const passed = plan.items.filter((i) => i.result === "passed").length;
  // A change's last part re-checks what the app already did: those are not things the owner just asked for.
  const earlier = new Set(plan.items.filter((i) => i.id === "keep").flatMap((i) => i.covers));
  const asked = plan.requirements.filter((r) => !earlier.has(r.id));
  const kept = plan.requirements.filter((r) => earlier.has(r.id));
  return (
    <section aria-labelledby="plan-title" className="flex min-w-0 flex-col gap-4 rounded-md border bg-surface p-5 shadow-card max-sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="plan-title" className={cn(SECTION, "flex items-center gap-2")}>
          <Icon name="plan" className="text-ink" />
          The plan
        </h2>
        <span className="flex flex-wrap items-center gap-2">
          {plan.items.length > 0 && (
            <span className="text-sm text-ink-muted">{stoppedAfter ? `${formatNumber(passed)} of ${plural(plan.items.length, "part")} built · stopped at ${stoppedAfter.toLowerCase()}` : `${formatNumber(passed)} of ${plural(plan.items.length, "part")} done`}</span>
          )}
          <Badge tone={planState(plan, terminal).tone}>{planState(plan, terminal).label}</Badge>
        </span>
      </div>
      {(technical ? plan.summary : plainOrNull(plan.summary)) && <p className="max-w-prose text-ink-body">{plan.summary}</p>}
      {publicOnlyNote && (
        <p data-testid="plan-public-only" className="flex max-w-prose items-start gap-2 rounded-xs bg-primary-tint px-3 py-2 text-ink-body">
          <Icon name="employee" className="mt-0.5 shrink-0 text-primary-link" />
          {publicOnlyNote}
        </p>
      )}
      {asked.length > 0 && <Requirements title="What you asked for" items={asked} technical={technical} />}
      {kept.length > 0 && <Requirements title="What it already did, checked again" items={kept} technical={technical} />}
      {plan.items.length > 0 && (
        <ol aria-label="Parts of the plan" className="flex flex-col divide-y border-t">
          {plan.items.map((item, index) => {
            const label = planItemLabel(plan, item.id, mode) ?? item.id;
            const check = technical ? item.check : null;
            const evidence = technical ? item.evidence : null;
            // The part's state as its steps say it, so the tag, its tasks' line and the step list never disagree (final review D1).
            const state = states?.get(item.id) ?? itemState(item, terminal);
            return (
              // Held to a width a little past the words' reading measure, so on a wide card each tag stands by its words, one
              // column for every row, never 650 px away at the card's edge (desktop 6).
              <li key={item.id} data-item={item.id} className="py-3">
                <div className="grid grid-cols-numbered items-start gap-x-3 gap-y-1.5 sm:max-w-4xl sm:grid-cols-numbered-tagged">
                <span aria-hidden className="pt-0.5 text-sm tabular-nums text-ink-muted">
                  {formatNumber(index + 1)}
                </span>
                {/* At the plan's own reading measure: never a 170-character line across a wide card (desktop 24). */}
                <span className="min-w-0 max-w-prose break-words font-medium">{technical ? `${item.id} · ${label}` : label}</span>
                {/* The tag: always in the right-hand column on a wide card, always under the words on a narrow one. */}
                <span className="col-start-2 flex items-start sm:col-start-3 sm:row-start-1 sm:justify-end">
                  {/* Marked when the part passed, so a lesson rings this tag and not a step-list row with the same words. */}
                  <Badge tone={state.tone} data-plan-passed={state.label === PASSED.label || undefined}>{state.label}</Badge>
                </span>
                {technical && item.detail && <p className="col-start-2 whitespace-pre-line break-words text-sm text-ink-body">{item.detail}</p>}
                {technical && item.covers.length > 0 && <span className="col-start-2 text-sm text-ink-muted">Covers {item.covers.join(", ")}</span>}
                {!technical && plainOrNull(item.outcome) && <span className="col-start-2 max-w-prose break-words text-sm text-ink-body">{inPart(item.outcome ?? "", label)}</span>}
                {check && <span className="col-start-2 break-words text-sm text-ink-muted">{technical ? `Check: ${check}` : `How it is checked: ${check}`}</span>}
                {evidence && <span className="col-start-2 break-words text-sm text-ink-body">{evidence}</span>}
                <PartTasks tasks={partTasks(item, tasks)} />
                </div>
              </li>
            );
          })}
          {stoppedAfter && (
            <li data-item="stopped-after" className="py-3">
              <div className="grid grid-cols-numbered items-start gap-x-3 gap-y-1.5 sm:max-w-4xl sm:grid-cols-numbered-tagged">
              <span aria-hidden className="pt-0.5 text-sm text-ink-muted">
                <CircleAlert className="size-4 text-attention-text" />
              </span>
              <span className="min-w-0 break-words font-medium">{stoppedAfter}</span>
              <span className="col-start-2 flex items-start sm:col-start-3 sm:row-start-1 sm:justify-end">
                <Badge tone="bad">Did not pass</Badge>
              </span>
              <span className="col-start-2 break-words text-sm text-ink-body">Every part passed its check; the work stopped after them. How it ended says why.</span>
              </div>
            </li>
          )}
        </ol>
      )}
      {plan.leftOut.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <h3 className="font-display text-base font-semibold">Left out, on purpose</h3>
          <ul aria-label="Left out" className="flex flex-col gap-1.5">
            {plan.leftOut.map((l, i) => (
              <li key={`${l.requirement}-${i}`} className="max-w-prose text-ink-body">
                <span className="font-medium text-ink">{l.text}</span> {l.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!technical && plan.items.some((i) => i.plain === null) && <p className="text-sm text-ink-muted">The files and tests behind each part are in technical mode.</p>}
    </section>
  );
}

function Requirements({ title, items, technical }: { title: string; items: { id: string; text: string }[]; technical: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="font-display text-base font-semibold">{title}</h3>
      <ul aria-label={title} className="flex list-disc flex-col gap-1 pl-5 text-ink-body">
        {items.map((r) => (
          <li key={r.id}>{technical ? `${r.id} · ${r.text}` : capitalise(r.text)}</li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The timeline
// ---------------------------------------------------------------------------------------------

interface Section {
  key: string;
  /** "Part 2 of 5", or the name of the work before or after the parts. */
  heading: string;
  /** The part's own words. */
  label: string | null;
  items: TimelineItem[];
  state: { label: string; tone: BadgeTone };
  /** What the part was charged, and what its repairs used that was never billed. */
  credits: number;
  freeCredits: number;
  /** Its figures include those of the lines indented under it ("in all"), which add up to them. */
  includes: boolean;
  first: string;
  last: string;
}

/** Lines of the timeline, gathered by the part of the plan they belong to, in the order the work reached them. */
function sectionsOf(items: TimelineItem[], plan: DerivedPlan, mode: Mode, tasks: DerivedTask[], status: RunStatus, declined: boolean, partCredits: Map<string, { charged: number; free: number }>): Section[] {
  const byKey = new Map<string, Section>();
  const order: string[] = [];
  const terminal = isTerminal(status);
  for (const item of items) {
    const key = item.part ?? PART_START;
    let section = byKey.get(key);
    if (!section) {
      const index = plan.items.findIndex((i) => i.id === key);
      const heading = key === PART_START ? "Getting ready" : key === PART_FINISH ? "Review and finish" : `Part ${formatNumber(index + 1)} of ${formatNumber(plan.items.length)}`;
      section = { key, heading, label: index >= 0 ? (planItemLabel(plan, key, mode) ?? key) : null, items: [], state: { label: "Done", tone: "good" }, credits: partCredits.get(key)?.charged ?? 0, freeCredits: partCredits.get(key)?.free ?? 0, includes: false, first: item.at, last: item.at };
      byKey.set(key, section);
      order.push(key);
    }
    section.items.push(item);
    if (item.at && (!section.last || item.at > section.last)) section.last = item.at;
    if (item.at && (!section.first || item.at < section.first)) section.first = item.at;
  }
  const sections = order.map((k) => byKey.get(k)).filter((s): s is Section => !!s);
  // A part's figure is the sum of the figures shown under it, its own calls a line of their own (real-stack 3).
  for (const s of sections) {
    const totals = partTotals(s.credits, s.freeCredits, s.items.filter((x): x is TimelineGroup => x.kind === "group"));
    s.credits = totals.charged;
    s.freeCredits = totals.free;
    s.includes = totals.includes;
    if (totals.includes && mode !== "technical" && (totals.own > 0 || totals.ownFree > 0)) {
      const at = s.last;
      s.items.push({ kind: "step", key: `own-${s.key}`, seq: -1, at, part: s.key, tone: "money", icon: "credits", title: "Its own calls, outside the pieces above", detail: null, credits: totals.own > 0 ? formatCredits(totals.own) : null, free: totals.ownFree > 0 ? `${formatNumber(totals.ownFree)} not charged` : undefined, raw: null });
    }
  }
  sections.forEach((s, i) => {
    const current = i === sections.length - 1;
    const item = plan.items.find((x) => x.id === s.key);
    const task = item ? tasks.find((t) => t.summary === item.text) : undefined;
    if (item) {
      if (item.result === "passed") s.state = PASSED;
      else if (item.result === "failed" && terminal) s.state = { label: "Did not pass", tone: "bad" };
      else if (task?.status === "failed") s.state = { label: "Did not succeed", tone: "bad" };
      else if (current && !terminal) s.state = underWayState(status);
      else if (item.result === "failed") s.state = { label: "Sent back", tone: "warn" };
      else s.state = current && terminal ? (declined || status === "cancelled" ? { label: "Ended", tone: "neutral" } : { label: "Stopped", tone: "bad" }) : { label: "Done", tone: "good" };
    } else if (current && !terminal) s.state = underWayState(status);
    else if (current && status !== "finished") s.state = declined || status === "cancelled" ? { label: "Ended", tone: "neutral" } : { label: "Stopped", tone: "bad" };
  });
  return withPartsBefore(sections, plan, mode);
}

/** The part the work is on, as its state: waiting for an answer is not working (small 37), and a pause is a pause. */
function underWayState(status: RunStatus): { label: string; tone: BadgeTone } {
  if (status === "paused") return { label: "Paused", tone: "warn" };
  if (status === "waiting") return STATUS.waiting;
  return { label: "Working", tone: "info" };
}

/**
 * Every part of the plan before the last one the log reached, in order, even one this attempt recorded nothing for: a part an
 * earlier attempt finished (carried over) reads "Done in an earlier attempt", one never reached "Not reached" — so the list never starts at
 * "Part 2 of 5" with Part 1 missing (real-stack 49).
 */
function withPartsBefore(sections: Section[], plan: DerivedPlan, mode: Mode): Section[] {
  const indexOf = (key: string) => plan.items.findIndex((i) => i.id === key);
  const reached = Math.max(-1, ...sections.map((x) => indexOf(x.key)));
  if (reached < 0) return sections;
  const missing = plan.items.slice(0, reached).flatMap((item, index): Section[] =>
    sections.some((x) => x.key === item.id)
      ? []
      : [{ key: item.id, heading: `Part ${formatNumber(index + 1)} of ${formatNumber(plan.items.length)}`, label: planItemLabel(plan, item.id, mode) ?? item.id, items: [], state: item.result === "passed" ? { label: "Done in an earlier attempt", tone: "good" } : { label: "Not reached", tone: "neutral" }, credits: 0, freeCredits: 0, includes: false, first: "", last: "" }],
  );
  if (missing.length === 0) return sections;
  const out = [...sections];
  for (const m of missing) {
    const at = out.findIndex((x) => x.key === PART_FINISH || (indexOf(x.key) >= 0 && indexOf(x.key) > indexOf(m.key)));
    out.splice(at < 0 ? out.length : at, 0, m);
  }
  return out;
}

/** The timeline and its parts, read once for the page: the steps draw them, and the index beside the page names them. */
function useSections(events: RunEvent[], mode: Mode, derived: DerivedRun, status: RunStatus, declined: boolean): { timeline: Timeline; sections: Section[] | null } {
  const plan = derived.plan;
  const parts = useMemo(() => (plan ? plan.items.map((i) => ({ id: i.id, text: i.text })) : []), [plan]);
  const timeline = useMemo(() => buildTimeline(events, mode, (id: string) => planItemLabel(plan, id, mode), parts), [events, mode, plan, parts]);
  const sections = useMemo(() => (plan && parts.length > 0 ? sectionsOf(timeline.items, plan, mode, derived.tasks, status, declined, timeline.partCredits) : null), [plan, parts, timeline, mode, derived.tasks, status, declined]);
  return useMemo(() => ({ timeline, sections }), [timeline, sections]);
}

/** The index names every part of the plan: the ones the work never reached follow the last it did, said as such. */
function withPartsAhead(sections: Section[], plan: DerivedPlan, mode: Mode, terminal: boolean): Section[] {
  const ahead = plan.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !sections.some((x) => x.key === item.id))
    .map(({ item, index }): Section => ({ key: item.id, heading: `Part ${formatNumber(index + 1)} of ${formatNumber(plan.items.length)}`, label: planItemLabel(plan, item.id, mode) ?? item.id, items: [], state: terminal ? { label: "Not reached", tone: "neutral" } : { label: "To do", tone: "neutral" }, credits: 0, freeCredits: 0, includes: false, first: "", last: "" }));
  if (ahead.length === 0) return sections;
  const finish = sections.findIndex((x) => x.key === PART_FINISH);
  return finish < 0 ? [...sections, ...ahead] : [...sections.slice(0, finish), ...ahead, ...sections.slice(finish)];
}

function Trace({ timeline, sections, mode, stream, status, replaying }: { timeline: Timeline; sections: Section[] | null; mode: Mode; stream: StreamStatus; status: RunStatus; replaying: boolean }) {
  // The parts' figures are each part's own calls as charged; together they are the spent figure, and what repairs used is
  // said apart, so the page adds up.
  const charged = sections ? addShown(sections.map((x) => x.credits)) : 0;
  const free = sections ? addShown(sections.map((x) => x.freeCredits)) : 0;
  const terminal = isTerminal(status);
  const count =
    mode === "technical"
      ? `${plural(timeline.modelCalls, "model call")} · ${plural(timeline.toolCalls, "tool call")} · ${plural(timeline.denials, "denial")}${timeline.declined > 0 ? ` · ${timeline.declined} declined by you` : ""}`
      : actionCount(timeline.actions, timeline.denials, timeline.declined);
  return (
    <section aria-labelledby="trace-title" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="trace-title" className={SECTION}>
          {mode === "technical" ? "Trace" : "Step by step"}
        </h2>
        <span className="text-sm text-ink-muted" data-testid="action-count">
          {replaying ? "" : count}
        </span>
      </div>
      {!replaying && sections && charged + free > 0 && (
        <p data-testid="parts-add-up" className="text-sm text-ink-muted">
          {`Each part shows what it was charged; together ${formatCredits(charged)}${terminal ? "" : " so far"}`}
          {free > 0 ? `, and ${formatNumber(free)} more its repairs used, never billed.` : "."}
        </p>
      )}
      {replaying ? (
        <Loading label="Reading what the work did" className="flex flex-col gap-2">
          <Skeleton className="h-14 rounded-sm" />
          <Skeleton className="h-14 rounded-sm" />
          <Skeleton className="h-14 rounded-sm" />
        </Loading>
      ) : timeline.items.length === 0 ? (
        stream === "failed" ? null : terminal ? (
          <p data-state="empty" className="py-1 text-ink-muted">
            This work recorded no steps.
          </p>
        ) : (
          <Loading label="Waiting for the first step" className="flex flex-col gap-2">
            <Skeleton className="h-14 rounded-sm" />
            <Skeleton className="h-14 rounded-sm" />
          </Loading>
        )
      ) : sections ? (
        <ol aria-label="Steps" className="flex flex-col overflow-hidden rounded-md border bg-surface shadow-card">
          {sections.map((s, i) => (
            <PartSection key={s.key} section={s} last={i === sections.length - 1} technical={mode === "technical"} />
          ))}
        </ol>
      ) : (
        <Rows items={timeline.items} label="Steps" className="rounded-md border bg-surface shadow-card" />
      )}
    </section>
  );
}

/**
 * One part of the work: a summary line (its state, how much of the run it took, when), open while it is the part the work
 * is on and folded otherwise. A folded part keeps its lines in the page, hidden, so a lesson that points into it opens it
 * (`endgame:reveal`); in technical mode, where a part holds hundreds of events, a folded part draws none of them.
 */
function PartSection({ section, last, technical }: { section: Section; last: boolean; technical: boolean }) {
  const [toggled, setToggled] = useState<boolean | null>(null);
  const empty = section.items.length === 0;
  const open = !empty && (toggled ?? last);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const reveal = () => setToggled(true);
    el.addEventListener("endgame:reveal", reveal);
    return () => el.removeEventListener("endgame:reveal", reveal);
  }, []);
  const lines = section.items.reduce((n, item) => n + (item.kind === "group" ? 1 : (item.repeat ?? 1)), 0);
  // A figure that includes the lines indented under it says so, in words, so the column is never added up twice (real-stack 3);
  // never an abbreviation (real-stack 7 #21).
  const credits = section.credits > 0 || section.freeCredits > 0 ? `${formatCredits(section.credits)}${section.includes ? " in all" : ""}` : null;
  const free = section.freeCredits > 0 ? `+${formatNumber(section.freeCredits)} not charged${section.includes ? " in all" : ""}` : null;
  const summary = (
    <>
      {/* The fold's mark sits in the same square every other row's icon does, so the words start in one column (small 40). */}
      <span aria-hidden className="flex size-8 items-center justify-center rounded-xs bg-ground text-ink-muted">
        {empty ? <Icon name="plan" className="size-4" /> : <ChevronDown className={cn("size-5 transition-transform motion-reduce:transition-none", !open && "-rotate-90")} />}
      </span>
      <span className={cn(WORDS, "gap-1")}>
        {/* The part's own words in full beside its number, never cut (desktop old 22, r6 18). */}
        <span className="min-w-0 break-words text-ink-body">
          <span className="font-semibold text-ink">{section.heading}</span>
          {section.label && <> {section.label}</>}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <Badge tone={section.state.tone}>{section.state.label}</Badge>
          {!empty && <span>{plural(lines, "step")}</span>}
        </span>
        <MetaLine credits={credits} free={free} at={section.first || null} until={section.last} />
      </span>
      <Meta credits={credits} free={free} at={section.first || null} until={section.last} />
    </>
  );
  return (
    <li data-part={section.key} data-open={open || undefined} data-empty={empty || undefined} className="border-b last:border-b-0">
      {empty ? (
        // Nothing this attempt recorded for it: a line that says so, with nothing to open.
        <div className={cn(ROW, "w-full px-4 py-3 sm:px-5")}>{summary}</div>
      ) : (
        <button type="button" aria-expanded={open} onClick={() => setToggled(!open)} className={cn(ROW, "min-h-touch w-full bg-surface px-4 py-3 text-left hover:bg-ground sm:px-5", open && "border-b")}>
          {summary}
        </button>
      )}
      {/* Its lines sit indented under it, as a piece of work's steps do under the piece: their figures are counted in its own. */}
      <div ref={body} data-fold-body="" hidden={!open} className={cn(!technical && "ml-8 border-l-2 border-border sm:ml-10")}>
        <InGroup.Provider value={section.includes}>
          <PartWords.Provider value={section.label}>{!empty && (open || !technical) && <Rows items={section.items} label={`Steps: ${section.heading}`} />}</PartWords.Provider>
        </InGroup.Provider>
      </div>
    </li>
  );
}

/**
 * The parts, beside a long page: each with its state, a press away — it scrolls to the part and opens it. So the column beside
 * thousands of pixels of steps stays of use all the way down (desktop 1), and the part that stopped the work is found at once.
 */
function PartsIndex({ sections }: { sections: Section[] }) {
  // The part last gone to is marked here as where you are (`aria-current`): on a page short enough to show every part
  // already, the press scrolled nowhere and opened nothing, and seemed to do nothing (the controls sweep, 1,920 wide).
  const [at, setAt] = useState<string | null>(null);
  const go = (key: string) => {
    // Found by its attribute, not a selector: "Getting ready" and "Review and finish" have keys no selector names (CSS.escape
    // turns their leading control character into another), so those two did nothing at all.
    const part = [...document.querySelectorAll<HTMLElement>("li[data-part]")].find((li) => li.dataset.part === key);
    if (!part) return;
    setAt(key);
    part.querySelector("[data-fold-body]")?.dispatchEvent(new Event("endgame:reveal"));
    part.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <SideCard title="Its parts" label="Its parts" testId="parts-index">
      <ol className="-mt-1 flex flex-col">
        {sections.map((s) => (
          <li key={s.key} className="border-t first:border-t-0">
            {/* A part with steps of its own is a press away; one the work never reached has nothing to go to, so it is a line. */}
            {s.items.length > 0 ? (
              <button type="button" data-index-part={s.key} onClick={() => go(s.key)} aria-current={at === s.key ? "step" : undefined} className={cn(INDEX_ROW, at === s.key && "border-l-2 border-primary pl-3 text-primary-hover")}>
                <IndexLine section={s} />
              </button>
            ) : (
              <span data-index-part={s.key} className={INDEX_ROW}>
                <IndexLine section={s} />
              </span>
            )}
          </li>
        ))}
      </ol>
    </SideCard>
  );
}

const INDEX_ROW = "flex w-full items-start gap-3 py-2 text-left enabled:hover:text-primary-hover touch:min-h-touch";

function IndexLine({ section }: { section: Section }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-ink">{section.heading}</span>
        {section.label && (
          // Whole: a part's words cut with "…" came back from every review (desktop 18, r5 18); the index is a list of a few parts.
          <span className="break-words text-sm text-ink-body">
            {section.label}
          </span>
        )}
      </span>
      <Badge tone={section.state.tone} className="shrink-0">
        {section.state.label}
      </Badge>
    </>
  );
}

/** On a phone: when, and what it cost, on one line under the words. */
function MetaLine({ credits, free, at, until, className }: { credits: string | null; free?: string | null; at: string | null; until?: string; className?: string }) {
  const parts = [at ? (until && until !== at && formatTime(until) !== formatTime(at) ? `${formatTime(at)} to ${formatTime(until)}` : formatTime(at)) : null, credits, free ?? null].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span data-meta-line="" className={cn("text-sm tabular-nums text-ink-muted sm:hidden", className)}>
      {parts.join(" · ")}
    </span>
  );
}

/** The two right-hand columns: what it cost, and when. Not drawn on a phone, where `MetaLine` says both under the words. */
function Meta({ credits, free, at, until }: { credits: string | null; free?: string | null; at: string | null; until?: string }) {
  // A step inside a piece of work: its cost is part of the piece's, said once there; here it is muted and says so, so the
  // column is never read as adding up twice (real-stack 14).
  const within = useContext(InGroup);
  return (
    <span className="text-sm tabular-nums text-ink-muted max-sm:hidden sm:contents">
      <span className="flex flex-col items-end gap-0.5 pt-0.5 text-right">
        <span className={cn("whitespace-nowrap", within ? "text-ink-muted" : "text-ink-body")} title={within && credits ? "Counted in the line above" : undefined}>
          {within && credits ? <span className="sr-only">of which </span> : null}
          {credits}
        </span>
        {free && <span className="whitespace-nowrap">{free}</span>}
      </span>
      <span className="pt-0.5 text-right">
        {at && <time dateTime={at}>{formatTime(at)}</time>}
        {until && until !== at && formatTime(until) !== formatTime(at ?? "") && (
          <>
            <span className="sr-only"> to </span>
            <span aria-hidden className="block text-xs">
              to {formatTime(until)}
            </span>
          </>
        )}
      </span>
    </span>
  );
}

/** A list of lines: the latest few hundred, and the earlier ones on request, so a long part stays quick to draw. */
function Rows({ items, label, className }: { items: TimelineItem[]; label: string; className?: string }) {
  const phone = useViewport() === "phone";
  const batch = phone ? PHONE_STEPS_AT_ONCE : STEPS_AT_ONCE;
  const [shown, setShown] = useState(batch);
  const hidden = Math.max(0, items.length - shown);
  const latest = hidden > 0 ? items.slice(hidden) : items;
  return (
    <>
      {hidden > 0 && (
        <div className={cn("flex flex-wrap items-center justify-between gap-3 border-b bg-surface px-4 py-3 sm:px-5", className && "mb-3 rounded-md border shadow-card")}>
          <span className="text-ink-body">{`${plural(hidden, "earlier step")} folded away; the latest ${formatNumber(latest.length)} are below.`}</span>
          <Button size="sm" variant="secondary" onClick={() => setShown((n) => n + batch)}>
            {`Show ${plural(Math.min(batch, hidden), "earlier step")}`}
          </Button>
        </div>
      )}
      <OnPhone.Provider value={phone}>
        <ol aria-label={label} className={cn("flex flex-col overflow-hidden", className)}>
          {latest.map((item) => (
            <TimelineRow key={item.key} item={item} />
          ))}
        </ol>
      </OnPhone.Provider>
    </>
  );
}

function TimelineRow({ item }: { item: TimelineItem }) {
  if (item.kind === "group") return <GroupRow group={item} />;
  return <StepRow item={item} />;
}

/** Long enough that three lines would cut it: offered whole on request. */
const LONG_DETAIL = 320;

/** The words of the part a line sits under (its heading): a line that names its QA task says "the check of “{part}”". */
const PartWords = createContext<string | null>(null);
/** Whether the timeline is drawn on a phone, where a long line is cut sooner. */
const OnPhone = createContext(false);
/** Inside a piece of work's steps: their cost is already counted in the piece's own line, so it is drawn as part of it, muted. */
const InGroup = createContext(false);

/**
 * A line under a part: the part's words are its heading's, said once there, so a line under it says only what happened —
 * "Theo took on the build", "Checked — did not pass", "Sent back for repair, at no charge (3 of 4 …)" — never the whole
 * requirement again on row after row (real 16; round nine: one sentence is said once, in the header). Never "this part",
 * which read as a template's blank (real-stack 14).
 */
function inPart(text: string, label: string | null): string {
  return underPart(text, label);
}

function StepRow({ item }: { item: TimelineStep }) {
  const [whole, setWhole] = useState(false);
  const words = useContext(PartWords);
  // A step quotes the work's own words; straight quotes are set as typographic ones, as the heading and outcome are.
  // A line the work wrote in Markdown is drawn from it, as the outcome is (real-stack 54); cut short, its marks are taken out.
  const title = curlyQuotes(inPart(plainMarkdown(item.title), words));
  const detail = item.detail && curlyQuotes(inPart(item.detail, words));
  const [raw, setRaw] = useState(false);
  const phone = useContext(OnPhone);
  const long = !!detail && (detail.length > (phone ? LONG_DETAIL / 2 : LONG_DETAIL) || detail.split("\n").length > 3);
  const plainDetail = detail ? (item.raw ? detail : plainMarkdown(detail)) : "";
  // Three lines while it is long and folded, cut at a word (final review small #23).
  const { ref: clampRef, shown: clampShown } = useWordClamp<HTMLParagraphElement>(plainDetail, 3, long && !whole);
  return (
    <li data-seq={item.seq} className={cn(ROW, "border-b px-4 py-3 last:border-b-0 sm:px-5")}>
      <span className={cn("flex size-8 items-center justify-center rounded-xs", TONE_CLASS[item.tone])}>
        <StepIcon icon={item.icon} />
      </span>
      <div className={cn(WORDS, "gap-0.5")}>
        <span className={cn("flex min-w-0 items-baseline gap-2", BESIDE)}>
          <span className="min-w-0 break-words font-medium">{title}</span>
          {item.repeat && item.repeat > 1 && (
            <span className="shrink-0 whitespace-nowrap text-sm tabular-nums text-ink-muted" title={item.progress ? `The latest of ${item.repeat} updates` : `Said ${item.repeat} times in a row`}>
              {item.progress ? `latest of ${formatNumber(item.repeat)}` : `×${formatNumber(item.repeat)}`}
            </span>
          )}
        </span>
        {detail &&
          (hasMarkdown(detail) && (whole || !long) && !item.raw ? (
            // A step's words take the row's width up to its cost column: a step is a line or three, clamped when longer, so a
            // reading measure only left a gap on every row of a wide card (desktop 17).
            <Markdown text={detail} className={cn("min-w-0 text-ink-body", UNDER)} />
          ) : (
            <p ref={clampRef} className={cn("min-w-0 whitespace-pre-line break-words text-ink-body", UNDER)}>{clampShown}</p>
          ))}
        {long && (
          <button type="button" aria-expanded={whole} onClick={() => setWhole((x) => !x)} className={cn(MORE, UNDER)}>
            {whole ? "Show less" : "Show all of it"}
          </button>
        )}
        {/* Technical mode: the event as recorded, a press away on the line itself rather than a fold under every line (real-stack 47). */}
        {item.raw && item.raw !== "{}" && (
          <>
            <button type="button" aria-expanded={raw} onClick={() => setRaw((x) => !x)} className={cn("self-start rounded-xs font-mono text-xs text-primary-link hover:text-primary-hover touch:min-h-touch", UNDER)}>
              {raw ? "Hide the event" : `Event #${item.seq}${item.pairedSeq ? ` and #${item.pairedSeq}` : ""}`}
            </button>
            {raw && <pre className={cn("max-h-96 min-w-0 overflow-auto rounded-xs bg-ground p-3 font-mono text-xs", UNDER)}>{item.raw}</pre>}
          </>
        )}
        <MetaLine credits={item.credits} free={item.free} at={item.at || null} className={UNDER} />
      </div>
      <Meta credits={item.credits} free={item.free} at={item.at || null} />
    </li>
  );
}

/** A step's mark: an approval asked or answered is the hand (STATES), every other step its sprite icon. */
function StepIcon({ icon }: { icon: TimelineStep["icon"] }) {
  if (icon === "approval-asked" || icon === "approval-answered") {
    const Hand = STATES[icon].icon;
    return <Hand aria-hidden className="size-4" />;
  }
  if (icon === "done") return <CheckCircle2 aria-hidden className="size-4" />;
  if (icon === "failed") return <XCircle aria-hidden className="size-4" />;
  return <Icon name={icon} className="size-4" />;
}

const GROUP_STATUS: Record<TimelineGroup["status"], { label: string; tone: BadgeTone }> = {
  working: { label: "Working", tone: "info" },
  done: { label: "Done", tone: "good" },
  stopped: { label: "Stopped", tone: "bad" },
  failed: { label: "Did not pass", tone: "bad" },
};

/** A sub-agent's piece of the work: one line with its outcome, its own steps folded beneath. */
function GroupRow({ group }: { group: TimelineGroup }) {
  const credits = groupCredits(group);
  const free = group.freeCredits > 0 ? `${formatNumber(group.freeCredits)} not charged` : null;
  const words = useContext(PartWords);
  // A check that found the part not working did its job, but what it found is a send-back, never a green "Done".
  const status = group.status === "done" && group.outcome && /^Found (it does not work|\d+ problems?)/.test(group.outcome) ? { label: "Sent back", tone: "warn" as BadgeTone } : GROUP_STATUS[group.status];
  // Open while it works, folded once done, unless the person opened or folded it. A folded piece draws none of its steps; a
  // piece with no steps yet offers nothing to open (desktop 30, small 39).
  const [toggled, setToggled] = useState<boolean | null>(null);
  const steps = group.items.length;
  const open = steps > 0 && (toggled ?? group.status === "working");
  const summary = (
    <>
      <span className="flex size-8 items-center justify-center rounded-xs bg-ground text-ink-body">
        <Icon name="contractors" className="size-4" />
      </span>
      <span className={cn(WORDS, "gap-1")}>
        <span className="min-w-0 break-words font-medium">{inPart(group.title, words)}</span>
        {/* What it came back with, on a line of its own; then its tag, searches and steps on one line, as a part's row is. */}
        {group.outcome && <span className="min-w-0 break-words text-ink-body">{inPart(group.outcome, words)}</span>}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Badge tone={status.tone}>{status.label}</Badge>
          {group.searches > 0 && <span className="text-ink-muted">{plural(group.searches, "search", "searches")}</span>}
          {steps > 0 ? (
            <span className="text-primary-link">{open ? "Hide its steps" : `Show its ${plural(steps, "step")}`}</span>
          ) : (
            group.status === "working" && <span className="text-ink-muted">Starting…</span>
          )}
        </span>
        <MetaLine credits={credits} free={free} at={group.at || null} />
      </span>
      <Meta credits={credits} free={free} at={group.at || null} />
    </>
  );
  return (
    <li data-group={group.agent} data-open={open || undefined} className="border-b last:border-b-0">
      {steps > 0 ? (
        // A disclosure row (the timeline's own fold, as a part's is): the whole line opens and folds its steps.
        <button type="button" aria-expanded={open} onClick={() => setToggled(!open)} className={cn(ROW, "min-h-touch w-full px-4 py-3 text-left hover:bg-ground sm:px-5")}>
          {summary}
        </button>
      ) : (
        <div className={cn(ROW, "w-full px-4 py-3 sm:px-5")}>{summary}</div>
      )}
      {open && (
        <ol aria-label={`Steps: ${group.title}`} className="ml-8 flex flex-col border-l-2 border-border sm:ml-10">
          <InGroup.Provider value>
            {group.items.map((item) => (
              <TimelineRow key={item.key} item={item} />
            ))}
          </InGroup.Provider>
        </ol>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// Beside the page: the tasks, and where the credits go
// ---------------------------------------------------------------------------------------------


/** Where the credits go, said once under the figures: one line and the way to the credits page, never a card of its own. */
function CreditsNote() {
  const active = useActiveOrganisation();
  return (
    <p data-testid="credits-note" className="max-w-prose text-sm text-ink-muted">
      Held before each call, settled at its real cost; repairs of its own mistakes are never billed.
      {active.organisation && (
        <>
          {" "}
          {/* Never broken over two lines: on a phone that made a 37 px target of two halves (real-stack 48). */}
          <Link href={paths.credits()} className={cn(LINK, "whitespace-nowrap")}>
            See credits
          </Link>
        </>
      )}
    </p>
  );
}


/**
 * A part's tasks under it in the plan, on one line ("Build: done by Rosa · Check: done · Check 2: in progress, Kasper"), and
 * what each came to on request — so the plan is the one place a part's progress is read, never repeated in a side card.
 */
function PartTasks({ tasks }: { tasks: { task: DerivedTask; role: string }[] }) {
  const [open, setOpen] = useState(false);
  if (tasks.length === 0) return null;
  const notes = tasks.filter((t) => t.task.note);
  return (
    <div data-testid="part-tasks" className="col-start-2 flex min-w-0 flex-col gap-1.5">
      <p className="text-sm text-ink-muted">
        {taskPhrases(tasks).map((t, i) => (
          <span key={t.key} className={cn(t.failed && "text-attention-text")}>
            {i > 0 && <span aria-hidden> · </span>}
            {t.text}
          </span>
        ))}
        {notes.length > 0 && (
          <>
            {/* A separator before it, as between the tasks: never "done by Nadia What each found" read as one (real #20). */}
            <span aria-hidden> · </span>
            <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className="rounded-xs font-semibold text-primary-link hover:text-primary-hover touch:min-h-touch">
              {open ? "Hide what they found" : notes.length === 1 ? "What it found" : `What each found (${formatNumber(notes.length)})`}
            </button>
          </>
        )}
      </p>
      {open && (
        <ul aria-label="What each task found" className="flex flex-col gap-1.5 border-l-2 border-border pl-3">
          {notes.map(({ task, role }) => (
            <li key={task.id} className="max-w-prose break-words text-sm text-ink-body">
              <span className="font-medium text-ink">{role}.</span> {task.note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The tasks the plan does not show: a review, or the tasks of work with no plan yet. One compact line each. */
function TasksCard({ derived }: { derived: DerivedRun }) {
  const loose = useMemo(() => derived.tasks.filter((t) => !partOfTask(t, derived.plan)), [derived.tasks, derived.plan]);
  const done = loose.filter((t) => t.status === "done" && !t.outcome).length;
  // A long list shows its first few and "Show all": the card never outgrows the page beside it.
  const shown = useShowAll(loose, 6, "tasks");
  return (
    <Fold title="Tasks" summary={`${formatNumber(done)} of ${plural(loose.length, "task")} done`}>
      <SideCard>
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="tasks-title" className="font-display text-base font-semibold">
            Tasks
          </h2>
          <span className="text-sm text-ink-muted">{`${formatNumber(done)} of ${formatNumber(loose.length)} done`}</span>
        </div>
        <ul aria-label="Tasks" className="flex flex-col">
          {shown.shown.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
        {shown.control}
      </SideCard>
    </Fold>
  );
}

/**
 * One task: what it is, with its state at the right edge, and who has it under it; what it came to on request. The state never
 * takes the words' room: they wrap to two lines rather than being cut.
 */
function TaskRow({ task }: { task: DerivedTask }) {
  const s = taskState(task);
  const [open, setOpen] = useState(false);
  const more = !!task.note;
  const line = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 break-words text-sm text-ink" title={task.summary}>
          {task.summary}
        </span>
        {(task.holder || more) && (
          <span className="flex items-center gap-1 text-xs text-ink-muted">
            {task.holder ?? (more ? "What it found" : null)}
            {more && <ChevronDown aria-hidden className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />}
          </span>
        )}
      </span>
      <Badge tone={s.tone} className="shrink-0">
        {s.label}
      </Badge>
    </>
  );
  const ROWCLASS = "flex w-full items-start gap-3 py-2 text-left touch:min-h-touch";
  return (
    <li data-task={task.id} data-status={task.status} className="flex flex-col border-t first:border-t-0">
      {more ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className={ROWCLASS}>
          {line}
        </button>
      ) : (
        <span className={ROWCLASS}>{line}</span>
      )}
      {open && task.note && <p className="pb-2 text-sm text-ink-body">{task.note}</p>}
    </li>
  );
}
