import { useState, type ReactNode } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { TITLE } from "@/components/ui/page";
import { RISE } from "@/lib/motion";
import { viewOf } from "@/lib/queryState";
import { effectiveRole, roleRank } from "@/lib/roles";
import { navigate, paths, useLocation } from "@/lib/router";
import { useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useGetAppQuery, useGetMeQuery, type TreeArg } from "@/store/api";
import type { ManagedLevel, MemberRole } from "@/store/types";
import { CardNotesProvider } from "@/components/CardNotes";
import { ChevronRight } from "lucide-react";
import { useViewport } from "@/lib/useViewport";
import { AppShell } from "../shell/AppShell";
import { ContextPanel } from "./ContextPanel";
import { ArchiveNode, CreateChild, DeleteNode, RenameNode } from "./NodeControls";
import { LEVEL_NAME, childLevel, flatten, may, nodeAt, outlineRows, whoMay, type ManagedNode } from "./treeManage";
import { appHolds } from "../apps/appModel";

/**
 * The outline's levels, 24 px apart (console-desktop 12): each row's padding, and the guide drawn under each ancestor's
 * icon (its centre: the ancestor's padding plus half the 16 px icon) so a level reads as hanging from the one above.
 */
const INDENT: Record<number, string> = { 0: "pl-2", 1: "pl-8", 2: "pl-14", 3: "pl-20" };
const GUIDE: Record<number, string> = { 1: "left-4", 2: "left-10", 3: "left-16" };
const ICON = { organisation: "organisation", division: "division", project: "project", app: "app" } as const;

/**
 * Managing the organisation (TREE-02 to TREE-12, ORG-14): its divisions, projects and apps as one
 * outline, and for the one chosen its name, what it is, what can be added beneath it, and archiving or
 * deleting it. Each control is offered only to the role the control plane asks for; anyone else reads
 * who may.
 */
export function ManageView() {
  const active = useActiveOrganisation();
  const me = useGetMeQuery(undefined);
  const query = useActiveTree();
  const arg: TreeArg = undefined;
  const view = viewOf(query);
  const { search } = useLocation();
  const nodes = view.kind === "loaded" ? flatten(view.data) : [];
  const org = active.organisation;
  const asked = search.get("scope");
  const selected = nodeAt(nodes, asked ?? "") ?? nodes[0] ?? null;
  const entered = active.entered ? org?.slug : undefined;
  const roleOf = (scope: string): MemberRole | null => effectiveRole(query.data, me.data, scope);
  const nameOf = (path: string) => nodeAt(nodes, path)?.name ?? path.split("/").pop() ?? path;
  // A phone takes two steps: the outline alone, then the part chosen (a page of its own, so Back returns to the outline).
  const phone = useViewport() === "phone";
  const select = (scope: string) => navigate(paths.manage(scope, entered), { replace: !phone });
  const outlineHref = `/tree${entered ? `?organisation=${encodeURIComponent(entered)}` : ""}`;

  const step: "both" | "outline" | "part" = !phone ? "both" : asked ? "part" : "outline";

  return (
    <AppShell
      // One hierarchy on every page (console-desktop 8 #13): the levels down to the part chosen, each opening its own level
      // (the shell's trail from `scope`), then "Manage" — never "Organisation / Manage / Division", a trail that changes
      // shape as you go down it. On a phone a part is a page under Manage, so its header's way back reads "Manage" (small 29).
      scope={step === "both" && selected && selected.level !== "organisation" ? selected.scope : undefined}
      crumbs={[
        ...(org ? [{ label: org.name, href: entered ? paths.homeOf(entered) : paths.home() }] : []),
        ...(selected && step === "part" ? [{ label: "Manage", href: outlineHref }, { label: selected.level === "organisation" ? "Whole organisation" : selected.name }] : [{ label: "Manage" }]),
      ]}
    >
      {/* The title names the part being managed (console-small 25); the organisation's introduction only where the whole is in view. */}
      <div className={cn("flex flex-col gap-2", RISE)}>
        <h1 className={cn(TITLE, "break-words")}>{!org ? "Manage the organisation" : step !== "outline" && selected ? `Manage ${selected.name}` : `Manage ${view.kind === "loaded" ? (view.data.organisation?.name ?? org.name) : org.name}`}</h1>
        {(step === "outline" || (step === "both" && selected?.level === "organisation")) && (
          <p className="max-w-prose text-ink-body">Add divisions, projects and apps, rename them, say what each one is, and archive what you no longer use. A part&rsquo;s address is set when it is made and never changes.</p>
        )}
      </div>

      {!org && !active.isLoading && (
        <Empty icon="organisation" title="There is no organisation to manage yet" action={<Link href={paths.start()} className={buttonVariants()}>Name your organisation</Link>}>
          Name your organisation, and its divisions, projects and apps are managed here.
        </Empty>
      )}
      {/* The organisation is known before its tree (real-stack R8 #2): the outline opens on its name, and only the rows under
          it wait — never a page of shimmer. */}
      {org && view.kind === "loading" ? (
        <div data-state="summary-first" className="flex flex-col gap-6 md:flex-row md:items-start">
          <nav aria-label="Every part of the organisation" className="flex flex-col rounded-md border bg-surface p-2 shadow-card md:w-72 md:shrink-0 lg:w-aside 3xl:w-aside-wide">
            <span className="flex min-h-touch items-center gap-2.5 bg-primary-tint py-2.5 pl-2 pr-3 font-semibold">
              <Icon name="organisation" className="size-4 shrink-0 text-ink-body" />
              <span className="min-w-0 flex-1 break-words">{org.name}</span>
            </span>
            <Loading label={`Loading what is in ${org.name}`} className="flex flex-col gap-3 py-3 pl-8 pr-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-5 w-40 max-w-full" />
              ))}
            </Loading>
          </nav>
          <Skeleton className="h-80 rounded-md md:flex-1" />
        </div>
      ) : (
        active.isLoading && (
          <Loading label="Loading the organisation" className="flex flex-col gap-6 lg:flex-row">
            <Skeleton className="h-80 rounded-md lg:w-aside 3xl:w-aside-wide" />
            <Skeleton className="h-80 rounded-md lg:flex-1" />
          </Loading>
        )
      )}
      {org && view.kind === "failed" && <Failed title="The organisation could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && selected && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {/* Two panes: the outline, as wide as a side panel, and the part chosen filling the rest. */}
          {/* From a portrait tablet up (console-small 35): the outline narrower there, a side panel's width from 1024. */}
          <div className="flex flex-col gap-6 md:flex-row md:items-start">
            {step !== "part" && <Outline nodes={nodes} selected={step === "outline" ? "" : selected.scope} onSelect={select} />}
            {/* On a phone a part's way back to the outline is its header's ("‹ Manage"): one back control, never two (console-small 11). */}
            {step !== "outline" && (
              <ErrorBoundary name="The part chosen" resetKey={selected.scope}>
                <NodePanel
                  key={selected.scope}
                  node={selected}
                  nodes={nodes}
                  role={roleOf(selected.scope)}
                  tree={arg}
                  onSelect={select}
                  startAdding={search.get("add") === "1"}
                  context={
                    <ErrorBoundary name="What this is" resetKey={selected.scope}>
                      <ContextPanel key={selected.scope} scope={selected.scope} name={selected.name} level={selected.level} canWrite={roleRank(roleOf(selected.scope)) >= roleRank("builder")} nameOf={nameOf} />
                    </ErrorBoundary>
                  }
                />
              </ErrorBoundary>
            )}
          </div>
        </>
      )}
    </AppShell>
  );
}

function Outline({ nodes, selected, onSelect }: { nodes: ManagedNode[]; selected: string; onSelect: (scope: string) => void }) {
  const rows = outlineRows(nodes);
  // It stays in view beside a long part, as a side panel does (console-desktop 6 #8, still there in round seven): a tree
  // taller than the screen under the header scrolls INSIDE its card rather than scrolling away with the page, so no part
  // of it is ever out of reach and the outline never leaves the screen.
  return (
    <div className="md:sticky md:top-chrome md:-mt-6 md:flex md:max-h-dock md:w-72 md:shrink-0 md:flex-col md:pb-6 md:pt-6 lg:w-aside 3xl:w-aside-wide">
      <nav aria-label="Every part of the organisation" className="flex flex-col overflow-hidden rounded-md border bg-surface p-2 shadow-card md:min-h-0 md:overflow-y-auto md:overscroll-contain">
      <ul className="flex flex-col">
        {rows.map(({ node: n, app }, i) => {
          const current = n.scope === selected || app?.scope === selected;
          return (
          <li key={n.scope}>
            <button
              type="button"
              aria-current={current ? "true" : undefined}
              onClick={() => onSelect(n.scope)}
              className={cn(
                "relative flex min-h-touch w-full items-start gap-2.5 py-2.5 pr-3 text-left transition-colors hover:bg-primary-tint",
                INDENT[n.depth] ?? INDENT[3],
                current && "bg-primary-tint font-semibold",
                n.archived && "text-ink-muted",
              )}
            >
              {/* A level's guide runs on while the rows below still hang from it, and stops at the middle of its last (real-stack 35). */}
              {Array.from({ length: Math.min(n.depth, 3) }, (_, g) => (
                <span key={g} aria-hidden data-guide="" className={cn("absolute top-0 w-px bg-border", (rows[i + 1]?.node.depth ?? 0) > g ? "bottom-0" : "h-1/2", GUIDE[g + 1])} />
              ))}
              {/* The icon keeps to the name's first line when a long name wraps (console-desktop 12). */}
              <Icon name={ICON[n.level]} className={cn("mt-0.5 size-4 shrink-0", n.archived ? "text-ink-muted" : "text-ink-body")} />
              {/* Names are never cut: a long one wraps under itself. */}
              <span className="min-w-0 flex-1 break-words">{n.name}</span>
              {/* An app that shares its project's name is folded into the project's row, which says it holds it (real-stack R8 #36);
                  an app on a row of its own says which of the two it is (console-desktop 12, real-stack 52). */}
              {!n.archived && (app || n.level === "app") && <span data-outline-kind="" className="shrink-0 pt-0.5 text-xs text-ink-muted">{app ? "Project and app" : "App"}</span>}
              {n.archived && <Badge tone="neutral">Archived</Badge>}
              <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted sm:hidden" />
            </button>
          </li>
          );
        })}
      </ul>
      </nav>
    </div>
  );
}

function NodePanel({
  node,
  nodes,
  role,
  tree,
  onSelect,
  startAdding,
  context,
}: {
  node: ManagedNode;
  nodes: ManagedNode[];
  role: MemberRole | null;
  tree: TreeArg;
  onSelect: (scope: string) => void;
  startAdding: boolean;
  context: ReactNode;
}) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [adding, setAdding] = useState(startAdding);
  const child = childLevel(node.level);
  const managed = node.level !== "organisation" ? (node.level as ManagedLevel) : null;
  const app = useGetAppQuery(node.id, { skip: node.level !== "app" || !node.archived });
  const published = app.data ? app.data.version !== null || app.data.publishedAt !== null : false;
  const children = nodes.filter((n) => n.parent === node.scope);
  const parent = node.parent ? nodeAt(nodes, node.parent) : null;

  // One message at a time in the panel (D37): renaming, archiving and deleting replace each other's note.
  return (
    <CardNotesProvider>
      <section aria-label={`${LEVEL_NAME[node.level]}: ${node.name}`} className="flex min-w-0 flex-1 flex-col gap-6 rounded-md border bg-surface px-6 py-6 shadow-card max-sm:px-4 max-sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            {/* Its state sits beside what it is, in the same place at every level (console-small 27). */}
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-eyebrow font-semibold uppercase text-ink-muted">
                {/* Where it sits, with what that place is: "App in the Compressor Service Log project", never "App in Compressor
                    Service Log" over a title of the same words (real-stack R8 #36). */}
                {LEVEL_NAME[node.level]}
                {parent ? (parent.level === "organisation" ? ` in ${parent.name}` : ` in the ${parent.name} ${parent.level}`) : ""}
              </span>
              {node.archived ? <Badge tone="neutral">Archived</Badge> : <Badge tone="good">Active</Badge>}
            </span>
            <h2 className="break-words font-display text-2xl font-semibold">{node.name}</h2>
            {/* Where people open an app, never the slug path it is filed under (real-stack 8 #35); a division or a project is not
                opened at an address of its own, so it shows none. */}
            {node.level === "app" && node.address ? (
              <span className="text-sm text-ink-muted">
                Its address: <AddressPath path={node.address} />
              </span>
            ) : node.level === "organisation" ? (
              <span className="text-sm text-ink-muted">
                Its address: <AddressPath path={node.scope} />
              </span>
            ) : null}
            {technical && <code className="break-all font-mono text-xs text-ink-muted">{node.id}</code>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {node.level === "app" && (
              <Link href={paths.app(node.id)} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                The app&rsquo;s page
              </Link>
            )}
          </div>
        </div>

        {/* What it is called and holds, and archiving it; beside them at wide sizes (under them on narrower ones), what it is. */}
        <div className="grid grid-cols-1 items-start gap-x-10 gap-y-6 2xl:grid-cols-2">
          <div className="flex min-w-0 flex-col divide-y">
            <section aria-labelledby={`${node.scope}-name`} className="flex flex-col gap-3 py-6 first:pt-0 last:pb-0">
              <h3 id={`${node.scope}-name`} className={SUB}>
                Its name
              </h3>
              {may("rename", node.level, role) ? (
                <RenameNode level={managed ?? "organisation"} id={node.id} name={node.name} slug={node.slug} tree={tree} />
              ) : (
                <p className="text-sm text-ink-muted">{capital(whoMay("rename", node.level))} renames {node.level === "organisation" ? "the organisation" : `${article(node.level)} ${node.level}`}.</p>
              )}
            </section>

            {child && (
              <section aria-labelledby={`${node.scope}-in`} className="flex flex-col gap-3 py-6 first:pt-0 last:pb-0">
                <h3 id={`${node.scope}-in`} className={SUB}>
                  What is in it
                </h3>
                {children.length === 0 ? (
                  <p data-state="empty" className="text-sm text-ink-muted">
                    No {plural(child)} in {node.name} yet.
                  </p>
                ) : (
                  <ul aria-label={`In ${node.name}`} className="flex flex-col divide-y rounded-sm border">
                    {children.map((c) => (
                      <li key={c.scope}>
                        <button type="button" onClick={() => onSelect(c.scope)} className={cn("flex min-h-touch w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-ground", c.archived && "text-ink-muted")}>
                          <Icon name={ICON[c.level]} className="size-4 shrink-0 text-ink-muted" />
                          <span className="min-w-0 flex-1 break-words">{c.name}</span>
                          {c.archived && <Badge tone="neutral">Archived</Badge>}
                          <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {may("create", node.level, role) ? (
                  adding ? (
                    <CreateChild level={child} parent={node.scope} parentName={node.name} onCancel={() => setAdding(false)} onCreated={(made) => onSelect(made.path)} />
                  ) : (
                    <Button size="sm" variant="secondary" className="self-start" onClick={() => setAdding(true)}>
                      Add {article(child)} {child}
                    </Button>
                  )
                ) : (
                  <p className="text-sm text-ink-muted">
                    {capital(whoMay("create", node.level))} adds {article(child)} {child} here.
                  </p>
                )}
              </section>
            )}

          </div>
          <div className="min-w-0 border-t pt-6 2xl:border-l 2xl:border-t-0 2xl:pl-10 2xl:pt-0">{context}</div>
        </div>
        {/* Archiving and deleting end the card, after what it is (console-desktop 6 #12), never between its name and its words. */}
        {managed && (
          <section aria-labelledby={`${node.scope}-archive`} className="flex flex-col gap-3 border-t pt-6">
            <h3 id={`${node.scope}-archive`} className={SUB}>
              Archive or delete
            </h3>
            {/* Archive and delete side by side, as on an app's page (real-stack 35); a confirmation takes the row's width. */}
            <div className="flex flex-wrap items-start gap-x-3 gap-y-3 [&>*:has([data-confirm])]:basis-full">
              {may("archive", node.level, role) ? (
                <ArchiveNode level={managed} id={node.id} name={node.name} archived={node.archived} published={published} tree={tree} />
              ) : (
                <p className="text-sm text-ink-muted">{capital(whoMay("archive", node.level))} archives {article(node.level)} {node.level}.</p>
              )}
              {may("delete", node.level, role) ? (
                <ManagedDelete
                  level={managed}
                  id={node.id}
                  name={node.name}
                  tree={tree}
                  holds={child && children.length > 0 ? `${children.length} ${children.length === 1 ? child : plural(child)}` : null}
                  deletable={node.deletable}
                  keptBecause={node.keptBecause}
                  onDeleted={() => onSelect(node.parent ?? node.scope)}
                />
              ) : (
                <p className="text-sm text-ink-muted">{capital(whoMay("delete", node.level))} deletes {article(node.level)} {node.level} with nothing in it.</p>
              )}
            </div>
          </section>
        )}
      </section>
    </CardNotesProvider>
  );
}

/** An address that breaks only after a "/" (console-small 26): "court-booking" is never split inside the word. */
function AddressPath({ path }: { path: string }) {
  const parts = path.split("/");
  return (
    <span>
      {/* Each segment is one unbreakable box (a hyphen is no place to break it), cut only when it alone is wider than the line. */}
      {parts.map((part, i) => (
        <span key={i} className="inline-block max-w-full break-words">
          {part}
          {i < parts.length - 1 && (
            <>
              /<wbr />
            </>
          )}
        </span>
      ))}
    </span>
  );
}

/** A heading inside the part's card. */
const SUB = "font-display text-base font-semibold";

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const article = (word: string) => (word === "app" || word === "organisation" ? "an" : "a");
const plural = (level: ManagedLevel) => `${level}s`;

/**
 * Delete, as Manage offers it: at every level the control plane's own answer — the tree's `deletable` and `keptBecause`, the
 * same answer an app's page reads — so the two pages never disagree on whether it can go (console-small 8 #19, real-stack 8
 * #34). From an older control plane that sends neither, an app goes by its page's reading (`appHolds`) and the other levels
 * by what they hold here.
 */
function ManagedDelete(props: { level: ManagedLevel; id: string; name: string; tree: TreeArg; holds: string | null; deletable?: boolean | null; keptBecause?: string | null; onDeleted: () => void }) {
  const told = typeof props.deletable === "boolean";
  const app = useGetAppQuery(props.id, { skip: props.level !== "app" || told });
  if (told) return <DeleteNode {...props} holds={null} keptBecause={props.deletable ? null : (props.keptBecause ?? `Only an empty ${props.level} can be deleted. Archive it instead.`)} />;
  const holds = props.level === "app" ? (app.data ? appHolds(app.data) : "its work and credit history") : props.holds;
  return <DeleteNode {...props} holds={holds} />;
}
