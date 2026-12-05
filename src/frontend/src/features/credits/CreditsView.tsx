import { Link } from "@/components/Link";
import { TAP_LINE } from "@/lib/touch";
import { Bar, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { balanceState } from "@/lib/balance";
import { enoughToSay, estimateFewFigure, estimateFigure, estimateHeadline, estimateSpread, FEW_CAPTION } from "@/lib/estimates";
import { NO_VALUE, Stat, StatRow } from "@/components/ui/stat";
import { formatCredits, formatDate, formatNumber, percent, plural, signedNumber } from "@/lib/format";
import { RISE, stagger } from "@/lib/motion";
import { viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { NEVER_TOPPED_UP } from "@/features/start/startModel";
import { cn } from "@/lib/utils";
import { useGetCreditsQuery, useGetMeQuery } from "@/store/api";
import type { BudgetLine, Credits, MemberRole } from "@/store/types";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { highestGrant, roleRank } from "@/lib/roles";
import { useActiveOrganisation } from "@/lib/useActiveOrganisation";
import { Fold } from "@/components/Fold";
import { SECTION } from "@/components/ui/page";
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useViewport } from "@/lib/useViewport";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { LINK } from "@/components/ui/layout";
import { AppShell } from "../shell/AppShell";
import { CapControl, NarrowerLimit, NarrowerLimits, OwnLimit, TopUpRequests } from "./CreditsActions";
import { capAbove, tighterAbove, foldLoneApps, monthShown, reconcileSpent, monthSoFar, noCapLine, paceLine, type BudgetRowLine } from "./creditsModel";

/**
 * A level's name that opens its page (an app, an employee): in the row's own ink, underlined only on hover, so the tree
 * reads as one row style rather than blue links beside plain rows (real-stack 21, console-small 29).
 */
const ROW_LINK = "font-medium text-ink hover:text-primary-hover hover:underline";

export function CreditsView() {
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const org = active.organisation;
  // Someone whose roles all sit below the organisation reads credits at their own level, as home does (ORG-19, CRED-01).
  const own = org && !active.entered && active.role === null ? highestGrant(me.data?.memberships ?? [], org.slug) : undefined;
  const scope = own?.scope ?? org?.slug ?? "";
  const query = useGetCreditsQuery(scope, { skip: !org });
  const view = org ? viewOf(query) : me.isError ? { kind: "failed" as const, reason: "Your session could not be read.", status: null } : { kind: "loading" as const };
  const isAdmin = roleRank(own?.role ?? active.role) >= roleRank("admin");
  const home = active.entered && org ? paths.homeOf(org.slug) : paths.home();

  return (
    <AppShell crumbs={[...(org ? [{ label: org.name, href: home }] : []), { label: "Credits" }]} aside={view.kind === "loaded" && org ? <OverdraftAside credits={view.data} organisation={org.slug} role={active.role} /> : undefined}>
      {me.data && !org && (
        <p data-state="empty" className="py-1 text-ink-body">
          There are no credits to show until your organisation is named. <Link href={paths.start()} className={LINK}>Start</Link>
        </p>
      )}
      {view.kind === "loading" && (me.isLoading || org) && (
        <Loading label="Loading credits" className="flex flex-col gap-6">
          <Skeleton className="h-44 rounded-lg" />
          <Skeleton className="h-72 rounded-md" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="Credits could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          <CreditsBody credits={view.data} organisation={scope} isAdmin={isAdmin} branch={own ? (view.data.budgets[0]?.name ?? own.scope) : null} />
        </>
      )}
    </AppShell>
  );
}

/** The page itself: the balance, the budget tree, how the month went and the top-ups made. */
function CreditsBody({ credits, organisation, isAdmin, branch }: { credits: Credits; organisation: string; isAdmin: boolean; branch: string | null }) {
  const negative = credits.balance < 0;
  // One set of figures for the month (real-stack review 6, #4): the tree's levels as shown add up, the top level is the
  // hero's total, and the hero's two parts add up to it.
  const budgets = reconcileSpent(credits.budgets);
  // Every level at or past a cap of its own (employees' own caps too), in tree order.
  const spent = budgets.filter((l) => l.capCredits !== null && l.capCredits > 0 && l.spentCredits >= l.capCredits);
  const month = monthShown(credits.month, budgets.find((l) => l.level !== "employee" && l.scope === credits.scope)?.spentCredits ?? null);
  return (
    <>
      {credits.neverToppedUp && (
        <Alert
          role="note"
          tone="warn"
          testId="never-topped-up"
          className="max-w-prose"
          title={NEVER_TOPPED_UP}
          action={
            <Button size="sm" variant="quiet" onClick={showAsking}>
              Ask for a top-up
            </Button>
          }
        />
      )}
      {spent.length > 0 && (
        // A spent budget is said at the top, not only by a red bar on a row far down the tree (console-desktop 7 #35).
        <Alert
          state="paused-by-budget"
          testId="budgets-spent"
          title={spent.length === 1 ? `${spent[0]?.name} has spent its budget for the month` : `${plural(spent.length, "part")} of ${credits.budgets[0]?.name ?? "the organisation"} have spent their budgets for the month`}
          action={
            // A quiet button's words start where the banner's words start (console-small 8 #32): pulled back by its own padding.
            <Button size="sm" variant="quiet" className="-ml-3" onClick={() => showRow(spent[0]?.scope ?? "")}>
              {isAdmin ? (spent.length === 1 ? "Change its cap" : "See the caps") : "See the budgets"}
            </Button>
          }
        >
          {spent.map((l) => `${l.name}: ${formatNumber(l.spentCredits)} of ${formatNumber(l.capCredits ?? 0)}`).join(" · ")}. Work there does not start until the month turns{isAdmin ? " or its cap is raised" : ""}.
        </Alert>
      )}
      {branch && (
        <p role="note" className="max-w-prose text-ink-body">
          Your role is in {branch}, so this shows its spending and caps. The balance is the whole organisation&rsquo;s, which its work draws on.
        </p>
      )}
      {/* The hero: white, the balance as the page's title, the month's figures across from it. Below zero, the figure says so in red. */}
      <section aria-label="Balance" className={cn("grid grid-cols-1 gap-6 rounded-lg border bg-surface px-6 py-7 shadow-card max-sm:px-5 max-sm:py-5 sm:grid-cols-2 sm:items-end sm:px-8 rail:!px-5", RISE)}>
        {/* The balance and the month side by side, so the hero uses its width at every size from sm (console-desktop 8 #7):
            never figures bunched at the left of an empty card. */}
        <div className="flex min-w-0 flex-col gap-1">
          <Stat plain valueAs="h1" size="xl" tone={{ limit: "bad", "runs-out": "warn", room: "ink", never: "ink" }[balanceState(credits)] as "bad" | "warn" | "ink"} label={negative ? "Below zero" : "Credits left"} value={formatNumber(credits.balance)} />
          <span className="max-w-prose text-ink-body">{paceLine(credits)}</span>
        </div>
        {/* One figure for the month and its two parts as its line, since the parts make up the whole (console-small 8 #33,
            real-stack 8 #29): never three equals, one of them the sum of the other two. */}
        <section aria-label="This month" className="flex min-w-0 flex-col gap-1 sm:border-l sm:pl-8">
          <Stat plain label="Spent this month" value={formatNumber(month.spent)} caption={monthSoFar(credits.monthFrom) ?? undefined} />
          <p className="text-sm text-ink-body">
            {formatNumber(month.ai)} on AI work · {formatNumber(month.hosting)} on hosting
          </p>
        </section>
      </section>

      {/* At 1600 and wider the tree has the room it needs, and the month's figures and the top-ups sit beside it. */}
      <div className="grid grid-cols-1 items-start gap-6 3xl:grid-cols-main-side">
        <section aria-labelledby="budgets-title" className={cn("flex min-w-0 flex-col gap-3.5", RISE, stagger(1))}>
          <div className="flex flex-col gap-1">
            <h2 id="budgets-title" className={SECTION}>
              Budgets
            </h2>
            <span className="max-w-prose text-ink-body">
              A cap set higher up holds for everything beneath it. Work that would break a cap does not start.{isAdmin ? "" : " An Admin or the Owner sets the caps."}
            </span>
          </div>
          {credits.budgets.length === 0 ? (
            <p data-state="empty" className="py-1 text-ink-muted">
              No spending or caps anywhere in the tree yet.
            </p>
          ) : (
            // A phone folds the tree to a line: how many levels, how many carry a cap of their own.
            <Fold title="Every level’s spending and cap" summary={`${plural(credits.budgets.filter((l) => l.level !== "employee").length, "level")}, ${plural(credits.budgets.filter((l) => l.capCredits !== null).length, "cap")} set`}>
              <BudgetTree lines={foldLoneApps(budgets)} organisation={organisation} isAdmin={isAdmin} />
            </Fold>
          )}
        </section>

        {/* At 1600 and wider this column stays in view beside the long tree, rather than ending in a void halfway down it. */}
        <div className={cn("flex min-w-0 flex-col gap-6 3xl:sticky 3xl:top-chrome 3xl:-mt-6 3xl:pt-6", RISE, stagger(2))}>
          {/* A caption is one short line; what it means is said once, in a sentence under the figures. */}
          <section aria-label="How the month went" className="flex flex-col gap-2.5">
            <StatRow cols={2} className="max-sm:grid-cols-1 3xl:grid-cols-1">
              {credits.estimates && credits.estimates.pieces > 0 ? (
                <Stat
                  label="Estimates against what it cost"
                  value={enoughToSay(credits.estimates) ? estimateFigure(credits.estimates) : estimateFewFigure(credits.estimates)}
                  caption={enoughToSay(credits.estimates) ? `Across ${plural(credits.estimates.pieces, "piece")} of work` : FEW_CAPTION}
                />
              ) : (
                <Stat label="Estimates against what it cost" value={NO_VALUE} tone="muted" caption="Not scored yet" />
              )}
              <Stat
                label="What you were not charged for"
                value={formatCredits(credits.notCharged.credits)}
                tone="good"
                caption={credits.notCharged.repairs > 0 ? plural(credits.notCharged.repairs, "repair") : "No repairs this month"}
              />
            </StatRow>
            <p className="max-w-prose px-1 text-sm text-ink-body">
              {credits.estimates && credits.estimates.pieces > 0
                ? `${estimateHeadline(credits.estimates)} this month. ${estimateSpread(credits.estimates)} The largest miss was ${formatNumber(credits.estimates.largestMissPercent)}%.`
                : "No work has finished this month, so no estimate has been scored yet."}{" "}
              {credits.notCharged.repairs > 0
                ? `${plural(credits.notCharged.repairs, "repair")}, where an employee got it wrong the first time, cost you nothing: fixing its own mistake is never billed.`
                : "Fixing its own mistake is never billed."}
            </p>
          </section>
          <Fold title="Top-ups" summary={credits.topUps.length === 0 ? "None yet" : plural(credits.topUps.length, "top-up")}>
            <TopUpLedger topUps={credits.topUps} />
          </Fold>
        </div>
      </div>
    </>
  );
}

/** Every top-up made, newest last as the ledger runs: what it was for, when, and how much. */
function TopUpLedger({ topUps }: { topUps: Credits["topUps"] }) {
  return (
    <section aria-labelledby="top-ups-title" className="flex flex-col gap-2.5">
      <h2 id="top-ups-title" className={SECTION}>
        Top-ups
      </h2>
      {topUps.length === 0 ? (
        <p data-state="empty" className="text-ink-muted">
          No top-ups yet. FrostAura adds credits on request.
        </p>
      ) : (
        <ul aria-label="Top-ups made" className="flex flex-col overflow-hidden rounded-md border bg-surface shadow-card">
          {topUps.map((t, i) => (
            <li key={`${t.at}-${i}`} className="grid grid-cols-grow-end items-baseline gap-x-4 border-b px-5 py-3 last:border-b-0">
              <span className="min-w-0 break-words">{t.note}</span>
              <span className="whitespace-nowrap font-semibold tabular-nums">{signedNumber(t.credits)}</span>
              <span className="col-span-2 whitespace-nowrap text-sm text-ink-muted">{formatDate(t.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The budget tree's columns: the level, what it spent, its cap, and (for an Admin) its one action. */
const TREE_COLUMNS: Column[] = [
  { key: "level", header: "Level", kind: "grow" },
  { key: "spent", header: "Spent this month", kind: "text" },
  { key: "cap", header: "Cap", kind: "figure" },
];
// A fixed track: every row is its own grid, so an action column sized by its words ("Set a cap", "Change the cap") moved
// every figure in the row by the difference (console-desktop 39, real-stack 23).
const ACTION_COLUMN: Column = { key: "change", header: "Change", kind: "action", hideHeader: true, track: "8.5rem" };

/**
 * The budget tree (CRED-02): one dense row per level, indented under its parent, with what it spent this
 * month against its cap and the cap itself. A division folds its projects, apps and employees away.
 */
function BudgetTree({ lines, organisation, isAdmin }: { lines: BudgetRowLine[]; organisation: string; isAdmin: boolean }) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const hidden = (line: BudgetLine) => [...folded].some((scope) => insideDivision(line, scope));
  const toggle = (scope: string) =>
    setFolded((was) => {
      const next = new Set(was);
      if (next.has(scope)) next.delete(scope);
      else next.add(scope);
      return next;
    });
  // The legend's example of a cap held from above is a real one from this tree.
  const held = lines.map((l) => (l.capCredits === null ? capAbove(lines, l) : null)).find((l) => l !== null) ?? null;
  // A phone has no room for columns: each level is a card of its own (console-small 2), the same rows in the same order.
  const cards = useViewport() === "phone";
  const rows = lines.map((line) => {
    if (hidden(line)) return null;
    const fold = line.level === "division" && lines.some((l) => insideDivision(l, line.scope)) ? { folded: folded.has(line.scope), toggle: () => toggle(line.scope) } : null;
    const key = `${line.scope}#${line.level}#${line.name}`;
    const Row = cards ? BudgetCard : BudgetRow;
    return isAdmin ? (
      <CapControl key={key} line={line} lines={lines} organisation={organisation}>
        {(cap) => <Row line={line} lines={lines} fold={fold} action={cap.action} after={cap.after} />}
      </CapControl>
    ) : (
      <Row key={key} line={line} lines={lines} fold={fold} />
    );
  });
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      {cards ? (
        <ul aria-label="Budgets" className="flex flex-col divide-y">
          {rows}
        </ul>
      ) : (
        <Table label="Budgets" columns={isAdmin ? [...TREE_COLUMNS, ACTION_COLUMN] : TREE_COLUMNS} at="narrow">
          {rows}
        </Table>
      )}
      {/* What the cap column's marks mean, said once rather than on every row. */}
      <p className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm text-ink-muted">
        {held && !cards && (
          <span>
            <span className="font-semibold text-ink-body">↑&nbsp;{formatNumber(held.capCredits ?? 0)}</span> no cap of its own: the cap above it, shown, holds
          </span>
        )}
        {!cards && (
          <span>
            <span className="font-semibold text-ink-body">—</span> no cap here or above it
          </span>
        )}
        {lines.some((l) => l.level === "employee") && <span>An employee&rsquo;s spending is with the contractors it briefs</span>}
      </p>
    </div>
  );
}

/** Whether a row sits inside a division: its projects and apps, and the employees placed in it. */
function insideDivision(line: BudgetLine, division: string): boolean {
  return line.scope.startsWith(`${division}/`) || (line.level === "employee" && line.scope === division);
}

const KIND: Partial<Record<BudgetLine["level"], string>> = { app: "app", employee: "employee" };

function BudgetRow({
  line,
  lines,
  fold,
  action,
  after,
}: {
  line: BudgetRowLine;
  lines: BudgetLine[];
  fold: { folded: boolean; toggle: () => void } | null;
  action?: ReactNode;
  after?: ReactNode;
}) {
  const capped = line.capCredits !== null;
  const used = percent(line.spentCredits, line.capCredits);
  const over = capped && line.spentCredits >= (line.capCredits ?? 0);
  const above = capped ? null : capAbove(lines, line);
  const binds = tighterAbove(lines, line);
  const href = line.appId ? paths.app(line.appId) : line.employeeId ? paths.employee(line.employeeId) : null;
  const top = line.depth <= 1 && line.level !== "employee";
  return (
    <TableRow data-scope={line.scope} data-level={line.level} className={cn("py-2.5", line.depth === 0 && "bg-ground")} after={after}>
      <Cell col="level" primary>
        <span className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: `${Math.min(line.depth, 5) * 1.5}rem` }}>
          {fold ? (
            <button
              type="button"
              aria-expanded={!fold.folded}
              aria-label={`${fold.folded ? "Show" : "Hide"} what is in ${line.name}`}
              onClick={fold.toggle}
              className="relative -ml-8 mr-0.5 flex size-6 shrink-0 items-center justify-center text-ink-muted after:absolute after:-inset-2.5 after:content-[''] hover:text-ink"
            >
              <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", fold.folded && "-rotate-90")} />
            </button>
          ) : null}
          {href ? (
            <Link href={href} className={cn("min-w-0 truncate", ROW_LINK, TAP_LINE)}>
              {line.name}
            </Link>
          ) : (
            <span className={cn("min-w-0 truncate", top && "font-semibold")}>{line.name}</span>
          )}
          {(line.asApp ? "app" : KIND[line.level]) && <span className="shrink-0 text-xs text-ink-muted">{line.asApp ? "app" : KIND[line.level]}</span>}
        </span>
      </Cell>
      <Cell col="spent">
        {/* One baseline per row: the figure and its bar side by side, the figure right-aligned so the digits line up;
            a row with no cap keeps the bar's room, empty. */}
        <span className="flex min-w-0 items-center gap-3">
          <span className="w-14 shrink-0 whitespace-nowrap text-right tabular-nums text-ink-body">{formatNumber(line.spentCredits)}</span>
          {capped ? (
            <Bar value={used} label={`${formatNumber(line.spentCredits)} of ${formatNumber(line.capCredits ?? 0)} used`} tone={over ? "attention" : "primary"} className="h-1.5 min-w-0 flex-1" />
          ) : (
            <span aria-hidden className="block h-1.5 min-w-0 flex-1" />
          )}
        </span>
      </Cell>
      <Cell col="cap">
        <span className="whitespace-nowrap tabular-nums">
          {capped ? (
            <span className="flex flex-col items-end">
              <span className={cn("font-semibold", over && "text-attention-text")}>{formatNumber(line.capCredits ?? 0)}</span>
              {/* Its own cap, when a cap above is lower and holds it first: the cap that really binds, said under it. */}
              {binds && <span className="text-xs text-ink-muted" title={`${binds.name} is capped at ${formatNumber(binds.capCredits ?? 0)}, so this can never reach its own cap`}>{`Held to ${formatNumber(binds.capCredits ?? 0)}`}</span>}
            </span>
          ) : above ? (
            // The same weight as a cap of its own, in body ink (console-desktop 24): the arrow says it is held from above.
            <span aria-label={noCapLine(lines, line)} title={noCapLine(lines, line)} className="font-semibold text-ink-body">
              ↑&nbsp;{formatNumber(above.capCredits ?? 0)}
            </span>
          ) : (
            <span aria-label={noCapLine(lines, line)} title={noCapLine(lines, line)} className="text-ink-muted">
              —
            </span>
          )}
        </span>
      </Cell>
      {action !== undefined && <Cell col="change">{action}</Cell>}
    </TableRow>
  );
}

/** What a row's cap says: its own, the one above that holds it, or none — one figure style, the difference in its caption. */
function capOf(lines: BudgetLine[], line: BudgetLine): { value: string; note: string | null; title: string | null; own: boolean } {
  if (line.capCredits !== null) {
    const binds = tighterAbove(lines, line);
    return { value: formatNumber(line.capCredits), note: binds ? `Held to ${formatNumber(binds.capCredits ?? 0)} by ${binds.name}` : null, title: null, own: true };
  }
  const above = capAbove(lines, line);
  const title = noCapLine(lines, line);
  return above ? { value: formatNumber(above.capCredits ?? 0), note: `From ${above.name}`, title, own: false } : { value: NO_VALUE, note: "None above", title, own: false };
}

/**
 * One level on a phone (console-small 2): a block of its own under a rule, set in by its depth with a rule down its
 * left edge, so the tree reads without columns. Its first row is its name, a division's 44 px fold control before
 * it and the one action at its end; under it the same two figures in the same two places on every level — spent this
 * month, with its bar when it has a cap, and the cap, always one figure style with what holds it said beneath.
 */
function BudgetCard({
  line,
  lines,
  fold,
  action,
  after,
}: {
  line: BudgetRowLine;
  lines: BudgetLine[];
  fold: { folded: boolean; toggle: () => void } | null;
  action?: ReactNode;
  after?: ReactNode;
}) {
  const cap = capOf(lines, line);
  const over = line.capCredits !== null && line.spentCredits >= line.capCredits;
  const href = line.appId ? paths.app(line.appId) : line.employeeId ? paths.employee(line.employeeId) : null;
  const depth = Math.min(line.depth, 4);
  return (
    <li data-scope={line.scope} data-level={line.level} className="flex min-w-0 flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
      {/* The name is set in by its depth, a rule beside it; the figures stay in the same two places on every level. */}
      <div style={{ marginLeft: `${depth * 0.75}rem` }} className={cn("flex min-h-touch min-w-0 items-center gap-2", depth > 0 && "border-l-2 border-border-strong pl-3")}>
        {fold && (
          <button
            type="button"
            aria-expanded={!fold.folded}
            aria-label={`${fold.folded ? "Show" : "Hide"} what is in ${line.name}`}
            onClick={fold.toggle}
            className="-ml-3 flex min-h-touch min-w-touch shrink-0 items-center justify-center text-ink-muted hover:text-ink"
          >
            <ChevronDown aria-hidden className={cn("size-5 transition-transform motion-reduce:transition-none", fold.folded && "-rotate-90")} />
          </button>
        )}
        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
          {href ? (
            <Link href={href} className={cn("min-w-0 truncate", ROW_LINK, TAP_LINE)}>
              {line.name}
            </Link>
          ) : (
            <span className={cn("min-w-0 truncate", depth <= 1 && line.level !== "employee" && "font-semibold")}>{line.name}</span>
          )}
          {(line.asApp ? "app" : KIND[line.level]) && <span className="shrink-0 text-xs text-ink-muted">{line.asApp ? "app" : KIND[line.level]}</span>}
        </span>
        {action && <span className="-mr-3 shrink-0">{action}</span>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-sm text-ink-muted">Spent this month</dt>
          <dd className="font-semibold tabular-nums">{formatNumber(line.spentCredits)}</dd>
          {line.capCredits !== null && (
            <Bar value={percent(line.spentCredits, line.capCredits)} label={`${formatNumber(line.spentCredits)} of ${formatNumber(line.capCredits)} used`} tone={over ? "attention" : "primary"} className="h-1.5" />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-sm text-ink-muted">Cap</dt>
          <dd className={cn("font-semibold tabular-nums", over && "text-attention-text")} aria-label={cap.title ?? undefined} title={cap.title ?? undefined}>
            {cap.value}
          </dd>
          {cap.note && <span className="truncate text-sm text-ink-muted">{cap.note}</span>}
        </div>
      </dl>
      {after}
    </li>
  );
}

function OverdraftAside({ credits, organisation, role }: { credits: Credits; organisation: string; role: MemberRole | null }) {
  const isOwner = role === "owner";
  const isAdmin = roleRank(role) >= roleRank("admin");
  return (
    <>
      <Fold title="If you run out" summary={credits.overdraft ? `You can go ${formatNumber(credits.overdraft.ownLimit ?? credits.overdraft.frostauraLimit)} below zero` : "Work stops at zero"}>
      <section className={cn("flex flex-col gap-3", RISE)}>
        <h2 className={SECTION}>If you run out</h2>
        <p className="text-ink-body">Nothing stops at zero. You can go below it, down to your limit, and the next top-up settles it.</p>
        {credits.overdraft ? (
          <dl className="grid grid-cols-grow-end gap-x-4 gap-y-2.5 rounded-xs border border-border-strong px-4 py-4">
            <dt className="text-ink-body">FrostAura&rsquo;s limit</dt>
            <dd className="whitespace-nowrap text-right font-semibold tabular-nums">{formatNumber(credits.overdraft.frostauraLimit)} below zero</dd>
            <dt className="text-ink-body">Your own limit</dt>
            <dd className="whitespace-nowrap text-right font-semibold tabular-nums">{credits.overdraft.ownLimit !== null ? `${formatNumber(credits.overdraft.ownLimit)} below zero` : "Not set"}</dd>
          </dl>
        ) : (
          <p data-state="empty" className="text-ink-muted">
            No overdraft is set for your organisation, so work stops at zero.
          </p>
        )}
        {credits.overdraft && (
          <ErrorBoundary name="Your overdraft limit">
            <OwnLimit organisation={organisation} credits={credits} isOwner={isOwner} />
          </ErrorBoundary>
        )}
        {credits.overdraft && isAdmin && (
          <ErrorBoundary name="The tighter limits">
            <NarrowerLimits credits={credits} organisation={organisation} />
          </ErrorBoundary>
        )}
        {credits.overdraft && isAdmin && (
          <ErrorBoundary name="A tighter limit">
            <NarrowerLimit organisation={organisation} credits={credits} />
          </ErrorBoundary>
        )}
        <p className="text-sm text-ink-muted">An overdraft never carries interest or fees.</p>
      </section>
      </Fold>
      <Fold title="At the limit" summary="What stops, and what is kept">
      <section className="flex flex-col gap-2.5">
        <h2 className={SECTION}>At the limit</h2>
        <ul className="flex flex-col gap-2 text-ink-body">
          <li>Employees stop working.</li>
          <li>Apps pause behind a holding page.</li>
          <li>All data, code and memory are kept.</li>
          <li>A top-up brings everything back at once.</li>
        </ul>
        <span className="text-sm text-ink-muted">You are warned at zero and again halfway to the limit.</span>
      </section>
      </Fold>
      {/* Folded on a phone like its two siblings, never the one section always open among folded ones (real-stack 30). */}
      <Fold title="Asking for more" summary="FrostAura adds credits when you ask">
      <section id="asking-for-more" className="flex scroll-mt-6 flex-col gap-2.5">
        <h2 className={SECTION}>Asking for more</h2>
        <p className="text-ink-body">There is no card on file: FrostAura adds credits by hand when you ask.</p>
        <ErrorBoundary name="Top-up requests">
          <TopUpRequests organisation={organisation} isOwner={isOwner} isAdmin={isAdmin} />
        </ErrorBoundary>
      </section>
      </Fold>
    </>
  );
}

/** Brings "Asking for more" into view, opening its fold on a phone first (it is folded there like its siblings). */
function showAsking() {
  const section = document.getElementById("asking-for-more");
  if (!section) return;
  section.dispatchEvent(new CustomEvent("endgame:reveal", { bubbles: true }));
  requestAnimationFrame(() => requestAnimationFrame(() => section.scrollIntoView({ behavior: "smooth", block: "start" })));
}

/**
 * Brings a budget's row into view: the fold it sits in (a phone's folded list) is asked to open first, as the academy's
 * spotlight asks it (`endgame:reveal`) — on a phone the row was folded away and the button did nothing (the controls sweep).
 */
function showRow(scope: string) {
  const row = document.querySelector<HTMLElement>(`[data-scope="${CSS.escape(scope)}"]`);
  if (!row) return;
  row.dispatchEvent(new CustomEvent("endgame:reveal", { bubbles: true }));
  requestAnimationFrame(() => requestAnimationFrame(() => row.scrollIntoView({ behavior: "smooth", block: "center" })));
}
