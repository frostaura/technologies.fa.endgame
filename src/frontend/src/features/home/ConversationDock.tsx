import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronsLeft, ChevronsRight, Maximize2, MessageCircle, Minimize2, PanelRightClose, Paperclip, Square, TriangleAlert, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { possessive } from "@/lib/format";
import { markdownToPlain } from "@/lib/markdown";
import { Skeleton } from "@/components/states";
import { Popover } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { describeError, viewOf } from "@/lib/queryState";
import { navigate, paths, useLocation } from "@/lib/router";
import { TAP } from "@/lib/touch";
import { ARRIVAL, useFollowLatest } from "@/lib/useFollowLatest";
import { cn } from "@/lib/utils";
import { LINK } from "@/components/ui/layout";
import { useAppDispatch, useAppSelector } from "@/store";
import { busyHere, type Busy } from "./busyModel";
import { CollapsedRail, TypingDots } from "./CollapsedRail";
import { useControlRunMutation, useEstimateMessageQuery, useGetConversationCapabilitiesQuery, useGetConversationQuery, useGetMeQuery, useGetRunQuery, useListRunsQuery, useStartConversationMutation } from "@/store/api";
import type { ConversationAttachment, MessageNarrowing, Tree } from "@/store/types";
import { placeLine, TRAIL_SEPARATOR } from "@/features/shell/crumbs";
import { conversationKey, messageQueued, messageSettled, selected, type ChatMessage, type Selection } from "@/store/uiSlice";
import { isTerminal } from "../runs/runModel";
import { shortRunName } from "../runs/runHeading";
import { sentenceCase } from "../conversation/workModel";
import { useRunStream } from "../runs/useRunStream";
import { distinctReplies, noticesToShow, withoutClosingRepeats } from "./conversationModel";
import { ShellTalkContext, useInSheet } from "../shell/talkContext";
import { SentAttachments } from "../conversation/AttachmentChips";
import { Composer } from "../conversation/Composer";
import { useDockLayout } from "../conversation/dockLayout";
import { contentsOf, suggestedPrompts, targetsOf, type Target } from "../conversation/scopeModel";
import { answeredAt, interrupted, receiptsOf, saidAt, segmentsOf, turnsOf, type HistoryTurn, type Receipt, type SaidLine } from "../conversation/turnModel";
import { useDraftFiles } from "../conversation/useDraftFiles";
import { useOpenAtLatestCard } from "../conversation/threadOpening";
import { useKeyboardInset } from "../conversation/useKeyboardInset";
import { useFollowOwnSend } from "../conversation/useFollowOwnSend";
import { answerWaiting, scrollToWaiting, useWaitingAbove } from "../conversation/useWaitingAbove";
import { WorkCard } from "../conversation/WorkCard";
import { CardApproval } from "../conversation/CardApproval";
import { ReplyText } from "../conversation/ReplyText";
import { plainWords } from "../conversation/replyModel";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { deriveWork } from "../conversation/workModel";
import { needStatus, runStatus, StatusTag } from "@/components/ui/status";
import { AgentPost } from "../conversation/AgentPost";
import { LevelGlance } from "../conversation/LevelGlance";
import { glanceOf, inTimeOrder, needHref, when, workToPost, WORK_KINDS, WORK_LIMIT, WORK_POLL_MS, type Glance, type Placed } from "../conversation/activityModel";
import { needLines, waitingAt } from "./needsYouModel";
import type { NeedsYou, Run } from "@/store/types";

const LEVEL: Record<Selection["kind"], string> = { organisation: "Organisation", division: "Division", project: "Project", app: "App", employee: "Employee" };
const LEVELS: Exclude<Selection["kind"], "employee">[] = ["organisation", "division", "project", "app"];

/** Says, once, what a screen reader should hear: a reply that arrived, work that ended, a question waiting. */
const AnnounceContext = createContext<(text: string) => void>(() => undefined);

/**
 * The conversation at a level (ARCH-012): a pane with its header, the thread, and the composer
 * pinned at its foot. On a desktop it is docked at the window's right edge (narrow, wide, collapsed
 * to a rail, or full width); on a tablet it fills the shell's drawer, on a phone its sheet. What was
 * said before is read from the control plane, so it survives a reload — a turn still being answered
 * picks up its reply where it is; each new message starts a run, whose replies and work stream in.
 */
export function ConversationDock({ tree, selection: page }: { tree: Tree; selection: Selection }) {
  const dispatch = useAppDispatch();
  // A message sent to someone "@" named moves the PANE to their conversation, never the page (conversation #24): the page's
  // own conversation is one press back, by the level line. Another page, or another level picked there, starts afresh.
  const [addressed, setAddressed] = useState<{ from: string; to: Selection } | null>(null);
  const pageKey = conversationKey(page);
  const selection = addressed && addressed.from === pageKey ? addressed.to : page;
  const key = conversationKey(selection);
  const messages = useAppSelector((s) => s.ui.conversations[key]) ?? NONE;
  const scopeArgs = { scope: selection.scope, ...(selection.employeeId ? { employeeId: selection.employeeId } : {}) };
  const historyQuery = useGetConversationQuery(scopeArgs);
  const history = viewOf(historyQuery);
  const capsQuery = useGetConversationCapabilitiesQuery(scopeArgs);
  const caps = viewOf(capsQuery);
  const [start] = useStartConversationMutation();
  const [control] = useControlRunMutation();
  const [draft, setDraft] = useState("");
  // The one "@" named in the message, said above the box as "Sending to {name}" while its "@Name" stays in the words.
  const [mention, setMention] = useState<Target | null>(null);
  const sendingTo = mention && draft.includes(`@${mention.label}`) ? mention : null;
  const [narrow, setNarrow] = useState<MessageNarrowing>({});
  const inputId = useId();
  const name = selection.trail[selection.trail.length - 1] ?? "";
  const me = useGetMeQuery(undefined);
  const myName = me.data?.user.displayName ?? null;
  const files = useDraftFiles(selection.scope, selection.employeeId, caps.kind === "loaded" ? caps.data.attachments : null);
  const attachmentIds = files.ready.map((f) => f.id);
  // What a message can cost at most, shown before it is sent (CLAUDE.md rule 11), the files in it counted.
  const estimateQuery = useEstimateMessageQuery(attachmentIds.length > 0 ? { ...scopeArgs, attachmentIds } : scopeArgs);
  const estimate = viewOf(estimateQuery);
  const busy = useMemo(() => busyHere(tree, selection), [tree, selection]);
  const logRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const onEmployeePage = location.pathname.startsWith("/employees/");
  const onHome = location.pathname === "/";
  const inSheet = useInSheet();
  const dock = useDockLayout();
  const variant = inSheet ? "sheet" : dock?.full ? "full" : "docked";
  const { behind, toLatest } = useFollowLatest(logRef);
  // Opened, the thread shows the newest card's head, never a card sliced by the header (real-stack 12, conversation 4, 5).
  const drawn = !(variant === "docked" && !!dock?.collapsed && !dock?.drawerOpen);
  // Full width draws the thread afresh (a column at its left comes first), so it is placed afresh there too.
  useOpenAtLatestCard(logRef, `${key}:${variant}`, drawn);
  // A question still waiting, scrolled out of sight above: said at the thread's foot, one press from it (conversation 26).
  const waitingAbove = useWaitingAbove(logRef, drawn);
  const [dragging, setDragging] = useState(false);
  // A phone's sheet gives way to the on-screen keyboard: its foot is padded by what the keyboard covers (console-small 3).
  const keyboard = useKeyboardInset(inSheet);
  const [said, setSaid] = useState("");
  const announce = useCallback((text: string) => setSaid(text), []);

  const contents = useMemo(() => contentsOf(tree, selection.scope), [tree, selection.scope]);
  const targets = useMemo(() => targetsOf(contents, selection), [contents, selection]);
  const suggestions = useMemo(() => suggestedPrompts(tree, selection), [tree, selection]);

  // The reply being written now: the latest message sent here whose work has not ended. Stop cancels it.
  const turns = history.kind === "loaded" ? history.data.turns : null;
  const lastRun = [...messages].reverse().find((m) => m.runId)?.runId ?? (turns && turns.length > 0 && !isTerminal(turns[turns.length - 1]?.status ?? null) ? (turns[turns.length - 1]?.runId ?? null) : null);
  const live = useAppSelector((s) => {
    if (!lastRun) return false;
    const events = s.runs[lastRun]?.events;
    if (!events) return messages.some((m) => m.runId === lastRun) || (turns?.find((t) => t.runId === lastRun)?.status ?? "finished") !== "finished";
    return events[events.length - 1]?.type !== "run.finished";
  });

  const go = (next: Selection) => {
    // Back to the page's own conversation, or up from one "@" moved the pane to: the pane moves, the page stays.
    if (conversationKey(next) === pageKey) {
      setAddressed(null);
      return;
    }
    if (addressed) {
      setAddressed({ from: pageKey, to: next });
      return;
    }
    dispatch(selected(next));
    if (!onHome) navigate(paths.home());
  };

  // The person's own send: the thread follows it to the answer, through pictures that grow as they load (conversation 22).
  const followOwn = useFollowOwnSend(logRef, toLatest, drawn);

  /** Starts the run that answers a message; settles the message (by id) with its run, or with why it was not sent. */
  const deliver = async (id: string, text: string, attachments: ConversationAttachment[], narrowing: MessageNarrowing, to: Selection = selection) => {
    const key = conversationKey(to);
    try {
      const run = await start({
        scope: to.scope,
        ...(to.employeeId ? { employeeId: to.employeeId } : {}),
        message: text,
        ...(attachments.length > 0 ? { attachmentIds: attachments.map((a) => a.id) } : {}),
        ...(narrowing.noWebSearch || narrowing.answerOnly ? { narrow: { ...(narrowing.noWebSearch ? { noWebSearch: true } : {}), ...(narrowing.answerOnly ? { answerOnly: true } : {}) } } : {}),
      }).unwrap();
      dispatch(messageSettled({ key, id, runId: run.id, error: null }));
    } catch (e) {
      dispatch(messageSettled({ key, id, runId: null, error: describeError(e as never) }));
    }
  };

  const send = async (text: string, attachments: ConversationAttachment[], narrowing: MessageNarrowing, to: Selection = selection) => {
    const id = newMessageId();
    followOwn();
    dispatch(messageQueued({ key: conversationKey(to), message: { id, text, state: "sending", runId: null, error: null, attachments, at: new Date().toISOString() } }));
    await deliver(id, text, attachments, narrowing, to);
  };

  // A message that was not sent is sent again IN PLACE: the same bubble, its notice gone while it goes, never a second
  // copy of it below with the first still saying "Not sent" (conversation 23).
  const [resending, setResending] = useState<ReadonlySet<string>>(() => new Set());
  const resend = async (m: ChatMessage) => {
    setResending((was) => new Set(was).add(m.id));
    followOwn();
    await deliver(m.id, m.text, m.attachments ?? [], {});
    setResending((was) => {
      const next = new Set(was);
      next.delete(m.id);
      return next;
    });
  };

  const submit = () => {
    const text = draft.trim();
    const attachments = files.ready;
    if (!text && attachments.length === 0) return;
    setDraft("");
    files.sent();
    const narrowing = narrow;
    setNarrow({});
    // Sent to someone "@" named: it goes to their conversation, and the pane follows it there (conversation #24).
    const to = sendingTo ? selectionOf(sendingTo) : selection;
    setMention(null);
    if (sendingTo) setAddressed({ from: pageKey, to });
    void send(text, attachments, narrowing, to);
  };

  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragging(false);
    files.add([...e.dataTransfer.files]);
  };

  const liveRuns = new Set(messages.map((m) => m.runId).filter((id): id is string => id !== null));
  const earlier = history.kind === "loaded" ? turnsOf(withoutClosingRepeats(history.data.messages.filter((m) => !liveRuns.has(m.runId))), history.data.turns) : [];
  const answerer = selection.kind === "employee" ? name : null;

  const rail = variant === "docked" && !!dock?.collapsed;
  // The runs of this conversation, turns and the work they started: the rail says when one waits for an answer (conversation 5).
  const ownRuns = [...(turns ?? []).flatMap((t) => [t.runId, ...t.started.map((x) => x.runId)]), ...messages.flatMap((m) => (m.runId ? [m.runId] : []))];
  // The shell's Talk icon on a tablet or a phone says so too: an amber dot, as the rail does on a desktop (conversation 12).
  // Read from the logs held, and from what the tree says waits: a closed drawer draws no work cards, so their logs may not be
  // loaded yet, while the tree always names an approval waiting on one of this conversation's runs.
  // The work at this level and beneath it, posted into the thread by whoever does it (ARCH-012): asked for again while the
  // pane is drawn, so work started anywhere — a new idea, a build auto-mode began — appears without a reload.
  const drawnNow = !(variant === "docked" && !!dock?.collapsed && !dock?.drawerOpen);
  const workQuery = useListRunsQuery({ scope: selection.scope, kind: WORK_KINDS, limit: WORK_LIMIT, ...(selection.employeeId ? { employeeId: selection.employeeId } : {}) }, { pollingInterval: drawnNow ? WORK_POLL_MS : 0, skipPollingIfUnfocused: true });
  const runsHere = workQuery.data ?? NO_RUNS;
  // The thread is drawn once the work here is read too, so posts never arrive above what it opened on and move it.
  // Not before the history either: until it is read, this conversation's own work would be posted as if from elsewhere.
  const workLoading = workQuery.isLoading || history.kind === "loading";
  // Work this conversation started is already a card in its turn; the live turns' started work is read from their logs.
  const startedLive = useAppSelector((s) => messages.flatMap((m) => (m.runId ? (s.runs[m.runId]?.events ?? []).filter((e) => e.type === "message" && e.payload.kind === "work.started").map((e) => String(e.payload.runId ?? "")) : [])).join(","));
  const ownKey = ownRuns.join(",");
  const shownHere = useMemo(() => new Set([...ownKey.split(","), ...startedLive.split(",")].filter(Boolean)), [ownKey, startedLive]);
  // On a run's own page that run is the page: the pane never draws its card a second time (one Approve in sight).
  const pageRun = location.pathname.startsWith("/runs/") ? decodeURIComponent(location.pathname.slice("/runs/".length)) : null;
  const posts = useMemo(() => workToPost(runsHere, shownHere).filter((r) => r.id !== pageRun), [runsHere, shownHere, pageRun]);
  const waitingHereNow = useMemo(() => waitingAt(tree, selection).items, [tree, selection]);
  const verdictFor = (run: Run) => (run.kind === "research" && run.ideaId ? (waitingHereNow.find((n): n is Extract<NeedsYou, { kind: "verdict" }> => n.kind === "verdict" && n.ideaId === run.ideaId) ?? null) : null);
  const glance: Glance = useMemo(() => glanceOf(runsHere, contents.apps.map((a) => a.app), waitingHereNow), [runsHere, contents, waitingHereNow]);
  // What waits for you that no post or card in the thread already asks: said at the thread's foot, each a press to answer it.
  const postedIdeas = new Set(posts.flatMap((r) => (r.ideaId ? [r.ideaId] : [])));
  const postedRuns = new Set([...posts.map((r) => r.id), ...ownRuns]);
  const unasked = waitingHereNow.filter((n) => !(n.kind === "verdict" && postedIdeas.has(n.ideaId)) && !(n.kind === "approval" && postedRuns.has(n.runId)));
  const talked = history.kind === "loaded" && (earlier.length > 0 || messages.length > 0);
  const empty = history.kind === "loaded" && !talked && posts.length === 0 && (workQuery.isSuccess || workQuery.isError);
  const underWay = posts.some((r) => !isTerminal(r.status));
  const waitingLogs = useAppSelector((s) => answerWaiting(s.runs, ownRuns));
  const waitingHere = waitingLogs || tree.needsYou.some((n) => n.kind === "approval" && ownRuns.includes(n.runId));
  // Only where Talk is an icon (a tablet, a phone): a desktop's rail says it itself, and its shell need not redraw for it.
  const shellTalk = useContext(ShellTalkContext);
  const reportWaiting = shellTalk?.compact ? shellTalk.setWaiting : undefined;
  useEffect(() => {
    reportWaiting?.(waitingHere);
    return () => reportWaiting?.(false);
  }, [reportWaiting, waitingHere]);
  // Under DRAWER_UNTIL the rail stays, and the pane opens over the page's edge as a drawer (console-small 1).
  const inDrawer = rail && !!dock?.drawerOpen;
  if (rail && !inDrawer) return <CollapsedRail selection={selection} name={name} live={live} busy={busy.length} runIds={ownRuns} onOpen={() => dock.setCollapsed(false)} />;

  const full = variant === "full";
  // Full width on a wide window: the thread keeps its reading width, and the room beside it holds the work and who is at it.
  const started = earlier.flatMap((t) => t.info?.started ?? []);
  const sentFiles = [...earlier.flatMap((t) => t.owner?.attachments ?? []), ...messages.flatMap((m) => m.attachments ?? [])];
  const pane = (
    <AnnounceContext.Provider value={announce}>
      <section
        aria-label="Conversation"
        data-variant={inDrawer ? "drawer" : variant}
        data-in-sheet={inSheet || undefined}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={onDrop}
        style={keyboard > 0 ? { paddingBottom: keyboard } : undefined}
        data-keyboard={keyboard > 0 || undefined}
        className="relative flex h-full min-h-0"
      >
        {/* Full width on the widest windows: what was asked here, one press from each, in a column of its own (conversation #3). */}
        {full && <FullWidthOutline asked={[...earlier.flatMap((t) => (t.owner ? [{ text: t.owner.text, at: t.owner.at }] : [])), ...messages.map((m) => ({ text: m.text, at: null }))]} />}
        {/* The conversation's own column; full width on a wide window, the panel beside it runs the pane's height (conversation 1). */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <PaneHeader tree={tree} selection={selection} name={name} inSheet={inSheet} onEmployeePage={onEmployeePage} busy={busy} onGo={go} full={full} quiet={earlier.length > 0 || messages.length > 0} />

        <div data-pane-column="" className={cn("flex min-h-0 min-w-0 flex-1 flex-col", full && cn("mx-auto w-full px-4 xl:px-0", FULL_COLUMN, FULL_CARDS))}>
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            ref={logRef}
            role="log"
            aria-live="off"
            aria-label={`Conversation with ${name}`}
            data-thread=""
            className={cn("fade-y flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain scroll-py-8 py-5", full ? "px-0" : "px-4", inSheet && "pr-3")}
          >
            {/* Everything sits at the thread's foot by the composer, where the latest will be — what is loading, an empty
                thread and a short one alike: never at its top with a dead band above the composer (conversation 11, 25, 44;
                real-stack 25, 29). */}
            {/* An empty thread's welcome is centred in the thread, so it sits at one place at every width and height — the
                middle while it fits, its heading at the top where it does not (real-stack #24, conversation #5). */}
            <div className={cn("flex w-full flex-col gap-5", empty ? "my-auto" : "mt-auto")} data-full-column={full || undefined}>
              {(history.kind === "loading" || workLoading) && (
                <div role="status" aria-busy="true" data-state="loading" className="flex flex-col gap-3.5">
                  <span className="sr-only">Loading what was said before</span>
                  <Skeleton className="h-10 w-2/3 self-end rounded-md" />
                  <Skeleton className="h-16 w-5/6 rounded-md" />
                </div>
              )}
              {history.kind === "failed" && (
                <div role="alert" data-state="failed" className="flex flex-col gap-2 rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
                  What was said before could not be loaded: {history.reason} New messages still send.
                  <button type="button" onClick={() => void historyQuery.refetch()} className="min-h-touch self-start rounded-xs font-semibold underline">
                    Try again
                  </button>
                </div>
              )}
              {history.kind === "loaded" && history.stale && (
                <p role="alert" data-state="stale" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
                  The latest refresh failed: {history.stale.reason}
                </p>
              )}
              {empty && (
                <EmptyThread
                  glance={<LevelGlance glance={glance} name={name} tree={tree} />}
                  selection={selection}
                  name={name}
                  suggestions={suggestions}
                  canStart={caps.kind === "loaded" && caps.data.actions.length > 0}
                  canAddress={targets.length > 0}
                  onPick={(text) => {
                    setDraft(text);
                    requestAnimationFrame(() => document.getElementById(inputId)?.focus());
                  }}
                />
              )}
              {history.kind === "loaded" && !workLoading && !empty && history.data.messages.length < HISTORY_PAGE && (
                // The whole conversation is here: its start is said, so the room above a short thread reads as intended (conversation #23).
                <p data-thread-start="" className="text-center text-xs text-ink-muted">
                  The start of the conversation with {name}
                </p>
              )}
              {/* What was said and the work posted here, in the order it happened (ARCH-012, agents in the conversation). */}
              {!workLoading && bursts(
                inTimeOrder<Threaded>([
                  ...earlier.map(
                    (turn, i): Placed<Threaded> => ({
                      at: when(turn.owner?.at ?? turn.replies[0]?.at ?? null),
                      item: { key: turn.key, ended: false, node: <EarlierTurn key={turn.key} turn={turn} day={dayChange(earlier[i - 1]?.owner?.at ?? null, turn.owner?.at ?? null)} myName={myName} answerer={answerer} root={logRef} onAskAgain={(text) => void send(text, [], {})} /> },
                    }),
                  ),
                  ...posts.map((r): Placed<Threaded> => {
                    const verdict = verdictFor(r);
                    return { at: when(r.createdAt || r.startedAt), item: { key: `post-${r.id}`, ended: isTerminal(r.status) && !verdict, node: <AgentPost key={`post-${r.id}`} run={r} tree={tree} verdict={verdict} /> } };
                  }),
                  ...messages.map(
                    (m): Placed<Threaded> => ({
                      at: when(m.at ?? null),
                      item: { key: m.id, ended: false, node: <Exchange key={m.id} message={m} resending={resending.has(m.id)} onResend={() => void resend(m)} onRetry={() => void send(m.text, m.attachments ?? [], {})} answerer={answerer} /> },
                    }),
                  ),
                ]),
              )}
              {/* The level as it stands, as the latest thing in a thread where nothing is under way; what waits for you that
                  nothing above asks, at the foot while work goes on. */}
              {/* Not while this conversation's own turn is answered or waits for you: its card is the newest thing, opened on. */}
              {!empty && history.kind === "loaded" && !live && !waitingHere && (!underWay ? <LevelGlance glance={{ ...glance, waiting: unasked }} name={name} tree={tree} /> : unasked.length > 0 && <WaitingForYou items={unasked} />)}
            </div>
          </div>
        </div>
        {/* A work card's answer bar, docked here while its own decision section is out of sight below (`CardApproval`):
            outside the thread, so the thread ends above it and nothing is drawn under it (conversation 1). */}
        <div data-pin-slot="" className="shrink-0 empty:hidden" />
        {(behind || waitingAbove) && (
          // Docked just above the composer, outside the log so it is never over what was said, and not read out as part of it.
          <div className="flex shrink-0 flex-wrap justify-center gap-2 bg-surface pb-1 pt-1.5">
            {waitingAbove && (
              <Button size="sm" variant="secondary" onClick={() => scrollToWaiting(logRef.current, waitingAbove)} className="rounded-full shadow-raised" data-waiting-above="">
                <ArrowUp aria-hidden className="size-4" />
                An answer is waiting
              </Button>
            )}
            {behind && (
              <Button size="sm" variant="secondary" onClick={toLatest} className="rounded-full shadow-raised">
                <ArrowDown aria-hidden className="size-4" />
                New reply
              </Button>
            )}
          </div>
        )}

        {/* Full width: the composer shares the thread's column and its edges exactly (conversation 3). */}
        <div className="shrink-0">
          <div className="w-full">
            <Composer
              flush={full}
              name={name}
              scope={selection.scope}
              inputId={inputId}
              draft={draft}
              onDraft={setDraft}
              files={files}
              caps={caps}
              estimate={estimate}
              narrow={narrow}
              onNarrow={setNarrow}
              targets={targets}
              onMention={targets.length > 0 ? setMention : null}
              sendingTo={sendingTo ? { label: sendingTo.label, kind: sendingTo.kind, seed: sendingTo.employeeId ?? sendingTo.scope } : null}
              onUnmention={() => {
                if (sendingTo) setDraft((d) => d.replace(`@${sendingTo.label}`, "").replace(/\s{2,}/g, " ").trimStart());
                setMention(null);
              }}
              appName={selection.kind === "app" ? name : null}
              live={live && !!lastRun}
              onStop={() => lastRun && void control({ id: lastRun, action: "cancel" })}
              onSend={submit}
              inSheet={inSheet}
            />
          </div>
        </div>
        </div>
        </div>
        {full && (
          <FullWidthSide
            busy={busy}
            started={started}
            files={sentFiles}
            suggestions={empty ? [] : suggestions}
            onPick={(text) => {
              setDraft(text);
              requestAnimationFrame(() => document.getElementById(inputId)?.focus());
            }}
          />
        )}

        {dragging && (
          <div aria-hidden className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-primary bg-primary-tint/90 text-primary-hover">
            <Paperclip className="size-6" />
            <span className="font-semibold">Drop files to attach them</span>
          </div>
        )}
        <p role="status" aria-live="polite" className="sr-only">
          {said}
        </p>
      </section>
    </AnnounceContext.Provider>
  );
  if (!inDrawer) return pane;
  return (
    <>
      <CollapsedRail selection={selection} name={name} live={live} busy={busy.length} runIds={ownRuns} onOpen={() => dock.setCollapsed(false)} />
      <Drawer onClose={() => dock.setCollapsed(true)} inputId={inputId}>
        {pane}
      </Drawer>
    </>
  );
}

/**
 * The pane on a window under DRAWER_UNTIL: laid over the page's right edge from the rail, the page dimmed behind it so
 * nothing it covers reads as part of it, closed by Escape, by a press on the page, or by its own close; focus goes to the
 * message box as it opens and back to the rail as it closes.
 */
function Drawer({ onClose, inputId, children }: { onClose: () => void; inputId: string; children: ReactNode }) {
  // The latest close, read by a listener set up once: the effect below runs as the drawer opens and closes, never on a
  // render in between — which used to hand the focus back to the rail on every render, close a composer menu by its
  // blur, and let the same Escape close the whole drawer (conversation 6).
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => document.getElementById(inputId)?.focus());
    const onKey = (e: KeyboardEvent) => {
      // Escape closes the innermost layer only: a menu, a panel, a picture or a popover inside the drawer takes it first.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("[data-composer-popover], [data-lightbox], [data-popover]:not([hidden])")) return;
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [inputId]);
  return (
    <>
      <div aria-hidden data-drawer-scrim="" onClick={onClose} className="fixed inset-0 bg-ink/40 motion-safe:animate-fade" />
      <div role="dialog" aria-label="Conversation" data-drawer="" className="absolute inset-y-0 right-0 flex w-dock flex-col border-l bg-surface shadow-raised motion-safe:animate-fade">
        {children}
      </div>
    </>
  );
}

/**
 * Full width on a wide window (from xl), when it has something to list: a panel the pane's whole height at its right edge, on its own ground under a
 * rule — who is at work at this level, the work this conversation started (each a press from its card) and the files
 * sent in it — so the room the page gave up is used, and nothing floats in it (conversation 1).
 */
function FullWidthSide({ busy, started, files, suggestions, onPick }: { busy: Busy[]; started: { runId: string; kind: string; title: string }[]; files: ConversationAttachment[]; suggestions: string[]; onPick: (text: string) => void }) {
  const work = started.filter((s, i) => started.findIndex((x) => x.runId === s.runId) === i).reverse();
  const sent = files.filter((f, i) => files.findIndex((x) => x.id === f.id) === i).reverse();
  return (
    <aside aria-label="Beside the conversation" data-full-side="" className="hidden w-aside shrink-0 flex-col gap-6 overflow-y-auto border-l bg-ground px-6 py-5 xl:flex 3xl:w-aside-wide">
      <section className="flex flex-col gap-2">
        <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">At work here</h3>
        {busy.length === 0 ? (
          <p className="text-sm text-ink-muted">Nobody is working on anything here right now.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {busy.map((w) => (
              <li key={w.id} className="flex items-start gap-2.5 text-sm text-ink-body">
                <BusyDot waiting={w.waiting} className="mt-2" />
                {w.line}
              </li>
            ))}
          </ul>
        )}
      </section>
      {work.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Work started in this conversation</h3>
          <ul className="flex flex-col divide-y rounded-md border bg-surface">
            {work.map((w) => (
              <StartedRow key={w.runId} runId={w.runId} title={w.title} />
            ))}
          </ul>
        </section>
      )}
      {sent.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Files sent here</h3>
          <SentAttachments files={sent} align="start" />
        </section>
      )}
      {/* Always there from xl, so full width never leaves a narrow column in an empty window (conversation 29): what can be
          asked here, from what is really here. */}
      {suggestions.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Things to ask</h3>
          <Suggestions suggestions={suggestions} onPick={onPick} />
        </section>
      )}
    </aside>
  );
}

/**
 * Full width from `4xl`: the questions asked in this conversation, newest last, each a press to its message in the thread —
 * a real column at the window's left, so a 2,560 window is not a reading column floating between two voids (conversation #3).
 */
function FullWidthOutline({ asked }: { asked: { text: string; at: string | null }[] }) {
  const jump = (i: number) => {
    const own = document.querySelectorAll<HTMLElement>("[data-thread] [data-own-message]")[i];
    own?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  return (
    <nav aria-label="Asked in this conversation" data-full-outline="" className="hidden w-aside-wide shrink-0 flex-col gap-2 overflow-y-auto border-r bg-ground px-6 py-5 4xl:flex">
      <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Asked here</h3>
      {asked.length === 0 ? (
        <p className="text-sm text-ink-muted">Nothing has been asked here yet.</p>
      ) : (
        <ol className="flex flex-col divide-y rounded-md border bg-surface">
          {asked.map((q, i) => {
            const when = saidAt(q.at);
            return (
              <li key={`${i}-${q.text.slice(0, 20)}`}>
                <button type="button" onClick={() => jump(i)} className="flex min-h-touch w-full flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-ground">
                  <span className="line-clamp-2 text-sm text-ink">{q.text || "Files sent"}</span>
                  {when && <span className="text-xs text-ink-muted">{when.time}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </nav>
  );
}

/** One piece of work the conversation started: its name and where it stands; pressed, its card in the thread. */
function StartedRow({ runId, title }: { runId: string; title: string }) {
  const run = useGetRunQuery(runId).data;
  const status = run?.status ?? null;
  // Not loaded yet, it is said as working: it was just started from here.
  const tag = runStatus(status ?? "running");
  const name = run?.title ? shortRunName(run.title).replace(/^(Build|Research|Change|Conversation|Task): /, "") : title;
  return (
    <li>
      <button
        type="button"
        onClick={() => document.querySelector(`[data-work-card][data-run="${runId}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" })}
        className="flex min-h-touch w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-ground"
      >
        <span className="line-clamp-2 min-w-0 flex-1 text-sm text-ink">{sentenceCase(name)}</span>
        <StatusTag tag={tag} className="shrink-0" />
      </button>
    </li>
  );
}

/** The day a turn was said on, when it is not the day of the turn before it: the thread's divider says it (conversation 28). */
function dayChange(before: string | null, at: string | null): string | null {
  if (!at) return null;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  const prev = before ? new Date(before) : null;
  if (prev && !Number.isNaN(prev.getTime()) && prev.toDateString() === d.toDateString()) return null;
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/** A row's dot in the "at work" lists: pulsing in the accent while at work, still and amber while waiting for you. */
function BusyDot({ waiting, pulse = true, className }: { waiting: boolean; pulse?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      data-busy-dot={waiting ? "waiting" : "working"}
      className={cn("size-1.5 shrink-0 rounded-full", waiting ? "bg-warn" : cn("bg-primary", pulse && "animate-pulse motion-reduce:animate-none"), className)}
    />
  );
}


/** The levels above the one being talked to, each a way back up, and the level itself. */
function scopeCrumbs(selection: Selection): { label: string; selection: Selection }[] {
  const parts = selection.scope.split("/").filter(Boolean);
  const out: { label: string; selection: Selection }[] = [];
  parts.forEach((_, i) => {
    const kind = LEVELS[Math.min(i, LEVELS.length - 1)] ?? "app";
    out.push({ label: selection.trail[i] ?? parts[i] ?? "", selection: { scope: parts.slice(0, i + 1).join("/"), kind, trail: selection.trail.slice(0, i + 1) } });
  });
  return out;
}

/**
 * The way up from what is talked to, by the breadcrumb's rule (console-desktop #14): every level from the organisation
 * down, none skipped, a place named like the level above it shown once (as the deeper of the two, `normaliseCrumbs`).
 */
function levelWay(selection: Selection): { label: string; selection: Selection }[] {
  const crumbs = scopeCrumbs(selection);
  // For an employee, their own place is the way up; for any other level, the levels above it.
  const way = selection.kind === "employee" ? crumbs : crumbs.slice(0, -1);
  return way.filter((c, i) => way[i + 1]?.label !== c.label);
}

/**
 * Who you are talking to, at which level — one line naming the level and the whole way back up to the organisation
 * (`LevelLine`), with the header's whole width so it is never cut beside the controls (conversation #2) — then the avatar,
 * the title (an employee's name a link to their record, never a separate unlabelled icon) and, docked, the pane's
 * controls on the same row. The hint under the title is said while nothing has been said yet; once the thread has
 * content it is the title's tooltip, so the thread keeps the room (conversation #1). The work under way here is a count
 * beside the title, opened in the one popover (never a band of its own over the thread). In a phone's or a tablet's sheet
 * it is one compact design at every size, with one close only, the sheet's (conversation 11).
 */
function PaneHeader({ tree, selection, name, inSheet, onEmployeePage, busy, onGo, full, quiet }: { tree: Tree; selection: Selection; name: string; inSheet: boolean; onEmployeePage: boolean; busy: Busy[]; onGo: (s: Selection) => void; full: boolean; quiet: boolean }) {
  const dock = useDockLayout();
  const hint =
    selection.kind === "organisation"
      ? "Select a division, project or employee to narrow this."
      : selection.kind === "app"
        ? `About ${name} only: ask about it, or ask for a change to it.`
        : selection.kind === "employee"
          ? `Only ${name} hears and answers this.`
          : `About ${name} and everything in it.`;
  const level = <LevelLine tree={tree} selection={selection} onGo={onGo} className={inSheet ? "short:hidden" : "low:hidden"} />;
  // An employee talked to away from their own page: their name in the title is their record, one press away.
  const record = selection.kind === "employee" && selection.employeeId && !onEmployeePage ? paths.employee(selection.employeeId) : null;
  const title = (
    <h2 className={cn("min-w-0 truncate font-sans font-semibold leading-snug tracking-normal", inSheet ? "text-base short:text-sm" : "text-base low:text-sm")} title={quiet ? hint : `Talking to ${name}`}>
      Talking to{" "}
      {record ? (
        <Link href={record} title={`See ${possessive(name)} job, record and memory`} data-record="" className="rounded-xs text-ink underline decoration-border-strong underline-offset-2 hover:text-primary-hover hover:decoration-current">
          {name}
        </Link>
      ) : (
        name
      )}
    </h2>
  );
  if (inSheet)
    return (
      <header data-pane-header="sheet" className="flex min-h-14 shrink-0 items-center gap-3 border-b py-1.5 pl-4 pr-14 short:min-h-12 short:py-1">
        <Avatar name={name} seed={selection.employeeId ?? selection.scope} size="sm" shape={selection.kind === "employee" ? "round" : "square"} />
        {/* The level has the header's whole width; the count of work under way sits beside the title (conversation 11). */}
        {/* The title has the row's whole width, never "Talking to North…"; the work under way at the level line's end. */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex min-w-0 flex-1">{level}</span>
            {busy.length > 0 && <BusyCount busy={busy} compact />}
          </div>
          {title}
        </div>
      </header>
    );
  return (
    <header data-pane-header="docked" className={cn("flex shrink-0 border-b px-4 pb-1.5 pt-2.5 low:py-1", full && "justify-center xl:px-0")}>
      {/* Full width: the header keeps to the conversation's own column, as the thread and the composer do. */}
      <div className={cn("flex w-full min-w-0 flex-col gap-0.5", full && FULL_COLUMN)}>
        {/* The level across the top with the header's whole width, never cut beside the controls (conversation #2). */}
        {level}
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} seed={selection.employeeId ?? selection.scope} size="sm" shape={selection.kind === "employee" ? "round" : "square"} className="low:hidden" />
          <div className="flex min-w-0 flex-1 flex-col justify-center">
            {title}
            {!quiet && (
              <span className="line-clamp-2 text-xs text-ink-muted [text-wrap:pretty] low:hidden" data-hint="">
                {hint}
              </span>
            )}
            {/* The work under way here, under the title where the hint was: never a band of its own over the thread (conversation #1). */}
            {busy.length > 0 && (
              <span className="-ml-2 flex low:hidden">
                <BusyCount busy={busy} compact />
              </span>
            )}
          </div>
          {busy.length > 0 && (
            <span className="hidden low:block">
              <BusyCount busy={busy} />
            </span>
          )}
          <div className="-mr-2 flex shrink-0 items-center" role="group" aria-label="The pane">
            {/* Wider only where the page has room to give it: never laid over the page (conversation 1). */}
            {dock && !dock.full && dock.canWiden && (
              // Two glyphs for two acts, no pressed state: wider points out to the page, narrower back to the edge (conversation 3).
              <HeaderButton label={dock.wide ? "Make the pane narrower" : "Make the pane wider"} onClick={() => dock.setWide(!dock.wide)}>
                {dock.wide ? <ChevronsRight aria-hidden className="size-4" /> : <ChevronsLeft aria-hidden className="size-4" />}
              </HeaderButton>
            )}
            {dock && (
              <HeaderButton label={dock.full ? "Back to the page" : "Open full width"} onClick={() => dock.setFull(!dock.full)}>
                {dock.full ? <Minimize2 aria-hidden className="size-4" /> : <Maximize2 aria-hidden className="size-4" />}
              </HeaderButton>
            )}
            {dock && (
              <HeaderButton label={dock.drawer && !dock.full ? "Close the conversation" : "Collapse the pane"} onClick={() => dock.setCollapsed(true)}>
                {dock.drawer && !dock.full ? <X aria-hidden className="size-4" /> : <PanelRightClose aria-hidden className="size-4" />}
              </HeaderButton>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

/**
 * The level being talked to, on ONE line in every header: its kind, then the way back up as the breadcrumb draws it —
 * every level from the organisation down, "/" between them (console-desktop #14) — each a labelled press (the
 * organisation talks to the whole organisation again). The nearest level keeps its name whole; the levels between give
 * way first, cut with an ellipsis, the full way up in the line's tooltip. No bare × sits in it.
 */
function LevelLine({ tree, selection, onGo, className }: { tree: Tree; selection: Selection; onGo: (s: Selection) => void; className?: string }) {
  const way = levelWay(selection);
  // The whole way up said as every line beside the trail says a place (`placeLine`, ARCH-011's trail): the same levels from the
  // organisation, the trail's separator, a place named like its parent once (console-desktop 8 #14).
  const up = selection.kind === "employee" ? selection.scope : selection.scope.split("/").slice(0, -1).join("/");
  const line = placeLine(tree, up);
  return (
    <nav aria-label="What this conversation is about" className={cn("flex min-h-5 min-w-0 items-center gap-x-1.5 overflow-hidden whitespace-nowrap text-xs text-ink-muted", className)} data-level="" data-place-line={line || undefined} title={line || undefined}>
      <span className="shrink-0 text-eyebrow font-semibold uppercase">{LEVEL[selection.kind]}</span>
      {way.length > 0 && <span aria-hidden className="shrink-0">·</span>}
      {way.map((c, i) => (
        <span key={c.selection.scope} className={cn("flex min-w-0 items-center gap-1.5", i === way.length - 1 && way.length > 1 ? "min-w-24 shrink" : i === 0 ? "min-w-16 shrink" : "min-w-8 shrink")}>
          {i > 0 && (
            <span aria-hidden className="shrink-0">
              {TRAIL_SEPARATOR}
            </span>
          )}
          <button
            type="button"
            onClick={() => onGo(c.selection)}
            aria-label={i === 0 ? `Talk to all of ${c.label} again` : `Back up to ${c.label}`}
            title={i === 0 ? `Talk to all of ${c.label} again` : `Talk to ${c.label}`}
            className="min-w-0 truncate rounded-xs hover:text-ink hover:underline touch:-my-2.5 touch:min-h-touch"
          >
            {c.label}
          </button>
        </span>
      ))}
    </nav>
  );
}

function HeaderButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="flex min-h-touch min-w-touch items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink">
      {children}
    </button>
  );
}

/**
 * The work under way here as a count beside the title; opened, who is doing what in the one popover — each a press to
 * that person's page (round seven #33: the strip opened to lines that did nothing). A run that waits on you reads amber.
 */
function BusyCount({ busy, compact = false }: { busy: Busy[]; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const waiting = busy.some((w) => w.waiting);
  return (
    <div className="shrink-0">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${busy.length} at work here`}
        title={busy.map((w) => w.line).join("\n")}
        data-busy-count=""
        // Compact (under the title): the pill drawn is 28 px and its 44 px target is an invisible overhang, so its pressed or
        // hovered ground never covers the title above it (final review D6: half of the "Talking to …" title sat under it).
        className={cn(
          "relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-semibold text-ink-muted hover:bg-ground hover:text-ink",
          compact ? "h-7 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']" : "min-h-touch",
          open && "text-ink",
        )}
      >
        <span aria-hidden className={cn("size-1.5 rounded-full", waiting ? "bg-warn" : "animate-pulse bg-primary motion-reduce:animate-none")} />
        {busy.length} at work
        <ChevronDown aria-hidden className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <Popover anchor={trigger} open={open} onClose={close} aria-label="At work here" className="w-72 max-w-popover gap-1 p-1.5 text-sm text-ink-body">
        <p className="px-2 pb-1 pt-1.5 text-eyebrow font-semibold uppercase text-ink-muted">At work here</p>
        <ul className="flex flex-col">
          {busy.map((w) => (
            <li key={w.id}>
              <Link href={paths.employee(w.id)} onClick={close} className="flex min-h-touch items-start gap-2.5 rounded-xs px-2 py-2 hover:bg-ground">
                <BusyDot waiting={w.waiting} pulse={false} className="mt-2" />
                <span className="min-w-0">{w.line}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}

/** Nothing said here yet: who answers, what it can do at this level, and three things worth asking, from what is really here. */
function EmptyThread({ glance, selection, name, suggestions, canStart, canAddress, onPick }: { glance: ReactNode; selection: Selection; name: string; suggestions: string[]; canStart: boolean; canAddress: boolean; onPick: (text: string) => void }) {
  const employee = selection.kind === "employee";
  const covers =
    selection.kind === "app" ? `It answers about ${name}: how it is running, what it costs, who works on it and what changed.` : `It answers for ${name} and everything beneath it: what is running, what it costs, who is working on what.`;
  return (
    <div data-state="empty" className="flex flex-col gap-4 py-2">
      {/* How the level stands first — what is live, what waits, what last happened — then what can be asked (ARCH-012). */}
      {glance}
      <div className="flex flex-col gap-1.5">
        <span aria-hidden className="mb-1.5 flex size-10 items-center justify-center rounded-md bg-primary-tint text-primary">
          <MessageCircle className="size-5" />
        </span>
        {/* The pane's own title style, wrapping where the words do (conversation #5). */}
        <p className="font-sans text-base font-semibold leading-snug text-ink [text-wrap:pretty]">{employee ? `Ask ${name} anything about its work` : `Ask about ${name}, or tell it what to change`}</p>
        <p className="text-sm text-ink-muted">
          {employee ? `${name} answers from its job and what it remembers, and can take on work you give it.` : `${covers}${canStart ? " It can also start work here, asking you first." : ""}`}
        </p>
      </div>
      <p className="text-xs text-ink-muted">{canAddress ? "Type / for the actions here, or @ to send it to someone or an app beneath this level." : "Type / for the actions here."} Files can be attached or dropped in.</p>
      {suggestions.length > 0 && <Suggestions suggestions={suggestions} onPick={onPick} />}
    </div>
  );
}

/** Things worth asking, as full-width rows, one design whatever their length — never ragged pills (real-stack 15); each
 * row's words have the row's whole width, so none wraps with room still free (conversation 38). */
function Suggestions({ suggestions, onPick }: { suggestions: string[]; onPick: (text: string) => void }) {
  return (
    <ul aria-label="Things to ask" className="flex flex-col gap-2">
      {suggestions.map((s) => (
        <li key={s}>
          <button type="button" onClick={() => onPick(s)} className="flex min-h-touch w-full items-center gap-2.5 rounded-xs border bg-surface px-3.5 py-2 text-left text-sm text-ink-body shadow-card transition hover:border-primary-line hover:bg-primary-tint hover:text-ink motion-reduce:transition-none">
            <MessageCircle aria-hidden className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">{s}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One thing in the thread: a turn, a message, or a piece of work posted — and whether that work has ended. */
interface Threaded {
  key: string;
  ended: boolean;
  node: ReactNode;
}

/** How many pieces of ended work in a row fold into one line, so a burst of finished work never floods the thread. */
const BURST = 3;

/** The thread as drawn: three or more ended pieces of work in a row are one fold ("4 pieces of work ended"), opened on demand. */
function bursts(items: Threaded[]): ReactNode[] {
  const out: ReactNode[] = [];
  let run: Threaded[] = [];
  const flush = () => {
    if (run.length >= BURST) out.push(<EndedBurst key={`burst-${run[0]?.key ?? ""}`} items={run} />);
    else out.push(...run.map((x) => x.node));
    run = [];
  };
  for (const x of items) {
    if (x.ended) run.push(x);
    else {
      flush();
      out.push(x.node);
    }
  }
  flush();
  return out;
}

function EndedBurst({ items }: { items: Threaded[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-ended-burst="" className="flex w-full max-w-prose flex-col gap-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-touch items-center gap-2 self-start rounded-xs text-sm text-ink-muted hover:text-ink">
        <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        {open ? `Hide the ${items.length} pieces of work that ended` : `${items.length} pieces of work ended here`}
      </button>
      {open && items.map((x) => <div key={x.key}>{x.node}</div>)}
    </div>
  );
}

const NONE: ChatMessage[] = [];
const NO_RUNS: Run[] = [];

/** What waits for you here that nothing in the thread already asks: each one line, a press to where it is answered. */
function WaitingForYou({ items }: { items: NeedsYou[] }) {
  return (
    <section aria-label="Waiting for you" data-waiting-for-you="" className="flex w-full max-w-prose flex-col gap-2 rounded-md border bg-surface px-4 py-3 shadow-card">
      <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Waiting for you</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((n) => {
          const lines = needLines(n);
          return (
            <li key={n.id}>
              <Link href={needHref(n)} className="flex min-h-touch min-w-0 items-center gap-2.5 rounded-xs text-sm text-ink-body hover:text-ink">
                <StatusTag tag={needStatus(n.kind)} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate" title={lines.headline}>
                  {lines.headline}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The most messages the control plane returns for one conversation (`GET /api/conversations`): fewer, and it is all of it. */
const HISTORY_PAGE = 200;

/**
 * Full width: the ONE reading column the header, the thread, its cards and the composer share, at every width — so they
 * end at one right edge (conversation 14); the room beside it is the side panel's from xl.
 */
const FULL_COLUMN = "max-w-prose xl:max-w-4xl 4xl:max-w-5xl";

/** In full width a card fills the reading column, so its right edge is the column's, the composer's and the header's. */
const FULL_CARDS = "xl:[&_[data-card-slot]]:max-w-none xl:[&_[data-work-card]]:max-w-none xl:[&_[data-standalone-approval]]:max-w-none";

/** Every bubble and everything in it: never wider than its column, a long link or word broken anywhere (conversation 15). */
const BREAKS = "min-w-0 [overflow-wrap:anywhere]";

/** Where a message to someone "@" named goes: their own conversation. */
function selectionOf(t: Target): Selection {
  return t.kind === "employee" ? { scope: t.scope, kind: "employee", trail: t.trail, employeeId: t.employeeId } : { scope: t.scope, kind: "app", trail: t.trail };
}

let sequence = 0;
function newMessageId(): string {
  sequence += 1;
  return `m-${sequence}`;
}

/** Who a message is from, by name: the conversation at a level is shared by everyone there (TALK-11); and when, so every
 * message and reply carries its time (real-stack #26: two answers hours apart read as one moment). */
function Sender({ name, mine = false, at = null }: { name: string; mine?: boolean; at?: string | null }) {
  const when = saidAt(at);
  return (
    <span className={cn("text-xs text-ink-muted", mine && "self-end")} data-sender="">
      <span className="font-semibold">{name}</span>
      {when && (
        <>
          <span aria-hidden> · </span>
          <time dateTime={when.iso} title={when.whole} className="tabular-nums">
            {when.time}
          </time>
        </>
      )}
    </span>
  );
}

function OwnBubble({ who, text, attachments, at = null, sending = false, unsent = false, children }: { who: string; text: string; attachments: ConversationAttachment[]; at?: string | null; sending?: boolean; unsent?: boolean; children?: ReactNode }) {
  return (
    // A long link or word breaks anywhere rather than widening the bubble past the pane (conversation 15).
    <div className={cn("flex max-w-bubble flex-col gap-1.5 self-end", BREAKS)} data-own-message="">
      <Sender name={who} mine at={at} />
      {/* The words first, then what went with them in one compact row (conversation #30). */}
      {text && (
        <p data-unsent={unsent || undefined} className={cn("self-end whitespace-pre-line rounded-md rounded-br-xs bg-primary px-4 py-2.5 text-primary-ink", (sending || unsent) && "opacity-70")}>
          <Linked text={text} />
        </p>
      )}
      <SentAttachments files={attachments} />
      {children}
    </div>
  );
}

/**
 * Your own words, with every web address a link that breaks only after "/", "?", "&" or "=" (conversation #21) — never
 * mid-word as "admi/n". A word with no such place still breaks anywhere rather than widening the bubble.
 */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
            {p.split(/(?<=[/?&=])/).map((bit, j) => (
              <span key={j}>
                {bit}
                <wbr />
              </span>
            ))}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

/** Where the day changes in a long thread: a rule with the day on it (conversation 28). */
function DayDivider({ day }: { day: string }) {
  return (
    <div role="separator" aria-label={day} data-day="" className="flex items-center gap-3 text-xs font-semibold text-ink-muted">
      <span aria-hidden className="h-px flex-1 bg-border" />
      {day}
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

function Bubble({ lines, live }: { lines: SaidLine[]; live: boolean }) {
  return (
    <div data-reply={live ? "live" : "earlier"} {...(live ? { [ARRIVAL]: "" } : {})} className={cn("flex max-w-reply flex-col gap-2 self-start rounded-md rounded-bl-xs bg-ground px-4 py-3.5", BREAKS)}>
      {lines.map((m) => (
        <ReplyText key={m.seq} text={m.text} />
      ))}
    </div>
  );
}

/** An approval the turn asked for, once answered: what was proposed, the answer, by whom and when, and the note. */
function ReceiptRow({ receipt }: { receipt: Receipt }) {
  const tree = useActiveTree().data;
  const when = answeredAt(receipt.at);
  const word = receipt.answer === "approved" ? "Approved" : receipt.answer === "rejected" ? "Declined" : "No longer waiting";
  return (
    <div data-receipt={receipt.answer} className="flex w-full max-w-reply items-start gap-2.5 rounded-md border bg-surface px-3 py-2.5 text-sm">
      <span aria-hidden className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full", receipt.answer === "approved" ? "bg-success-tint text-success-text" : "bg-quiet text-ink-muted")}>
        {receipt.answer === "approved" ? <Check className="size-3.5" strokeWidth={3} /> : <X className="size-3.5" strokeWidth={3} />}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="line-clamp-2 text-ink-body">{plainWords(receipt.question, tree)}</p>
        <p className="text-xs text-ink-muted">
          <span className="font-semibold text-ink">{word}</span>
          {receipt.by && ` by ${receipt.by}`}
          {when && ` · ${when}`}
        </p>
        {receipt.note && <p className="text-xs italic text-ink-muted">“{receipt.note}”</p>}
      </div>
    </div>
  );
}

/** A turn said before this visit. Its run is read again only when it did work, once it is in view; one still under way is followed at once. */
function EarlierTurn({ turn, day, myName, answerer, root, onAskAgain }: { turn: HistoryTurn; day: string | null; myName: string | null; answerer: string | null; root: RefObject<HTMLDivElement | null>; onAskAgain: (text: string) => void }) {
  const info = turn.info;
  const mine = turn.owner?.by === null || turn.owner?.by === myName;
  const running = info !== null && !isTerminal(info.status);
  const worked = info !== null && (info.toolCalls > 0 || info.started.length > 0);
  const owner = turn.owner && <OwnBubble who={mine ? "You" : (turn.owner.by ?? "Someone")} text={turn.owner.text} attachments={turn.owner.attachments} at={turn.owner.at} />;
  const replyBy = turn.replies.find((r) => r.by)?.by ?? answerer ?? "Endgame";
  return (
    <>
      {day && <DayDivider day={day} />}
      {owner}
      {running ? (
        // Still being answered (a reload mid-reply): its reply is picked up where it is.
        <Answer runId={turn.runId} answerer={answerer} live onRetry={turn.owner ? () => onAskAgain(turn.owner?.text ?? "") : undefined} />
      ) : worked ? (
        <LazyAnswer turn={turn} by={replyBy} root={root} onAskAgain={onAskAgain} />
      ) : (
        <StaticAnswer turn={turn} by={replyBy} onAskAgain={onAskAgain} />
      )}
    </>
  );
}

/** A turn that did no work: its reply and notices, from the history alone. */
function StaticAnswer({ turn, by, onAskAgain }: { turn: HistoryTurn; by: string; onAskAgain: (text: string) => void }) {
  const ended = turn.info?.endedWithoutReply ?? interrupted(turn.info?.status ?? null, turn.replies.length, turn.notices.length);
  return (
    <div className="flex flex-col gap-1.5" data-turn="">
      {turn.replies.length > 0 && (
        <>
          <Sender name={by} at={turn.replies[0]?.at ?? null} />
          <Bubble lines={turn.replies} live={false} />
        </>
      )}
      {turn.notices.map((n) => (
        <Notice key={n.seq} text={n.text} budget={n.code === "budget_exhausted"} finished={!n.code} />
      ))}
      {ended && <Interrupted why={turn.info?.interruption ?? null} onRetry={turn.owner?.text ? () => onAskAgain(turn.owner?.text ?? "") : undefined} />}
    </div>
  );
}

/** An earlier turn that did work: drawn from the history at once, then read from its log once it scrolls into view. */
function LazyAnswer({ turn, by, root, onAskAgain }: { turn: HistoryTurn; by: string; root: RefObject<HTMLDivElement | null>; onAskAgain: (text: string) => void }) {
  // Where nothing can say what is in view (a test's document), it is read at once.
  const [shown, setShown] = useState(() => typeof IntersectionObserver === "undefined");
  const spot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = spot.current;
    if (shown || !el) return;
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setShown(true), { root: root.current, rootMargin: "400px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [shown, root]);
  return <div ref={spot}>{shown ? <Answer runId={turn.runId} answerer={by} live={false} said={turn.replies} /> : <StaticAnswer turn={turn} by={by} onAskAgain={onAskAgain} />}</div>;
}

/**
 * What one turn said and did, in its fixed order: who answers, the steps it took (one row), its reply — split at each
 * approval, answered ones kept as a receipt — Endgame's own notices, then the work it started, each a card.
 */
function Answer({ runId, answerer, live, said, onRetry }: { runId: string; answerer: string | null; live: boolean; said?: SaidLine[]; onRetry?: () => void }) {
  const [retry, setRetry] = useState(0);
  const log = useRunStream(runId, retry);
  const mode = useAppSelector((s) => s.ui.mode);
  const work = useMemo(() => deriveWork(log.events, mode), [log.events, mode]);
  const run = work.run;
  const done = isTerminal(run.status);
  const announce = useContext(AnnounceContext);
  // The run's log opens with the owner's own message; it is already drawn as their bubble. Endgame's own notices stand apart.
  // Each thing said once: the closing word never repeats, or stands in for, the reply (D10, D49).
  const fromLog = distinctReplies(run.messages).map((m) => ({ seq: m.seq, text: m.text, by: null, at: m.at }));
  const replies = fromLog.length > 0 || log.events.length > 0 ? fromLog : (said ?? []);
  const notices = noticesToShow(run.messages);
  const receipts = useMemo(() => receiptsOf(log.events), [log.events]);
  const segments = segmentsOf(replies, receipts);
  const budget = log.events.some((e) => e.type === "message" && e.payload.code === "budget_exhausted");
  const pending = work.pending;
  const by = log.events.map((e) => (e.type === "message" && e.payload.from === "assistant" && typeof e.payload.by === "string" ? e.payload.by : null)).find((n) => n !== null) ?? answerer ?? "Endgame";
  const lastReply = replies[replies.length - 1]?.text ?? null;
  useEffect(() => {
    if (live && lastReply) announce(`${by} replied: ${markdownToPlain(lastReply).slice(0, 200)}`);
  }, [live, lastReply, by, announce]);
  useEffect(() => {
    if (pending.length > 0) announce(`Your answer is needed: ${pending[0]?.question ?? ""}`);
  }, [pending.length, pending, announce]);
  const hasWords = segments.length > 0;
  const stopped = done && interrupted(run.status, replies.length, notices.length) && !budget;
  return (
    <div className="flex flex-col gap-2" data-turn="">
      {(hasWords || work.steps.length > 0) && <Sender name={by} at={replies[0]?.at ?? log.events[0]?.at ?? null} />}
      {work.steps.length > 0 && <Steps steps={work.steps} runId={runId} toolCalls={work.tools.total} />}
      {segments.map((s) =>
        s.kind === "bubble" ? (
          <Bubble key={`b-${s.lines[0]?.seq ?? 0}`} lines={s.lines} live={live} />
        ) : s.receipt.answer === "pending" ? (
          // The conversation's own checkpoints are answered here, in the conversation (TALK-07).
          <div key={s.receipt.id} data-card-slot="" className="w-full max-w-prose" {...(live ? { [ARRIVAL]: "" } : {})}>
            {pending.filter((a) => a.id === s.receipt.id).map((a) => (
              <CardApproval key={a.id} runId={runId} approval={a} standalone />
            ))}
          </div>
        ) : (
          <ReceiptRow key={s.receipt.id} receipt={s.receipt} />
        ),
      )}
      {notices.map((m, i) => (
        <Notice
          key={m.seq}
          text={m.text}
          budget={budget}
          finished={run.status === "finished" && !m.code}
          // Stopped with only Endgame's own word for why (not the budget, which has its own way on): asked again from the notice.
          onRetry={i === notices.length - 1 && done && run.status === "failed" && !budget && replies.length === 0 && onRetry ? onRetry : undefined}
        />
      ))}
      {/* Stopped with nothing said (no AI model could be reached, its worker lost, a fault): it can be asked again as it was. */}
      {stopped && <Interrupted why={run.finishedSummary} onRetry={onRetry} />}
      {/* A reply the person stopped part-way never reads as a whole answer (conversation 25). */}
      {done && run.status === "cancelled" && replies.length > 0 && <StoppedMark onRetry={onRetry} />}

      {work.started.map((s) => (
        <div key={s.runId} data-card-slot="" className="w-full max-w-prose" {...(live ? { [ARRIVAL]: "" } : {})}>
          <WorkCard runId={s.runId} kind={s.kind} />
        </div>
      ))}
      {/* Waiting on you is a still state, never animated dots that read as a stuck spinner in old history (conversation #8). */}
      {live && !done && log.stream !== "failed" && pending.length > 0 && log.stream !== "reconnecting" ? (
        <p data-waiting-answer="" className="flex items-center gap-2 text-sm text-warn-text">
          <span aria-hidden className="size-1.5 rounded-full bg-warn" />
          Waiting for your answer
        </p>
      ) : (
        live && !done && log.stream !== "failed" && <Working text={log.stream === "reconnecting" ? "Reconnecting…" : "Working on it"} />
      )}
      {log.stream === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
          {log.streamError} The reply is still being written.
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="min-h-touch rounded-xs font-semibold underline">
            Reconnect
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A simple answer's steps — how many, what they were, open them — and, on its own line under them, the whole run. The
 * summary wraps rather than being cut (conversation 24, real-stack 4).
 */
function Steps({ steps, runId, toolCalls }: { steps: string[]; runId: string; toolCalls: number }) {
  const [open, setOpen] = useState(false);
  const count = Math.max(toolCalls, steps.length);
  // One step said is all there is to say: it is not a fold that opens to the same words (conversation 17).
  const foldable = steps.length > 1;
  const said = steps.join(" · ");
  const summary = (
    <>
      <Icon name="plan" className="mt-0.5 size-4 shrink-0" />
      {/* Two lines at most, broken between words — never "Read the org c…" (real-stack #25, conversation #20). */}
      <span className="line-clamp-2 min-w-0 [text-wrap:pretty]">
        <span className="font-semibold text-ink-body">{count === 1 ? "1 step" : `${count} steps`}</span>
        <span aria-hidden> · </span>
        {said}
      </span>
    </>
  );
  // The summary takes only its own width, so "See how it got there" follows it on the line, never floating at the far
  // edge of a wide column (conversation 15); a long summary still gives way and is cut.
  const row = "flex min-w-0 shrink items-start gap-2 rounded-xs py-0.5 text-left text-ink-muted touch:min-h-touch touch:items-center";
  return (
    <div data-steps="" className="flex w-full max-w-reply flex-col items-start text-sm">
      {/* ONE line at every width — the steps cut with an ellipsis (whole in the tooltip), the way to the whole run at its
          end — sitting just above the reply it led to, never a wrapped row with a gap under it (conversation 15, 16;
          real-stack 31). */}
      <div className="flex w-full min-w-0 items-start gap-x-3">
        {foldable ? (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} title={said} className={cn(row, "hover:text-ink")}>
            {summary}
            <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </button>
        ) : (
          <span title={said} className={row}>
            {summary}
          </span>
        )}
        <Link href={paths.run(runId)} className={cn(LINK, "flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-xs py-0.5 text-xs touch:min-h-touch")}>
          {/* It opens in this tab: no new-tab arrow (conversation 25). */}
          See how it got there
        </Link>
      </div>
      {open && (
        <ol className="mb-1 ml-2 mt-1 flex list-decimal flex-col gap-0.5 border-l-2 border-border pl-8 text-ink-body">
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Endgame's own word in the conversation: no reply was written, and why, with the way to more credits when it was the budget.
 * Only a stop reads as one; work that finished is said in the ordinary voice.
 */
function Notice({ text, budget, finished = false, onRetry }: { text: string; budget: boolean; finished?: boolean; onRetry?: () => void }) {
  const [tried, setTried] = useState(false);
  return (
    <PaneNotice
      role="status"
      tone={finished ? "neutral" : "attention"}
      action={
        budget ? (
          <Link href={paths.credits()} className={cn(LINK, "rounded-xs", TAP)}>
            See credits
          </Link>
        ) : onRetry ? (
          <RetryAction tried={tried} label="Try again" onRetry={() => (setTried(true), onRetry())} />
        ) : null
      }
    >
      {text}
    </PaneNotice>
  );
}

/**
 * The ONE notice of the thread (conversation 24): a message not sent, a reply interrupted, Endgame's own word — the same
 * width (a reply's), the same edge, mark, padding and type, its words and its one action on one left edge after the mark.
 */
function PaneNotice({ tone, role = "status", data, align = "start", action, children }: { tone: "attention" | "neutral"; role?: "status" | "alert"; data?: Record<string, string>; align?: "start" | "end"; action?: ReactNode; children: ReactNode }) {
  return (
    <div
      role={role}
      data-tone={tone}
      data-pane-notice=""
      {...data}
      className={cn("flex w-full max-w-reply gap-2.5 rounded-md border px-3.5 py-3 text-sm", align === "end" ? "self-end" : "self-start", tone === "neutral" ? "border-border bg-surface text-ink-body" : "border-attention-line bg-attention-wash text-ink-body")}
    >
      {tone === "attention" && <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-attention-text" />}
      <div className="flex min-w-0 flex-col items-start gap-2.5 break-words">
        {children}
        {action}
      </div>
    </div>
  );
}

/** The ONE way to ask again in the thread, the same as a work card's "Try again" (conversation 14): once pressed, it says
 * where the new try is and offers no second way (conversation 23). */
function RetryAction({ tried, label, onRetry, done = "Tried again below" }: { tried: boolean; label: string; onRetry: () => void; done?: string }) {
  if (tried)
    return (
      <p data-tried-again="" className="text-xs font-semibold text-ink-muted">
        {done}
      </p>
    );
  return (
    <Button size="sm" onClick={onRetry} data-retry="">
      {label}
    </Button>
  );
}

/** A turn that ended with nothing said for it: said plainly, the whole width of a reply, and asked again in one press under it (conversation 26). */
function Interrupted({ why, onRetry }: { why: string | null; onRetry?: () => void }) {
  // Tried again: the question is asked again below, so this one says so and offers no second way (conversation 23).
  const [tried, setTried] = useState(false);
  return (
    <PaneNotice tone="attention" data={{ "data-interrupted": "" }} action={onRetry ? <RetryAction tried={tried} label="Try again" onRetry={() => (setTried(true), onRetry())} /> : null}>
      <p className="min-w-0">
        <span className="font-semibold text-attention-text">The reply was interrupted.</span>
        {why && <span> {why}</span>}
      </p>
    </PaneNotice>
  );
}

/** The foot of a reply the person stopped: it says it was stopped, and offers to ask again. */
function StoppedMark({ onRetry }: { onRetry?: () => void }) {
  return (
    <p data-stopped-reply="" className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
      <Square aria-hidden className="size-3 fill-current" />
      <span className="font-semibold">Stopped before it finished</span>
      {onRetry && (
        <>
          <span aria-hidden>·</span>
          <button type="button" onClick={onRetry} className={cn(LINK, "rounded-xs", TAP)}>
            Ask again
          </button>
        </>
      )}
    </p>
  );
}

/** The answer is on its way: shown from the moment a message is sent until the work that answers it ends. */
function Working({ text, mine = false }: { text: string; mine?: boolean }) {
  return (
    <div data-working="" className={cn("flex items-center gap-2.5 text-sm text-ink-muted", mine && "self-end")}>
      <TypingDots />
      {text}
    </div>
  );
}

function Exchange({ message, resending, onResend, onRetry, answerer }: { message: ChatMessage; resending: boolean; onResend: () => void; onRetry: () => void; answerer: string | null }) {
  const sending = message.state === "sending" || resending;
  return (
    <>
      {/* Not sent: the bubble is dimmed, never full-strength above its "Not sent" notice (conversation 31). */}
      <OwnBubble who="You" text={message.text} attachments={message.attachments ?? []} sending={sending} unsent={message.state === "failed" && !resending} />
      {message.state === "failed" && !resending && (
        // Under its bubble, ending at its edge: the thread's one notice, sent again in place (conversation 23, 24).
        <PaneNotice role="alert" tone="attention" align="end" data={{ "data-not-sent": "" }} action={<RetryAction tried={false} label="Send again" onRetry={onResend} />}>
          Not sent: {message.error}
        </PaneNotice>
      )}
      {/* From the moment it is sent, under your own bubble on your side — never on the answerer's (conversation #22). */}
      {sending && <Working text="Sending…" mine />}
      {message.runId && <Answer runId={message.runId} answerer={answerer} live onRetry={onRetry} />}
    </>
  );
}
