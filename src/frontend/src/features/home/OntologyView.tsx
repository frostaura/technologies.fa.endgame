import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Avatar } from "@/components/Avatar";
import { Link } from "@/components/Link";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { capitalise, plural } from "@/lib/format";
import { STANDING_ROLE } from "./treeModel";
import { NO_VALUE } from "@/components/ui/stat";
import { ACTION_LINK } from "@/components/ui/layout";
import { Updated } from "@/components/ui/page";
import { viewOf } from "@/lib/queryState";
import { useViewport } from "@/lib/useViewport";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useGetOntologyQuery } from "@/store/api";
import type { OntologyNode } from "@/store/types";
import { stack, useMasonry } from "./masonry";
import { cellSentence, flowOf, nodeName, nodeType, plainName, recordId, teamsOf, type Flow, type FlowCell, type Team, type Worker } from "./ontologyModel";

/**
 * The organisation read two ways (ONT-02, ONT-03). Neither is a node-and-line drawing: at real sizes
 * that was a tangle three reviews could not read. "Who works on what" is the people, team by team,
 * each a reporting tree with what each person works on; "How data flows" is a matrix of apps by the
 * services they use, each cell saying which way data travels and what it is. Both are plain HTML —
 * every word is real text at a readable size, wraps rather than being cut, and is read by a screen
 * reader as it is seen.
 */
export function OntologyView({ scope, view }: { scope: string; view: "org-chart" | "data-flow" }) {
  const query = useGetOntologyQuery({ scope, view });
  const state = viewOf(query);
  if (state.kind === "loading")
    return (
      <Loading label="Drawing the organisation" className="flex flex-col gap-3">
        <Skeleton className="h-6 w-80 max-w-full rounded-xs" />
        <Skeleton className="h-72 rounded-md" />
      </Loading>
    );
  if (state.kind === "failed") return <Failed title="The organisation graph could not be loaded" reason={state.reason} status={state.status} onRetry={() => void query.refetch()} />;
  const graph = state.data;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {state.stale && <Stale reason={state.stale.reason} />}
      {view === "org-chart" ? <WhoWorksOnWhat nodes={graph.nodes} edges={graph.edges} generatedAt={graph.generatedAt} /> : <DataFlow nodes={graph.nodes} edges={graph.edges} generatedAt={graph.generatedAt} />}
    </div>
  );
}

type Props = { nodes: OntologyNode[]; edges: { from: string; to: string; type: string; label: string | null }[]; generatedAt: string };

// ---------------------------------------------------------------------------------------------
// The key
// ---------------------------------------------------------------------------------------------

/** The key: one line per mark drawn below, each with the mark exactly as it is drawn there. */
function Key({ items, generatedAt }: { items: { mark: ReactNode; label: string }[]; generatedAt: string }) {
  return (
    <ul aria-label="Key" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-body">
      {items.map((i) => (
        <li key={i.label} data-key-item={i.label} className="flex items-center gap-2">
          {i.mark}
          {i.label}
        </li>
      ))}
      {/* When it was read, said as people say it, at the key's end (console-desktop 14, real-stack 17). */}
      <li className="ml-auto">
        <Updated at={generatedAt} />
      </li>
    </ul>
  );
}

/** Data the app sends to the service: an arrow out, in the accent. */
function SendsMark() {
  return (
    <svg aria-hidden data-mark="sends" viewBox="0 0 16 16" className="size-4 shrink-0">
      <circle cx="8" cy="8" r="7.25" className="fill-primary" />
      <path d="M4.5 8h6M8 5l3 3-3 3" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary-ink" />
    </svg>
  );
}

/** Data the service sends the app: an arrow in, in ink, outlined. */
function ReceivesMark() {
  return (
    <svg aria-hidden data-mark="receives" viewBox="0 0 16 16" className="size-4 shrink-0">
      <circle cx="8" cy="8" r="7" strokeWidth="1.5" className="fill-surface stroke-ink" />
      <path d="M11.5 8h-6M8 5L5 8l3 3" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-ink" />
    </svg>
  );
}

/** Relied on, with nothing said to travel: a hollow ring. */
function ReliesMark() {
  return (
    <svg aria-hidden data-mark="relies" viewBox="0 0 16 16" className="size-4 shrink-0">
      <circle cx="8" cy="8" r="5" strokeWidth="1.5" className="fill-surface stroke-ink-muted" />
    </svg>
  );
}

/** What a person works on: a short arrow from them to it. */
function WorksOnMark() {
  return (
    <svg aria-hidden data-mark="works-on" viewBox="0 0 16 16" className="size-4 shrink-0">
      <path d="M2 8h10M9 5l3 3-3 3" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-ink-muted" />
    </svg>
  );
}

/** Reporting to the person above: the rule a report is indented on, as drawn beside every team's reports. */
function ReportsMark() {
  return (
    <svg aria-hidden data-mark="reports-to" viewBox="0 0 16 16" className="size-4 shrink-0">
      <path d="M3 1v8.5h5" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="stroke-border-strong" />
      <circle cx="11.5" cy="9.5" r="3" className="fill-ink-muted" />
    </svg>
  );
}

/** At work right now: the accent dot, still when motion is reduced. */
function NowMark() {
  return <span aria-hidden data-mark="now" className="size-2.5 shrink-0 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />;
}

// ---------------------------------------------------------------------------------------------
// Who works on what
// ---------------------------------------------------------------------------------------------

function WhoWorksOnWhat({ nodes, edges, generatedAt }: Props) {
  const teams = teamsOf(nodes, edges);
  if (teams.length === 0)
    return (
      <Empty icon="employee" title="Nobody works on anything yet">
        Once employees are hired and given work, who works on what, and who reports to whom, appears here.
      </Empty>
    );
  const anyReports = teams.some((t) => t.heads.some((h) => h.reports.length > 0));
  const anyUnder = teams.some((t) => t.heads.some(function under(w: Worker): boolean {
    return w.reports.some((r) => r.under?.how === "works under" || under(r));
  }));
  const anyNow = teams.some((t) => t.heads.some(function busy(w: Worker): boolean {
    return w.working || w.reports.some(busy);
  }));
  return (
    <>
      <Key
        generatedAt={generatedAt}
        items={[
          { mark: <WorksOnMark />, label: "Works on" },
          ...(anyReports ? [{ mark: <ReportsMark />, label: anyUnder ? "Reports to, or works under, the person above" : "Reports to the person above" }] : []),
          ...(anyNow ? [{ mark: <NowMark />, label: "Working now" }] : []),
        ]}
      />
      <TeamColumns teams={teams} />
    </>
  );
}

/** A team card's narrowest, and the space between cards (20rem and 1rem). */
const CARD = 320;
const GAP = 16;

/** How tall a team will draw before it is measured: its header, and a row for each person in it. */
function teamEstimate(team: Team): number {
  return 64 + team.size * 64;
}

/**
 * The teams as columns, as many as the width holds (console-desktop 12): the first row is always the first teams, in the
 * organisation's order, and each after it hangs under the shortest column — the same masonry as the org chart.
 */
function TeamColumns({ teams }: { teams: Team[] }) {
  const key = (t: Team) => t.place?.id ?? t.kind;
  const { container, columns, measure, heightOf } = useMasonry(teams, key, teamEstimate, { min: CARD, gap: GAP, max: 4, shape: (t) => String(t.size) });
  const placed = new Map(stack(columns, heightOf, GAP).map((p) => [key(p.item), p] as const));
  return (
    <ul
      ref={container as RefObject<HTMLUListElement | null>}
      aria-label="Who works on what"
      data-columns={columns.length}
      className="grid min-w-0 items-start gap-x-4"
      style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, gridAutoRows: "1px" }}
    >
      {teams.map((t) => {
        const at = placed.get(key(t));
        return <TeamCard key={key(t)} team={t} measure={measure(key(t))} style={at ? { gridColumn: at.column + 1, gridRow: `${at.top + 1} / span ${at.height}` } : undefined} />;
      })}
    </ul>
  );
}

function TeamCard({ team, measure, style }: { team: Team; measure: (el: HTMLElement | null) => void; style?: CSSProperties }) {
  return (
    <li ref={measure} data-team={team.title} style={style} className="flex min-w-0 flex-col self-start rounded-md border bg-surface shadow-card">
      {/* The team's name first, as every card on the chart leads with its name; what it is and its size under it (console-small 19). */}
      <div className="flex flex-col gap-0.5 border-b px-4 py-3">
        <h3 className="break-words font-display text-base font-semibold text-ink">{team.title}</h3>
        <p className="text-sm text-ink-muted">
          {team.kind} · {team.size === 1 ? "1 person" : `${team.size} people`}
        </p>
      </div>
      <ul aria-label={`In ${team.title}`} className="flex flex-col px-4 py-2">
        {team.heads.map((w) => (
          <PersonRow key={w.node.id} worker={w} />
        ))}
      </ul>
    </li>
  );
}

function PersonRow({ worker }: { worker: Worker }) {
  const many = worker.count > 1;
  // Several alike contractors are one row: no one record to open.
  const href = many ? null : hrefFor(worker.node);
  const name = plainName(worker.node);
  const contractor = worker.node.type === "contractor";
  // One casing for a role wherever it shows (real-stack R8 #10): "Admin", as People says it, never "admin"; a standing hire
  // named for its job says so, as its chip does ("Security reviewer · Built in").
  const role = contractor || !worker.role ? null : worker.role.trim().toLowerCase() === name.trim().toLowerCase() ? STANDING_ROLE : capitalise(worker.role);
  // "Research contractor" already says what it is, and a member's card is "People who sign in": no "Person" beside the name.
  const kind = worker.node.type === "employee" || worker.node.type === "person" || name.toLowerCase().includes(nodeType(worker.node).toLowerCase()) ? null : nodeType(worker.node);
  return (
    <li data-person={name} className="flex min-w-0 flex-col">
      <div className="flex min-w-0 gap-3 py-2">
        <Avatar name={name} seed={contractor ? name : worker.node.id} size="sm" className="mt-0.5" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2">
            {href ? (
              <Link href={href} className={cn(ACTION_LINK, "break-words rounded-xs")}>
                {name}
              </Link>
            ) : (
              <span className="break-words font-semibold text-ink">{name}</span>
            )}
            {role && <span className="break-words text-sm text-ink-body">{role}</span>}
            {kind && <span className="text-sm text-ink-muted">{kind}</span>}
            {many && <span className="text-sm text-ink-muted">× {worker.count}</span>}
            {worker.working && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-primary-link">
                <NowMark />
                Working
              </span>
            )}
          </p>
          {worker.under && (
            <p className={cn("text-sm text-ink-muted", worker.under.how === "reports to" && "sr-only")}>
              {capitalFirst(worker.under.how)} {worker.under.name}
            </p>
          )}
          <ul aria-label={`What ${name} works on`} className="flex flex-col gap-1 text-sm text-ink-body">
            {worker.places.map((p) => (
              <li key={p.id} className="flex min-w-0 items-start gap-2">
                <span className="mt-0.5">
                  <WorksOnMark />
                </span>
                <span className="min-w-0 break-words">
                  <span className="sr-only">Works on </span>
                  <PlaceName node={p} />
                  <span className="text-ink-muted"> · {placeKind(p)}</span>
                </span>
              </li>
            ))}
            {worker.now.map((n) => (
              <li key={`${n.node.id}-${n.title}`} className="flex min-w-0 items-start gap-2 text-primary-link">
                <span className="flex size-4 shrink-0 items-center justify-center pt-1">
                  <NowMark />
                </span>
                <span className="min-w-0 break-words">
                  Now on {n.title}
                  <span className="text-ink-muted"> · <PlaceName node={n.node} /></span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {worker.reports.length > 0 && (
        <ul aria-label={`Under ${name}`} data-mark="reports-to" className="ml-4 flex flex-col border-l-2 border-border pl-4">
          {worker.reports.map((r) => (
            <PersonRow key={r.node.id} worker={r} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** "Division", "Project", "App"; the organisation as "Whole organisation". */
function placeKind(node: OntologyNode): string {
  return node.type === "organisation" ? "Whole organisation" : nodeType(node);
}

function PlaceName({ node }: { node: OntologyNode }) {
  const mode = useAppSelector((s) => s.ui.mode);
  const href = hrefFor(node);
  const name = nodeName(node, mode);
  if (!href) return <span className="font-medium text-ink">{name}</span>;
  return (
    <Link href={href} className={cn(ACTION_LINK, "rounded-xs")}>
      {name}
    </Link>
  );
}

// ---------------------------------------------------------------------------------------------
// How data flows
// ---------------------------------------------------------------------------------------------

/**
 * The matrix's least width: the app column, and each service's. Below it the matrix keeps its shape and scrolls sideways
 * inside its card rather than turning into one card per app that repeats every service (real-stack
 * R8 #11: five cards each saying Sign-in, Stored data and Health and traffic).
 */
const MATRIX = { app: 224, column: 128 } as const;

function DataFlow({ nodes, edges, generatedAt }: Props) {
  const mode = useAppSelector((s) => s.ui.mode);
  const phone = useViewport() === "phone";
  const flow = flowOf(nodes, edges, mode);
  if (flow.rows.length === 0)
    return (
      <Empty icon="incoming-data" title="No data flows yet">
        Once an app signs people in, sends mail, calls a model or receives data, the flow appears here.
      </Empty>
    );
  const all = flow.rows.flatMap((r) => Object.values(r.cells));
  const kinds: { mark: ReactNode; label: string }[] = [];
  if (all.some((c) => c.sends.length)) kinds.push({ mark: <SendsMark />, label: "The app sends it" });
  if (all.some((c) => c.receives.length)) kinds.push({ mark: <ReceivesMark />, label: "The app receives it" });
  if (all.some((c) => c.relies && !c.sends.length && !c.receives.length)) kinds.push({ mark: <ReliesMark />, label: "Relies on it; nothing travels" });
  return (
    <>
      <Key generatedAt={generatedAt} items={kinds} />
      <FlowBasis flow={flow} />
      {/* A phone reads it as one compact list, app by app; every wider screen as the one matrix, apps by services. */}
      <div className="min-w-0">{phone ? <FlowList flow={flow} /> : <FlowMatrix flow={flow} />}</div>
    </>
  );
}

/**
 * What the counts are counted over (real-stack 17): the apps that use a platform service, of every app here — the banner
 * counts them all, so one not built yet is named rather than silently missing.
 */
function FlowBasis({ flow }: { flow: Flow }) {
  const mode = useAppSelector((s) => s.ui.mode);
  const total = flow.rows.length + flow.unused.length;
  const names = flow.unused.map((n) => nodeName(n, mode));
  return (
    <p data-flow-basis="" className="max-w-prose text-sm text-ink-body">
      {flow.unused.length === 0
        ? total === 1 ? "The one app here uses a platform service." : `All ${total} apps here use a platform service.`
        : `${flow.rows.length} of ${plural(total, "app")} here use a platform service. ${names.length === 1 ? `${names[0]} uses none yet.` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} use none yet.`}`}
    </p>
  );
}

/** A cell's contents: each thing that travels on its own line, its mark before it. */
function CellLines({ cell }: { cell: FlowCell }) {
  if (!cell.sends.length && !cell.receives.length)
    return cell.relies ? (
      <span className="flex items-center gap-2 text-ink-muted">
        <ReliesMark />
        Relies on it
      </span>
    ) : null;
  return (
    <span className="flex flex-col gap-1">
      {cell.sends.map((s) => (
        <span key={`s-${s}`} className="flex items-start gap-2">
          <span className="pt-0.5">
            <SendsMark />
          </span>
          <span className="min-w-0 break-words">
            <span className="sr-only">Sends </span>
            {capitalFirst(s)}
          </span>
        </span>
      ))}
      {cell.receives.map((s) => (
        <span key={`r-${s}`} className="flex items-start gap-2">
          <span className="pt-0.5">
            <ReceivesMark />
          </span>
          <span className="min-w-0 break-words">
            <span className="sr-only">Receives </span>
            {capitalFirst(s)}
          </span>
        </span>
      ))}
    </span>
  );
}

function FlowMatrix({ flow }: { flow: Flow }) {
  const mode = useAppSelector((s) => s.ui.mode);
  // The cell the pointer rests on, or the keyboard has reached: its row and column are lit.
  const [at, setAt] = useState<{ r: number; c: number } | null>(null);
  const [focus, setFocus] = useState({ r: 0, c: 0 });
  const table = useRef<HTMLTableElement>(null);
  const move = (e: KeyboardEvent<HTMLTableElement>) => {
    const d = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = { r: Math.min(flow.rows.length - 1, Math.max(0, focus.r + (d[0] ?? 0))), c: Math.min(flow.columns.length - 1, Math.max(0, focus.c + (d[1] ?? 0))) };
    setFocus(next);
    setAt(next);
    table.current?.querySelector<HTMLElement>(`[data-cell="${next.r}-${next.c}"]`)?.focus();
  };
  // Counted over every app here, as the banner counts them: an app that uses none is still one of them.
  const total = flow.rows.length + flow.unused.length;
  const box = useRef<HTMLDivElement>(null);
  const narrow = useNarrowerThan(box, MATRIX.app + flow.columns.length * MATRIX.column);
  return (
    // Narrower than its least width, it scrolls sideways in its card (focusable then, so a keyboard scrolls it too); with the
    // room it is no scroll area at all, so nothing in it is clipped.
    <div
      ref={box}
      role="region"
      aria-label="How data flows, app by service"
      tabIndex={narrow ? 0 : undefined}
      data-scrolls={narrow ? "" : undefined}
      className={cn("min-w-0 rounded-md border bg-surface shadow-card", narrow && "overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary")}
    >
      <table ref={table} aria-label="How data flows" onKeyDown={move} onPointerLeave={() => setAt(null)} style={narrow ? { minWidth: MATRIX.app + flow.columns.length * MATRIX.column } : undefined} className="w-full table-fixed border-separate border-spacing-0 text-sm">
        <caption className="sr-only">Each app, the platform services it relies on, and what travels between them. Use the arrow keys to move between cells.</caption>
        <colgroup>
          <col className="w-44 lg:w-56" />
          {flow.columns.map((c) => (
            <col key={c.id} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="border-b px-4 py-3 text-left align-bottom font-medium text-ink-muted">
              App
            </th>
            {flow.columns.map((c, ci) => (
              <th key={c.id} scope="col" data-column={c.name} className={cn("border-b border-l px-4 py-3 text-left align-bottom transition-colors motion-reduce:transition-none", at?.c === ci && "bg-ground")}>
                <span className="block break-words font-semibold text-ink">{c.name}</span>
                <span className="block font-normal text-ink-muted">
                  {c.uses} of {total} {total === 1 ? "app" : "apps"}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {flow.rows.map((row, ri) => {
            const name = nodeName(row.app, mode);
            return (
              <tr key={row.app.id} data-row={name}>
                <th scope="row" className={cn("px-4 py-3 text-left align-top font-semibold transition-colors motion-reduce:transition-none", ri > 0 && "border-t", at?.r === ri && "bg-ground")}>
                  <AppName node={row.app} />
                </th>
                {flow.columns.map((c, ci) => {
                  const cell = row.cells[c.id];
                  const lit = at?.r === ri || at?.c === ci;
                  return (
                    <td
                      key={c.id}
                      data-cell={`${ri}-${ci}`}
                      tabIndex={focus.r === ri && focus.c === ci ? 0 : -1}
                      title={cell ? cellSentence(name, c.name, cell) : `${name} does not use ${c.name}.`}
                      onPointerEnter={() => setAt({ r: ri, c: ci })}
                      onFocus={() => {
                        setFocus({ r: ri, c: ci });
                        setAt({ r: ri, c: ci });
                      }}
                      onBlur={() => setAt(null)}
                      className={cn(
                        "border-l px-4 py-3 align-top text-ink-body outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary motion-reduce:transition-none",
                        ri > 0 && "border-t",
                        lit && "bg-ground",
                        at?.r === ri && at.c === ci && "bg-primary-tint",
                      )}
                    >
                      {cell ? (
                        <>
                          <span className="sr-only">{cellSentence(name, c.name, cell)}</span>
                          <span aria-hidden>
                            <CellLines cell={cell} />
                          </span>
                        </>
                      ) : (
                        <span className="text-ink-muted">
                          <span aria-hidden>{NO_VALUE}</span>
                          <span className="sr-only">Not used</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The phone's form: ONE card listing each app and what it uses, every line the service's name in a column of its own, then
 * the mark, then what travels — so the marks stand in one column down the card (small 5: right-aligned "mark + words" put the
 * marks at four places), and no service's card is repeated per app (real-stack R8 #11).
 */
function FlowList({ flow }: { flow: Flow }) {
  const mode = useAppSelector((s) => s.ui.mode);
  return (
    <ul aria-label="How data flows" className="flex flex-col divide-y rounded-md border bg-surface shadow-card">
      {flow.rows.map((row) => {
        const name = nodeName(row.app, mode);
        const used = flow.columns.filter((c) => row.cells[c.id]);
        return (
          <li key={row.app.id} data-row={name} className="flex min-w-0 flex-col gap-2 px-4 py-3">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 font-semibold">
              <AppName node={row.app} />
              <span className="text-sm font-normal text-ink-muted">{used.length === 1 ? "1 service" : `${used.length} services`}</span>
            </h3>
            <ul aria-label={`What ${name} uses`} className="flex flex-col gap-2 text-sm">
              {used.map((c) => {
                const cell = row.cells[c.id] as FlowCell;
                return (
                  <li key={c.id} data-flow-line="" className="flex min-w-0 items-start gap-3" title={cellSentence(name, c.name, cell)}>
                    <span className="sr-only">{cellSentence(name, c.name, cell)}</span>
                    <span aria-hidden data-flow-service="" className="w-28 shrink-0 break-words text-ink">
                      {c.name}
                    </span>
                    <span aria-hidden className="min-w-0 flex-1 text-ink-body">
                      <CellLines cell={cell} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

function AppName({ node }: { node: OntologyNode }) {
  const mode = useAppSelector((s) => s.ui.mode);
  return (
    <Link href={paths.app(recordId(node))} className={cn(ACTION_LINK, "break-words rounded-xs")}>
      {nodeName(node, mode)}
    </Link>
  );
}

// ---------------------------------------------------------------------------------------------

function hrefFor(node: OntologyNode): string | null {
  if (node.type === "employee" || node.type === "contractor") return paths.employee(recordId(node));
  if (node.type === "app") return paths.app(recordId(node));
  return null;
}

function capitalFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Whether an element's box is narrower than `least`, kept current: the one thing that makes the matrix a scroll area. */
function useNarrowerThan(ref: RefObject<HTMLElement | null>, least: number): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth > 0 && el.clientWidth < least));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, least]);
  return narrow;
}
