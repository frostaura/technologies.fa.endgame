import { useId, useState } from "react";
import { Hand, MessageSquarePlus } from "lucide-react";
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

/** A detail longer than this reads as a paragraph: three lines show, the rest a press away. */
const LONG = 220;

/** A question longer than this is clamped to three lines with the detail, the whole of it a press away. */
const LONG_QUESTION = 140;


/**
 * A question the work asks, answered in the conversation (ARCH-012). Inside a work card it is the card's own section —
 * the card's header already says "Waiting for you", so it carries no tag of its own (conversation 33): the question as a
 * heading, what approving does in three lines (the rest a press away, the plan itself drawn above it), then Approve and
 * Decline and what declining does, said once. A note is offered, never in the way. Standing alone in the thread (the
 * conversation's own checkpoints) it is the same section in a card of its own, headed like a work card — what it is,
 * and "Waiting for you" — so an approval has one design everywhere (conversation 27, 33).
 */
export function CardApproval({ runId, approval, standalone = false }: { runId: string; approval: DerivedApproval; standalone?: boolean }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [answer, state] = useAnswerApprovalMutation();
  const [optimistic, setOptimistic] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Standing alone, the note is offered open (the thread has room for it); inside a card it is a press away, so the card stays short.
  // Standing alone, the note is offered open (the thread has room for it); inside a card it is a press away, so the card
  // stays short. Either way it is the same growing box (conversation 25).
  const [noting, setNoting] = useState(standalone);
  const [note, setNote] = useState("");
  const [whole, setWhole] = useState(false);
  const noteId = useId();
  const detailId = useId();
  const expired = approval.answer === EXPIRED;
  const words = declineWords(approval.detail, approval.onDecline);
  const long = (words.detail?.length ?? 0) > LONG || approval.question.length > LONG_QUESTION;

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

  const section = (
    <section
      aria-label="Your answer is needed"
      data-testid="approval-card"
      data-card-approval={standalone ? "standalone" : "in-card"}
      data-state={expired ? "expired" : undefined}
      // In a card, the question stays in sight at the thread's foot while the card above it is read, so its title and
      // Approve are on screen together even in a short pane (conversation 14).
      className={cn("flex flex-col gap-2.5 border-t bg-ground px-4 pb-3.5 pt-3", !standalone && "sticky bottom-0 z-10")}
    >
      <h4 className={cn("flex items-start gap-2 font-sans text-base font-semibold leading-snug text-ink")} title={approval.question}>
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
              {noting && (
                <div className="flex flex-col gap-1">
                  <label htmlFor={noteId} className="text-sm text-ink-body">
                    {standalone ? "Add a note (optional)" : "A note that goes back with your answer"}
                  </label>
                  {/* Two lines to start, growing as it is typed: a note never scrolls sideways out of sight (conversation 25). */}
                  <Textarea id={noteId} value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} autoComplete="off" autoFocus={!standalone} className="max-h-32 resize-none [field-sizing:content]" />
                </div>
              )}
              {/* On a phone the answer stays in reach above the bottom bar while the card is on screen. */}
              <div className="flex flex-wrap items-center gap-2" data-approval-actions="">
                <Button onClick={() => void decide("approve")}>Approve</Button>
                <Button variant="secondary" onClick={() => void decide("reject")}>
                  Decline
                </Button>
                {!noting && (
                  <Button variant="quiet" size="sm" onClick={() => setNoting(true)}>
                    <MessageSquarePlus aria-hidden className="size-4" />
                    Add a note
                  </Button>
                )}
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
  if (!standalone) return section;
  return (
    <article aria-label="A question for you" data-standalone-approval="" className="flex w-full min-w-0 max-w-prose flex-col overflow-hidden rounded-md border bg-surface shadow-card">
      <header className="flex min-h-6 items-center justify-between gap-2 px-4 py-2.5">
        <span className="min-w-0 truncate text-eyebrow font-semibold uppercase text-ink-muted">A question</span>
        <Badge tone={expired ? "neutral" : "warn"} className="shrink-0">
          {expired ? "No longer waiting" : "Waiting for you"}
        </Badge>
      </header>
      {section}
    </article>
  );
}
