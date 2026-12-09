import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { CheckRow, Radio } from "@/components/ui/check";
import { ConfirmCard } from "@/components/ui/confirm";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Failed, Loading, Skeleton, Stale } from "@/components/states";
import { NO_VALUE, Stat, StatRow } from "@/components/ui/stat";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { LINK_ALONE } from "@/components/ui/layout";
import { Input, StillNeeded, stillNeeded } from "@/components/ui/field";
import { capitalise, formatCredits, formatDate, formatDuration, formatNumber, headlineNumber, plural, possessive, timeAgo } from "@/lib/format";
import { RISE, stagger } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { plainOrNull } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { useAppDispatch } from "@/store";
import { useGetAppQuery, useGetCascadeQuery, useGetMeQuery, useGetSecretsQuery, useGetSharesQuery, useRemoveShareMutation, useUpdateAppSettingsMutation } from "@/store/api";
import { shareApp } from "@/store/sensitive";
import type { AppAccess, AppDetail, AppShareCreated } from "@/store/types";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { effectiveRole, roleRank } from "@/lib/roles";
import { useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { useAppSelector } from "@/store";
import { AppShell, type Crumb } from "../shell/AppShell";
import { appHealthTag, namesFor, progressLine } from "../home/treeModel";
import { ItIsYours, TechnicalDetails, WhatItUses } from "./AppAside";
import { AppItself, AppSpending, IdleMinutes, RebuildAndRestart } from "./AppManage";
import { capNote, measurementLine, notOpenable, visitsNote } from "./appModel";
import { TITLE, SECTION } from "@/components/ui/page";
import { AskPanel, Dashboard } from "./AskPanel";
import { useCardNote } from "@/components/cardNote";
import { CardNotesProvider } from "@/components/CardNotes";
import { ChangeRequest } from "./ChangeRequest";
import { UpdateAvailable } from "./UpdateAvailable";
import { History } from "./History";
import { Fold } from "@/components/Fold";
import type { Viewport } from "@/lib/useViewport";
import { TalkLauncher } from "../shell/talk";
import { usePageConversation } from "../conversation/pageConversation";
import { appUnpublished, says, shareStatus, StatusTag } from "@/components/ui/status";

export function AppView({ appId }: { appId: string }) {
  const query = useGetAppQuery(appId, { pollingInterval: 20_000, skipPollingIfUnfocused: true });
  const view = viewOf(query);
  const active = useActiveOrganisation();
  const me = useGetMeQuery(undefined);
  const app = view.kind === "loaded" ? view.data : null;

  // The trail from the app's own scope (its organisation, which may not be the person's first, then its division and project):
  // the shell builds it from the scope above the app, and the page adds only the app (desktop 9, 19).
  const crumbs: Crumb[] = [{ label: app?.name ?? "App" }];
  // The app's own organisation, from its scope: the person's first organisation may be another one.
  const first = active.organisation ?? me.data?.organisation;
  const appOrg = app?.scope.split("/")[0];
  const member = me.data?.memberships.find((m) => m.organisationSlug === appOrg);
  const org = first && (!appOrg || first.slug === appOrg) ? first : appOrg ? { name: member?.organisationName ?? appOrg, slug: appOrg } : null;
  const above = app ? app.scope.split("/").slice(0, -1).join("/") : undefined;
  // The conversation about this app, docked beside its page (ARCH-012).
  const talk = usePageConversation(app ? { scope: app.scope, name: app.name } : null);

  // One note at a time across the page's cards, the side column's included (D37): what the last card did.
  return (
    <CardNotesProvider>
    <AppShell scope={above} crumbs={crumbs} talk={talk}>
      {view.kind === "loading" && (
        <Loading label="Loading the app" className="flex flex-col gap-6">
          <Skeleton className="h-12 w-1/2" />
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 rounded-md" />
            ))}
          </div>
        </Loading>
      )}
      {view.kind === "failed" && <Failed title={view.status === 404 ? "This app could not be found" : "The app could not be loaded"} reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          <AppBody app={view.data} orgName={org?.name ?? "your organisation"} />
        </>
      )}
    </AppShell>
    </CardNotesProvider>
  );
}

/** Shown wherever the app has not reported a figure yet: unknown is not zero. */
const NOT_MEASURED = "Not measured yet";

/** What the person may do here, as the cascade resolves their grants. An operator in God mode acts as an Admin. */
function useAppRole(app: AppDetail) {
  const me = useGetMeQuery(undefined);
  const tree = useActiveTree();
  // The tree carries the role the server resolved for this app; in God mode, an Admin's.
  const role = effectiveRole(tree.data, me.data, app.scope);
  return { builder: roleRank(role) >= roleRank("builder"), admin: roleRank(role) >= roleRank("admin"), owner: role === "owner" };
}

/** A path's name from the tree, or its last part. */
function useNameOf() {
  const tree = useActiveTree();
  return (path: string) => {
    const names = namesFor(tree.data, path);
    return names[names.length - 1] ?? path;
  };
}

function RunningAndWho({ app, orgName }: { app: AppDetail; orgName: string }) {
  const { builder, admin } = useAppRole(app);
  // How it runs and who can open it are two cards among the page's own, at a column's full width: in the shell's side
  // panel they were a 370 px column whose choices wrapped to four lines, beside a page running on 1,900 px past them
  // (console-desktop 13, 19, 20; real-stack 41).
  return (
    <>
      {/* A phone folds both to one named row under the page's own sections. */}
      <Fold on={FOLDS} title="Running and who can open it" summary={`${capitalise(app.settings.access)} · ${app.settings.running === "always-on" ? "always on" : "sleeps when idle"}`}>
        <ErrorBoundary name="The app's settings">
          <Settings app={app} orgName={orgName} canRun={builder} canChooseWho={admin} />
        </ErrorBoundary>
      </Fold>
    </>
  );
}

/**
 * The layouts that fold the page's sections to named rows: a phone, and a tablet, where the page is one column — open, it was
 * one 5,870 px column at 768 (small #41). Every fold says a line about itself, so the rows are one height (small #14).
 */
const FOLDS: Viewport[] = ["phone", "tablet"];

/** One card of the page: the house card, which a phone's fold flattens into itself (never a card in a card). */
const CARD = "flex min-w-0 flex-col gap-3 rounded-md border bg-surface p-5 shadow-card";

/**
 * The page's sections, in two FIXED columns from `page-medium` — beside the docked conversation at 1280 too, where the page
 * column is about 800 px and one open column ran 3,400 px long: acting on it, how it runs and
 * who can open it, its history and its secrets on the left; asking about it, who has it, what it may spend, what it uses and
 * the app itself on the right — the same place for every section on every app page, so two sibling apps are never laid out
 * two ways (desktop 16: a measured masonry put Court booking's Secrets on the left and Shift Rota's on the right). One column
 * reads in `order`: each column lets go of its box there, so its sections take their places among the other's.
 */
function Sections({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div data-testid="app-sections" className="flex flex-col gap-6 max-sm:gap-5 page-medium:grid page-medium:grid-cols-2 page-medium:items-start page-medium:gap-x-6">
      <div data-app-column="left" className="contents page-medium:flex page-medium:min-w-0 page-medium:flex-col page-medium:gap-6">
        {left}
      </div>
      <div data-app-column="right" className="contents page-medium:flex page-medium:min-w-0 page-medium:flex-col page-medium:gap-6">
        {right}
      </div>
    </div>
  );
}

function AppBody({ app, orgName }: { app: AppDetail; orgName: string }) {
  const health = appHealthTag(app.health.state, app.running, app.paused);
  const { owner, builder, admin } = useAppRole(app);
  const nameOf = useNameOf();
  const budgets = useGetCascadeQuery({ scope: app.scope, kind: "budget" });
  // Held by its budget (or the organisation's overdraft limit): the amber pause whose action raises the budget, never
  // the red stopped panel and a rebuild that cannot help (ARCH-011).
  const held = heldByBudget(app);
  const stopped = !held && (app.status === "failed" || app.status === "stopped");
  // Once the rebuild works the app reads as running and the panel above goes; what happened stays said.
  const [rebuilt, setRebuilt] = useState<string | null>(null);
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const t = app.telemetry;
  const dashboard = (
    <Fold on={FOLDS} title="Dashboard" summary="The questions kept on it">
      <ErrorBoundary name="The dashboard">
        <Dashboard appId={app.id} canChange={builder} />
      </ErrorBoundary>
    </Fold>
  );
  // Never published and nothing measured: one line says so, rather than three figures of "—" that read as still loading
  // (console-desktop 22). What it has cost is still a real figure, and is said in that line.
  const waiting = !app.publishedAt && !t;
  // The build under way on its project, as home reads it (the tree's `progress`): one source for both pages.
  const tree = useActiveTree();
  const project = app.scope.split("/").slice(0, 3).join("/");
  const orgSlug = tree.data?.organisation?.slug;
  const building = tree.data?.divisions.flatMap((d) => d.projects.map((p) => ({ path: `${orgSlug}/${d.slug}/${p.slug}`, progress: p.progress }))).find((p) => p.path === project)?.progress ?? null;
  // Its health in its tag's tone: green, red, and amber for paused — never plain ink beside an amber banner (desktop 18).
  const healthValue: { value: string; tone: "ink" | "muted" | "good" | "warn" | "bad" } =
    !health || (!app.publishedAt && !app.notBuilt && says(health, "live")) ? { value: NO_VALUE, tone: "muted" } : { value: health.label, tone: health.tone === "good" ? "good" : health.tone === "bad" ? "bad" : health.tone === "warn" ? "warn" : "ink" };
  return (
    <>
      {/* The title row: the name and its address, and "Open the app" at the row's right, as a run's controls are — never a lone
          button on a row of its own (desktop 14). A phone puts it under the title, after anything wrong with the app. */}
      <div data-app-title-row="" className="flex min-w-0 flex-col gap-3 max-sm:contents page-medium:flex-row page-medium:items-start page-medium:justify-between page-medium:gap-6">
        <header className={cn("flex min-w-0 flex-col gap-2 max-sm:-order-4 page-medium:flex-1", RISE)}>
          <h1 className={cn(TITLE, "break-words")}>{app.name}</h1>
          <AppAddress addresses={app.addresses} />
          {/* Why its visitors cannot use it, under the title where it is read with the name, never a right-aligned paragraph
              under the button (desktop 20). */}
          {/* A paused or stopped app says so in its panel and its Health tile: the sentence would be the third time (small #15). */}
          {!held && !stopped && <OpenNote app={app} />}
        </header>
        <OpenTheApp app={app} />
      </div>

      {/* A crashed or paused app leads with what is wrong and the one thing that fixes it, under its title; "Open the
          app" then follows, quietly, beside why its visitors cannot use it (console-small 30). */}
      {held && (
        <Alert
          state="paused-by-budget"
          testId="paused-by-budget"
          className="max-sm:-order-3"
          title={`${app.name} is paused by its budget.`}
          action={
            <Link href={paths.credits()} className={buttonVariants({ variant: "primary" })}>
              Raise the budget
            </Link>
          }
        >
          {pausedNote(app)}
        </Alert>
      )}
      {stopped && builder && (
        <Alert
          state="crashed"
          className="max-sm:-order-3"
          title={app.status === "failed" ? `${app.name} stopped working.` : `${app.name} is stopped.`}
          action={<RebuildAndRestart app={app} onResult={(r) => setRebuilt(r.published ? `${app.name} is rebuilt and running again.` : null)} />}
        >
          {app.status === "failed" ? crashedNote(app, technical) : `${longHealth(app, technical) ? `${longHealth(app, technical)} ` : ""}${REBUILD_NOTE}`}
        </Alert>
      )}
      <UpdateAvailable app={app} canRebuild={builder} className="max-sm:-order-3" />
      {!stopped && rebuilt && (
        <p role="status" className="rounded-xs bg-success-tint px-4 py-3 text-success-text max-sm:-order-3">
          {rebuilt}
        </p>
      )}
      {waiting && building ? (
        // Work under way on it: the same progress home shows, and the way to it, never only "Nothing is published yet" (small 13).
        <div data-testid="being-built" className="flex flex-col items-start gap-2 rounded-md border bg-surface px-5 py-4 text-ink-body shadow-card max-sm:-order-2 sm:flex-row sm:items-center sm:gap-x-3">
          <StatusTag tag={appUnpublished(true)} className="shrink-0" />
          <span className="min-w-0 sm:flex-1">
            {progressLine(building)}. Its health, visits and response times show here once it is published.
          </span>
          <Link href={paths.run(building.runId)} className={cn(LINK_ALONE, "touch:min-h-touch flex items-center")}>
            Watch the work
          </Link>
        </div>
      ) : waiting ? (
        <p data-testid="not-published-yet" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-surface px-5 py-4 text-ink-body shadow-card max-sm:-order-2">
          <StatusTag tag={appUnpublished(false)} />
          <span>
            Its health, visits and response times show here once a version is published. {app.cost.monthCredits > 0 ? `It has cost ${formatCredits(app.cost.monthCredits)} this month.` : "It has cost nothing this month."}
          </span>
        </p>
      ) : (
        <StatRow cols={4} label="Today" className="max-sm:-order-2">
          <Stat label="Health" value={healthValue.value} tone={healthValue.tone} caption={healthNote(app, technical)} />
          {/* Each tile a child of its own, never two in one fragment: the row counts its children to lay them out, and a
              fragment counted as one made four tiles read as three, so on a phone the cost sat alone (console-small 13). */}
          <Stat label="Visits today" value={t ? formatNumber(t.visitsToday) : NO_VALUE} tone={t ? "ink" : "muted"} caption={t ? visitsNote(t) : NOT_MEASURED} />
          {/* No visitor today, no response to time: "—", never "0 ms". */}
          <Stat
            label="Typical response"
            value={t && t.latencyP50Ms !== null && t.requestsToday > 0 ? formatDuration(t.latencyP50Ms) : NO_VALUE}
            tone={t && t.latencyP50Ms !== null && t.requestsToday > 0 ? "ink" : "muted"}
            caption={!t ? NOT_MEASURED : t.latencyP95Ms !== null && t.requestsToday > 0 ? `Slowest 5%: ${formatDuration(t.latencyP95Ms)}` : t.latencyP50Ms === null ? "No traffic yet" : "No traffic today"}
          />
          <Stat label="Cost this month" value={headlineNumber(app.cost.monthCredits)} caption={capNote(app, budgets.data)} />
        </StatRow>
      )}
      {/* What the figures cannot say in a line — the health summary in full, why there is nothing to measure yet — said once,
          in one note under them, never loose sentences between the figures and the sections (desktop 16). When the stopped
          panel shows, it says the summary itself, once. */}
      {!waiting && ((longHealth(app, technical) && !(stopped && builder)) || (!held && (!t || t.latencyP50Ms === null || t.requestsToday === 0))) && (
        <div data-testid="figures-note" className="flex flex-col gap-1 rounded-md border bg-surface px-5 py-4 shadow-card">
          {longHealth(app, technical) && !(stopped && builder) && (
            <p className={cn("max-w-prose text-ink-body", technical && "break-words font-mono text-sm")} data-testid="health-summary">
              {longHealth(app, technical)}
            </p>
          )}
          {!held && (!t || t.latencyP50Ms === null || t.requestsToday === 0) && (
            <p className="max-w-prose text-sm text-ink-muted">{t ? (t.latencyP50Ms === null ? "Its response times are measured once it has visitors." : "Its response times show once it has visitors today.") : "It reports its visits once it has run, and its response times once it has visitors."}</p>
          )}
        </div>
      )}

      {/* The questions kept about it are its own figures: they follow its figures across the page on every app, kept or not —
          one order on every app page, an empty dashboard a short card in the same place (desktop 15). */}
      {dashboard}

      {/* Two stacks that end near each other where the page column has the room: changing it, how it runs and who can open
          it, and its past on the left; asking about it, who has it, and what it is made of on the right — the two ways to act
          on it side by side at the top. One column reads in `order`. */}
      <Sections
          left={
            <>
              {builder && (
                <div className="order-1 min-w-0">
                  <Fold on={FOLDS} title={`Change ${app.name}`} summary="Say what to change; it is built in a preview first">
                    <ErrorBoundary name="Changing this app">
                      <ChangeRequest appId={app.id} appName={app.name} />
                    </ErrorBoundary>
                  </Fold>
                </div>
              )}
              <div data-testid="app-settings" className="order-3 flex min-w-0 flex-col gap-6 max-sm:gap-5">
                <RunningAndWho app={app} orgName={orgName} />
              </div>
              <div className="order-4 min-w-0">
                <Fold on={FOLDS} title="History" summary="Every version, and bringing one back">
                  <ErrorBoundary name="The history">
                    <History app={app} canRestore={builder} />
                  </ErrorBoundary>
                </Fold>
              </div>
              <div className="order-6 min-w-0">
                <Fold on={FOLDS} title="Secrets" summary="The names it can read, never their values">
                  <ErrorBoundary name="The secrets">
                    <AppSecrets scope={app.scope} canSee={admin} />
                  </ErrorBoundary>
                </Fold>
              </div>
            </>
          }
          right={
            <>
              <div className="order-2 min-w-0">
                <Fold on={FOLDS} title="Ask about this app" summary="A question about its data, answered with a chart">
                  <ErrorBoundary name="Asking about this app">
                    <AskPanel appId={app.id} canAsk={builder} />
                  </ErrorBoundary>
                </Fold>
              </div>
              {app.settings.access === "shared" && (
                <div className="order-5 min-w-0">
                  <Fold on={FOLDS} title="Sharing" summary={plural(app.sharedWith, "person", "people")}>
                    <ErrorBoundary name="Sharing">{admin ? <Sharing app={app} /> : <SharingForOthers app={app} />}</ErrorBoundary>
                  </Fold>
                </div>
              )}
              <div className="order-7 min-w-0">
                <Fold on={FOLDS} title="What it may spend" summary="Its monthly cap and its AI allowance">
                  <ErrorBoundary name="What it may spend">
                    <div className={CARD}>
                      <AppSpending app={app} isAdmin={admin} nameOf={nameOf} />
                    </div>
                  </ErrorBoundary>
                </Fold>
              </div>
              <div className="order-8 min-w-0">
                <Fold on={FOLDS} title="What it uses" summary="Shared services, people and assistants">
                  <ErrorBoundary name="What it uses">
                    <div className={CARD}>
                      <WhatItUses app={app} canSeeSecrets={admin} />
                    </div>
                  </ErrorBoundary>
                </Fold>
              </div>
              <div className="order-9 min-w-0">
                <Fold on={FOLDS} title="The app itself" summary="Its name, archiving it, downloading everything">
                  {/* One card: renaming, archiving and deleting it, then taking all of it away — under a rule. */}
                  <div className={cn(CARD, "gap-4 divide-y [&>*+*]:pt-4")}>
                    <ErrorBoundary name="The app itself">
                      <AppItself app={app} canChange={builder} isAdmin={admin} />
                    </ErrorBoundary>
                    <ErrorBoundary name="The download">
                      <ItIsYours app={app} isOwner={owner} />
                    </ErrorBoundary>
                  </div>
                </Fold>
              </div>
              {technical && (
                <div className="order-10 min-w-0">
                  <Fold on={FOLDS} title="Technical details" summary="Its ids, version and addresses">
                    <div className={CARD}>
                      <TechnicalDetails app={app} />
                    </div>
                  </Fold>
                </div>
              )}
            </>
          }
      />
    </>
  );
}

/** An address as a person reads it: no scheme, no closing slash. */
function shortAddress(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/**
 * The address written so a line only ever breaks after a "/": every part between slashes keeps its
 * letters together, and a break opportunity follows each slash.
 */
function Breakable({ url }: { url: string }) {
  // Only the host gives way (cut at 10 rem, whole in the tooltip): the organisation, division, project and app that tell two
  // addresses apart are always shown, wrapping only after a "/" when the line is too short (small 12) — never cut in the
  // middle, which hid exactly the part that differs.
  const parts = shortAddress(url).split("/");
  const [host, ...rest] = parts;
  return (
    <span title={shortAddress(url)} className="min-w-0">
      <span className="inline-block max-w-40 truncate align-bottom">{host}</span>
      {rest.map((p, i) => (
        <span key={i} className="inline-block whitespace-nowrap">
          /{p}
        </span>
      ))}
    </span>
  );
}

/** Copies an address, and says so for a moment. */
function CopyAddress({ url, label }: { url: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  };
  const said = state === "copied" ? "Copied" : state === "failed" ? "It could not be copied; select it and copy it by hand" : label;
  return (
    <Button variant="quiet" size="icon" onClick={() => void copy()} aria-label={said} title={said}>
      {state === "copied" ? <Check aria-hidden className="size-4 text-success-text" /> : <Copy aria-hidden className="size-4" />}
      <span role="status" className="sr-only">
        {state === "copied" ? "Copied" : state === "failed" ? said : ""}
      </span>
    </Button>
  );
}

/**
 * The app's address (ARCH-011, the apps lane): the one to give people, short, with a copy button; the
 * other address the same app answers at is behind "Also at".
 */
function AppAddress({ addresses }: { addresses: AppDetail["addresses"] }) {
  const main = addresses.subdomain ?? addresses.path;
  const other = addresses.subdomain ? addresses.path : null;
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div data-testid="app-address" className="flex min-w-0 flex-col">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3">
        <p className="flex min-w-0 max-w-full items-center gap-1 text-ink-body">
          <Breakable url={main} />
          <CopyAddress url={main} label="Copy the address" />
        </p>
        {other && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((o) => !o)}
            className="inline-flex min-h-touch items-center gap-1 rounded-xs text-sm text-ink-muted hover:text-ink"
          >
            Also at
            <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </button>
        )}
      </div>
      {/* The other address on a line of its own under the first, the same size and the same copy button (console-desktop 26). */}
      {other && (
        <p id={id} data-testid="also-at" className={cn("min-w-0 max-w-full items-center gap-1 text-ink-body", open ? "flex" : "hidden")}>
          <Breakable url={other} />
          <CopyAddress url={other} label="Copy the other address" />
        </p>
      )}
    </div>
  );
}

/**
 * "Open the app": the page's one primary action while the app can be used. When it cannot, the same
 * link stays (it shows what its visitors meet) but quietly, beside the reason.
 */
function OpenTheApp({ app }: { app: AppDetail }) {
  const why = notOpenable(app);
  return (
    <div data-open-app="" className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:-order-2 page-medium:shrink-0 page-medium:flex-col page-medium:items-end">
      <a href={app.addresses.subdomain ?? app.addresses.path} target="_blank" rel="noreferrer noopener" className={cn(buttonVariants({ variant: why ? "secondary" : "primary" }), "max-sm:w-full")}>
        Open the app
      </a>
      {/* A phone or a tablet: the button that opens this app's conversation, beside "Open the app" (under it on a phone), the
          page's two ways in kept together rather than a lone bar between the figures and the sections (console-small 21). */}
      <TalkLauncher className="sm:w-auto max-sm:order-last" />
    </div>
  );
}

function OpenNote({ app }: { app: AppDetail }) {
  const why = notOpenable(app);
  return why ? (
    <p data-testid="open-note" className="max-w-prose text-sm text-ink-muted">
      {why}
    </p>
  ) : null;
}

/** Held by money: the control plane's pause, or an app paused and not down. */
function heldByBudget(app: AppDetail): boolean {
  if (app.notBuilt) return false;
  return !!app.paused || app.health.state === "paused" || (app.running === "paused" && app.health.state !== "down");
}

/** Why it is held, in the control plane's sentence ("Paused: a monthly budget above it is spent. …"). */
function pausedNote(app: AppDetail): string {
  return app.paused?.note ?? plainOrNull(app.health.summary) ?? "Paused: it serves nobody until it is restored.";
}

/** The health line: one line, in normal mode a version is "the latest version", never its id. */
function healthNote(app: AppDetail, technical: boolean): string {
  // Technical mode says the probe's own words on the tile when they fit its one line; longer, they are said in full under the
  // tiles (`longHealth`) and the tile keeps a short caption, never "Healthy: 412 reques…" (desktop 15).
  if (technical && app.health.summary.length <= CAPTION_ROOM) return app.health.summary;
  if (app.notBuilt) return app.notBuilt.note;
  // Paused: the panel under the figures says why and what restores it; the tile, under "Paused", says by what.
  if (heldByBudget(app)) return app.paused?.reason === "overdraft_limit" ? "At overdraft limit" : "By its budget";
  // Asleep is said on the tile itself, not only inside a fold: healthy, and asleep until its next visitor (console-small 34).
  if (app.health.state === "healthy" && app.telemetry && app.running === "asleep") return app.telemetry.errorsToday === 0 ? "Asleep, no errors" : `Asleep, ${plural(app.telemetry.errorsToday, "error")}`;
  if (app.health.state === "healthy" && app.telemetry) return app.telemetry.errorsToday === 0 ? "No errors today" : `${plural(app.telemetry.errorsToday, "error")} today`;
  // A tile's caption is one line: a summary longer than that is said in full under the tiles (`longHealth`).
  const summary = plainOrNull(app.health.summary);
  if (summary && summary.length <= CAPTION_ROOM) return summary;
  if (summary) return app.health.state === "healthy" ? "Running" : "Not running";
  return app.publishedAt ? `Running since ${shortDate(app.publishedAt)}` : "Not published yet";
}

/** About as many characters as a phone's half-width figure tile holds on one line. */
const CAPTION_ROOM = 18;

/** What "Rebuild and restart" does, said wherever it is offered. */
const REBUILD_NOTE = "Rebuilding builds its newest version again and starts it. Nothing in its history changes.";

/**
 * Dock's answer to a crash (`DockOptions`: `AutoRestartDelaySeconds`, `AutoRestartsPerHour`): one start by itself after a
 * short pause, a few times an hour at most, and past that it stays down until a person starts it (HOST-05).
 */
const AUTO_RESTART_SECONDS = 30;
const AUTO_RESTARTS_PER_HOUR = 3;

/**
 * A crashed app's panel, saying what is true now: Endgame starts it again by itself, unless it has kept crashing, when it
 * stays down until a person starts it — and what the panel's own button does. Technical mode leads with the health check's
 * own words; normal mode says it plainly.
 */
function crashedNote(app: AppDetail, technical: boolean): string {
  const lead = technical && longHealth(app, true) ? `${longHealth(app, true)} ` : "It crashed, and visitors see an unavailable page. ";
  return `${lead}Endgame starts it again by itself after about ${AUTO_RESTART_SECONDS} seconds, up to ${AUTO_RESTARTS_PER_HOUR} times an hour. If it keeps crashing, it stays down until a version is published, brought back from its history, or rebuilt. ${REBUILD_NOTE}`;
}

/** The health summary in full, when it is too long for the tile's one line (normal mode); otherwise null. */
function longHealth(app: AppDetail, technical: boolean): string | null {
  if (app.notBuilt || heldByBudget(app)) return null;
  if (technical) return app.health.summary.length > CAPTION_ROOM ? app.health.summary : null;
  if (app.health.state === "healthy" && app.telemetry) return null;
  const summary = plainOrNull(app.health.summary);
  return summary && summary.length > CAPTION_ROOM ? summary : null;
}

/** "12 Nov": a day without its year, for a caption. */
function shortDate(iso: string): string {
  return formatDate(iso).replace(/\s\d{4}$/, "");
}

/** A shared app, seen by someone below Admin: how many it is shared with, and who manages the list. */
function SharingForOthers({ app }: { app: AppDetail }) {
  return (
    <section aria-label="Sharing" className={cn("flex flex-col gap-2 rounded-md border bg-surface p-5 shadow-card", RISE, stagger(2))}>
      <h2 className={cn(SECTION, "flex items-center gap-2")}>
        <Icon name="employee" tinted />
        Shared with
      </h2>
      <p className="text-ink-body">{app.sharedWith === 0 ? `${app.name} is shared, with nobody yet.` : `${app.name} is shared with ${plural(app.sharedWith, "person", "people")}.`}</p>
      <p className="text-sm text-ink-muted">An Admin or the Owner sees who, invites people and stops sharing.</p>
    </section>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Sharing({ app }: { app: AppDetail }) {
  const query = useGetSharesQuery(app.id);
  const view = viewOf(query);
  const dispatch = useAppDispatch();
  const [remove] = useRemoveShareMutation();
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [created, setCreated] = useState<AppShareCreated | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const emailId = useId();
  const needs = stillNeeded(["their e-mail address", email]);
  const typed = email.trim();
  const invalid = typed.length > 0 && !EMAIL.test(typed);

  const invite = async (event: FormEvent) => {
    event.preventDefault();
    if (!typed || invalid) return;
    setProblem(null);
    setCreated(null);
    setInviting(true);
    const outcome = await dispatch(shareApp(app.id, typed));
    setInviting(false);
    if (outcome.ok) {
      setEmail("");
      setCreated(outcome.data);
    } else setProblem(`${typed} was not invited: ${outcome.reason} Nothing changed.`);
  };

  const stop = async (address: string) => {
    setConfirmRemove(null);
    setProblem(null);
    try {
      await remove({ appId: app.id, email: address }).unwrap();
    } catch (e) {
      setProblem(`Sharing with ${address} did not stop: ${describeError(e as never)} They still have access.`);
    }
  };

  return (
    <section aria-label="Sharing" className={cn("flex flex-col gap-4 rounded-md border bg-surface p-5 shadow-card", RISE, stagger(2))}>
      <h2 className={cn(SECTION, "flex items-center gap-2")}>
        <Icon name="employee" tinted />
        Shared with
      </h2>

      {problem && (
        <p role="alert" data-state="failed" className="rounded-xs border border-attention-line bg-attention-tint px-4 py-3 text-attention-text">
          {problem}
        </p>
      )}

      {created && <InvitationCode created={created} appName={app.name} onDone={() => setCreated(null)} />}

      {view.kind === "loading" && (
        <Loading label="Loading who it is shared with" className="flex flex-col gap-2">
          <Skeleton className="h-12 rounded-sm" />
          <Skeleton className="h-12 rounded-sm" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="Who it is shared with could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {view.data.length === 0 ? (
            <p data-state="empty" className="text-ink-muted">
              Not shared with anyone yet. Invite someone below; they register at the app with the code you give them.
            </p>
          ) : (
            <ul aria-label="People it is shared with" className="flex flex-col gap-2">
              {view.data.map((share) => (
                <li key={share.email} className="flex flex-col gap-2 rounded-sm bg-ground px-4 py-3">
                  {/* Every row the same shape: who and where they stand on the left, "Stop sharing" at the right. */}
                  {/* On a phone the address is whole, wrapping at any letter, and "Stop sharing" goes under it (console-small 6). */}
                  <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex w-full min-w-0 flex-1 flex-col items-start gap-1">
                      <span title={share.email} className="max-w-full font-medium [overflow-wrap:anywhere] sm:truncate">
                        {share.email}
                      </span>
                      <StatusTag tag={shareStatus(share.registered, timeAgo(share.invitedAt))} />
                    </div>
                    <Button size="sm" variant="danger-outline" className="shrink-0" onClick={() => setConfirmRemove(share.email)} aria-label={`Stop sharing with ${share.email}`}>
                      Stop sharing
                    </Button>
                  </div>
                  {confirmRemove === share.email && (
                    <ConfirmCard
                      label={`Confirm stopping sharing with ${share.email}`}
                      question={`Stop sharing with ${share.email}?`}
                      detail={`They lose access at once, and are signed out of ${app.name}.`}
                      confirm="Stop sharing"
                      cancel="Keep it"
                      onConfirm={() => void stop(share.email)}
                      onCancel={() => setConfirmRemove(null)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <form onSubmit={(e) => void invite(e)} className="flex flex-col gap-2 border-t pt-4" noValidate>
        <label htmlFor={emailId} className="font-medium">
          Invite by e-mail
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id={emailId}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            aria-invalid={invalid}
            aria-describedby={invalid ? `${emailId}-problem` : undefined}
            className="flex-1"
          />
          <Button type="submit" className="shrink-0" disabled={!!needs || inviting} aria-describedby={needs ? `${emailId}-needs` : undefined}>
            {inviting ? "Inviting…" : "Invite"}
          </Button>
        </div>
        <StillNeeded id={`${emailId}-needs`} why={needs} />
        {invalid && (
          <span id={`${emailId}-problem`} className="text-sm text-attention-text">
            That does not look like an e-mail address.
          </span>
        )}
        <span className="text-sm text-ink-muted">They register at the app with a one-time code, which lasts 14 days.</span>
      </form>
    </section>
  );
}

/** The one-time code, shown once: it is never stored, and the control plane will not show it again. */
function InvitationCode({ created, appName, onDone }: { created: AppShareCreated; appName: string; onDone: () => void }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.invitationCode);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div role="status" aria-label="Invitation code" className="flex flex-col gap-3 rounded-sm border border-success-text bg-success-tint px-4 py-3">
      <p className="text-ink">
        {created.emailed
          ? `${created.email} is invited, and the code was e-mailed to them. If it does not arrive, give them this code; they register with it at ${possessive(appName)} sign-up page within 14 days, before ${formatDate(created.expiresAt)}.`
          : `${created.email} is invited. No e-mail was sent, so give them this code; they register with it at ${possessive(appName)} sign-up page within 14 days, before ${formatDate(created.expiresAt)}.`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded-xs bg-surface px-3 py-2 font-mono text-base">{created.invitationCode}</code>
        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          {copied === "yes" ? "Copied" : "Copy the code"}
        </Button>
      </div>
      {copied === "failed" && <p className="text-sm text-attention-text">The code could not be copied; select it and copy it by hand.</p>}
      <p className="font-semibold text-success-text">It will not be shown again.</p>
      <Button size="sm" variant="quiet" className="self-start" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

/** The names of the secrets the app is given, and where each was set — never a value. */
function AppSecrets({ scope, canSee }: { scope: string; canSee: boolean }) {
  const query = useGetSecretsQuery(scope, { skip: !canSee });
  const view = viewOf(query);
  if (!canSee) {
    return (
      <section aria-label="Secrets" className={cn("flex flex-col gap-2 rounded-md border bg-surface p-5 shadow-card", RISE, stagger(3))}>
        <h2 className={cn(SECTION, "flex items-center gap-2")}>
          <Icon name="secrets" tinted />
          Secrets
        </h2>
        <p className="text-sm text-ink-muted">An Admin or the Owner sees which secrets it is given, and adds or changes them.</p>
      </section>
    );
  }
  return (
    <section aria-label="Secrets" className={cn("flex flex-col gap-3 rounded-md border bg-surface p-5 shadow-card", RISE, stagger(3))}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={cn(SECTION, "flex items-center gap-2")}>
          <Icon name="secrets" tinted />
          Secrets
        </h2>
        <Link href={paths.secrets(scope)} className={LINK_ALONE}>
          Manage secrets
        </Link>
      </div>
      {view.kind === "loading" && (
        <Loading label="Loading the secrets" className="flex flex-col gap-2">
          <Skeleton className="h-8 rounded-xs" />
          <Skeleton className="h-8 rounded-xs" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The secrets could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" &&
        (view.data.effective.length === 0 ? (
          <p data-state="empty" className="text-ink-muted">
            No secrets apply to it. Add one, and the app can read it by name.
          </p>
        ) : (
          <ul aria-label="Secrets it can read" className="flex flex-col divide-y">
            {/* One shape for every row: the name, then where it was set — beside it from a tablet up, under it on a phone. */}
            {view.data.effective.map((secret) => (
              <li key={secret.name} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <code className="min-w-0 break-all font-mono text-sm">{secret.name}</code>
                <span className="shrink-0 text-sm text-ink-muted">{secret.inherited ? `Set at ${secret.setAtLevel} level` : "Set on this app"}</span>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

function Settings({ app, orgName, canRun, canChooseWho }: { app: AppDetail; orgName: string; canRun: boolean; canChooseWho: boolean }) {
  const [update] = useUpdateAppSettingsMutation();
  const [error, setError] = useCardNote<string>("settings");
  const [confirmPublic, setConfirmPublic] = useState(false);
  const runName = useId();
  const whoName = useId();

  // The choice shows the instant it is made; the cache is patched too, and both roll back on refusal.
  const [draft, setDraft] = useState<Partial<AppDetail["settings"]>>({});
  const shown = { ...app.settings, ...draft };
  const save = async (settings: Partial<AppDetail["settings"]>) => {
    setError(null);
    setDraft(settings);
    try {
      await update({ id: app.id, settings }).unwrap();
    } catch (e) {
      setError(describeError(e as never));
    } finally {
      setDraft({});
    }
  };

  const chooseAccess = (access: AppAccess) => {
    if (access === shown.access) return;
    if (access === "public") {
      setConfirmPublic(true);
      return;
    }
    setConfirmPublic(false);
    void save({ access });
  };

  const cost = app.runningCost;
  const monthly = (choice: AppDetail["runningCost"]["sleep"]) => (choice ? `About ${formatCredits(choice.credits)} a month.` : "Not enough history yet to say what it costs a month.");
  const options: { value: AppDetail["settings"]["running"]; title: string; text: string; basis: string | null }[] = [
    // Each choice says its figure; what both were measured on is said once, under them (real-stack 2).
    { value: "sleep", title: "Sleeps when unused", text: `Cheapest. The first visitor waits a few seconds. ${monthly(cost.sleep)}`, basis: cost.sleep ? `Awake about ${formatNumber(cost.sleep.awakeHoursPerMonth)} hours a month, as it has been.` : null },
    { value: "always-on", title: "Always on", text: `Instant for everyone. ${monthly(cost.alwaysOn)}`, basis: cost.alwaysOn ? `Awake all ${formatNumber(cost.alwaysOn.awakeHoursPerMonth)} hours of a month.` : null },
  ];
  const access: { value: AppAccess; text: string }[] = [
    { value: "private", text: `Private: only people in ${orgName}` },
    // "So far" counts the people who have registered — the same figure as "… signed up" beside it — never the invitations
    // still waiting, which the list of who it is shared with marks "Invited" (final review D2).
    { value: "shared", text: `Shared: people you invite, after they register${app.endUsers > 0 ? ` (${formatNumber(app.endUsers)} so far)` : ""}` },
    { value: "public", text: "Public: anyone, no sign-in needed to open it" },
  ];

  return (
    <>
      {error && (
        <p role="alert" data-state="failed" className="rounded-xs border border-attention-line bg-attention-tint px-4 py-3 text-attention-text">
          The change was not saved: {error} The setting is back to what it was.
        </p>
      )}
      <div className={cn(CARD, RISE)}>
      {/* Locked for this role, the group names why (its note at the foot): a disabled choice says why (the controls sweep). */}
      <fieldset className="flex flex-col gap-2.5" aria-describedby={canRun ? undefined : `${runName}-why`}>
        <legend className={cn(SECTION, "mb-2.5 flex items-center gap-2")}>
          <Icon name={shown.running === "always-on" ? "always-on" : "asleep"} tinted />
          Running
        </legend>
        {options.map((o) => (
          <Choice key={o.value} name={runName} value={o.value} checked={shown.running === o.value} disabled={!canRun} onChange={() => void save({ running: o.value })}>
            <span className="font-semibold text-ink">{o.title}</span>
            <span className="text-ink-body">{o.text}</span>
            {o.basis && <span className="text-sm text-ink-muted">{o.basis}</span>}
          </Choice>
        ))}
        <p data-state={cost.state} className="text-sm text-ink-muted">
          {measurementLine(cost)} {cost.prices}
        </p>
        {shown.running === "sleep" && <IdleMinutes app={app} canChange={canRun} />}
        {!canRun && (
          <p id={`${runName}-why`} className="text-sm text-ink-muted">
            A Builder or above changes how it runs.
          </p>
        )}
      </fieldset>
      </div>

      <div className={cn(CARD, RISE, stagger(1))}>
      <fieldset className="flex flex-col gap-2.5" aria-describedby={canChooseWho ? undefined : `${whoName}-why`}>
        <legend className={cn(SECTION, "mb-2.5 flex items-center gap-2")}>
          <Icon name={shown.access === "public" ? "public" : "private"} tinted />
          Who can open it
        </legend>
        {access.map((o) => (
          <Choice key={o.value} name={whoName} value={o.value} checked={shown.access === o.value} disabled={!canChooseWho} onChange={() => chooseAccess(o.value)}>
            <span className="text-ink-body">
              <span className="font-semibold text-ink">{o.text.slice(0, o.text.indexOf(":") + 1)}</span>
              {o.text.slice(o.text.indexOf(":") + 1)}
            </span>
          </Choice>
        ))}
        {/* Sharing is said here, with who can open it, while the app is not shared: one card, never a "Sharing" card beside
            "Who can open it" saying the same (desktop 16). A shared app's list of people is its own section. */}
        {shown.access !== "shared" && (
          <p data-sharing-off="" className="text-sm text-ink-body">
            {shown.access === "public"
              ? `${app.name} is public, so anyone with the address can open it. To choose who can, set it to Shared.`
              : `${app.name} is private to your organisation. Set it to Shared to invite people by e-mail.`}
          </p>
        )}
        {!canChooseWho && (
          <p id={`${whoName}-why`} className="text-sm text-ink-muted">
            An Admin or the Owner chooses who can open it.
          </p>
        )}
        {confirmPublic && <ConfirmPublic appName={app.name} onConfirm={() => { setConfirmPublic(false); void save({ access: "public" }); }} onCancel={() => setConfirmPublic(false)} />}
      </fieldset>
      </div>
    </>
  );
}

/**
 * One choice of a setting, drawn as a card: the chosen one is unmistakable (the accent's
 * edge and tint, as well as its filled radio), and its words wrap without leaving one alone on a line.
 */
function Choice({ name, value, checked, disabled, onChange, children }: { name: string; value: string; checked: boolean; disabled: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <CheckRow
      data-chosen={checked || undefined}
      control={<Radio name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} />}
      className={cn(
        "rounded-sm border px-4 py-3 transition-colors motion-reduce:transition-none",
        checked ? "border-primary bg-primary-tint ring-1 ring-primary" : "border-border-strong bg-surface",
        disabled && "cursor-default",
        !disabled && !checked && "hover:border-ink",
      )}
    >
      {children}
    </CheckRow>
  );
}

/** Going public is a person's act (CLAUDE.md rule 10): it waits for this explicit confirmation, the house's one confirmation card. */
function ConfirmPublic({ appName, onConfirm, onCancel }: { appName: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <ConfirmCard
      role="alertdialog"
      focus
      destructive={false}
      label={`Make ${appName} public?`}
      question={`Make ${appName} public?`}
      detail="Anyone with the address will be able to open it, without signing in. Only a person can make this choice."
      confirm="Make it public"
      cancel="Keep it as it is"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
