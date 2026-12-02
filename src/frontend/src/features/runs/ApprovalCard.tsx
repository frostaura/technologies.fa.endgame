import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { StatusTag } from "@/components/ui/alert";
import { Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { ConfirmCard } from "@/components/ui/confirm";
import { describeError } from "@/lib/queryState";
import { useAppSelector } from "@/store";
import { useAnswerApprovalMutation } from "@/store/api";
import { answeredText, EXPIRED, type DerivedApproval } from "./runModel";
import { gistOf } from "./runWords";
import { ClampedText } from "@/components/Fold";

/**
 * One checkpoint a run is waiting on: what will happen if it is approved, in plain words (the tool and its arguments are
 * technical detail), an optional note that goes back to the work with the answer, and what declining does.
 * Used on the run page and inline in the conversation.
 */
export function ApprovalCard({ runId, approval, compact = false, seePlan }: { runId: string; approval: DerivedApproval; compact?: boolean; seePlan?: () => void }) {
  if (approval.answer === EXPIRED) return <ClosedApproval approval={approval} compact={compact} />;
  return <OpenApproval runId={runId} approval={approval} compact={compact} seePlan={seePlan} />;
}

/** An approval the work's end closed before anyone answered it (R3-2): nothing is left to decide, so nothing is offered. */
function ClosedApproval({ approval, compact }: { approval: DerivedApproval; compact: boolean }) {
  return (
    <div data-testid="approval-card" data-state="expired" className={compact ? "flex flex-col gap-2 rounded-md border bg-surface px-4 py-3" : "flex flex-col gap-2 rounded-md border bg-surface px-5 py-4"}>
      <Badge tone="neutral" className="self-start">
        No longer waiting
      </Badge>
      <p className="text-base font-medium text-ink-body">{approval.question}</p>
      <p className="text-sm text-ink-muted">{approval.note}</p>
    </div>
  );
}

function OpenApproval({ runId, approval, compact, seePlan }: { runId: string; approval: DerivedApproval; compact: boolean; seePlan?: () => void }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [answer, state] = useAnswerApprovalMutation();
  const [optimistic, setOptimistic] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // A decline that stops the work is asked twice, as Cancel is (desktop 2): it ends the work, so one press never does it.
  const [confirmDecline, setConfirmDecline] = useState(false);
  const noteId = useId();

  const decide = async (decision: "approve" | "reject") => {
    setConfirmDecline(false);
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
    // On the run's page the question the work stops for carries the accent's edge and full-size answers, so it reads as the one
    // thing to do here (desktop 33); its words keep a reading measure.
    <div
      data-testid="approval-card"
      className={
        compact
          ? "flex flex-col gap-2.5 rounded-md border bg-surface px-4 py-3 shadow-card"
          : // Where the card has the page's width, the question and its answer sit side by side, so a wide card is never words in
            // its left third and white beside them (desktop 2). From `page-split` the card heads the 32 rem side column, where
            // two halves were 220 px each: the question was cut to two lines and Decline's confirmation ran out of the card and
            // under the pane (desktop 1, 6) — there it is one column, as it is on a phone.
            "flex flex-col gap-3 rounded-md border border-primary-line bg-surface px-5 py-5 shadow-card max-sm:px-4 max-sm:pt-4 page-wide:grid page-wide:grid-cols-2 page-wide:items-start page-wide:gap-x-8 page-split:flex page-split:flex-col page-split:items-stretch [&>*]:max-w-prose"
      }
    >
      <div className={compact ? "contents" : "flex min-w-0 flex-col gap-3"}>
        <StatusTag state="approval-asked" className="self-start">
          Needs you
        </StatusTag>
        <p className="text-base font-semibold">{approval.question}</p>
        {approval.detail &&
          (seePlan ? (
            <>
              <p data-testid="approval-gist" className="break-words text-sm text-ink-body">
                {gistOf(approval.detail)}
              </p>
              <Button variant="quiet" size="sm" className="-ml-3 self-start" onClick={seePlan}>
                See the plan
              </Button>
            </>
          ) : (
            <ClampedText className="break-words text-sm text-ink-body">{approval.detail}</ClampedText>
          ))}
        {technical && approval.technical && <p className="break-words font-mono text-xs text-ink-body">{approval.technical}</p>}
      </div>
      <div className={compact ? "contents" : "flex min-w-0 flex-col gap-3 page-wide:pt-9 page-split:pt-0"}>
      {optimistic ? (
        <p role="status" className="font-medium text-ink">
          {state.isLoading ? `${optimistic === "approve" ? "Approved." : "Declined."} Sending…` : answeredText(optimistic, approval.onDecline)}
        </p>
      ) : (
        <>
          {/* The optional note comes before the answer, so it is written before the answer is given. */}
          <div className="flex flex-col gap-1">
            <label htmlFor={noteId} className="text-sm text-ink-body">
              Add a note (optional)
            </label>
            <Input id={noteId} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
          </div>
          {/* On a phone the answer stays in reach above the bottom bar while the card is on screen: a bar with a firm edge the
              card's words pass under, never a line drawn through them (small 38). */}
          <div className="flex flex-wrap gap-2 max-sm:sticky max-sm:bottom-nav-safe max-sm:z-10 max-sm:-mx-4 max-sm:grid max-sm:grid-cols-2 max-sm:border-t max-sm:border-border-strong max-sm:bg-surface max-sm:px-4 max-sm:py-3">
            <Button size="md" onClick={() => void decide("approve")}>Approve</Button>
            <Button size="md" variant="secondary" aria-expanded={approval.onDecline === "stops" ? confirmDecline : undefined} onClick={() => (approval.onDecline === "stops" ? setConfirmDecline(true) : void decide("reject"))}>
              Decline
            </Button>
          </div>
          {confirmDecline && (
            <ConfirmCard
              label="Confirm declining"
              question="Decline and stop this work?"
              detail="The work ends here, and nothing more is charged for it."
              confirm="Yes, decline"
              cancel="Keep it"
              onConfirm={() => void decide("reject")}
              onCancel={() => setConfirmDecline(false)}
            />
          )}
          <p className="text-sm text-ink-body">
            {approval.onDecline === "stops" ? "Declining stops this work." : "Declining skips only this step; the work goes on without it."}
          </p>
        </>
      )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-attention-text page-wide:col-span-2">
          Your answer was not recorded: {error}
        </p>
      )}
    </div>
  );
}
