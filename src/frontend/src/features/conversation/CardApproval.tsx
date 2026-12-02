import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Hand, MessageCircleQuestion } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { describeError } from "@/lib/queryState";
import { TAP } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { useAppSelector } from "@/store";
import { useAnswerApprovalMutation } from "@/store/api";
import { answeredText, EXPIRED, EXPIRED_NOTE, type DerivedApproval } from "../runs/runModel";
import { declineWords } from "./approvalModel";
import { plainWords } from "./replyModel";
import { pinFits, pinQuestion, PIN_HEIGHT } from "./approvalPin";

/** A detail longer than this reads as a paragraph: three lines show, the rest a press away. */
const LONG = 220;

/** A question longer than this is clamped to three lines with the detail, the whole of it a press away. */
const LONG_QUESTION = 140;

/**
 * A question the work asks, answered in the conversation (ARCH-012) — ONE design wherever it is asked (conversation 3):
 * the question as a heading, what approving does in three lines (the rest a press away), "Add a note (optional)" (a box
 * that grows as it is typed), Approve and Decline, and what declining does, said once. Inside a work card it is the card's
 * own section, in the card's flow under the plan it is about — the card's header already says "Waiting for you". Standing
 * alone in the thread (the conversation's own checkpoints) it is the same section in a card of its own, headed like a work
 * card: a mark, what it is, and "Waiting for you".
 *
 * Exactly one approval control is in sight at a time (conversation 1, round eight): while a card's own decision section is
 * out of sight below, a bar — the question (two lines at most, cut only at a word) and Approve / Decline — is docked at
 * the thread's foot, OUTSIDE the thread, which ends above it, so nothing is ever drawn under it; the moment the section
 * comes into sight the bar gives way. It never takes more than 40% of the thread's room (`approvalPin.ts`).
 */
export function CardApproval({ runId, approval: asked, standalone = false }: { runId: string; approval: DerivedApproval; standalone?: boolean }) {
  // Said in the console's words: places by their names, never "Change Web:" or "the factory" (real-stack 18).
  const tree = useActiveTree().data;
  const approval = useMemo(() => ({ ...asked, question: plainWords(asked.question, tree) }), [asked, tree]);
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [answer, state] = useAnswerApprovalMutation();
  const [optimistic, setOptimistic] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [whole, setWhole] = useState(false);
  const noteId = useId();
  const detailId = useId();
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const expired = approval.answer === EXPIRED;
  const words = declineWords(approval.detail, approval.onDecline);
  const long = (words.detail?.length ?? 0) > LONG || approval.question.length > LONG_QUESTION;
  const bar = useRef<HTMLDivElement>(null);
  const [pin, reveal, slot] = usePinnedAnswer(section, bar, !standalone && !expired && !optimistic);

  const decide = async (decision: "approve" | "reject", fromBar = false) => {
    setOptimistic(decision);
    // Answered, from the bar or the card: the card's head is brought into view with its answer, never left part-way down
    // it (conversation 9, #10) — the section folds to its one line, which leaves the view mid-card otherwise.
    void fromBar;
    requestAnimationFrame(() => headIntoView(section.current));
    setError(null);
    try {
      const trimmed = note.trim();
      await answer({ runId, approvalId: approval.id, decision, ...(trimmed ? { note: trimmed } : {}) }).unwrap();
    } catch (e) {
      setOptimistic(null);
      setError(describeError(e as never));
    }
  };

  const body = (
    <section ref={section} aria-labelledby={headingId} data-testid="approval-card" data-card-approval={standalone ? "standalone" : "in-card"} data-state={expired ? "expired" : undefined} className="flex flex-col gap-2.5 border-t bg-ground px-4 pb-3.5 pt-3">
      <h4 id={headingId} tabIndex={-1} data-approval-question="" className="flex items-start gap-2 rounded-xs font-sans text-base font-semibold leading-snug text-ink" title={approval.question}>
        <Hand aria-hidden className="mt-0.5 size-4 shrink-0 text-warn-text" />
        <span className={cn("min-w-0 break-words", long && !whole && "line-clamp-3")}>{approval.question}</span>
      </h4>
      {expired ? (
        <p className="text-sm text-ink-muted">{approval.note ?? EXPIRED_NOTE}</p>
      ) : (
        <>
          {(words.detail || long) && (
            <div className="flex flex-col items-start gap-0.5">
              {words.detail && (
                <p id={detailId} className={cn("break-words text-sm text-ink-body", long && !whole && "line-clamp-3")}>
                  {words.detail}
                </p>
              )}
              {long && (
                <button type="button" onClick={() => setWhole((w) => !w)} aria-expanded={whole} aria-controls={words.detail ? detailId : undefined} className={cn("rounded-xs text-sm font-semibold text-primary-link hover:text-primary-hover", TAP)}>
                  {whole ? "Show less" : "Read all of it"}
                </button>
              )}
            </div>
          )}
          {technical && approval.technical && <p className="break-words font-mono text-xs text-ink-body">{approval.technical}</p>}
          {optimistic ? (
            <p role="status" className="text-sm font-medium text-ink">
              {state.isLoading ? `${optimistic === "approve" ? "Approved." : "Declined."} Sending…` : answeredText(optimistic, approval.onDecline)}
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor={noteId} className="text-sm text-ink-body">
                  Add a note (optional)
                </label>
                {/* Two lines to start, growing as it is typed: a note never scrolls sideways out of sight (conversation 25). */}
                <Textarea id={noteId} value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} autoComplete="off" className="min-h-16 max-h-32 resize-none [field-sizing:content]" />
              </div>
              <div className="flex flex-wrap items-center gap-2" data-approval-actions="">
                <Button onClick={() => void decide("approve")}>Approve</Button>
                <Button variant="secondary" onClick={() => void decide("reject")}>
                  Decline
                </Button>
              </div>
              <p className="text-xs text-ink-muted [text-wrap:pretty]" data-declining="">
                {words.declining}
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-attention-text">
              Your answer was not recorded: {error}
            </p>
          )}
        </>
      )}
    </section>
  );
  if (!standalone)
    return (
      <>
        {/* Docked at the thread's foot, outside it, only while this section's own buttons are out of sight (conversation 1;
            round nine #6): it always names the question and offers "Go to it", so it reads as a way to the card, never as a
            second card. */}
        {slot &&
          pin &&
          createPortal(
            <div ref={bar} data-approval-pin="" role="group" aria-label={`Your answer is needed: ${approval.question}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t bg-surface px-4 py-2">
              <p className="flex min-w-0 flex-1 basis-64 items-center gap-2 text-sm font-semibold leading-snug text-ink" title={approval.question}>
                <Hand aria-hidden className="size-4 shrink-0 text-warn-text" />
                <span className="line-clamp-2 min-w-0 [text-wrap:pretty]" data-approval-pin-question="">
                  {pinQuestion(approval.question)}
                </span>
              </p>
              <span className="ml-auto flex shrink-0 items-center gap-1">
                <Button size="sm" variant="quiet" onClick={reveal} data-go-to-it="">
                  Go to it
                </Button>
                <span className="flex items-center gap-2">
                  <Button size="sm" onClick={() => void decide("approve", true)}>
                    Approve
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void decide("reject", true)}>
                    Decline
                  </Button>
                </span>
              </span>
            </div>,
            slot,
          )}
        {body}
      </>
    );
  return (
    <article aria-label="A question for you" data-standalone-approval="" className="flex w-full min-w-0 max-w-prose flex-col overflow-hidden rounded-md border bg-surface shadow-card">
      {/* Headed like a work card: its mark in the same tile, what it is, and its one status (conversation 3). */}
      <header className="flex items-center gap-3 px-4 pb-3 pt-3.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xs bg-ground text-ink-muted">
          <MessageCircleQuestion aria-hidden className="size-4" />
        </span>
        <span className="flex min-h-6 min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 truncate text-eyebrow font-semibold uppercase text-ink-muted">A question</span>
          <Badge tone={expired ? "neutral" : "warn"} className="shrink-0">
            {expired ? "No longer waiting" : "Waiting for you"}
          </Badge>
        </span>
      </header>
      {body}
    </article>
  );
}

/** A card's head brought into the thread's view, by the thread's own scroll (never the window's). */
function headIntoView(own: HTMLElement | null) {
  const log = own?.closest<HTMLElement>("[data-thread]");
  const head = own?.closest<HTMLElement>("[data-work-card]");
  if (!log || !head) return;
  const top = head.getBoundingClientRect().top - log.getBoundingClientRect().top;
  if (top < 0) log.scrollTop += top - 8;
}

/**
 * Whether a card's answer bar is shown, measured against the thread it scrolls in (`pinFits`), and the slot at the
 * thread's foot it is drawn in (`[data-pin-slot]`, the pane's own).
 */
function usePinnedAnswer(section: RefObject<HTMLElement | null>, bar: RefObject<HTMLDivElement | null>, wanted: boolean): [boolean, () => void, HTMLElement | null] {
  const [shown, setShown] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const own = section.current;
    const log = own?.closest<HTMLElement>("[data-thread]");
    const foot = own?.closest<HTMLElement>("[data-pane-column]")?.querySelector<HTMLElement>("[data-pin-slot]") ?? null;
    if (!own || !log || !foot || !wanted) return;
    // The bar's height as last drawn (one row, or two on a narrow pane), so the line it is decided on is the bar's own.
    let height = PIN_HEIGHT;
    // The thread's foot keeps a bar's height of room while an answer is wanted, so its very end is read clear of the bar's
    // line: at the end of the thread the card's own Approve is in sight and the bar never shows (conversation 1).
    const pad = () => (log.style.paddingBottom = `calc(1.25rem + ${height}px)`);
    pad();
    let frame = 0;
    let on = false;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setSlot(foot);
        const drawn = on ? bar.current?.getBoundingClientRect().height : undefined;
        if (drawn && Math.abs(drawn - height) > 1) {
          height = drawn;
          pad();
        }
        const area = log.getBoundingClientRect();
        // Where the thread would end without the bar: its foot, plus the bar as drawn while it shows.
        const bottom = area.bottom + (on ? (drawn ?? height) : 0);
        const actions = (own.querySelector("[data-approval-actions]") ?? own).getBoundingClientRect();
        const next = pinFits({ areaTop: area.top, bottom, actionsTop: actions.top, actionsBottom: actions.bottom, bar: height });
        if (next !== on) {
          on = next;
          setShown(next);
        }
      });
    };
    read();
    log.addEventListener("scroll", read, { passive: true });
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    sizes?.observe(log);
    sizes?.observe(own);
    // The thread's content grows and shrinks as turns fill in, which moves the card with no scroll and no resize of either.
    const content = log.firstElementChild;
    if (content) sizes?.observe(content);
    return () => {
      cancelAnimationFrame(frame);
      log.removeEventListener("scroll", read);
      sizes?.disconnect();
      log.style.paddingBottom = "";
      setShown(false);
    };
  }, [section, bar, wanted]);
  /** The whole decision section, brought into the thread's view: the bar gives way to it, its question focused. */
  const reveal = () => {
    const own = section.current;
    const log = own?.closest<HTMLElement>("[data-thread]");
    if (!own || !log) return;
    const area = log.getBoundingClientRect();
    // The thread grows by the bar's height as the bar gives way; the card's buttons are brought clear of the line the bar
    // is decided on (a bar's height above the thread's foot), so it really does give way.
    const height = bar.current?.getBoundingClientRect().height ?? PIN_HEIGHT;
    const bottom = area.bottom + height;
    const r = own.getBoundingClientRect();
    const actions = (own.querySelector("[data-approval-actions]") ?? own).getBoundingClientRect();
    const line = bottom - height - PIN_FADE_GAP - 4;
    // The question at the top when the whole decision does not fit; else its buttons just above the line.
    log.scrollTop += actions.bottom - r.top > line - area.top - PIN_FADE_GAP ? r.top - area.top - PIN_FADE_GAP : actions.bottom - line;
    own.querySelector<HTMLElement>("[data-approval-question]")?.focus({ preventScroll: true });
  };
  return [shown && wanted, reveal, slot];
}

/** What is kept between a revealed section and the thread's fading edges. */
const PIN_FADE_GAP = 16;
