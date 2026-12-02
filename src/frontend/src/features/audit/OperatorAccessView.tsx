import { PageHeader, SIDE_TITLE } from "@/components/ui/page";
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
import { AppShell } from "../shell/AppShell";
import { adminLine, mergeTopUps } from "./operatorLogModel";

/**
 * The log's columns, what was done first: on a phone each row is a card titled by its first cell, so the action leads
 * and the date and who follow as its labelled lines — never a bold action under a "When" label, read as the date's
 * value (console-small 5 #38). "When" holds a date and a time of day on one line, wider than a date column alone.
 */
const LOG_COLUMNS: Column[] = [
  // Held to a reading measure, so "When" stands right after what was done and never 1,000 px from it at 2560
  // (console-desktop 7 #40); the room left over goes to the last column.
  { key: "what", header: "What was done", kind: "grow", track: "minmax(0, 46rem)" },
  // On a phone's card the time is a quiet line under what was done, never "When" repeated on every entry (console-small 7 #31).
  { key: "when", header: "When", kind: "date", track: "minmax(11.5rem, auto)", bare: true },
  // As wide as a name needs (real-stack 33): the e-mail is the name's tooltip, not a second line on every row.
  { key: "who", header: "By", kind: "text", track: "minmax(9rem, 1fr)" },
];

/** Who did it, by name. */
const byName = (entry: OperatorAction) => entry.operator.displayName || entry.operator.email || "A FrostAura operator";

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

  return (
    <AppShell crumbs={[...(org ? [{ label: org.name, href: paths.home() }] : []), { label: "Operator access" }]} aside={org ? <WhatIsLogged /> : undefined}>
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
                <OperatorLog entries={mergeTopUps(view.data)} technical={technical} />
              )}
            </>
          )}
        </>
      )}
    </AppShell>
  );
}

/**
 * One table, newest first, every entry in the same columns: what was done, when, and by whom — and when one person did
 * all of it, that is said once above the table rather than in a column repeating one name (real-stack 5 #39).
 */
function OperatorLog({ entries, technical }: { entries: OperatorAction[]; technical: boolean }) {
  const names = new Set(entries.map(byName));
  const one = names.size === 1 ? [...names][0] : null;
  // With no "By" column, "When" takes the room left over, so the table's columns still end at its edge.
  const columns = one ? LOG_COLUMNS.filter((c) => c.key !== "who").map((c) => (c.key === "when" ? { ...c, track: "minmax(11.5rem, 1fr)" } : c)) : LOG_COLUMNS;
  return (
    <div className="flex flex-col gap-2.5">
      {one && (
        <p data-operator-log-by="" className="text-sm text-ink-body">
          Every entry here was made by <span className="font-semibold text-ink">{one}</span>.
        </p>
      )}
      <Table label="Operator log" columns={columns} at="medium">
        {[...entries]
          .sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
          .map((entry) => (
            <TableRow key={entry.id}>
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
              <Cell col="when">
                <time dateTime={entry.at} className="whitespace-nowrap text-sm tabular-nums text-ink-muted">
                  {formatDate(entry.at)}, {formatTime(entry.at)}
                </time>
              </Cell>
              {!one && (
                <Cell col="who">
                  <span title={entry.operator.email || undefined} className="break-words text-sm text-ink-body">
                    {byName(entry)}
                  </span>
                </Cell>
              )}
            </TableRow>
          ))}
      </Table>
    </div>
  );
}

/** The side panel: what the log holds and who reads it, so an empty log still says what it would show. */
function WhatIsLogged() {
  return (
    <section aria-labelledby="logged-title" className={cn("flex flex-col gap-2.5", RISE)}>
      <h2 id="logged-title" className={SIDE_TITLE}>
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
