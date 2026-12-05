import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmCard } from "@/components/ui/confirm";
import { SECTION } from "@/components/ui/page";
import { Spinner } from "@/components/states";
import { formatCredits } from "@/lib/format";
import { describeError } from "@/lib/queryState";
import { navigate, paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useEstimateRebuildMutation, useRebuildAppMutation } from "@/store/api";
import type { AppDetail, ChangeEstimate } from "@/store/types";
import { joinWords, serviceName } from "./appModel";

/**
 * "Update available" (founder decision, v17): a shared service the app uses has a newer version than the one it was built
 * against. The card says which, and what changed; a Builder rebuilds it with one confirmed action that shows its estimate
 * first, like every other spend (CLAUDE.md rule 11). It is never rebuilt by itself. The rebuild is a change through the normal
 * pipeline — built again in a private preview, everything it does checked again, then published — and is followed on its run.
 */
export function UpdateAvailable({ app, canRebuild, className }: { app: AppDetail; canRebuild: boolean; className?: string }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [estimate, setEstimate] = useState<ChangeEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estimateRebuild, estimating] = useEstimateRebuildMutation();
  const [rebuild, starting] = useRebuildAppMutation();
  const titleId = useId();
  const update = app.update;
  if (!update || update.services.length === 0) return null;
  const names = update.services.map((s) => serviceName(s.service, technical ? "technical" : "normal"));

  const price = async () => {
    setError(null);
    try {
      setEstimate(await estimateRebuild(app.id).unwrap());
    } catch (e) {
      setError(`No estimate could be made: ${describeError(e as never)} Nothing was started.`);
    }
  };
  const start = async () => {
    setError(null);
    try {
      const run = await rebuild(app.id).unwrap();
      navigate(paths.run(run.id));
    } catch (e) {
      setEstimate(null);
      setError(`The rebuild was not started: ${describeError(e as never)}`);
    }
  };

  return (
    <section aria-labelledby={titleId} data-testid="update-available" className={cn("flex min-w-0 flex-col gap-3 rounded-md border bg-surface px-5 py-4 shadow-card", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Badge tone="info" className="shrink-0">
          Update available
        </Badge>
        <h2 id={titleId} className={SECTION}>
          {`${joinWords(names)} ${names.length === 1 ? "has" : "have"} a new version`}
        </h2>
      </div>
      <ul aria-label="What changed" className="flex max-w-prose flex-col gap-1.5 text-ink-body">
        {update.services.map((s, i) => (
          <li key={s.service}>
            <span className="font-semibold text-ink">{names[i]}</span>
            {technical && <span className="text-ink-muted">{` ${s.builtWith} → ${s.current}`}</span>}
            {`: ${s.changes.join(" ")}`}
          </li>
        ))}
      </ul>
      <p className="max-w-prose text-sm text-ink-muted">
        {`${app.name} was built on the version before. Rebuilding builds it again on the new ${names.length === 1 ? "version" : "versions"}, checks that everything it does still works, and publishes it. It is never rebuilt by itself.`}
      </p>
      {canRebuild ? (
        estimate ? (
          <ConfirmCard
            destructive={false}
            label={`Confirm rebuilding ${app.name}`}
            question={`Rebuild ${app.name}? Estimated ${formatCredits(estimate.credits)}`}
            detail={estimate.basis}
            confirm={starting.isLoading ? "Starting…" : "Rebuild it"}
            cancel="Not now"
            busy={starting.isLoading}
            onConfirm={() => void start()}
            onCancel={() => setEstimate(null)}
          />
        ) : (
          <Button variant="secondary" className="self-start" disabled={estimating.isLoading} onClick={() => void price()}>
            {estimating.isLoading ? (
              <>
                <Spinner inherit />
                Working out the cost…
              </>
            ) : (
              "Rebuild with the update"
            )}
          </Button>
        )
      ) : (
        <p className="text-sm text-ink-muted">A Builder or above rebuilds it.</p>
      )}
      {error && (
        <p role="alert" className="rounded-xs bg-attention-tint px-4 py-3 text-attention-text">
          {error}
        </p>
      )}
    </section>
  );
}
