import { PageHeader } from "@/components/ui/page";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { formatCredits, formatDate, formatTime } from "@/lib/format";
import { RISE } from "@/lib/motion";
import { viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { useActiveOrganisation } from "@/lib/useActiveOrganisation";
import { useAppSelector } from "@/store";
import { useGetOperatorAccessQuery } from "@/store/api";
import type { OperatorAction } from "@/store/types";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useViewport } from "@/lib/useViewport";
import { AppShell } from "../shell/AppShell";
import { adminLine } from "./operatorLogModel";

/** The log's columns. "When" holds a date and a time of day on one line, wider than a date column alone. */
const LOG_COLUMNS: Column[] = [
  { key: "when", header: "When", kind: "date", track: "minmax(11.5rem, auto)" },
  { key: "what", header: "What was done", kind: "grow" },
  { key: "who", header: "By", kind: "text" },
];

const LINES: Record<string, string> = {
  "tobacco-gambling-finance": "tobacco, exploitative gambling or predatory finance",
  weapons: "weapons used against civilians",
  "animal-harm": "animal harm and industrial cruelty",
  surveillance: "surveillance and authoritarian tooling",
};

/** What an operator did, in plain words. Technical mode adds the raw action and its detail. */
function describeAction(action: OperatorAction): string {
  const detail = action.detail ?? {};
  const credits = typeof detail.credits === "number" ? detail.credits : null;
  const text = (key: string) => (typeof detail[key] === "string" ? (detail[key] as string) : null);
  switch (action.action) {
    case "organisation.entered":
      return "Entered the organisation";
    case "organisation.provisioned":
      return "Set up the organisation";
    case "organisation.screened": {
      const how = text("method") === "manual" ? `by hand${text("reason") ? `: ${text("reason")}` : ""}` : "by a model";
      return text("result") === "breach"
        ? `Screened against the red lines: it crosses ${LINES[text("line") ?? ""] ?? "a red line"} (${how})`
        : `Screened against the red lines: it crosses none (${how})`;
    }
    case "credits.top_up":
      return credits !== null ? `Added ${formatCredits(credits)}` : "Added credits";
    case "overdraft.set":
      return credits !== null ? `Changed the deepest overdraft to ${formatCredits(credits)} below zero` : "Changed the deepest overdraft";
    case "topup_request.fulfilled":
      return credits !== null ? `Answered a top-up request with ${formatCredits(credits)}` : "Answered a top-up request";
    case "topup_request.declined":
      return `Declined a top-up request${credits !== null ? ` for ${formatCredits(credits)}` : ""}${text("note") ? `: ${text("note")}` : ""}`;
    case "pricing.changed":
      return "Changed the prices for every organisation";
    default:
      return adminLine(action.action, text("title"));
  }
}

/**
 * God mode's audit trail, for the Owner: every time someone from FrostAura entered the
 * organisation or acted on it (CLAUDE.md rule 1 — operator access is never silent). Anyone else
 * is refused by the control plane, and that refusal is shown as what it is.
 */
export function OperatorAccessView() {
  const active = useActiveOrganisation();
  const org = active.organisation;
  const query = useGetOperatorAccessQuery(org?.slug ?? "", { skip: !org });
  const view = viewOf(query);
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  // On a phone the shell sets the side panel's card under a page column that fills the screen, so a short log left
  // a dead band above it (console-small 45): there the card is the page's own last block, straight under the log.
  const phone = useViewport() === "phone";

  return (
    <AppShell crumbs={[...(org ? [{ label: org.name, href: paths.home() }] : []), { label: "Operator access" }]} aside={org && !phone ? <WhatIsLogged /> : undefined}>
      <PageHeader
        className={RISE}
        title="Operator access"
        lead={`Every time someone from FrostAura entered ${org?.name ?? "your organisation"} or acted on it, newest first. It is never silent, and only the Owner can read it.`}
      />

      {!active.isLoading && !org ? (
        <Empty icon="organisation" title="There is no log until your organisation is named" />
      ) : (
        <>
          {view.kind === "loading" && (
            <Loading label="Loading the operator log" className="flex flex-col gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-16 rounded-md" />
              ))}
            </Loading>
          )}
          {view.kind === "failed" && (
            <Failed title={view.status === 403 ? "Only the Owner can read the operator log" : "The operator log could not be loaded"} reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />
          )}
          {view.kind === "loaded" && (
            <>
              {view.stale && <Stale reason={view.stale.reason} />}
              {view.data.length === 0 ? (
                <Empty icon="god-mode" title={`No one from FrostAura has entered ${org?.name ?? "your organisation"}`}>
                  If anyone does, it is written here first.
                </Empty>
              ) : (
                // One table, newest first, every entry in the same columns: when, what was done, and by whom.
                <Table label="Operator log" columns={LOG_COLUMNS} at="medium">
                  {[...view.data]
                    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
                    .map((entry) => (
                      <TableRow key={entry.id}>
                        <Cell col="when">
                          <time dateTime={entry.at} className="whitespace-nowrap text-sm tabular-nums text-ink-muted">
                            {formatDate(entry.at)}, {formatTime(entry.at)}
                          </time>
                        </Cell>
                        <Cell col="what" primary>
                          <span className="flex min-w-0 flex-col gap-1">
                            <span className="break-words font-semibold">{describeAction(entry)}</span>
                            {technical && (
                              <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xs bg-ground px-3 py-2 font-mono text-xs text-ink-body">
                                {entry.action}
                                {entry.detail ? ` ${JSON.stringify(entry.detail)}` : ""}
                              </pre>
                            )}
                          </span>
                        </Cell>
                        <Cell col="who">
                          <span className="break-words text-sm text-ink-body">
                            {entry.operator.displayName || "A FrostAura operator"}
                            {entry.operator.email ? ` · ${entry.operator.email}` : ""}
                          </span>
                        </Cell>
                      </TableRow>
                    ))}
                </Table>
              )}
            </>
          )}
        </>
      )}
      {org && phone && (
        <div className="rounded-md border bg-surface p-4 shadow-card">
          <WhatIsLogged />
        </div>
      )}
    </AppShell>
  );
}

/** The side panel: what the log holds and who reads it, so an empty log still says what it would show. */
function WhatIsLogged() {
  return (
    <section aria-labelledby="logged-title" className={cn("flex flex-col gap-2.5", RISE)}>
      <h2 id="logged-title" className="text-base font-semibold">
        What is written here
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-ink-body">
        <li>Every time someone from FrostAura enters the organisation</li>
        <li>Every change they make in it, as an Admin</li>
        <li>Top-ups, the deepest overdraft and the prices</li>
        <li>How it was screened against the red lines when it was set up</li>
      </ul>
      <p className="text-sm text-ink-muted">Only the Owner can read it.</p>
    </section>
  );
}
