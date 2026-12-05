import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Archive, ChevronDown, ExternalLink, Plus } from "lucide-react";
import { useViewport } from "@/lib/useViewport";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Disclosure } from "@/components/Fold";
import { Bar } from "@/components/states";
import { Chip as ChipView, ChipRow, PersonChip } from "@/components/ui/chip";
import { NO_VALUE, Stat, StatRow } from "@/components/ui/stat";
import { ACTION_LINK } from "@/components/ui/layout";
import { treeSpendShown } from "@/lib/spend";
import { Badge } from "@/components/ui/badge";
import { useShowAll } from "@/components/ui/page";
import { buttonVariants } from "@/components/ui/button";
import { formatCredits, formatNumber, headlineCredits, percent, plural, timeAgo } from "@/lib/format";
import { effectiveRole, roleRank } from "@/lib/roles";
import { useGetAppQuery, useGetMeQuery } from "@/store/api";
import { useActiveOrganisation } from "@/lib/useActiveOrganisation";
import { RISE, stagger } from "@/lib/motion";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import type { Tree, TreeApp, TreeDivision, TreeProject, Worker } from "@/store/types";
import type { Selection } from "@/store/uiSlice";
import { isArchived } from "../tree/treeManage";
import { balancedCount, stack, useMasonry } from "./masonry";
import { activityLine, appChips, appNote, contractorsLabel, progressLine, saysSame, sharedNames, splitWorkers, stageChip, type Chip, workerLabel } from "./treeModel";

/** The names more than one person here goes by: their chips say where they work. */
const SharedNames = createContext<ReadonlySet<string>>(new Set());

/**
 * The chart's geometry. A division column is never narrower than 20 rem on a tablet (so it still takes two) nor 24 rem on a desktop (so a card's figures and names keep their room), and the
 * chart takes as many columns as its width holds, up to four.
 */
const COLUMN = { min: 384, tablet: 320, gap: 24, max: 4 } as const;
/** A division row's mark: its letter, or the archive's glyph on the row that folds the archived ones away (small 2). */
const DIVISION_TILE = "flex size-10 shrink-0 items-center justify-center rounded-xs max-sm:size-8";
/** How many of a division's projects the chart shows before "Show all". */
const PROJECTS_SHOWN = 6;

interface Props {
  tree: Tree;
  selection: Selection | null;
  onSelect: (selection: Selection) => void;
}

/** Where "Manage" goes for a node: the management screen, scoped to it, in the organisation being shown. */
function useManageHref(): (scope: string) => string {
  const active = useActiveOrganisation();
  const entered = active.entered ? active.organisation?.slug : undefined;
  return (scope) => paths.manage(scope, entered);
}

/** "Add a division", for an Admin or the Owner: the chart's header row carries it as a quiet action. */
export function AddDivision({ tree }: { tree: Tree }) {
  const manage = useManageHref();
  const me = useGetMeQuery(undefined);
  const org = tree.organisation;
  if (!org || roleRank(effectiveRole(tree, me.data, org.slug)) < roleRank("admin")) return null;
  return (
    <Link href={`${manage(org.slug)}&add=1`} className={buttonVariants({ variant: "quiet", size: "sm" })}>
      <Plus aria-hidden className="size-4" />
      Add a division
    </Link>
  );
}

/** A project card's own least width when a division lays its projects side by side. */
const PROJECT_MIN = 320;
/** The wire's indent before a division's projects (`ml-wire` + `pl-6`). */
const WIRE_INDENT = 56;

/** How many of a division's projects sit side by side in a column `width` wide: one, unless two or more fit. */
function projectColumns(width: number): number {
  return Math.max(1, Math.floor((width - WIRE_INDENT + 14) / (PROJECT_MIN + 14)));
}

/** How tall a project card will draw, before it is measured. */
function projectEstimate(p: TreeProject): number {
  return 120 + p.apps.length * 150 + (p.progress ? 70 : 0) + (p.workers.length > 0 ? 54 : 0);
}

/** How tall a division will draw, before it is measured: its header, and its projects in rows of `inner` side by side. */
function estimate(division: TreeDivision, inner = 1): number {
  const shown = division.projects.slice(0, PROJECTS_SHOWN);
  const across = Math.max(1, inner);
  let projects = 0;
  for (let i = 0; i < shown.length; i += across) projects += Math.max(...shown.slice(i, i + across).map(projectEstimate)) + 14;
  return 88 + (division.workers.length > 0 ? 54 : 0) + projects;
}

/**
 * Every level's spending this month as shown, by the one rule (`treeSpendShown`, ARCH-011): a division's figure is the sum of
 * what its projects show, and the organisation's the Credits page's (console-desktop 7 #37: 777 here, 776 there).
 */
const SpendShown = createContext<(level: { spend: { monthCredits: number } }) => number>((l) => l.spend.monthCredits);

export function OrgChart({ tree, selection, onSelect }: Props) {
  const org = tree.organisation;
  const spend = useMemo(() => treeSpendShown(tree).of, [tree]);
  const manage = useManageHref();
  const live = tree.divisions.filter((d) => !isArchived(d));
  const archived = tree.divisions.filter((d) => isArchived(d));
  const shared = useMemo(() => sharedNames(tree), [tree]);
  if (!org) return null;
  const draw = (division: TreeDivision, i: number, inner: number) => (
    <DivisionColumn key={division.id} division={division} orgSlug={org.slug} orgName={org.name} index={i} inner={inner} selection={selection} onSelect={onSelect} manage={manage} />
  );
  return (
    <SharedNames.Provider value={shared}>
    <SpendShown.Provider value={spend}>
    <div className="flex flex-col gap-6">
      <section aria-label="Organisation chart">
        {/* A lone division takes the whole width, its projects side by side, rather than leaving the rest of the page empty. */}
        {live.length === 1 && live[0] ? <Lone division={live[0]} draw={draw} /> : <Masonry divisions={live} draw={draw} />}
      </section>
      {archived.length > 0 && (
        <Disclosure
          title={`Archived (${archived.length})`}
          summary={archived.map((d) => d.name).join(", ")}
          tile={
            <span className={cn(DIVISION_TILE, "bg-quiet text-ink-muted")}>
              <Archive className="size-5 max-sm:size-4" />
            </span>
          }
        >
          <section aria-label="Archived divisions">
            <Masonry divisions={archived} draw={(d, i, inner) => draw(d, live.length + i, inner)} />
          </section>
        </Disclosure>
      )}
    </div>
    </SpendShown.Provider>
    </SharedNames.Provider>
  );
}

/** A lone division takes the whole width, its projects side by side in as many columns as fit. */
function Lone({ division, draw }: { division: TreeDivision; draw: (d: TreeDivision, i: number, inner: number) => ReactNode }) {
  const viewport = useViewport();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const inner = viewport === "phone" ? 1 : Math.max(2, Math.min(3, projectColumns(width)));
  return <div ref={ref}>{draw(division, 0, inner)}</div>;
}

/**
 * Divisions as columns: each stacks under whichever column is shortest, so no column leaves a hole and none runs on alone.
 * One grid, every division a direct child in reading order (a screen reader reads them as listed), placed into its column
 * and row; moving one between columns moves it rather than drawing it again.
 */
function Masonry({ divisions, draw }: { divisions: TreeDivision[]; draw: (d: TreeDivision, i: number, inner: number) => ReactNode }) {
  const viewport = useViewport();
  const { container, columns, measure, heightOf, width } = useMasonry(divisions, (d) => d.id, estimate, {
    min: viewport === "desktop" ? COLUMN.min : COLUMN.tablet,
    gap: COLUMN.gap,
    max: viewport === "phone" ? 1 : COLUMN.max,
    // What makes a division a different height for good: its projects and apps coming or going, not a line of live work.
    shape: (d) => `${d.workers.length}/${d.projects.map((p) => `${p.apps.length}${p.progress ? "w" : ""}`).join(".")}`,
    // As many columns as leave the least hole under the short ones: three divisions, one short, end together on two.
    choose: (most, w) => balancedCount(divisions, most, w, COLUMN.gap, (d, cw) => estimate(d, projectColumns(cw))),
  });
  const columnWidth = columns.length > 0 && width > 0 ? (width - COLUMN.gap * (columns.length - 1)) / columns.length : 0;
  const inner = viewport === "phone" ? 1 : projectColumns(columnWidth);
  const placed = new Map(stack(columns, heightOf, COLUMN.gap).map((p) => [p.item.id, p] as const));
  return (
    <div
      ref={container}
      data-columns={columns.length}
      className="grid items-start gap-x-6"
      style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, gridAutoRows: "1px" }}
    >
      {divisions.map((d, i) => {
        const at = placed.get(d.id);
        return (
          <div
            key={d.id}
            ref={measure(d.id)}
            data-chart-item=""
            data-column={at?.column ?? 0}
            className="min-w-0 self-start"
            style={at ? { gridColumn: at.column + 1, gridRow: `${at.top + 1} / span ${at.height}` } : undefined}
          >
            {draw(d, i, inner)}
          </div>
        );
      })}
    </div>
  );
}

function DivisionColumn({
  division,
  orgSlug,
  orgName,
  index,
  inner,
  selection,
  onSelect,
  manage,
}: {
  manage: (scope: string) => string;
  /** How many of its projects sit side by side: one hangs them off the wire, two or more lays them out in columns. */
  inner: number;
  division: TreeDivision;
  orgSlug: string;
  orgName: string;
  index: number;
  selection: Selection | null;
  onSelect: (s: Selection) => void;
}) {
  const spent = useContext(SpendShown);
  const scope = `${orgSlug}/${division.slug}`;
  const trail = [orgName, division.name];
  const selected = selection?.scope === scope && !selection.employeeId;
  const archived = isArchived(division);
  // A phone folds each division to its header, the first one open: the whole organisation reads in a screen or two.
  const phone = useViewport() === "phone";
  const [open, setOpen] = useState(index === 0);
  const folded = phone && !open;
  const bodyId = useId();
  const body = useRef<HTMLDivElement>(null);
  // Something inside asked to be shown (the academy pointing at a project in a folded division): open.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const reveal = () => setOpen(true);
    el.addEventListener("endgame:reveal", reveal);
    return () => el.removeEventListener("endgame:reveal", reveal);
  }, []);
  const projects = division.projects;
  // A division with many projects shows its first few on the chart and "Show all": one long division never strands the rest.
  const { shown, control } = useShowAll(projects, PROJECTS_SHOWN, "projects");
  const hasWorkers = division.workers.length > 0;
  // One card width on one grid in every division: a lone project keeps its column rather than stretching across the row to
  // twice its siblings' width, its figures in the left third of an empty panel (desktop 8).
  const across = Math.max(1, inner);
  return (
    <div className={cn("flex min-w-0 flex-col", RISE, stagger(index + 2))}>
      <div
        data-archived={archived || undefined}
        data-division-header=""
        className={cn(
          "relative flex items-center gap-3 rounded-md border bg-surface px-5 py-4 shadow-card max-sm:px-4 max-sm:py-3",
          archived && "bg-ground shadow-none",
          selected && "ring-2 ring-primary",
        )}
      >
        <button
          type="button"
          aria-pressed={selected}
          // A part the person holds no role in is drawn on the way to theirs, but is not theirs to open.
          disabled={division.role === null}
          title={division.role === null ? "You hold no role here" : division.name}
          onClick={() => onSelect({ scope, kind: "division", trail })}
          className="flex min-h-touch min-w-0 flex-1 items-center gap-3.5 rounded-xs text-left max-sm:gap-3 after:absolute after:inset-0 after:rounded-md disabled:cursor-default"
        >
          {/* The division's letter, in ink: one look for every division (ARCH-011's single accent). */}
          <span aria-hidden className={cn(DIVISION_TILE, "font-display text-lg font-bold max-sm:text-base", archived ? "bg-quiet text-ink-muted" : "bg-ink text-surface")}>
            {division.name.trim()[0]?.toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-col">
            {/* The meta wraps between its two facts rather than running under the Manage mark at 320 (small 3). */}
            <span className="flex min-w-0 flex-wrap gap-x-1 text-xs text-ink-muted">
              <span>{phone ? plural(division.projects.length, "project") : "Division"}</span>
              <span aria-hidden>·</span>
              <span className="whitespace-nowrap">{formatCredits(spent(division))}</span>
            </span>
            {/* Whole: two lines cut "Technologies and the…" with nothing on the row to read it by (small 3). Three lines at most where
                the row has a desktop's room (console-small 12); on a phone it wraps whole, beside its letter. */}
            <span data-division-name="" className="line-clamp-3 break-words max-sm:line-clamp-none font-display text-lg font-semibold leading-snug max-sm:text-base">
              {division.name}
            </span>
          </span>
        </button>
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          {archived && <Badge tone="neutral">Archived</Badge>}
          {division.role !== null && (
            // A phone says Manage with its mark, so the name keeps the row's width.
            <Link href={manage(scope)} aria-label={`Manage ${division.name}`} title="Manage" className={buttonVariants({ variant: "quiet", size: phone ? "icon" : "sm" })}>
              {phone ? <Icon name="organisation" className="size-5" /> : "Manage"}
            </Link>
          )}
          {phone && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              aria-label={open ? `Fold ${division.name}` : `Show what is in ${division.name}`}
              onClick={() => setOpen((x) => !x)}
              className="flex min-h-touch min-w-touch items-center justify-center rounded-xs text-ink-muted hover:bg-ground"
            >
              <ChevronDown aria-hidden className={cn("size-5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
            </button>
          )}
        </div>
      </div>
      <div id={bodyId} ref={body} data-fold-body="" className={folded ? "hidden" : "contents"}>
        {inner > 1 ? (
          <div className="ml-wire flex flex-col gap-3.5 border-l-2 border-border-strong pl-6 pt-4 max-sm:ml-4 max-sm:pl-3">
            {hasWorkers && <Workers workers={division.workers} scope={scope} trail={trail} selection={selection} onSelect={onSelect} />}
            {projects.length === 0 ? (
              <p data-state="empty" className="px-1 py-2 text-ink-muted">No projects in {division.name} yet.</p>
            ) : (
              // Side by side in rows, in reading order: each row's cards start on one line (real-stack R8 #6: a masonry's columns
              // left their tops 20–60 px apart and read "Lost and Found, Dive Trip Ready, Dive Seat Sheet" out of order), and each is
              // as tall as its own content, never stretched to its neighbour's height with a dead band at its foot (real-stack 20).
              // Every division's cards are one width, whatever how many it holds: a lone project is never stretched across the row.
              <div data-project-columns={across} className="grid items-start gap-3.5" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
                {shown.map((project) => (
                  <ProjectCard key={project.id} project={project} scope={`${scope}/${project.slug}`} trail={[...trail, project.name]} selection={selection} onSelect={onSelect} manage={manage} />
                ))}
              </div>
            )}
            {control}
          </div>
        ) : (
          // One wire per division: every project hangs off it with the same node, and it ends at the last one.
          <ol aria-label={`In ${division.name}`} className="ml-wire flex flex-col max-sm:ml-4">
            {hasWorkers && (
              <Branch at="chips" last={projects.length === 0}>
                <Workers workers={division.workers} scope={scope} trail={trail} selection={selection} onSelect={onSelect} />
              </Branch>
            )}
            {projects.length === 0 ? (
              <Branch at="chips" last>
                <p data-state="empty" className="flex min-h-touch items-center text-ink-muted">
                  No projects in {division.name} yet.
                </p>
              </Branch>
            ) : (
              shown.map((project, i) => (
                <Branch key={project.id} at="card" last={!control && i === shown.length - 1}>
                  <ProjectCard project={project} scope={`${scope}/${project.slug}`} trail={[...trail, project.name]} selection={selection} onSelect={onSelect} manage={manage} />
                </Branch>
              ))
            )}
            {control && (
              <Branch at="chips" last>
                {control}
              </Branch>
            )}
          </ol>
        )}
      </div>
    </div>
  );
}

/**
 * One thing hanging off a division's wire: the wire runs past it (or stops at it, the last), and a
 * node and a short stub join it at its first line — a card's title row, or a row of people.
 */
function Branch({ at, last, children }: { at: "card" | "chips"; last: boolean; children: ReactNode }) {
  return (
    <li data-branch={at} className="relative pl-6 pt-2.5 max-sm:pl-3">
      <span aria-hidden data-wire="" className={cn("absolute left-0 top-0 w-0.5 bg-border-strong", last ? (at === "card" ? "h-12" : "h-8") : "bottom-0")} />
      <span aria-hidden data-node="" className={cn("absolute -left-1 flex w-7 -translate-y-1/2 items-center max-sm:w-4", at === "card" ? "top-12" : "top-8")}>
        <span className="size-2.5 shrink-0 rounded-full bg-border-strong" />
        <span className="h-0.5 flex-1 bg-border-strong" />
      </span>
      {children}
    </li>
  );
}

function ProjectCard({ project, scope, trail, selection, onSelect, manage }: { project: TreeProject; scope: string; trail: string[]; selection: Selection | null; onSelect: (s: Selection) => void; manage: (scope: string) => string }) {
  const spent = useContext(SpendShown);
  const selected = selection?.scope === scope && !selection.employeeId;
  const archived = isArchived(project);
  const atVerdict = project.stage === "verdict";
  const workers = [...project.workers, ...project.apps.flatMap((a) => a.workers)];
  const unique = [...new Map(workers.map((w) => [w.id, w])).values()];
  const { employees, contractors } = splitWorkers(unique);
  // A paused project whose apps all say "Paused" on their own tiles says it there, not twice in one card (console-desktop 8).
  const allPaused = project.apps.length > 0 && project.apps.every((a) => appChips(a).some((c) => c.label === "Paused"));
  const showStage = (project.stage !== "live" || project.apps.length === 0) && !(project.stage === "paused" && allPaused);
  // A project that is one app of the same name: the app's row is the project's body, its name and spend said once.
  const only = project.apps.length === 1 ? project.apps[0] : undefined;
  const merged = !!only && only.name.trim().toLowerCase() === project.name.trim().toLowerCase() && only.spend.monthCredits === project.spend.monthCredits;
  const stage = stageChip(project.stage);
  const tag = archived ? <Badge tone="neutral">Archived</Badge> : showStage ? <Badge tone={stage.tone}>{stage.label}</Badge> : null;
  // One reason, said once at the project (console-desktop 59): when an app inside says the same thing ("Paused: …"), the
  // fuller of the two wordings stands for both, and the app's tile does not repeat it.
  const ownNote = project.note ?? project.notBuilt?.note ?? null;
  const echoed = ownNote ? project.apps.map((a) => appNote(a)).filter((n): n is string => !!n && saysSame(ownNote, n)) : [];
  const projectNote = ownNote ? [ownNote, ...echoed].reduce((a, b) => (b.length > a.length ? b : a)) : null;

  return (
    <article
      aria-label={project.name}
      className={cn(
        "relative flex h-full flex-col gap-3 rounded-md px-5 py-4 transition duration-200 motion-reduce:transition-none max-sm:px-4",
        archived ? "border bg-ground" : "border bg-surface shadow-card hover:-translate-y-0.5 hover:shadow-raised motion-reduce:hover:translate-y-0",
        selected && "ring-2 ring-primary",
      )}
    >
      {/* Every card's head is the same two lines: its name and Manage, then its stage and its spend. */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={selected}
            disabled={project.role === null}
            title={project.role === null ? "You hold no role here" : project.name}
            onClick={() => onSelect({ scope, kind: "project", trail })}
            className="min-h-touch min-w-0 rounded-xs text-left text-base font-semibold leading-snug after:absolute after:inset-0 after:rounded-md disabled:cursor-default"
          >
            <span className="line-clamp-2 break-words">{project.name}</span>
          </button>
          {project.role !== null && (
            // A project that is one app manages it on the app's own page, where its name, running and sharing are set.
            <Link href={merged && only ? paths.app(only.id) : manage(scope)} aria-label={`Manage ${project.name}`} className={cn(buttonVariants({ variant: "quiet", size: "sm" }), "relative z-10 shrink-0")}>
              Manage
            </Link>
          )}
        </div>
        {(tag || !merged) && (
          <div className="relative z-10 flex flex-wrap items-center gap-x-2 gap-y-1">
            {tag}
            {!merged && <span className="text-sm text-ink-muted">{headlineCredits(spent(project))} this month</span>}
          </div>
        )}
      </div>

      {/* With one app the reason is said inside its panel, so sibling cards' panels start on one line (desktop 10). */}
      {projectNote && project.apps.length !== 1 && <p className="text-ink-body">{projectNote}</p>}

      {project.progress && (
        <div className="relative flex flex-col gap-2">
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
            <span className="font-medium">{progressLine(project.progress)}</span>
            <span className="text-ink-muted">
              {/* Never "0 of an estimated 0" (R2-9): no estimate yet reads as what has been spent. */}
              {project.progress.estimatedCredits !== null && project.progress.estimatedCredits > 0
                ? `${formatNumber(project.progress.spentCredits)} of an estimated ${formatCredits(project.progress.estimatedCredits)}`
                : `${formatCredits(project.progress.spentCredits)} so far`}
            </span>
          </div>
          {project.progress.of > 0 && <Bar live className="h-2.5" value={percent(project.progress.done ?? project.progress.step, project.progress.of)} label={progressLine(project.progress)} />}
          <Link href={paths.run(project.progress.runId)} className={cn(ACTION_LINK, "relative z-10 flex min-h-touch items-center self-start")}>
            Watch the work
          </Link>
        </div>
      )}

      {atVerdict && project.ideaId && (
        <Link href={paths.idea(project.ideaId)} className={cn(ACTION_LINK, "relative z-10 flex min-h-touch items-center self-start")}>
          Read the verdict
        </Link>
      )}

      {project.apps.length > 0 && (
        <ul aria-label={`Apps in ${project.name}`} className="relative flex flex-col gap-2">
          {project.apps.map((app) => (
            <AppRow key={app.id} app={app} merged={merged} saidAbove={!!projectNote && saysSame(projectNote, appNote(app))} projectNote={project.apps.length === 1 ? projectNote : null} />
          ))}
        </ul>
      )}

      {/* The people strip ends the card: in a row of cards side by side it sits on one line at their feet (real-stack 14). */}
      {(employees.length > 0 || contractors) && (
        <div className="mt-auto">
          <Workers workers={unique} scope={scope} trail={trail} selection={selection} onSelect={onSelect} />
        </div>
      )}
    </article>
  );
}

function AppRow({ app, merged, saidAbove, projectNote = null }: { app: TreeApp; merged: boolean; saidAbove: boolean; projectNote?: string | null }) {
  const spent = useContext(SpendShown);
  const archived = isArchived(app);
  const chips: Chip[] = archived ? [{ label: "Archived", tone: "neutral" }] : appChips(app);
  const unmeasured = app.visitsToday === null && !app.lastVisitAt;
  // Never built: its tag says so ("Not built yet"), and there is nothing to open (console-desktop 10).
  const unbuilt = !archived && chips.some((c) => c.label.startsWith("Not built"));
  // Why it is paused is said once: by its project, when the project says it (console-desktop 59).
  const note = projectNote ?? (archived || saidAbove ? null : appNote(app));
  return (
    // On a phone the app sits in its project's card under a rule, not in a grey panel of its own: four containers deep left a
    // project's words a sliver of the screen (small 15).
    <li data-app-tile="" className="flex flex-col gap-2.5 rounded-sm bg-ground px-4 py-3 max-sm:rounded-none max-sm:border-t max-sm:bg-transparent max-sm:px-0 max-sm:pb-0">
      {!merged && (
        // Several apps in one project: each says its name, which is the way to its own page.
        <Link href={paths.app(app.id)} className="relative z-10 flex min-h-touch min-w-0 items-center gap-2 self-start rounded-xs font-semibold text-ink hover:text-primary-hover">
          <Icon name="app" className="size-4 shrink-0" />
          <span className="min-w-0 break-words">{app.name}</span>
        </Link>
      )}
      {/* Its tags on one line, the rest folded into "+n": never a column of one tag a row (console-desktop 2). */}
      <ChipRow line>
        {chips.map((c) => (
          <Badge key={c.label} tone={c.tone}>
            {c.label}
          </Badge>
        ))}
      </ChipRow>
      {note && <p className="text-sm text-ink-body">{note}</p>}
      {/*
        Two figures side by side and kept together (console-desktop 5), each with a label and a caption so the values sit
        level at every width (real-stack 15). Null visits means nothing has been measured yet: unknown, never zero — "—",
        with why under it.
      */}
      <StatRow cols={2} className="max-w-sm">
        <Stat
          plain
          label="Visits"
          value={app.visitsToday !== null ? formatNumber(app.visitsToday) : app.lastVisitAt ? timeAgo(app.lastVisitAt) : NO_VALUE}
          tone={unmeasured ? "muted" : "ink"}
          caption={unmeasured ? "Not measured" : app.visitsToday !== null ? "Today" : "Last visit"}
        />
        <Stat plain label="Credits" value={formatNumber(spent(app))} caption="This month" />
      </StatRow>
      {!archived && !unbuilt && <OpenHostedApp id={app.id} name={app.name} />}
    </li>
  );
}

/**
 * "Open the app" opens the app itself, at its own address, in a new tab — what the words say (its page is the card's
 * Manage, or its name). The address is the app's own record's; until it is read the row keeps its place.
 */
function OpenHostedApp({ id, name }: { id: string; name: string }) {
  const detail = useGetAppQuery(id).data;
  const address = detail ? (detail.addresses.subdomain ?? detail.addresses.path) : null;
  return (
    <div data-app-open="" className="relative z-10 flex min-h-touch items-center">
      {address && (
        <a href={address} target="_blank" rel="noreferrer noopener" title={`Open ${name} at ${address}`} className={cn(ACTION_LINK, "inline-flex min-h-touch items-center gap-1.5 text-sm")}>
          Open the app
          <ExternalLink aria-hidden className="size-3.5" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </div>
  );
}

/** Three dots that rise in turn: someone is at work. */
function WorkingDots() {
  return (
    <span aria-hidden className="flex shrink-0 gap-1">
      <span className="size-1.5 animate-bob rounded-full bg-primary motion-reduce:animate-none" />
      <span className="size-1.5 animate-bob rounded-full bg-primary animate-delay-1 motion-reduce:animate-none" />
      <span className="size-1.5 animate-bob rounded-full bg-primary animate-delay-2 motion-reduce:animate-none" />
    </span>
  );
}

/**
 * The people on a node: each employee as a chip, with what it is doing now; contractors as one
 * spinning chip, since they are a burst and not a roster. Selecting a chip scopes the conversation
 * to that employee.
 */
export function Workers({ workers, scope, trail, selection, onSelect }: { workers: Worker[]; scope: string; trail: string[]; selection: Selection | null; onSelect: (s: Selection) => void }) {
  const { employees, contractors } = splitWorkers(workers);
  const busy = employees.filter((w) => w.activity && w.status !== "paused");
  return (
    <div className="relative flex flex-col gap-2">
      {/* One centre line for a person and the contractors beside them, whatever each chip's height (console-desktop 9). */}
      <div className="flex flex-wrap items-center gap-2">
        {employees.map((w) => (
          <WorkerChip key={w.id} worker={w} place={trail[trail.length - 1]} selected={selection?.employeeId === w.id && selection.scope === scope} onSelect={() => onSelect({ scope, kind: "employee", trail: [...trail, w.name], employeeId: w.id })} />
        ))}
        {contractors && (
          <ChipView className="touch:min-h-touch" icon={<span aria-hidden className="size-3 shrink-0 animate-spin rounded-full border-2 border-border-strong border-t-primary motion-reduce:animate-none" />}>
            {contractorsLabel(contractors)}
          </ChipView>
        )}
      </div>
      {busy.map((w) => (
        <span key={w.id} className="flex items-center gap-2 text-sm text-ink-muted">
          <WorkingDots />
          {activityLine(w.name, w.activity ?? "")}
        </span>
      ))}
    </div>
  );
}

function WorkerChip({ worker, place, selected, onSelect }: { worker: Worker; place?: string; selected: boolean; onSelect: () => void }) {
  // Two people of one name say where each works (console-desktop: every project's Theo).
  const shared = useContext(SharedNames).has(worker.name);
  // Their state beside the chip, not inside it, so it never cuts their role short ("Ruth · Software e…", console-desktop 58).
  const status =
    worker.status === "paused" || worker.idle ? (
      <>
        {worker.status === "paused" && <Badge tone="warn">Paused</Badge>}
        {worker.idle && <Badge tone="neutral">Nothing to do</Badge>}
      </>
    ) : undefined;
  return (
    <PersonChip
      name={worker.name}
      id={worker.id}
      label={workerLabel(worker)}
      place={shared ? place : undefined}
      selected={selected}
      onSelect={onSelect}
      title={worker.activity ?? undefined}
      after={worker.activity ? <span className="sr-only">, working: {worker.activity}</span> : undefined}
      status={status}
    />
  );
}
