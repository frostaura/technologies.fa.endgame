import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { capitalise, formatNumber } from "@/lib/format";
import { useViewport } from "@/lib/useViewport";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { PersonChip } from "@/components/ui/chip";
import { ACTION_LINK } from "@/components/ui/layout";
import { ContentGrid, TITLE, Welcome } from "@/components/ui/page";
import { Stat, StatRow } from "@/components/ui/stat";
import { Button, buttonVariants } from "@/components/ui/button";
import { RISE, stagger } from "@/lib/motion";
import { viewOf } from "@/lib/queryState";
import { covers, roleInTree, roleRank } from "@/lib/roles";
import { canStartIdeas } from "./startRole";
import { paths } from "@/lib/router";
import { useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { useAppDispatch, useAppSelector } from "@/store";
import { useGetEmployeeQuery, useGetIdeaQuery, useGetMeQuery } from "@/store/api";
import type { NeedsYou, Tree } from "@/store/types";
import { selected, type Selection } from "@/store/uiSlice";
import { OperatorHome } from "../operator/OperatorHome";
import { PaneFailed } from "../conversation/PaneFailed";
import { AppShell, type Crumb } from "../shell/AppShell";
import { ConversationDock } from "./ConversationDock";
import { AddDivision, OrgChart } from "./OrgChart";
import { QuickLinks, type QuickLink } from "./QuickLinks";
import { needLines, waitingAt } from "./needsYouModel";
import { activeWork, employeeFigures, organisationSelection, scopedTree, scopeSummary, sharedNames, workerActivity, workerLabel } from "./treeModel";

/** The two graphs load when their tab is first chosen: the org chart opens without them. */
const OntologyView = lazy(() => import("./OntologyView").then((x) => ({ default: x.OntologyView })));

/** How often the org chart refreshes. Status, spend and who is working are live, not a snapshot. */
export const TREE_POLL_MS = 15_000;

/**
 * Where home starts: the organisation, or — for someone granted only part of the tree — the highest
 * level they hold a role at (ORG-19), so the conversation and the graphs ask where they may.
 */
function homeSelection(tree: Tree): Selection | null {
  const org = tree.organisation;
  if (!org) return null;
  const root = organisationSelection(tree);
  // An older control plane sends no roles: the organisation, as before.
  if (org.role !== null) return root;
  for (const d of tree.divisions) if (d.role) return { scope: `${org.slug}/${d.slug}`, kind: "division", trail: [org.name, d.name] };
  for (const d of tree.divisions)
    for (const p of d.projects) if (p.role) return { scope: `${org.slug}/${d.slug}/${p.slug}`, kind: "project", trail: [org.name, d.name, p.name] };
  for (const d of tree.divisions)
    for (const p of d.projects)
      for (const a of p.apps) if (a.role) return { scope: `${org.slug}/${d.slug}/${p.slug}/${a.slug}`, kind: "app", trail: [org.name, d.name, p.name, a.name] };
  return root;
}

/** A level the viewer may be scoped to: one they hold a role at, not only the path down to one. */
function selectable(tree: Tree, scope: string): boolean {
  return roleInTree(tree, scope) !== null;
}

export function HomeView() {
  // An operator in God mode reads the organisation they entered (OP-04); anyone else reads their own.
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const query = useActiveTree({ pollingInterval: TREE_POLL_MS, skipPollingIfUnfocused: true });
  const view = viewOf(query);
  const dispatch = useAppDispatch();
  const selection = useAppSelector((s) => s.ui.selection);
  const tree = view.kind === "loaded" ? view.data : null;
  const home = tree ? homeSelection(tree) : null;

  // Start at home; drop a selection that no longer exists in the tree, or that this person may not be scoped to.
  useEffect(() => {
    if (!tree || !home || !tree.organisation) return;
    if (!selection || !covers(tree.organisation.slug, selection.scope) || !selectable(tree, selection.scope)) dispatch(selected(home));
  }, [tree, home, selection, dispatch]);

  // A level shown only as the path down to someone's grant is not one they can be scoped to.
  const select = (s: Selection) => {
    if (tree && !selectable(tree, s.scope)) return;
    dispatch(selected(s));
  };
  // A tree that cannot be read still says whose home this is: the organisation the person is in, so a phone's header keeps
  // the organisation's name over the failure rather than an empty bar.
  const crumbs: Crumb[] = view.kind === "failed" && me.data?.organisation ? [{ label: me.data.organisation.name }] : crumbsFor(tree, selection, select);
  const hasOrg = !!tree?.organisation;
  const activeSelection = tree && hasOrg ? (selection ?? home) : null;

  return (
    <AppShell
      crumbs={crumbs}
      talk={
        // An organisation with nothing in it yet still has its conversation: it is where its first idea is asked for
        // (conversation 13), so the pane never waits on a division.
        tree && activeSelection
          ? {
              label: `Talk to ${activeSelection.trail[activeSelection.trail.length - 1] ?? tree.organisation?.name ?? "Endgame"}`,
              content: (
                <ErrorBoundary name="The conversation" resetKey={activeSelection.scope + (activeSelection.employeeId ?? "")}>
                  <ConversationDock tree={tree} selection={activeSelection} />
                </ErrorBoundary>
              ),
            }
          : view.kind === "failed"
            ? // When the tree cannot be read the pane says so, with the way to try again, rather than placeholders that never
              // resolve (desktop 6).
              { label: "Talk", content: <PaneFailed reason={view.reason} onRetry={() => void query.refetch()} /> }
            : undefined
      }
    >
      {/* Who the organisation is is known before its tree (real-stack R8 #2: seconds on a full-page shimmer): its banner is
          drawn at once with its name, and only the figures and the chart wait. */}
      {view.kind === "loading" && (active.organisation ? <SummaryFirst organisation={active.organisation} canStart={startsFromMemberships(me.data, active.organisation.slug)} /> : <HomeSkeleton />)}
      {view.kind === "failed" && <Failed title="The organisation could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          <ErrorBoundary name="The org chart">
            {view.data.organisation ? (
              <Organisation tree={view.data} org={view.data.organisation} home={home ?? { scope: view.data.organisation.slug, kind: "organisation", trail: [view.data.organisation.name] }} selection={activeSelection} onSelect={select} />
            ) : me.data?.isOperator ? (
              <OperatorHome />
            ) : view.data.firstRun !== false ? (
              <FirstRun />
            ) : (
              <NotInvited email={me.data?.user.email ?? null} />
            )}
          </ErrorBoundary>
        </>
      )}
    </AppShell>
  );
}

function crumbsFor(tree: Tree | null, selection: Selection | null, select: (s: Selection) => void): Crumb[] {
  const org = tree?.organisation;
  if (!tree || !org) return [];
  // At the organisation the trail is the organisation alone: "Whole organisation" after it named the same place twice (round
  // nine, console-desktop 8 #13).
  if (!selection || selection.kind === "organisation") return [{ label: org.name }];
  const parts = selection.scope.split("/");
  return selection.trail.map((label, i) => {
    const isEmployee = selection.kind === "employee" && i === selection.trail.length - 1;
    if (isEmployee || i === selection.trail.length - 1) return { label };
    const scope = parts.slice(0, i + 1).join("/");
    const kind = (["organisation", "division", "project", "app"] as const)[i] ?? "project";
    // A level above someone's grant is a name on the way down, not a place to go.
    if (!selectable(tree, scope)) return { label };
    return { label, onSelect: () => select({ scope, kind, trail: selection.trail.slice(0, i + 1) }) };
  });
}

/** The banner's figures as the house row: on a phone two or four in pairs, three or five as 3 + 2, never one alone; wider, one level line. */
const figureColumns = (n: number): 2 | 3 | 4 => (n <= 2 ? 2 : n === 4 ? 4 : 3);

function Organisation({
  tree,
  org,
  home,
  selection,
  onSelect,
}: {
  tree: Tree;
  org: NonNullable<Tree["organisation"]>;
  home: Selection;
  selection: Selection | null;
  onSelect: (s: Selection) => void;
}) {
  // The organisation's name takes the person home: the whole organisation, or the highest level they hold.
  const root = home;
  const at = selection ?? root;
  const isRootSelected = at.scope === root.scope && at.kind === root.kind;
  const empty = tree.divisions.length === 0;
  // The banner says the level selected (console-desktop 4); at the top, the organisation and its own people.
  const summary = scopeSummary(tree, isRootSelected ? root : at) ?? { kind: "Organisation", name: org.name, figures: [], line: null };
  const atOrganisation = isRootSelected && root.kind === "organisation";
  // A chosen employee shows their own figures, from their record (real-stack 13), never an empty card.
  const employee = useGetEmployeeQuery(at.employeeId ?? "", { skip: at.kind !== "employee" || !at.employeeId }).data;
  const figures = at.kind === "employee" ? (employee ? employeeFigures(employee) : []) : summary.figures;
  const shared = sharedNames(tree);
  const atWork = activeWork(tree).filter((w) => !w.waiting).length;
  const phone = useViewport() === "phone";
  // A Viewer everywhere cannot start an idea: "New idea" is not offered to lead to a refusal (console-small 11).
  const starts = canStartIdeas(tree);
  // The banner and what waits paint first; the chart, the heaviest part of the page, follows in the next render rather than
  // holding them back (real-stack R8 #2).
  const chartTree = useDeferredValue<Tree | null>(tree, null);
  return (
    <>
      {/* The banner: white, the level's name as the title, its figures beside it where the page has the room, its people as chips. */}
      <section aria-label="Organisation" data-scope-kind={at.kind} className={cn(BANNER, RISE)}>
        {/* The card's header row: the level's name, and "New idea" at its right on every width — never a row of its own, never
            adrift beyond the figures (desktop 1). */}
        <div data-org-head="" className={BANNER_HEAD}>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {/* What it is, and — below the top — the way back up beside it, so the banner's actions stay one button. */}
            <span className="flex flex-wrap items-center gap-x-1">
              <span className="text-eyebrow font-semibold uppercase text-ink-muted">{summary.kind}</span>
              {!isRootSelected && (
                <Button variant="quiet" size="sm" onClick={() => onSelect(root)}>
                  Back to {root.trail[root.trail.length - 1] ?? org.name}
                </Button>
              )}
            </span>
            {/* The level's name, as words: it was a button that chose the organisation, drawn only while the organisation
                was already chosen, so pressing it did nothing (the controls sweep). "Back to …" is the way up. */}
            <h1 className={cn(TITLE, "break-words")}>{summary.name}</h1>
            {summary.line && <p className="max-w-prose text-ink-body">{summary.line}</p>}
            {/* The control plane's summary line is the same counts as the figures below: they say it once (real-stack 5). */}
          </div>
          {/* Kept in an empty organisation too: one place for the first action on every home (desktop 11). */}
          {starts && (
            <Link href={paths.start()} data-new-idea="" className={cn(buttonVariants(), "shrink-0")}>
              New idea
            </Link>
          )}
        </div>
        {/* Its figures, in equal columns under the name, one compact group held to a readable width (desktop 4, round seven):
            the button is the header row's, so no figure has to reach for it (desktop 1). An empty organisation shows no row of zeros. */}
        {/* Where the page column has the room, the figures and the organisation's own people share one row — the figures a
            compact group at the left, the people at the right — so a wide card is never five figures in its left half over empty
            white (desktop 7). */}
        <div data-org-body="" className="flex flex-col gap-5 max-sm:gap-4 page-split:flex-row page-split:items-end page-split:justify-between page-split:gap-10">
        {!empty && figures.length > 0 && (
          <div data-org-figures="" className="page-split:min-w-0 page-split:flex-1">
            <StatRow cols={figureColumns(figures.length)} label={`${summary.name} in figures`} className={cn(
                // On a phone one grid of thirds, so a second row of two starts under the first row's columns, not on halves of
                // its own (console-small 8).
                figures.length >= 3 && figures.length !== 4 && "grid-cols-3",
                "sm:grid sm:auto-cols-fr sm:grid-flow-col sm:gap-x-6",
              )}>
              {figures.map((f) => (
                <Stat
                  key={f.label}
                  plain
                  label={f.label === "spent this month" ? <SpentLabel /> : capitalise(f.label)}
                  value={f.value}
                  caption={f.caption && capitalise(f.caption)}
                />
              ))}
              {/* The organisation's five figures on a phone's thirds were 3 + 2, a hole under "Apps" (final review small 1): a
                  phone gives the sixth cell to who is at work now — what a wider banner says with the dots on its people. */}
              {phone && atOrganisation && figures.length === 5 && <Stat plain label="Working" value={formatNumber(atWork)} />}
            </StatRow>
          </div>
        )}
        {atOrganisation && org.workers.length > 0 && (
          // The organisation's own people: a few chips that wrap, each cut short with its whole label as a tooltip.
          <div data-org-people="" className="flex flex-wrap items-center gap-2 page-split:max-w-md page-split:justify-end">
            {org.workers.map((w) => (
              <PersonChip
                key={w.id}
                name={w.name}
                id={w.id}
                place={shared.has(w.name) ? org.name : undefined}
                // Always "name · role": what they are doing is a dot, said in the tooltip and to a screen reader (real-stack 6).
                label={workerLabel(w)}
                title={workerActivity(w) ? `${workerLabel(w)}: ${workerActivity(w)}` : workerLabel(w)}
                after={
                  workerActivity(w) ? (
                    <>
                      <span aria-hidden data-working-dot="" className="size-2 shrink-0 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
                      <span className="sr-only">, working: {workerActivity(w)}</span>
                    </>
                  ) : undefined
                }
                selected={selection?.employeeId === w.id && selection.scope === org.slug}
                onSelect={() => onSelect({ scope: org.slug, kind: "employee", trail: [org.name, w.name], employeeId: w.id })}
              />
            ))}
          </div>
        )}
        </div>
      </section>

      {/* Below the top, what waits is what waits at the place chosen and beneath it: every need says where it waits (desktop 2).
          From a control plane that does not say, the whole organisation's, said so. */}
      <NeedsYouStrip {...waitingAt(tree, isRootSelected ? null : at)} canAct={starts} />

      <ManageLinks tree={tree} selection={at} home={root} />

      {empty ? (
        // One empty state, in the chart's place, with the one thing to do (console-desktop 7, console-small 24). It spans the
        // column, with what follows the first idea laid out across it, rather than a small card centred in dead space (desktop 11).
        <section aria-label="Organisation chart" data-state="empty" className={cn("flex w-full flex-col gap-6 rounded-lg border bg-surface px-6 py-8 shadow-card sm:px-8 page-wide:grid page-wide:grid-cols-2 page-wide:items-center page-wide:gap-10", RISE)}>
          <div className="flex flex-col items-start gap-4">
            <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-primary-tint">
              <Icon name="division" className="size-7 text-primary" />
            </span>
            <h2 className="font-display text-xl font-semibold text-ink">{org.name} has nothing in it yet</h2>
            <p className="max-w-prose text-pretty text-ink-body">Describe an idea and Endgame researches it, suggests a division and a name for it, and builds it once you agree.</p>
            <Link href={paths.start()} className={buttonVariants()}>
              Describe your first idea
            </Link>
          </div>
          <ol aria-label="What follows your first idea" className="flex flex-col gap-4">
            {FIRST_STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-3.5">
                <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border-strong text-sm font-semibold text-ink">
                  {i + 1}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold text-ink">{step.title}</span>
                  <span className="text-ink-body">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : chartTree ? (
        <ChartViews tree={chartTree} selection={at} scoped={!isRootSelected} onSelect={onSelect} />
      ) : (
        <ChartSkeleton />
      )}
    </>
  );
}

/**
 * What an Admin or the Owner manages at the selected level: its secrets, and — for the Owner — the
 * log of every time FrostAura entered. Both follow the selection, as the conversation does. The most
 * used come first, since what does not fit goes into "More".
 */
function ManageLinks({ tree, selection, home }: { tree: Tree; selection: Selection; home: Selection }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const node = selection.kind === "employee" ? { scope: selection.scope, name: selection.trail[selection.trail.length - 2] ?? "" } : { scope: selection.scope, name: selection.trail[selection.trail.length - 1] ?? "" };
  // The role at the level selected, exactly as the server resolves it (PPL-01); an older control plane gives one role for the tree.
  const at = roleInTree(tree, node.scope);
  const role = at === undefined ? tree.viewerRole : at;
  const admin = role === "admin" || role === "owner";
  const ownerOfOrganisation = (tree.organisation ? roleInTree(tree, tree.organisation.slug) : undefined) ?? tree.viewerRole;
  const links: QuickLink[] = [
    ...(selection.kind === "employee" && selection.employeeId
      ? [{ key: "employee", href: paths.employee(selection.employeeId), icon: "employee" as const, label: `${selection.trail[selection.trail.length - 1]}’s record and memory` }]
      : []),
    { key: "manage", href: paths.manage(node.scope), icon: "organisation", label: "Manage" },
    { key: "hiring", href: paths.hires(node.scope), icon: "contractors", label: "Hiring" },
    { key: "autonomy", href: paths.autonomy(node.scope), icon: "plan", label: `Autonomy for ${node.name}` },
    ...(admin ? [{ key: "people", href: paths.people(node.scope), icon: "employee" as const, label: "People" }] : []),
    ...(admin ? [{ key: "secrets", href: paths.secrets(node.scope), icon: "secrets" as const, label: `Secrets for ${node.name}` }] : []),
    ...(selection.kind !== "employee" && selection.kind !== "project" && selection.kind !== "app"
      ? [{ key: "ideas", href: paths.suggestions(node.scope), icon: "research" as const, label: "Ideas from your portfolio" }]
      : []),
    { key: "assistants", href: paths.assistants(), icon: "assistants", label: technical ? "MCP access" : "AI assistants" },
    ...(ownerOfOrganisation === "owner" ? [{ key: "operator-access", href: paths.operatorAccess(), icon: "god-mode" as const, label: "Operator access" }] : []),
  ];
  const atTop = selection.scope === home.scope && selection.kind === home.kind;
  return <QuickLinks links={links} name={selection.trail[selection.trail.length - 1] ?? node.name} atTop={atTop} className={cn(RISE, stagger(1))} />;
}

/** One card style for everything that waits on you; what kind it is, its tag says (ARCH-011). */
const NEED_STYLE: Record<NeedsYou["kind"], { badge: string; tone: BadgeTone }> = {
  verdict: { badge: "Verdict waiting", tone: "warn" },
  approval: { badge: "Approval needed", tone: "warn" },
  hire: { badge: "Hire proposed", tone: "info" },
  idle: { badge: "Nothing to do", tone: "neutral" },
};

/** A verdict research refused over a red line: not waiting for a call, so not marked as one. */
const RED_LINE_STYLE = { badge: "Refused", tone: "bad" as const };

function needHref(item: NeedsYou): string {
  switch (item.kind) {
    case "verdict":
      return paths.idea(item.ideaId);
    case "approval":
      return paths.run(item.runId);
    case "hire":
      return paths.hire(item.hireId);
    case "idle":
      return paths.employee(item.employeeId);
  }
}

function NeedsYouStrip({ items, canAct = true, across = null, here = null }: { items: NeedsYou[]; canAct?: boolean; across?: string | null; here?: string | null }) {
  const technical = useAppSelector((st) => st.ui.mode) === "technical";
  const phone = useViewport() === "phone";
  if (items.length === 0) {
    return (
      <p data-state="empty" className={cn("flex items-center gap-2 text-success-text", RISE, stagger(1))}>
        <Icon name="health" />
        {here ? `Nothing in ${here} needs you right now: no verdict, approval or hire waits here, and no one here is idle.` : "Nothing needs you right now: no verdict, approval or hire is waiting, and no one is idle."}
      </p>
    );
  }
  const cards = items.map((item) =>
    item.kind === "verdict" && item.verdict === "do-not-build" ? <RefusableVerdictCard key={item.id} item={item} technical={technical} /> : <NeedCard key={item.id} item={item} technical={technical} redLine={null} />,
  );
  // A phone says how many wait and what the first is, in one row; the list opens from it.
  if (phone) return <NeedsYouSummary items={items} canAct={canAct} across={across}>{cards}</NeedsYouSummary>;
  return <NeedsYouGrid cards={cards} across={across} />;
}

/** At most two full rows of three (three of two on a tablet), then "Show all": a long queue never pushes the chart off the page. */
const NEEDS_SHOWN = 6;

function NeedsYouGrid({ cards, across }: { cards: ReactNode[]; across: string | null }) {
  const [all, setAll] = useState(false);
  const more = cards.length > NEEDS_SHOWN;
  return (
    <section aria-label="Needs you" className={cn("flex flex-col gap-3", RISE, stagger(1))}>
      {across && <h2 data-needs-across="" className="text-sm font-semibold text-ink-muted">Needs you across {across}</h2>}
      {/* Cards in a row are one height (the grid stretches them), so a headline that wraps leaves no neighbour short. */}
      <ContentGrid equal className="gap-4 sm:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-3">
        {all || !more ? cards : cards.slice(0, NEEDS_SHOWN)}
      </ContentGrid>
      {more && (
        <button type="button" aria-expanded={all} onClick={() => setAll((x) => !x)} className={cn(ACTION_LINK, "min-h-touch self-start rounded-xs")}>
          {all ? "Show fewer" : `Show all ${cards.length}`}
        </button>
      )}
    </section>
  );
}

/** "2 verdicts, 1 approval, 1 hire": what waits, counted by kind. */
function waitingKinds(items: NeedsYou[]): string {
  const words: Record<NeedsYou["kind"], [string, string]> = {
    verdict: ["verdict", "verdicts"],
    approval: ["approval", "approvals"],
    hire: ["hire", "hires"],
    idle: ["idle employee", "idle employees"],
  };
  const counts = new Map<NeedsYou["kind"], number>();
  for (const i of items) counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${n} ${words[kind][n === 1 ? 0 : 1]}`).join(", ");
}

function NeedsYouSummary({ items, canAct, across, children }: { items: NeedsYou[]; canAct: boolean; across: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const first = items[0];
  return (
    <section aria-label="Needs you" className={cn(RISE, stagger(1))}>
      <button
        type="button"
        data-needs-summary=""
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-touch w-full items-center gap-3 rounded-md border border-attention-line bg-attention-tint px-4 py-3 text-left text-ink"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-attention-text font-display text-base font-bold text-primary-ink">{items.length}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          {/* Someone who cannot answer them is told what is waiting, not that it needs them (console-small 11). */}
          <span className="font-semibold">
            {canAct ? (items.length === 1 ? "1 thing needs you" : `${items.length} things need you`) : items.length === 1 ? "1 thing is waiting" : `${items.length} things are waiting`}
            {across && ` across ${across}`}
          </span>
          <span className="line-clamp-2 text-sm text-attention-deep">{first && items.length === 1 ? needLines(first).headline : capitalise(waitingKinds(items))}</span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-attention-text" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Needs you" description={items.length === 1 ? "1 thing waits for you" : `${items.length} things wait for you`}>
        <div className="flex flex-col gap-3">{children}</div>
      </Sheet>
    </section>
  );
}

/**
 * A do-not-build verdict may be a red-line refusal, which no one can overrule: only dropping or changing the idea is left
 * (VERD-06). The idea says which; until it is read, the card reads as any do-not-build verdict.
 */
function RefusableVerdictCard({ item, technical }: { item: Extract<NeedsYou, { kind: "verdict" }>; technical: boolean }) {
  const idea = useGetIdeaQuery(item.ideaId).data;
  return <NeedCard item={item} technical={technical} redLine={idea?.redLine ?? null} />;
}

function NeedCard({ item, technical, redLine }: { item: NeedsYou; technical: boolean; redLine: string | null }) {
  const style = redLine ? RED_LINE_STYLE : NEED_STYLE[item.kind];
  const lines = needLines(item, redLine);
  return (
    <Link
      href={needHref(item)}
      data-need={item.kind}
      className="flex flex-col gap-1.5 rounded-md border bg-surface px-5 py-4 text-ink shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-raised motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <Badge tone={style.tone} className="self-start">
        {style.badge}
      </Badge>
      {/* Three lines before a headline is cut, so a long one is read whole on touch, where there is no tooltip (small 13). */}
      <span className="line-clamp-3 break-words text-base font-semibold" title={lines.headline}>{lines.headline}</span>
      <span className="line-clamp-2 break-words text-ink-body">{lines.line}</span>
      {technical && lines.technical && <code className="break-all font-mono text-xs text-ink-muted">{lines.technical}</code>}
    </Link>
  );
}

type ChartView = "chart" | "org-chart" | "data-flow";

const VIEWS: { value: ChartView; label: string; short: string }[] = [
  { value: "chart", label: "The organisation", short: "Divisions" },
  { value: "org-chart", label: "Who works on what", short: "Who works" },
  { value: "data-flow", label: "How data flows", short: "Data flow" },
];

/** The living org chart, and the same organisation read as a graph: responsibility, and data. */
function ChartViews({ tree, selection, scoped, onSelect }: { tree: Tree; selection: Selection; scoped: boolean; onSelect: (s: Selection) => void }) {
  // Below the top the chart shows the place chosen and what is in it, and the tab says so (desktop 2, real-stack 13).
  const shown = useMemo(() => (scoped ? scopedTree(tree, selection) : tree), [scoped, tree, selection]);
  const placeKind = (selection.kind === "employee" ? (["organisation", "division", "project", "app"] as const)[selection.scope.split("/").length - 1] : selection.kind) ?? "organisation";
  const views = VIEWS.map((v) => (v.value === "chart" && scoped ? { ...v, label: `The ${placeKind}`, short: capitalise(placeKind) } : v));
  const [view, setView] = useState<ChartView>("chart");
  const phone = useViewport() === "phone";
  const head = useRef<HTMLDivElement>(null);
  // On a phone the views start far down the page (console-small 16): choosing one brings its tabs to the top, so what
  // changed is in view rather than a screen below.
  const [chosen, setChosen] = useState(0);
  const choose = (v: ChartView) => {
    setView(v);
    setChosen((n) => n + 1);
  };
  // Once the view chosen is drawn (the panel keeps a screen's height on a phone, so there is room to scroll to it).
  useEffect(() => {
    if (!phone || chosen === 0 || !head.current) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    head.current.scrollIntoView?.({ block: "start", behavior: reduced ? "auto" : "smooth" });
  }, [chosen, phone]);
  // The graphs ask at the level selected, which is always one the person holds a role at (ORG-19).
  const scope = selection.scope;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* One line on every screen: a phone says each view in a word or two, and keeps the whole name for screen readers. */}
      {/* The chart's header row: the three views, and adding a division as a quiet action at its end. */}
      <div ref={head} className="flex scroll-mt-4 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div role="tablist" aria-label="View" className="flex gap-1 rounded-xs bg-quiet p-1 max-sm:grid max-sm:w-full max-sm:grid-cols-3">
        {views.map((v) => (
          <button
            key={v.value}
            type="button"
            role="tab"
            id={`view-${v.value}`}
            aria-selected={view === v.value}
            aria-controls="chart-panel"
            onClick={() => choose(v.value)}
            aria-label={phone ? v.label : undefined}
            className={cn("min-h-touch rounded-xs px-3 text-sm transition-colors max-sm:px-1 sm:px-4", view === v.value ? "bg-surface font-semibold text-ink shadow-toggle" : "text-ink-muted hover:text-ink")}
          >
            {phone ? v.short : v.label}
          </button>
        ))}
      </div>
      {/* Adding a division belongs to the chart it adds to, not to the two readings of it (console-desktop 11). */}
      {view === "chart" && !scoped && <AddDivision tree={tree} />}
      </div>
      <div id="chart-panel" role="tabpanel" aria-labelledby={`view-${view}`} className="min-w-0 max-sm:min-h-screen">
        <ErrorBoundary name={views.find((v) => v.value === view)?.label ?? "The chart"} resetKey={view}>
          {view === "chart" ? (
            <OrgChart tree={shown} selection={selection} onSelect={onSelect} />
          ) : (
            <Suspense fallback={<Loading label="Loading the graph"><Skeleton className="h-64 rounded-md" /></Loading>}>
              <OntologyView scope={scope} view={view} />
            </Suspense>
          )}
        </ErrorBoundary>
      </div>
    </div>
  );
}

/** Signed in, with no role anywhere, after the first organisation exists: organisations are FrostAura's to set up (ORG-03). */
function NotInvited({ email }: { email: string | null }) {
  return (
    <Welcome label="No organisation yet" className={RISE} mark={<Icon name="organisation" tinted className="size-8" />} title="Organisations are set up by FrostAura">
      <p>
        {email ? `You are signed in as ${email}, ` : "You are signed in, "}but you hold no role in any organisation yet, and an organisation cannot be started here. FrostAura sets one up for each
        person it invites.
      </p>
      <p>If you were invited, sign in with the invitation code you were sent; if someone already works here, ask them to give you a role.</p>
    </Welcome>
  );
}

function FirstRun() {
  return (
    <Welcome
      label="Get started"
      className={RISE}
      mark={<img src="/brand/endgame-mark.svg" alt="" width={56} height={56} className="size-14 rounded-sm" />}
      title="Name your organisation, then describe your first idea."
      action={
        <Link href={paths.start()} className={buttonVariants()}>
          Start
        </Link>
      }
    >
      <p>Everything you make lives under it. Endgame researches the idea first, tells you plainly whether it is worth building, then builds and runs it.</p>
    </Welcome>
  );
}

/** The banner's card, and its header row: one look for the banner drawn from the tree and the one drawn before it. */
const BANNER = "flex flex-col gap-5 rounded-lg border bg-surface px-6 py-6 shadow-card max-sm:gap-4 max-sm:px-5 max-sm:py-5 sm:px-8";
const BANNER_HEAD = "flex items-start justify-between gap-x-6 gap-y-3";

/** Whether someone may start an idea, from their memberships alone (before the tree says it): a Builder or above anywhere here. */
function startsFromMemberships(me: { memberships: { organisationSlug: string; role: Parameters<typeof roleRank>[0] }[] } | undefined, slug: string): boolean {
  return !!me?.memberships.some((m) => m.organisationSlug === slug && roleRank(m.role) >= roleRank("builder"));
}

/**
 * Home while its tree is read, once the organisation is known: the banner with its name (and "New idea" for whoever may
 * start one), its figures and the chart as skeletons in their own places — never a page of shimmer (real-stack R8 #2).
 */
function SummaryFirst({ organisation, canStart }: { organisation: { name: string }; canStart: boolean }) {
  return (
    <>
      <section aria-label="Organisation" data-state="summary-first" className={BANNER}>
        <div data-org-head="" className={BANNER_HEAD}>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-eyebrow font-semibold uppercase text-ink-muted">Organisation</span>
            <h1 className={cn(TITLE, "break-words")}>{organisation.name}</h1>
          </div>
          {canStart && (
            <Link href={paths.start()} data-new-idea="" className={cn(buttonVariants(), "shrink-0")}>
              New idea
            </Link>
          )}
        </div>
        <Loading label={`Counting what is in ${organisation.name}`} className="grid grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-6">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-8 w-12" />
            </span>
          ))}
        </Loading>
      </section>
      <ChartSkeleton />
    </>
  );
}

/** The chart's place while it is drawn: its tabs' row and two divisions' worth of cards. */
function ChartSkeleton() {
  return (
    <Loading label="Drawing the organisation chart" className="flex flex-col gap-4">
      <Skeleton className="h-12 w-full max-w-md rounded-xs" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-4">
            <Skeleton className="h-20 rounded-md" />
            <Skeleton className="ml-wire h-40 rounded-md" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

function HomeSkeleton() {
  return (
    <Loading label="Loading the organisation" className="flex flex-col gap-6">
      <Skeleton className="h-40 rounded-lg" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Skeleton className="h-24 rounded-md" />
        <Skeleton className="h-24 rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-4">
            <Skeleton className="h-20 rounded-md" />
            <Skeleton className="ml-wire h-40 rounded-md" />
            <Skeleton className="ml-wire h-32 rounded-md" />
          </div>
        ))}
      </div>
    </Loading>
  );
}


/**
 * "Spent this month", said "Spent" where the page column is narrow (a phone, a tablet), where it was the one label of five that
 * wrapped and pushed its figure under its neighbours' (small 1, real 4).
 */
function SpentLabel() {
  return (
    <>
      <span className="page-medium:hidden">Spent</span>
      <span className="hidden page-medium:inline">Spent this month</span>
    </>
  );
}

/** What follows an empty organisation's first idea, laid out beside the way to it (desktop 11). */
const FIRST_STEPS = [
  { title: "Research", text: "Endgame looks at who already does it and whether it is worth building, and tells you plainly." },
  { title: "Your decision", text: "You read the verdict and choose to build it, change it or drop it; nothing is built without you." },
  { title: "Built and run", text: "It is placed in a division, planned, built, checked and published privately for you to try." },
];
