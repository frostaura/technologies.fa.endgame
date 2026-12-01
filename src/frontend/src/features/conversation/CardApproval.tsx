import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Hand, MessageCircleQuestion } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { describeError } from "@/lib/queryState";
import { TAP } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useAnswerApprovalMutation } from "@/store/api";
import { answeredText, EXPIRED, EXPIRED_NOTE, type DerivedApproval } from "../runs/runModel";
import { declineWords } from "./approvalModel";
import { pinFits, PIN_HEIGHT, PIN_INSET } from "./approvalPin";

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
 * Nothing large is ever pinned over the thread (conversation 1): while a card's own answer is below what can be seen, a
 * ONE-ROW bar — the question and Approve / Decline — is held at the thread's foot, inside the card, and only while the
 * card's head is clear above it and the bar takes at most 40% of the thread's height. The thread keeps that much room
 * at its foot for whatever is focused, so nothing a keyboard reaches is hidden under it (conversation 2).
 */
export function CardApproval({ runId, approval, standalone = false }: { runId: string; approval: DerivedApproval; standalone?: boolean }) {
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
  const [pinShown, reveal] = usePinnedAnswer(section, bar, !standalone && !expired && !optimistic);

  const decide = async (decision: "approve" | "reject") => {
    setOptimistic(decision);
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
        {/* Takes no room of its own (its height is given back below it): drawn only while the answer above is out of sight. */}
        <div
          data-approval-pin=""
          hidden={!pinShown}
          ref={bar}
          role="group"
          aria-label="Your answer is needed"
          className={cn("sticky bottom-4 z-10 -mb-14 h-14 items-center gap-2 border-y bg-surface px-3 shadow-raised", pinShown ? "flex" : "hidden")}
        >
          <button type="button" onClick={reveal} title={`${approval.question} — show all of it`} className="flex min-h-touch min-w-0 flex-1 items-center gap-2 rounded-xs text-left text-sm font-semibold text-ink hover:text-primary-hover">
            <Hand aria-hidden className="size-4 shrink-0 text-warn-text" />
            <span className="min-w-0 truncate">{approval.question}</span>
          </button>
          <Button size="sm" onClick={() => void decide("approve")}>
            Approve
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void decide("reject")}>
            Decline
          </Button>
        </div>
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

/**
 * Whether a card's one-row answer bar is shown, measured against the thread it scrolls in: only while the card's own
 * answer (its Approve and Decline) is below what can be seen, the card's head is clear above the bar, and the bar is no
 * more than 40% of the thread's height. While it shows, the thread keeps that room at its foot for focus.
 */
function usePinnedAnswer(section: RefObject<HTMLElement | null>, bar: RefObject<HTMLDivElement | null>, wanted: boolean): [boolean, () => void] {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const own = section.current;
    const log = own?.closest<HTMLElement>("[data-thread]");
    const card = own?.closest<HTMLElement>("[data-work-card]");
    if (!own || !log || !card || !wanted) return;
    let frame = 0;
    let on = false;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const area = log.getBoundingClientRect();
        // The bar is held its inset above the thread's padding box, so its foot is measured from there.
        const pad = parseFloat(getComputedStyle(log).paddingBottom) || 0;
        const actions = (own.querySelector("[data-approval-actions]") ?? own).getBoundingClientRect();
        const head = (card.querySelector("header") ?? card).getBoundingClientRect();
        const next = pinFits({ areaTop: area.top, areaBottom: area.bottom - pad, actionsBottom: actions.bottom, headBottom: head.bottom, cardTop: card.getBoundingClientRect().top });
        if (next !== on) {
          on = next;
          setShown(next);
          // Whatever is focused is kept clear of the bar: the browser scrolls it above this much room (conversation 2).
          log.style.scrollPaddingBottom = next ? `${PIN_HEIGHT + PIN_INSET + 8}px` : "";
        }
      });
    };
    // A focus that lands under the bar is brought up above it.
    const onFocus = (e: FocusEvent) => {
      if (!on || !(e.target instanceof HTMLElement) || bar.current?.contains(e.target)) return;
      const pin = bar.current?.getBoundingClientRect();
      const r = e.target.getBoundingClientRect();
      if (pin && pin.height > 0 && r.bottom > pin.top) log.scrollTop += r.bottom - pin.top + 8;
    };
    read();
    log.addEventListener("scroll", read, { passive: true });
    log.addEventListener("focusin", onFocus);
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    sizes?.observe(log);
    sizes?.observe(card);
    return () => {
      cancelAnimationFrame(frame);
      log.removeEventListener("scroll", read);
      log.removeEventListener("focusin", onFocus);
      sizes?.disconnect();
      if (on) log.style.scrollPaddingBottom = "";
    };
  }, [section, bar, wanted]);
  /** The whole question, brought into the thread's view: the bar gives way to it. */
  const reveal = () => {
    const own = section.current;
    const log = own?.closest<HTMLElement>("[data-thread]");
    if (!own || !log) return;
    const area = log.getBoundingClientRect();
    const r = own.getBoundingClientRect();
    log.scrollTop += r.height > area.height - 2 * PIN_INSET ? r.top - area.top - PIN_INSET : r.bottom - (area.bottom - PIN_INSET);
    own.querySelector<HTMLElement>("[data-approval-question]")?.focus({ preventScroll: true });
  };
  return [shown && wanted, reveal];
}
