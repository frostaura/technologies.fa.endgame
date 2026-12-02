import { useState } from "react";
import { Spinner } from "@/components/states";
import { Link } from "@/components/Link";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmCard } from "@/components/ui/confirm";
import { formatCredits } from "@/lib/format";
import { describeError } from "@/lib/queryState";
import { navigate, paths } from "@/lib/router";
import { useEstimateRetryMutation, useRetryRunMutation } from "@/store/api";
import type { RetryEstimate } from "@/store/types";
import { keptText, STOPPED, type StopReason } from "./retryModel";

/**
 * Starting stopped work again (CHG-03, VERD-12, RUN-10): the estimate first (CLAUDE.md rule 11), with what is kept, then the new
 * attempt, which carries on from where this one stopped. The person lands on the new attempt's page.
 *
 * It draws no card of its own: it sits inside the card that says how the work ended (the run's, the idea's), so a stop is
 * never a card inside a card.
 */
export function TryAgain({ runId, why, ideaId = null, showCredits = false, flat = false }: { runId: string; why: StopReason; ideaId?: string | null; showCredits?: boolean; flat?: boolean }) {
  const [estimateRetry, estimating] = useEstimateRetryMutation();
  const [retry, starting] = useRetryRunMutation();
  const [estimate, setEstimate] = useState<RetryEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);

  const price = async () => {
    setError(null);
    try {
      setEstimate(await estimateRetry(runId).unwrap());
    } catch (e) {
      setError(`No estimate could be made: ${describeError(e as never)} Nothing was started.`);
    }
  };

  const start = async () => {
    setError(null);
    try {
      const again = await retry({ runId, ideaId }).unwrap();
      navigate(paths.run(again.id));
    } catch (e) {
      setError(`It was not started again: ${describeError(e as never)}`);
    }
  };

  return (
    <section aria-label="Try again" data-testid="try-again" className="flex min-w-0 flex-col gap-3">
      <p className="max-w-prose font-medium text-ink">{STOPPED[why]}</p>
      {estimate ? (
        // The estimate before the new attempt (rule 11), as the house's one confirmation: start it, or the safe way back.
        // `flat` inside a work card: the estimate replaces the card's footer in place, never a raised card in it (conversation 8).
        <ConfirmCard
          destructive={false}
          flat={flat}
          label="Confirm starting it again"
          question={`Estimated ${formatCredits(estimate.credits)}`}
          detail={keptText(estimate)}
          confirm={starting.isLoading ? "Starting…" : "Start it again"}
          cancel="Not now"
          busy={starting.isLoading}
          onConfirm={() => void start()}
          onCancel={() => setEstimate(null)}
        >
          <p className="max-w-prose text-sm text-ink-body">{estimate.basis}</p>
        </ConfirmCard>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button onClick={() => void price()} disabled={estimating.isLoading}>
            {estimating.isLoading ? (
              <>
                <Spinner inherit />
                Working it out…
              </>
            ) : "Try again"}
          </Button>
          {showCredits && (
            <Link href={paths.credits()} className={buttonVariants({ variant: "secondary" })}>
              See credits
            </Link>
          )}
          {/* One sentence for what Try again does, the same one the steps say: a declined plan is planned afresh, never "picked up
              where it stopped" (desktop 5). */}
          <span className="text-sm text-ink-body">{why === "plan-declined" ? "It plans it afresh; you see what it costs first." : "It picks up where this stopped; you see what it costs first."}</span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-attention-text">
          {error}
        </p>
      )}
    </section>
  );
}
