import { useId, useState } from "react";
import { Hand, MessageSquarePlus } from "lucide-react";
import { StatusTag } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { describeError } from "@/lib/queryState";
import { TAP } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useAnswerApprovalMutation } from "@/store/api";
import { answeredText, EXPIRED, EXPIRED_NOTE, type DerivedApproval } from "../runs/runModel";

/** A detail longer than this reads as a paragraph: three lines show, the rest a press away. */
const LONG = 220;

/**
 * A question the work asks, answered in the conversation (ARCH-012). Inside a work card it is the card's own section —
 * the card's header already says "Waiting for you", so it carries no tag of its own (conversation 33): the question as a
 * heading, what approving does in three lines (the rest a press away, the plan itself drawn above it), then Approve and
 * Decline and what declining does. A note is offered, never in the way. Standing alone in the thread (the
 * conversation's own checkpoints) it is a card with its one tag.
 */
export function CardApproval({ runId, approval, standalone = false }: { runId: string; approval: DerivedApproval; standalone?: boolean }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [answer, state] = useAnswerApprovalMutation();
  const [optimistic, setOptimistic] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Standing alone, the note is always offered; inside a card it is a press away, so the card stays short.
  const [noting, setNoting] = useState(standalone);
  const [note, setNote] = useState("");
  const [whole, setWhole] = useState(false);
  const noteId = useId();
  const detailId = useId();
  const expired = approval.answer === EXPIRED;
  const long = (approval.detail?.length ?? 0) > LONG;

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

  return (
    <section
      aria-label="Your answer is needed"
      data-testid="approval-card"
      data-card-approval={standalone ? "standalone" : "in-card"}
      data-state={expired ? "expired" : undefined}
      className={cn("flex flex-col gap-2.5", standalone ? "rounded-md border bg-surface px-4 py-3.5 shadow-card" : "border-t bg-ground px-4 pb-3.5 pt-3")}
    >
      {standalone && (
        <StatusTag state={expired ? "approval-answered" : "approval-asked"} className="self-start">
          {expired ? "No longer waiting" : "Needs you"}
        </StatusTag>
      )}
      <h4 className="flex items-start gap-2 font-sans text-base font-semibold leading-snug text-ink">
        {!standalone && <Hand aria-hidden className="mt-0.5 size-4 shrink-0 text-warn-text" />}
        {approval.question}
      </h4>
      {expired ? (
        <p className="text-sm text-ink-muted">{approval.note ?? EXPIRED_NOTE}</p>
      ) : (
        <>
          {approval.detail && (
            <div className="flex flex-col items-start gap-0.5">
              <p id={detailId} className={cn("break-words text-sm text-ink-body", long && !whole && "line-clamp-3")}>
                {approval.detail}
              </p>
              {long && (
                <button type="button" onClick={() => setWhole((w) => !w)} aria-expanded={whole} aria-controls={detailId} className={cn("rounded-xs text-sm font-semibold text-primary-link hover:text-primary-hover", TAP)}>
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
                  <Input id={noteId} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} autoComplete="off" autoFocus={!standalone} />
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
              <p className="text-xs text-ink-muted">{approval.onDecline === "stops" ? "Declining stops this work." : "Declining skips only this step; the work goes on without it."}</p>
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
}
