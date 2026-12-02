import { useState } from "react";
import { ConfirmCard } from "@/components/ui/confirm";
import { Link } from "@/components/Link";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LINK_ALONE } from "@/components/ui/layout";
import { SECTION } from "@/components/ui/page";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";
import { formatDate, formatNumber, timeAgo } from "@/lib/format";
import { describeError, viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { useAppSelector } from "@/store";
import { useGetVersionsQuery, useRestoreVersionMutation } from "@/store/api";
import type { AppDetail, AppVersion, RestoreResult } from "@/store/types";
import { RebuildAndRestart } from "./AppManage";
import { historyRows } from "./appModel";

const PAGE = 10;

function Author({ v }: { v: AppVersion }) {
  if (v.author.kind === "employee" && v.author.id) {
    return (
      <Link href={paths.employee(v.author.id)} className={LINK_ALONE}>
        {v.author.name}
      </Link>
    );
  }
  // The platform itself is Endgame, as the control plane names it (`AppVersionService.FactoryName`), never "The factory".
  return <span>{v.author.kind === "factory" ? (v.author.name ?? "Endgame") : v.author.name}</span>;
}

/**
 * History (UC-118): every version with who made it — an employee, a person or the factory — and
 * which one is live. Any earlier one can be brought back; it becomes the newest version.
 */
export function History({ app, canRestore }: { app: AppDetail; canRestore: boolean }) {
  const [limit, setLimit] = useState(PAGE);
  const query = useGetVersionsQuery({ appId: app.id, limit });
  const view = viewOf(query);
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [confirm, setConfirm] = useState<AppVersion | null>(null);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [restore, restoring] = useRestoreVersionMutation();
  const [everyStep, setEveryStep] = useState(false);
  // Down, stopped or held by its budget, its current version serves nobody.
  const serving = !(app.status === "failed" || app.status === "stopped" || app.paused || app.running === "paused" || app.health.state === "down" || app.health.state === "paused");

  const bringBack = async (v: AppVersion) => {
    setConfirm(null);
    setProblem(null);
    setResult(null);
    try {
      setResult(await restore({ appId: app.id, commit: v.commit }).unwrap());
    } catch (e) {
      setProblem(`That version was not brought back: ${describeError(e as never)} Nothing changed.`);
    }
  };

  return (
    // A card headed inside, as every other section of the page is (console-desktop 21).
    <section aria-labelledby="history-title" className="flex min-w-0 flex-col gap-3 rounded-md border bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="history-title" className={cn(SECTION, "flex items-center gap-2")}>
          <Icon name="publish" tinted />
          History
        </h2>
        <span className="text-sm text-ink-muted">Any version can be brought back.</span>
      </div>
      {problem && (
        <p role="alert" data-state="failed" className="rounded-xs border border-attention-line bg-attention-tint px-4 py-3 text-attention-text">
          {problem}
        </p>
      )}
      {result && <Restored app={app} result={result} technical={technical} canRestore={canRestore} onDone={() => setResult(null)} />}
      {view.kind === "loading" && (
        <Loading label="Loading the history" className="flex flex-col gap-2">
          <Skeleton className="h-14 rounded-sm" />
          <Skeleton className="h-14 rounded-sm" />
          <Skeleton className="h-14 rounded-sm" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The history could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {view.data.versions.length === 0 ? (
            <Empty icon="build" title="No versions yet">
              The first version appears here once it is built.
            </Empty>
          ) : (
            <ol aria-label="Versions" className="flex flex-col divide-y">
              {historyRows(view.data.versions, technical, everyStep).rows.map(({ version: v, title, live }) => (
                <li key={v.commit} data-version={v.commit} className="flex flex-col gap-2 py-3 first:pt-1 last:pb-0">
                  {/* Every row the same shape at every width: the title on its own line(s), then who, when and what it can do
                      under it — never a title wrapped into a sliver beside them, nor rows that differ by their length
                      (real-stack 42). */}
                  <div className="flex flex-col gap-1">
                    <span className="min-w-0 break-words font-medium">{title}</span>
                    <span className="flex min-h-8 items-center justify-between gap-3 text-sm text-ink-muted">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <Author v={v} />
                      <span aria-hidden>·</span>
                      <time dateTime={v.at} title={formatDate(v.at)}>
                        {timeAgo(v.at)}
                      </time>
                      {/* The version it runs, said as the app is: live only while it serves its visitors (console-small 31). */}
                      {live && (serving ? <Badge tone="good">Live now</Badge> : <Badge tone="neutral">Current version</Badge>)}
                      {technical && <code className="font-mono text-xs">{v.commit.slice(0, 12)}</code>}
                      </span>
                      {/* At the row's right edge, its words on the text's edge rather than its own padding's (console-small 33). */}
                      {canRestore && !v.live && !live && confirm?.commit !== v.commit && (
                        <Button size="sm" variant="quiet" className="-mr-3" disabled={restoring.isLoading} onClick={() => setConfirm(v)} aria-label={`Bring back “${title}” from ${timeAgo(v.at)}`}>
                          Bring back
                        </Button>
                      )}
                    </span>
                  </div>
                  {/* The confirmation opens directly under the row that holds "Bring back". */}
                  {confirm?.commit === v.commit && <ConfirmRestore app={app} onConfirm={() => void bringBack(v)} onCancel={() => setConfirm(null)} />}
                  {technical && v.message.includes("\n") && <p className="whitespace-pre-line break-words text-sm text-ink-body">{v.message.split("\n").slice(1).join("\n").trim()}</p>}
                </li>
              ))}
            </ol>
          )}
          {!technical && (everyStep || historyRows(view.data.versions, false, false).folded > 0) && (
            <Button variant="quiet" className="-ml-4 self-start" aria-expanded={everyStep} onClick={() => setEveryStep((x) => !x)}>
              {everyStep ? "Show only the changes" : `Show every saved step (${formatNumber(historyRows(view.data.versions, false, false).folded)} more)`}
            </Button>
          )}
          {view.data.hasMore && (
            <Button variant="quiet" className="-ml-4 self-start" onClick={() => setLimit((n) => n + PAGE)} disabled={query.isFetching}>
              {query.isFetching ? "Loading…" : "Show earlier versions"}
            </Button>
          )}
          {restoring.isLoading && (
            <p role="status" className="text-ink-body">
              Bringing it back: it becomes the newest version, then it is rebuilt and restarted.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ConfirmRestore({ app, onConfirm, onCancel }: { app: AppDetail; onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmCard
      role="alertdialog"
      focus
      destructive={false}
      label={`Bring this version of ${app.name} back?`}
      question={`Bring this version of ${app.name} back?`}
      detail={`It becomes the newest version, made by you; nothing in the history is lost. The app is rebuilt and restarted, so it is briefly unavailable.${app.settings.access === "public" ? " It is public now, so it becomes private: look at the restored version before you make it public again." : ""}`}
      confirm="Bring it back"
      cancel="Keep the live version"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function Restored({ app, result, technical, canRestore, onDone }: { app: AppDetail; result: RestoreResult; technical: boolean; canRestore: boolean; onDone: () => void }) {
  return (
    <div role="status" className={result.published ? "flex flex-col gap-2 rounded-sm border border-success-text bg-success-tint px-4 py-3" : "flex flex-col gap-2 rounded-sm border border-attention-line bg-attention-tint px-4 py-3"}>
      <p className="font-semibold">{result.published ? "The earlier version is back and running." : "The earlier version is back, but it is not running yet."}</p>
      {result.madePrivate && <p>It was public, so it is private now. Make it public again once you have looked at it.</p>}
      {!result.published && <p className="text-attention-deep">{technical && result.publishError ? result.publishError : "It could not be rebuilt and started. Rebuild it again below, or ask the builder to look."}</p>}
      {!result.published && canRestore && <RebuildAndRestart app={app} />}
      <Button size="sm" variant="quiet" className="self-start" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
