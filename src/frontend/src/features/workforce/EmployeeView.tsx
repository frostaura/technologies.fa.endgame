import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, Ellipsis, Search } from "lucide-react";
import { ConfirmCard } from "@/components/ui/confirm";
import { Avatar } from "@/components/Avatar";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Link } from "@/components/Link";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { NO_VALUE, Stat, StatRow } from "@/components/ui/stat";
import { SECTION, SIDE_TITLE, TITLE, useShowAll } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { Field, Input, Select, StillNeeded, stillNeeded, Textarea } from "@/components/ui/field";
import { LINK } from "@/components/ui/layout";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { enoughToSay, estimateFigure, estimateHeadline } from "@/lib/estimates";
import { formatCredits, formatNumber, headlineCredits, plural, possessive, timeAgo } from "@/lib/format";
import { RISE, stagger } from "@/lib/motion";
import { placeOptions } from "@/lib/places";
import { describeError, viewOf, type ViewState } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { TAP } from "@/lib/touch";
import { useAppSelector } from "@/store";
import { effectiveRole, roleRank } from "@/lib/roles";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import {
  api,
  useGetEmployeesQuery,
  useGetMeQuery,
  useReassignEmployeeMutation,
  useRehireEmployeeMutation,
  useAddMemoryMutation,
  useCorrectMemoryMutation,
  useEmployeeActionMutation,
  useGetEmployeeQuery,
  useGetMemoryChangesQuery,
  useGetMemoryQuery,
  useGetTasksQuery,
  useRemoveMemoryMutation,
  useReviewMemoryMutation,
  useUpdateEmployeeMutation,
} from "@/store/api";
import type { Employee, EmployeeDetail, MemoryChange, MemoryEntry, MemoryKind, LedRun, TaskItem, TrackRecord, Tree } from "@/store/types";
import { AppShell, type Crumb } from "../shell/AppShell";
import { usePageConversation } from "../conversation/pageConversation";
import { TalkLauncher } from "../shell/talk";
import { Fold } from "@/components/Fold";
import { useViewport } from "@/lib/useViewport";
import { useAppDispatch } from "@/store";
import { JobFields } from "./JobFields";
import { GROWING } from "./layout";
import { foldRepeats, isEngineering, memoryBody, memoryGist, memoryTitle, splitMemory } from "./memoryText";
import {
  MEMORY_KIND,
  MEMORY_KINDS,
  STATUS,
  acceptedLine,
  costLine,
  costNote,
  draftOf,
  draftProblem,
  employeeCosts,
  employeePatchFrom,
  entryOrigin,
  lastReview,
  memoryChangeLine,
  memoryChangeTitle,
  memoryChangeWhy,
  personLabels,
  possibleManagers,
  scopeName,
  serviceLabel,
  tierLabel,
  toolLabel,
  workStatus,
  workWhen,
} from "./workforceModel";

/**
 * One employee, as a profile (ARCH-011): who it is, where it works, its state and the actions on it in
 * one group; its track record on the figure tiles; then its work and its memory — two across from
 * 1600 — and the conversation. The job it works to, and the contractors it briefs, are beside the page.
 */
export function EmployeeView({ employeeId }: { employeeId: string }) {
  const query = useGetEmployeeQuery(employeeId);
  const view = viewOf(query);
  const tree = useActiveTree();
  const detail = view.kind === "loaded" ? view.data : null;

  // The shell builds the trail from where it works: the organisation and every level down to it, then its name.
  const crumbs: Crumb[] = [{ label: detail?.employee.name ?? "Employee" }];
  // Only this employee hears it, docked beside its page (ARCH-012); a contractor or someone let go is not talked to.
  const talkable = detail && detail.employee.kind === "employee" && detail.employee.status !== "released" ? detail.employee : null;
  const talk = usePageConversation(talkable ? { scope: talkable.scope, employeeId: talkable.id, name: talkable.name } : null);

  return (
    <AppShell scope={detail?.employee.scope ?? null} crumbs={crumbs} aside={detail ? <EmployeeAside detail={detail} tree={tree.data} /> : undefined} talk={talk}>
      {view.kind === "loading" && (
        <Loading label="Loading the employee" className="flex flex-col gap-6">
          <div className="flex items-center gap-4">
            <Skeleton className="size-16 rounded-full" />
            <Skeleton className="h-10 w-64" />
          </div>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Skeleton className="h-28 rounded-md" />
            <Skeleton className="h-28 rounded-md" />
            <Skeleton className="h-28 rounded-md" />
            <Skeleton className="h-28 rounded-md" />
          </div>
          <Skeleton className="h-56 rounded-md" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title={view.status === 404 ? "This employee could not be found" : "The employee could not be loaded"} reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          <ErrorBoundary name="The employee">
            <EmployeeBody detail={view.data} tree={tree.data} />
          </ErrorBoundary>
        </>
      )}
    </AppShell>
  );
}

/** What the person may do at the employee's place, as the server resolves their role there. */
function useCan(tree: Tree | undefined, scope: string) {
  const me = useGetMeQuery(undefined);
  const rank = roleRank(effectiveRole(tree, me.data, scope));
  return {
    admin: rank >= roleRank("admin"),
    build: rank >= roleRank("builder"),
  };
}

function EmployeeBody({ detail, tree }: { detail: EmployeeDetail; tree: Tree | undefined }) {
  const can = useCan(tree, detail.employee.scope);
  const { employee, trackRecord } = detail;
  const costs = employeeCosts(trackRecord);
  const job = employee.jobDescription;
  const released = employee.status === "released";
  const contractor = employee.kind === "contractor";
  // A contractor is not let go: it finishes its brief, or a person stops it (EMP-07).
  const status = contractor && released ? { label: "Finished", tone: STATUS.released.tone } : STATUS[employee.status];
  const kindWord = contractor ? "Contractor" : "Employee";
  const actions = useActions(employee, tree, can.admin);
  const judged = trackRecord.work.accepted + trackRecord.work.sentBack > 0;
  const estimates = trackRecord.estimates && trackRecord.estimates.pieces > 0 ? trackRecord.estimates : null;
  const notes = [
    trackRecord.work.judged > 0 ? `It also made ${plural(trackRecord.work.judged, "judgement")} of others’ work.` : null,
    costNote(costs),
    estimates
      ? `${estimateHeadline(estimates)}${enoughToSay(estimates) ? `, across ${plural(estimates.pieces, "scored estimate")}` : ""}; the largest miss was ${formatNumber(estimates.largestMissPercent)}%.`
      : "Estimates are scored once its first estimated work finishes.",
  ].filter((n): n is string => n !== null);

  return (
    <>
      {/* A phone draws who this is first, then the button that opens the conversation with it (the order classes). */}
      {/* Above what follows, so the phone's "More" menu opens over the figures, not under them. */}
      <header className={cn("relative z-10 flex flex-wrap items-start justify-between gap-x-8 gap-y-4 max-sm:-order-2", RISE)}>
        <div className="flex min-w-0 items-center gap-4 max-sm:items-start">
          <span className={cn("rounded-full", !released && employee.status === "working" && "animate-halo motion-reduce:animate-none")}>
            <Avatar name={employee.name} seed={employee.id} size="lg" className="max-sm:size-12 max-sm:text-xl" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className={cn(TITLE, "break-words")}>{employee.name}</h1>
              <Badge tone={status.tone}>{status.label}</Badge>
              {employee.idle.flagged && !released && <Badge tone="warn">Nothing to do for {plural(employee.idle.afterDays, "day")}</Badge>}
            </div>
            {/* Each fact whole on a line: "Hired 45 / days ago" broke mid-phrase on a phone (console-small 7 #25). */}
            <span className="text-ink-body">
              {[
                employee.role,
                kindWord,
                released && employee.releasedAt ? `${contractor ? "Finished" : "Let go"} ${timeAgo(employee.releasedAt)}` : `${contractor ? "Briefed" : "Hired"} ${timeAgo(employee.createdAt)}`,
                employee.reportsTo ? `Reports to ${employee.reportsTo.name}` : null,
              ]
                .filter((f): f is string => !!f)
                .map((f, i) => (
                  <Fragment key={f}>
                    {i > 0 && " · "}
                    <span className="whitespace-nowrap">{f}</span>
                  </Fragment>
                ))}
            </span>
            {/* Where it works, always: two people with one name and role are told apart by their place, never by colour alone. */}
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="text-ink-muted">
                {released ? "Worked at" : "Works at"}{" "}
                <Link href={paths.manage(employee.scope)} className={LINK}>
                  {scopeName(tree, employee.scope)}
                </Link>
              </span>
              {employee.currentRun ? (
                <Link href={paths.run(employee.currentRun.id)} className={cn(LINK, "min-w-0", TAP)}>
                  Working now: {employee.currentRun.title}
                </Link>
              ) : (
                employee.lastRunId && (
                  <Link href={paths.run(employee.lastRunId)} className={cn(LINK, TAP)}>
                    Its last piece of work
                  </Link>
                )
              )}
            </span>
          </div>
        </div>
        {/*
          The conversation's launcher (a phone or a tablet) belongs to the header: on a phone between who this is and the
          actions, so the "More" menu opens under it and never over it (console-small 5 #25); on a tablet a row of its own
          under the actions, never two screens down under the memory (console-small 5 #26).
        */}
        {employee.kind === "employee" && !released && <TalkLauncher className="basis-full sm:order-last" />}
        {actions.buttons}
      </header>

      {/* The chosen action's panel, under the header (on a phone too, before the conversation's launcher). */}
      <div className="flex flex-col gap-4 empty:hidden max-sm:-order-2">{actions.panel}</div>

      {/* Four across only where the page column has the room for four whole captions (`page-wide`); beside the docked pane at
          1280 a window tier put them four across and cut "188 of 1,500 this mo…" (console-desktop 7 #11). */}
      <StatRow cols={4} label="Track record" className={cn("xl:grid-cols-2 page-wide:grid-cols-4", RISE, stagger(1))}>
        {/* Its label names what is counted — the pieces another employee checked — so "2 of 2" beside a list of six
            finished tasks does not read as a contradiction (real-stack 7 #5). */}
        <Stat
          label="Checked work accepted"
          value={judged ? acceptedLine(trackRecord.work) : NO_VALUE}
          tone={judged ? "ink" : "muted"}
          caption={!judged ? acceptedLine(trackRecord.work) : trackRecord.work.sentBack > 0 ? `${plural(trackRecord.work.sentBack, "piece")} sent back` : "Nothing sent back"}
        />
        <Stat
          label="Repairs not charged"
          value={headlineCredits(trackRecord.repairsNotCharged.credits)}
          caption={trackRecord.repairsNotCharged.calls > 0 ? plural(trackRecord.repairsNotCharged.calls, "repair") : "None needed"}
        />
        <Stat label="Cost so far" value={headlineCredits(costs.toDate)} caption={costLine(costs, job.monthlyCreditLimit)} />
        {estimates ? (
          <Stat label="Estimates" value={estimateFigure(estimates)} tone={enoughToSay(estimates) ? undefined : "muted"} caption={estimates.typically ? "Against estimates" : estimateHeadline(estimates)} />
        ) : (
          <Stat label="Estimates" value={NO_VALUE} tone="muted" caption="None scored yet" />
        )}
        {/* What a one-line caption leaves out, said once under the tiles. */}
        {notes.length > 0 && <p className="col-span-full text-sm text-ink-body">{notes.join(" ")}</p>}
      </StatRow>

      {/*
        Its work and its memory, two across once the PAGE COLUMN has the room for both (`page-split`), with its memory's
        upkeep under the work so neither column runs on beside empty space; the memory spans both rows. Switched on the
        window (3xl) it put Recent work in a 430 px column beside the docked pane at 1920, where the table fell back to
        stacked cards (console-desktop 7 #12, real-stack 7 #24): it is a table at every desktop width. On a phone the grid
        steps aside (`contents`), so the conversation's launcher can take its place near the top.
      */}
      <div className={cn("grid grid-cols-1 items-start gap-6 max-sm:contents page-split:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] page-split:grid-rows-[auto_1fr]", RISE, stagger(2))}>
        <ErrorBoundary name="Recent work">
          <RecentWork employee={employee} runs={trackRecord.runs} led={detail.recentRuns ?? []} />
        </ErrorBoundary>
        <div className="min-w-0 page-split:col-start-2 page-split:row-span-2 page-split:row-start-1">
          <Fold title={`What ${employee.name} remembers`} summary="Its curated memory">
            <ErrorBoundary name="The memory">
              <MemoryPanel employee={employee} tree={tree} />
            </ErrorBoundary>
          </Fold>
        </div>
        {/* Its last review and what changed in its memory: under the work, so the shorter column is not left on empty space. */}
        {employee.kind === "employee" && (
          <div className="min-w-0 page-split:col-start-1 page-split:row-start-2">
            <Fold title={`How ${possessive(employee.name)} memory is kept`} summary="Its last review, and what changed in it">
              <ErrorBoundary name="What changed in the memory">
                <MemoryUpkeep employee={employee} tree={tree} />
              </ErrorBoundary>
            </Fold>
          </div>
        )}
      </div>
    </>
  );
}

/** Beside the page: the job it works to, and the contractors it briefs (or, for a contractor, its brief). */
function EmployeeAside({ detail, tree }: { detail: EmployeeDetail; tree: Tree | undefined }) {
  const mode = useAppSelector((s) => s.ui.mode);
  const { employee } = detail;
  const job = employee.jobDescription;
  const contractor = employee.kind === "contractor";
  return (
    // One card (console-desktop 37): the job, then the contractors it briefs under a rule — never a tall card beside a
    // one-line one. Under the page it is the whole row, and its parts flow into as many columns as fit.
    <div className="flex flex-col gap-5">
      <section aria-labelledby="job-title" className="flex flex-col gap-4">
        <h2 id="job-title" className={SIDE_TITLE}>
          Job description
        </h2>
        <dl className="grid grid-cols-card-fill items-start gap-x-8 gap-y-3.5">
          <JobRow label="Mandate">
            <span className="whitespace-pre-line">{job.mandate || "Not written yet"}</span>
          </JobRow>
          <JobRow label="Works at">{scopeName(tree, job.scope || employee.scope)} and everything beneath it</JobRow>
          <JobRow label="May use">{job.tools.length > 0 ? job.tools.map((t) => toolLabel(t, mode)).join(", ") : "Nothing beyond reading what it is given"}</JobRow>
          <JobRow label="Services">{job.services.length > 0 ? job.services.map((x) => serviceLabel(x, mode)).join(", ") : "None of the platform's services"}</JobRow>
          <JobRow label="Budget">
            {contractor
              ? job.monthlyCreditLimit !== null
                ? `${formatCredits(job.monthlyCreditLimit)} a month of its own${employee.briefedBy ? `, inside ${possessive(employee.briefedBy.name)} budget` : ""}`
                : `No cap of its own; ${employee.briefedBy ? `${possessive(employee.briefedBy.name)} budget` : "the one above"} holds`
              : job.monthlyCreditLimit !== null
                ? `${formatCredits(job.monthlyCreditLimit)} a month, including the contractors it briefs`
                : "No cap of its own; the one above holds"}
          </JobRow>
          <JobRow label="Thinking power">{tierLabel(job.modelTier, mode)}</JobRow>
          {mode === "technical" && (
            <JobRow label="Identifier">
              <code className="break-all font-mono text-sm">{employee.id}</code>
            </JobRow>
          )}
        </dl>
      </section>
      <div className="border-t pt-5 empty:hidden">
        <ContractorsBriefed detail={detail} />
      </div>
    </div>
  );
}

function JobRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="m-0 text-ink">{children}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

type Panel = "edit" | "share" | "reassign" | "budget" | "release" | "cap" | "stop" | null;

/**
 * The actions on an employee, as one group in the header, and the panel the chosen one opens under the
 * header at the page's full width — so opening one never moves the group. On a phone the first action
 * stands alone and the rest sit behind "More".
 */
function useActions(employee: Employee, tree: Tree | undefined, admin: boolean): { buttons: ReactNode; panel: ReactNode } {
  const [update, updating] = useUpdateEmployeeMutation();
  const [act, acting] = useEmployeeActionMutation();
  const [reassign, reassigning] = useReassignEmployeeMutation();
  const [rehire, rehiring] = useRehireEmployeeMutation();
  const [open, setOpen] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState(employee.scope);
  const [manager, setManager] = useState(employee.reportsTo?.id ?? "");
  const [rehireTo, setRehireTo] = useState(employee.scope);
  const [budget, setBudget] = useState(employee.jobDescription.monthlyCreditLimit?.toString() ?? "");
  const busy = updating.isLoading || acting.isLoading || reassigning.isLoading || rehiring.isLoading;
  // In the phone's menu the choices are its rows, not four outlined buttons stacked in a box (console-small 44).
  const item = useViewport() === "phone" ? "quiet" : "secondary";
  const released = employee.status === "released";
  const contractor = employee.kind === "contractor";
  const org = tree?.organisation?.slug ?? employee.scope.split("/")[0] ?? "";
  const people = useGetEmployeesQuery({ scope: org }, { skip: !org || !admin || contractor });
  const managers = possibleManagers(people.data ?? [], employee.id);
  const labels = personLabels(managers, tree);
  // A project's own employee can be shared with its whole division (v17 decision: one engineer per project by default; the
  // owner shares one by moving it up). The division it would move up to, by name.
  const segments = employee.scope.split("/");
  const sharedWith = segments.length === 3 ? tree?.divisions.find((d) => d.slug === segments[1]) : undefined;
  const ids = {
    reassign: useId(),
    manager: useId(),
    budget: useId(),
    rehire: useId(),
    cap: useId(),
    letGoWhy: useId(),
  };

  const run = async (work: () => Promise<unknown>, what: string) => {
    setError(null);
    try {
      await work();
      setOpen(null);
    } catch (e) {
      setError(`Could not ${what}: ${describeError(e as never)}`);
    }
  };
  const saveLimit = (event: FormEvent, what: "budget" | "cap") => {
    event.preventDefault();
    const trimmed = budget.trim();
    const n = Number(trimmed);
    if (trimmed !== "" && (!Number.isFinite(n) || n < 0)) {
      setError(what === "budget" ? "A budget is a number of credits a month, or empty for none of its own." : "A cap is a number of credits a month, or empty for none of its own.");
      return;
    }
    void run(
      () =>
        update({
          id: employee.id,
          patch: trimmed === "" ? { clearMonthlyCreditLimit: true } : { jobDescription: { monthlyCreditLimit: n } },
        }).unwrap(),
      what === "budget" ? "change the budget" : "change the cap",
    );
  };
  const toggle = (panel: Panel) => {
    setError(null);
    setOpen((x) => (x === panel ? null : panel));
  };

  if (!admin || (contractor && released)) return { buttons: null, panel: null };

  if (released) {
    // Rehiring is the one action left: the header's group is where it says so, with where it works again.
    return {
      buttons: (
        <form
          aria-label={`Rehire ${employee.name}`}
          // One card, every part on one left edge (console-desktop 7 #17: the label floated right-aligned at 2560 and centred
          // over a left-aligned select at 1280, its note indented under nothing).
          className="flex min-w-0 flex-col items-start gap-2 rounded-md border bg-surface p-4 shadow-card max-sm:w-full"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                rehire({
                  id: employee.id,
                  ...(rehireTo !== employee.scope ? { scope: rehireTo } : {}),
                }).unwrap(),
              "rehire",
            );
          }}
        >
          <label htmlFor={ids.rehire} className="text-sm font-medium">
            Where {employee.name} works again
          </label>
          <span className="flex flex-wrap gap-2 max-sm:w-full">
            <Select id={ids.rehire} value={rehireTo} onChange={(e) => setRehireTo(e.target.value)} className="w-72 max-sm:w-full">
              {placeOptions(tree).map((p) => (
                <option key={p.scope} value={p.scope}>
                  {`${p.option}${p.scope === employee.scope ? " (where it was)" : ""}`}
                </option>
              ))}
            </Select>
            <Button type="submit" disabled={busy} className="max-sm:w-full">
              Rehire {employee.name}
            </Button>
          </span>
          <span className="text-sm text-ink-muted">Its memory comes back with it, so it does not start cold.</span>
        </form>
      ),
      panel: error ? <ActionError text={error} /> : null,
    };
  }

  const buttons = contractor ? (
    <ActionGroup
      first={
        <Button variant="secondary" aria-expanded={open === "cap"} onClick={() => toggle("cap")} disabled={busy} className="max-sm:flex-1">
          Cap its spending
        </Button>
      }
    >
      <Button variant="danger-outline" data-menu-danger="" aria-expanded={open === "stop"} onClick={() => toggle("stop")} disabled={busy}>
        Stop this contractor
      </Button>
    </ActionGroup>
  ) : (
    <ActionGroup
      first={
        <Button variant="primary" aria-expanded={open === "edit"} onClick={() => toggle("edit")} disabled={busy} className="max-sm:flex-1">
          Edit the job
        </Button>
      }
      note={employee.standing !== null ? "A standing hire is never let go: every organisation keeps one." : null}
      noteId={ids.letGoWhy}
    >
      {sharedWith && (
        <Button variant={item} aria-expanded={open === "share"} onClick={() => toggle("share")} disabled={busy}>
          Share with {sharedWith.name}
        </Button>
      )}
      <Button variant={item} aria-expanded={open === "reassign"} onClick={() => toggle("reassign")} disabled={busy}>
        Reassign
      </Button>
      <Button variant={item} aria-expanded={open === "budget"} onClick={() => toggle("budget")} disabled={busy}>
        Change budget
      </Button>
      {employee.status === "paused" ? (
        <Button variant={item} onClick={() => void run(() => update({ id: employee.id, patch: { status: "idle" } }).unwrap(), "resume")} disabled={busy}>
          Resume
        </Button>
      ) : (
        <Button
          variant={item}
          onClick={() =>
            void run(
              () =>
                update({
                  id: employee.id,
                  patch: { status: "paused" },
                }).unwrap(),
              "pause",
            )
          }
          disabled={busy}
        >
          Pause
        </Button>
      )}
      {/* Disabled for a standing hire, with the reason it reads (the note under the group). */}
      <Button variant="danger-outline" data-menu-danger="" aria-expanded={open === "release"} onClick={() => toggle("release")} disabled={busy || employee.standing !== null} aria-describedby={employee.standing !== null ? ids.letGoWhy : undefined}>
        Let go
      </Button>
    </ActionGroup>
  );

  const panel = (
    <>
      {open === "edit" && <EditJob employee={employee} managers={managers} tree={tree} onDone={() => setOpen(null)} onError={setError} />}

      {open === "share" && sharedWith && (
        <ConfirmCard
          label={`Share with ${sharedWith.name}`}
          question={`Share ${employee.name} with ${sharedWith.name}?`}
          detail={`${employee.name} moves up to ${sharedWith.name} and works on every project in it. Projects there that need its role (${employee.role}) are given ${employee.name} instead of a hire of their own. Its memory and its manager stay with it; Reassign moves it back.`}
          confirm={`Share with ${sharedWith.name}`}
          cancel="Cancel"
          destructive={false}
          busy={busy}
          onConfirm={() =>
            void run(
              () =>
                reassign({
                  id: employee.id,
                  scope: `${segments[0]}/${segments[1]}`,
                  reportsTo: employee.reportsTo?.id ?? null,
                }).unwrap(),
              "share it",
            )
          }
          onCancel={() => setOpen(null)}
        />
      )}

      {open === "reassign" && (
        <ConfirmCard
          label="Reassign"
          question={`Reassign ${employee.name}`}
          confirm="Move"
          cancel="Cancel"
          destructive={false}
          busy={busy}
          needs={scope === employee.scope && manager === (employee.reportsTo?.id ?? "") ? "Choose another place or manager first." : null}
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () =>
                reassign({
                  id: employee.id,
                  scope,
                  reportsTo: manager || null,
                }).unwrap(),
              "reassign",
            );
          }}
          onCancel={() => setOpen(null)}
        >
          <Field id="reassign-to" label={`Move ${employee.name} to`} hint="Its memory travels with it.">
            <Select id="reassign-to" value={scope} onChange={(e) => setScope(e.target.value)}>
              {placeOptions(tree).map((p) => (
                <option key={p.scope} value={p.scope}>
                  {p.option}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="reassign-manager" label="Reports to">
            <Select id="reassign-manager" value={manager} onChange={(e) => setManager(e.target.value)}>
              <option value="">Nobody: it answers to you</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {labels.get(m.id)}
                  {m.id === employee.reportsTo?.id ? " (as now)" : ""}
                </option>
              ))}
            </Select>
          </Field>
        </ConfirmCard>
      )}

      {(open === "budget" || open === "cap") && (
        <ConfirmCard
          label={open === "budget" ? "Change budget" : "Cap its spending"}
          question={open === "budget" ? `Change ${possessive(employee.name)} budget` : `Cap ${possessive(employee.name)} spending`}
          confirm={open === "budget" ? "Save budget" : "Save the cap"}
          cancel="Cancel"
          destructive={false}
          busy={busy}
          onSubmit={(e) => saveLimit(e, open)}
          onCancel={() => setOpen(null)}
        >
          <Field
            id={open === "budget" ? "budget" : "contractor-cap"}
            label={open === "budget" ? "Credits a month" : "Credits a month, at most"}
            hint={
              open === "budget"
                ? "Counts what the contractors it briefs spend too. Leave it empty to have no budget of its own."
                : `Held before each of its calls, so it is never passed${employee.briefedBy ? `; ${possessive(employee.briefedBy.name)} own budget still holds too` : ""}. Leave it empty for no cap of its own.`
            }
          >
            <Input id={open === "budget" ? "budget" : "contractor-cap"} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} aria-describedby={`${open === "budget" ? "budget" : "contractor-cap"}-hint`} />
          </Field>
        </ConfirmCard>
      )}

      {open === "release" && (
        <ConfirmCard
          label="Confirm letting go"
          question={`Let ${employee.name} go?`}
          detail="It leaves the org chart and the bill. Its memory is archived, so rehiring it later is not a cold start. Anyone who reports to it moves up."
          confirm={`Yes, let ${employee.name} go`}
          cancel="Keep"
          busy={busy}
          onConfirm={() => void run(() => act({ id: employee.id, action: "release" }).unwrap(), "let go")}
          onCancel={() => setOpen(null)}
        />
      )}

      {open === "stop" && (
        <ConfirmCard
          label="Confirm stopping"
          question={`Stop ${employee.name}?`}
          detail="It makes no more calls from its next step. What it has done is kept, and the work that briefed it carries on without it. A stopped contractor cannot be started again."
          confirm="Yes, stop it"
          cancel="Keep it working"
          busy={busy}
          onConfirm={() => void run(() => act({ id: employee.id, action: "stop" }).unwrap(), "stop it")}
          onCancel={() => setOpen(null)}
        />
      )}

      {error && <ActionError text={error} />}
    </>
  );
  return { buttons, panel };
}


/**
 * The header's actions: one row from a tablet up; on a phone, the first action beside "More", which opens the rest in
 * the one menu (`Popover`, above the page, never a block that pushes it down — console-small 44). The rest are one set
 * of buttons either way (not a copy), so the academy and a screen reader find each once; a lesson pointing at one opens
 * the menu (`endgame:reveal`).
 */
/**
 * A menu whose items are the house's buttons, drawn as the house menu's own rows (MENU_ITEM): words in ink, no box, and
 * the one that removes or lets go (`data-menu-danger`) in red words under a rule — never blue links and an outlined
 * button in a list (console-small 26). The employee's "More" and every memory's "…" menu.
 */
const BUTTON_MENU =
  "gap-0.5 [&>*]:w-full [&>*]:justify-start [&>button]:border-transparent [&>button]:bg-transparent [&>button]:px-3 [&>button]:font-normal [&>button]:text-ink [&>button:hover]:bg-ground [&>[data-menu-danger]]:mt-1 [&>[data-menu-danger]]:text-attention-text [&>[data-menu-danger]]:rounded-none [&>[data-menu-danger]]:border-t-border [&>[data-menu-danger]:hover]:bg-attention-tint";

function ActionGroup({ first, note, noteId, children }: { first: ReactNode; note?: string | null; noteId?: string; children: ReactNode }) {
  const phone = useViewport() === "phone";
  const [menu, setMenu] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setMenu(false), []);
  const reveal = useCallback(() => setMenu(true), []);
  return (
    <div className="flex min-w-0 flex-col gap-2 max-sm:w-full sm:items-end">
      <div role="group" aria-label="Actions" className="flex flex-wrap items-center gap-2 max-sm:w-full">
        {first}
        {phone ? (
          <>
            <Button ref={trigger} variant="secondary" aria-expanded={menu} aria-controls={id} onClick={() => setMenu((x) => !x)}>
              More
              <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", menu && "rotate-180")} />
            </Button>
            <Popover
              id={id}
              anchor={trigger}
              open={menu}
              onClose={close}
              onReveal={reveal}
              data-fold-body=""
              // Drawn as the house menu's own rows (MENU_ITEM), as every other menu is: words in ink, no box, and the one
              // that lets go in red words under a rule — never blue links and an outlined button in a list (console-small 26).
              className={cn("w-72", BUTTON_MENU)}
              onClick={(e) => {
                // A choice made from the menu closes it; the panel it opens is under the header.
                if ((e.target as HTMLElement).closest("button")) setMenu(false);
              }}
            >
              {children}
            </Popover>
          </>
        ) : (
          children
        )}
      </div>
      {note && (
        <span id={noteId} className="text-sm text-ink-muted">
          {note}
        </span>
      )}
    </div>
  );
}

/**
 * The whole job, editable (EMP-10): name, role, mandate, what it may use, services, thinking power and
 * manager. The record shows the change at once and puts it back, with the reason, if it is refused.
 */
function EditJob({ employee, managers, tree, onDone, onError }: { employee: Employee; managers: Employee[]; tree: Tree | undefined; onDone: () => void; onError: (reason: string | null) => void }) {
  const [update, state] = useUpdateEmployeeMutation();
  const dispatch = useAppDispatch();
  const before = draftOf(employee, employee.jobDescription);
  const [draft, setDraft] = useState(before);
  const [problem, setProblem] = useState<string | null>(null);
  const needsId = useId();
  const needs = stillNeeded(["a name", draft.name], ["a role", draft.role]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const wrong = draftProblem(draft);
    if (wrong) return setProblem(wrong);
    const patch = employeePatchFrom(before, draft);
    if (Object.keys(patch).length === 0) return onDone();
    setProblem(null);
    onError(null);
    const boss = managers.find((m) => m.id === draft.reportsTo);
    const undo = dispatch(
      api.util.updateQueryData("getEmployee", employee.id, (d) => {
        d.employee.name = draft.name.trim();
        d.employee.role = draft.role.trim();
        d.employee.jobDescription.mandate = draft.mandate.trim();
        d.employee.jobDescription.tools = draft.tools;
        d.employee.jobDescription.services = draft.services;
        if (draft.modelTier) d.employee.jobDescription.modelTier = draft.modelTier;
        d.employee.jobDescription.monthlyCreditLimit = draft.budget.trim() === "" ? null : Number(draft.budget.trim());
        d.employee.reportsTo = boss ? { id: boss.id, name: boss.name } : null;
      }),
    );
    onDone();
    try {
      await update({ id: employee.id, patch }).unwrap();
    } catch (e) {
      undo.undo();
      onError(`Could not change the job: ${describeError(e as never)}`);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} aria-label={`Edit ${employee.name}'s job`} className="flex w-full flex-col gap-5 rounded-md border bg-surface p-6 shadow-card max-sm:p-4" noValidate>
      <h2 className={SECTION}>{employee.name}&rsquo;s job</h2>
      <JobFields draft={draft} onChange={setDraft} managers={managers} tree={tree} allowStandard={!employee.jobDescription.modelTier} budgetLabel="Its own monthly budget" />
      <span className="flex flex-wrap gap-2 border-t pt-4">
        <Button type="submit" disabled={!!needs || state.isLoading} aria-describedby={needs ? needsId : undefined}>
          Save the job
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <StillNeeded id={needsId} why={needs} className="basis-full" />
      </span>
      {problem && (
        <p role="alert" className="text-sm text-attention-text">
          {problem}
        </p>
      )}
    </form>
  );
}

function ActionError({ text }: { text: string }) {
  return (
    <p role="alert" className="max-w-form rounded-xs bg-attention-tint px-4 py-3 text-attention-text">
      {text} Nothing was changed.
    </p>
  );
}

// ---------------------------------------------------------------------------------------------
// Work
// ---------------------------------------------------------------------------------------------

interface WorkRow {
  id: string;
  title: string;
  href: string | null;
  status: string;
  when: string;
  credits: string | null;
}

function taskRow(t: TaskItem): WorkRow {
  const when = workWhen(t);
  const credits =
    // Always with its unit: "1.8 credits", never a bare "1.8" beside "8 of 8 estimated" (console-small 5 #27).
    t.actualCredits !== null
      ? t.estimateCredits !== null
        ? `${formatNumber(t.actualCredits)} of ${formatCredits(t.estimateCredits)} estimated`
        : formatCredits(t.actualCredits)
      : t.estimateCredits !== null
        ? `${formatCredits(t.estimateCredits)} estimated`
        : null;
  return {
    id: t.id,
    title: t.title,
    href: t.runId ? paths.run(t.runId) : null,
    status: t.status,
    when,
    credits,
  };
}

function ledRow(r: LedRun): WorkRow {
  const s = workStatus(r.status);
  const when = s.ended && r.finishedAt ? `Ended ${timeAgo(r.finishedAt)}` : `Started ${timeAgo(r.startedAt)}`;
  return {
    id: r.id,
    title: r.title,
    href: paths.run(r.id),
    status: r.status,
    when,
    credits: null,
  };
}

/**
 * A piece of work's title: in body ink, never a block of blue (real-stack 55), and the link covers its whole row — as a
 * hiring list's rows do — so the row is the target, not a 20 px line of words (console-small 28).
 */
const WORK_TITLE = "line-clamp-2 font-medium text-ink hover:underline after:absolute after:inset-0";

/** Recent work's columns: the work takes the room; credits only where its work is split into tasks. */
const WORK_COLUMNS: Column[] = [
  // The work takes the flexible room (console-desktop 37): its title wraps to two lines before anything else does.
  // Beside the memory from 1600 the table has about 760 px: the other columns take only what their words need, so a
  // title keeps the rest and reads whole in up to three lines (console-desktop 37, round two).
  { key: "work", header: "Work", kind: "grow", track: "minmax(0, 1fr)" },
  { key: "status", header: "Status", kind: "status", track: "8.5rem" },
  { key: "when", header: "When", kind: "date", track: "9.5rem" },
  { key: "credits", header: "Credits", kind: "figure", track: "10rem" },
];

/**
 * Its recent work as one table in one status vocabulary: the tasks it took (a factory build's items,
 * checks and reviews included) or, where its work is not split into tasks (research, reviews), the runs
 * it led (D75). The newest ten, then "Show all".
 */
function RecentWork({ employee, runs: worked, led }: { employee: Employee; runs: TrackRecord["runs"]; led: LedRun[] }) {
  const query = useGetTasksQuery({
    scope: employee.scope,
    limit: 50,
    employeeId: employee.id,
  });
  const view = viewOf(query);
  const tasks = useMemo(() => (view.kind === "loaded" ? view.data.filter((t) => (t.employeeId ?? t.holderEmployeeId) === employee.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : []), [view, employee.id]);
  const byTasks = tasks.length > 0;
  const rows = byTasks ? tasks.map(taskRow) : led.map(ledRow);
  const list = useShowAll(rows, 10, "pieces of work");
  // Credits only where some piece of work carries them: never a column of dashes (real-stack 45).
  const withCredits = byTasks && rows.some((r) => r.credits !== null);
  const phone = useViewport() === "phone";

  return (
    <section aria-labelledby="work-title" className="flex min-w-0 flex-col gap-3.5">
      <h2 id="work-title" className={SECTION}>
        Recent work
      </h2>
      {view.kind === "loading" && (
        <Loading label="Loading recent work" className="flex flex-col gap-2">
          <Skeleton className="h-12 rounded-sm" />
          <Skeleton className="h-12 rounded-sm" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="Recent work could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && view.stale && <Stale reason={view.stale.reason} />}
      {view.kind === "loaded" &&
        (rows.length === 0 ? (
          <p data-state="empty" className="max-w-prose text-ink-muted">
            {worked.finished > 0
              ? `${employee.name} has finished ${plural(worked.finished, "piece")} of work here, none of it split into tasks (research is not).${employee.lastRunId ? " Its last piece of work is linked at the top of the page." : ""}`
              : `${employee.name} has not taken on any work here yet.`}
          </p>
        ) : (
          <>
            {phone ? (
              // A phone: each piece of work is two lines — its title, then its state, when and what it cost on one line —
              // never a card of three labelled rows, which made forty pieces one 23,000 px list (console-small 43).
              <ul aria-label={byTasks ? "Tasks" : "Work it led"} className="flex flex-col divide-y rounded-md border bg-surface px-4 shadow-card">
                {list.shown.map((r) => {
                  const s = workStatus(r.status);
                  return (
                    // The whole row opens the work, a thumb's height and more (console-small 28): its title's link covers it.
                    <li key={r.id} data-status={r.status} className={cn("relative flex min-w-0 flex-col gap-1.5 py-3", r.href && "-mx-4 px-4 transition-colors hover:bg-ground")}>
                      {r.href ? (
                        <Link href={r.href} title={r.title} className={WORK_TITLE}>
                          {r.title}
                        </Link>
                      ) : (
                        <span title={r.title} className="line-clamp-2 font-medium">
                          {r.title}
                        </span>
                      )}
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-body">
                        <Badge tone={s.tone}>{s.label}</Badge>
                        <span className="whitespace-nowrap">{r.when}</span>
                      </span>
                      {/* What it cost on a line of its own at the right, on every row alike: never beside the date on a short row and
                          under it on a long one (console-small 7 #26, final review small #24). */}
                      {withCredits && r.credits && (
                        <span data-credits="" className="self-end whitespace-nowrap text-sm text-ink-muted">
                          {r.credits}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
            <Table label={byTasks ? "Tasks" : "Work it led"} columns={withCredits ? WORK_COLUMNS : WORK_COLUMNS.slice(0, 3)} at="narrow">
              {list.shown.map((r) => {
                const s = workStatus(r.status);
                return (
                  <TableRow key={r.id} data-status={r.status} className={r.href ? "relative transition-colors hover:bg-ground" : undefined}>
                    <Cell col="work" primary>
                      {r.href ? (
                        <Link href={r.href} title={r.title} className={WORK_TITLE}>
                          {r.title}
                        </Link>
                      ) : (
                        <span title={r.title} className="line-clamp-3 font-medium">
                          {r.title}
                        </span>
                      )}
                    </Cell>
                    <Cell col="status">
                      <Badge tone={s.tone}>{s.label}</Badge>
                    </Cell>
                    <Cell col="when">
                      <span className="text-sm text-ink-body">{r.when}</span>
                    </Cell>
                    {withCredits && (
                      <Cell col="credits">
                        <span className="text-sm text-ink-body">{r.credits ?? NO_VALUE}</span>
                      </Cell>
                    )}
                  </TableRow>
                );
              })}
            </Table>
            )}
            {list.control}
          </>
        ))}
    </section>
  );
}

/** How many of a memory's changes are read (`memory/changes?limit=100`). */
const MEMORY_CHANGES_READ = 100;

function ContractorsBriefed({ detail }: { detail: EmployeeDetail }) {
  const c = detail.trackRecord.contractors;
  if (detail.employee.kind === "contractor") {
    return detail.employee.brief ? (
      <section aria-labelledby="brief-title" className="flex flex-col gap-2">
        <h2 id="brief-title" className={SIDE_TITLE}>
          Its brief
        </h2>
        <p className="whitespace-pre-line text-ink-body">{detail.employee.brief}</p>
        {detail.employee.briefedBy && (
          <Link href={paths.employee(detail.employee.briefedBy.id)} className={cn(LINK, "self-start")}>
            Briefed by {detail.employee.briefedBy.name}
          </Link>
        )}
      </section>
    ) : null;
  }
  return (
    <section aria-labelledby="contractors-title" className="flex flex-col gap-3">
      <h2 id="contractors-title" className={SIDE_TITLE}>
        Contractors it has briefed
      </h2>
      <p className="text-ink-body">
        {c.engaged === 0
          ? `${detail.employee.name} has not briefed a contractor yet.`
          : `${plural(c.engaged, "contractor")} so far, ${formatNumber(c.working)} working now. They cost ${formatCredits(c.toDateCredits)} in all, ${formatNumber(c.monthCredits)} this month — part of ${possessive(detail.employee.name)} ${formatNumber(employeeCosts(detail.trackRecord).toDate)} so far.`}
      </p>
      {detail.contractors.length > 0 && (
        <ul aria-label="Contractors working now" className="flex flex-col divide-y rounded-sm border">
          {detail.contractors.map((x) => (
            <li key={x.id}>
              <Link href={paths.employee(x.id)} className="flex flex-col gap-1 px-4 py-3 text-ink transition-colors hover:bg-ground">
                <span className="flex items-center gap-2 font-medium">
                  <span aria-hidden className="size-3 shrink-0 animate-spin rounded-full border-2 border-border-strong border-t-primary motion-reduce:animate-none" />
                  {x.role}
                </span>
                {x.brief && <span className="line-clamp-3 text-sm text-ink-body">{x.brief}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {detail.reports.length > 0 && (
        <p className="text-ink-body">
          Reports to it:{" "}
          {detail.reports.map((r, i) => (
            <span key={r.id}>
              {i > 0 && ", "}
              <Link href={paths.employee(r.id)} className={LINK}>
                {r.name}
              </Link>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------------------------------

/** A kind of memory as a filter names it. */
const KIND_PLURAL: Record<MemoryKind, string> = {
  fact: "Facts",
  practice: "How it works here",
  preference: "Preferences",
  lesson: "Lessons",
};

/**
 * What it remembers: searchable, narrowed by kind, the newest ten and then "Show all"; its last review
 * and what changed in it under the entries.
 */
function MemoryPanel({ employee, tree }: { employee: Employee; tree: Tree | undefined }) {
  const includeArchived = employee.status === "released";
  const memory = useGetMemoryQuery({ id: employee.id, includeArchived });
  const changes = useGetMemoryChangesQuery(employee.id);
  const view = viewOf(memory);
  const changeView = viewOf(changes);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<MemoryKind | null>(null);
  const can = useCan(tree, employee.scope);
  const editable = can.build && !includeArchived && employee.kind === "employee";
  const changeList = changeView.kind === "loaded" ? changeView.data : [];
  // A lesson learned again shows once, counted, whether the server counted it or it was written before it did.
  const all = useMemo(() => (view.kind === "loaded" ? foldRepeats(view.data) : []), [view]);
  const words = search.trim().toLowerCase();
  const found = all.filter((e) => (!kind || e.kind === kind) && (!words || `${e.title} ${e.body} ${memoryGist(e.title, e.body, e.gist)}`.toLowerCase().includes(words)));
  // A long memory shows its newest entries and "Show all", so the page never runs to a wall of cards.
  const entries = useShowAll(found, 10, "entries");
  const kinds = MEMORY_KINDS.filter((k) => all.some((e) => e.kind === k));
  const searchId = useId();

  return (
    <section aria-label="Memory" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="memory-title" className={SECTION}>
          What {employee.name} remembers
        </h2>
        <p className="max-w-prose text-ink-body">
          {employee.kind === "contractor"
            ? "A contractor keeps no memory: what it learns goes to the employee who briefed it."
            : includeArchived
              ? "Archived when it was let go. A rehire brings all of it back."
              : `Written by ${employee.name} after each task and tidied at every review. You can read, correct or remove any of it.`}
        </p>
      </div>

      {all.length > 5 && (
        <div className="flex flex-col gap-2.5">
          <span className="relative flex">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <label htmlFor={searchId} className="sr-only">
              Search what {employee.name} remembers
            </label>
            <Input id={searchId} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${formatNumber(all.length)} entries`} className="pl-9" />
          </span>
          {kinds.length > 1 && (
            // ONE segmented control on one line (console-desktop 7 #13: the chips wrapped, and only "All" had an edge): where the
            // column is narrower than its segments it scrolls sideways, never wraps.
            <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
              <div role="group" aria-label="Show entries of one kind" className="inline-flex gap-0.5 rounded-xs border bg-ground p-0.5">
                {[null, ...kinds].map((k) => {
                  const n = k ? all.filter((e) => e.kind === k).length : all.length;
                  return (
                    <button
                      key={k ?? "all"}
                      type="button"
                      aria-pressed={kind === k}
                      onClick={() => setKind(k)}
                      // A segmented control's tab: its fill is its pressed state, never a button's shape.
                      className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xs px-3 text-sm text-ink-body transition-colors hover:text-ink aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-toggle touch:h-auto touch:min-h-touch"
                    >
                      {k ? KIND_PLURAL[k] : "All"}
                      <span className="tabular-nums text-ink-muted">{formatNumber(n)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {view.kind === "loading" && (
        <Loading label="Loading the memory" className="flex flex-col gap-2.5">
          <Skeleton className="h-20 rounded-xs" />
          <Skeleton className="h-20 rounded-xs" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The memory could not be loaded" reason={view.reason} status={view.status} onRetry={() => void memory.refetch()} />}
      {view.kind === "loaded" && view.stale && <Stale reason={view.stale.reason} />}
      {view.kind === "loaded" &&
        (view.data.length === 0 ? (
          <Empty icon="employee" title="Nothing remembered yet">
            {employee.name} writes down what it learns after each task.
          </Empty>
        ) : found.length === 0 ? (
          <p data-state="empty" className="text-ink-muted">
            Nothing {employee.name} remembers matches
            {words ? ` “${search.trim()}”` : ""}
            {kind ? ` among ${KIND_PLURAL[kind].toLowerCase()}` : ""}.
          </p>
        ) : (
          <ul aria-label="Memory entries" className="flex flex-col divide-y overflow-hidden rounded-md border bg-surface shadow-card">
            {entries.shown.map((entry) => (
              <MemoryRow key={entry.id} entry={entry} employee={employee} tree={tree} changes={changeList} editable={editable} includeArchived={includeArchived} />
            ))}
          </ul>
        ))}
      {entries.control}

      {editable &&
        (adding ? (
          <MemoryForm employee={employee} includeArchived={includeArchived} onDone={() => setAdding(false)} />
        ) : (
          <Button variant="secondary" className="self-start" onClick={() => setAdding(true)}>
            Add something {employee.name} should know
          </Button>
        ))}

    </section>
  );
}

/** Its last review (and starting one) and every change to its memory, newest first (MEM-01). */
function MemoryUpkeep({ employee, tree }: { employee: Employee; tree: Tree | undefined }) {
  const includeArchived = employee.status === "released";
  const memory = useGetMemoryQuery({ id: employee.id, includeArchived });
  const changes = useGetMemoryChangesQuery(employee.id);
  const changeView = viewOf(changes);
  const can = useCan(tree, employee.scope);
  const editable = can.build && !includeArchived && employee.kind === "employee";
  const entries = memory.data ?? [];
  return (
    <section aria-labelledby="upkeep-title" className="flex min-w-0 flex-col gap-4">
      <h2 id="upkeep-title" className={SECTION}>
        How {possessive(employee.name)} memory is kept
      </h2>
      <ReviewPanel employee={employee} changes={changeView} onRetry={() => void changes.refetch()} editable={editable} />
      <MemoryHistory changes={changeView} entries={entries} onRetry={() => void changes.refetch()} />
    </section>
  );
}

function MemoryRow({ entry, employee, tree, changes, editable, includeArchived }: { entry: MemoryEntry & { times: number }; employee: Employee; tree: Tree | undefined; changes: MemoryChange[]; editable: boolean; includeArchived: boolean }) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [why, setWhy] = useState("");
  const [remove, removeState] = useRemoveMemoryMutation();
  const [error, setError] = useState<string | null>(null);
  const pending = entry.id.startsWith("pending-");

  const confirmRemove = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      // No reason given is sent as none, so the log never quotes one that was not said (D28).
      await remove({
        id: employee.id,
        entryId: entry.id,
        why: why.trim() || null,
        includeArchived,
      }).unwrap();
    } catch (e) {
      setError(`It was not removed: ${describeError(e as never)}`);
    }
  };

  return (
    <li data-memory={entry.id} className={cn("flex flex-col gap-1 px-5 py-4 max-sm:px-4", pending && "opacity-70")}>
      {/*
        Its actions sit beside its title at the row's right edge where the row has the room, never a gap away under
        the text (console-desktop 35); in a narrow column they wrap under the entry rather than squeeze its words.
      */}
      {/* Corrected in place (console-desktop 36): while its form is open the form stands where the entry's words were,
          from the row's own edge, never a box offset under the button that opened it. */}
      <div className={cn("flex items-start justify-between gap-x-3", editing && "hidden")}>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <MemoryHeadline entry={entry} />
          <span className="text-xs text-ink-muted">
            {/* Where it applies only when that is not where the employee works: "About FrostAura" on every row said nothing (real-stack 7 #22). */}
            {MEMORY_KIND[entry.kind]}
            {entry.scope && entry.scope !== employee.scope ? ` · About ${scopeName(tree, entry.scope)}` : ""} · {pending ? "Saving…" : entryOrigin(entry, changes)}
            {entry.times > 1 && <span data-memory-times={entry.times}>{` · ${formatNumber(entry.times)} times`}</span>}
            {entry.sourceRunId && (
              <>
                {" · "}
                <Link href={paths.run(entry.sourceRunId)} className={cn(LINK, "whitespace-nowrap")}>
                  the task
                </Link>
              </>
            )}
          </span>
        </div>
        {editable && !pending && !removing && !editing && <MemoryActions onCorrect={() => setEditing(true)} onRemove={() => setRemoving(true)} />}
      </div>
      {editing && <MemoryForm employee={employee} entry={entry} includeArchived={includeArchived} onDone={() => setEditing(false)} className="!ml-0 !mr-0" />}
      {removing && (
        <ConfirmCard
          label="Confirm removing"
          question={`Remove this from ${possessive(employee.name)} memory?`}
          confirm="Remove it"
          cancel="Keep it"
          busy={removeState.isLoading}
          onSubmit={(e) => void confirmRemove(e)}
          onCancel={() => setRemoving(false)}
          className="mt-2"
        >
          <label htmlFor={`why-${entry.id}`} className="text-sm font-medium text-ink">
            Why should {employee.name} forget this? (optional)
          </label>
          <Input id={`why-${entry.id}`} value={why} onChange={(e) => setWhy(e.target.value)} />
        </ConfirmCard>
      )}
      {error && (
        <p role="alert" className="text-sm text-attention-text">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * A memory's two actions behind one quiet "…" at its right edge (console-desktop 7 #15, real-stack 7 #23): a column of
 * twenty outlined buttons, ten of them red, made the list read as a form. Remove still asks in place (`ConfirmCard`).
 */
function MemoryActions({ onCorrect, onRemove }: { onCorrect: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className="-my-1.5 -mr-2 shrink-0">
      <Button ref={trigger} size="icon" variant="quiet" data-memory-actions="" aria-label="What to do with this memory" title="Correct or remove" aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)} className="text-ink-muted">
        <Ellipsis aria-hidden className="size-5" />
      </Button>
      <Popover id={id} anchor={trigger} open={open} onClose={close} onReveal={() => setOpen(true)} className={cn("w-56", BUTTON_MENU)} onClick={(e) => (e.target as HTMLElement).closest("button") && setOpen(false)}>
        <Button variant="secondary" data-memory-action="correct" onClick={onCorrect}>
          Correct
        </Button>
        <Button variant="danger-outline" data-menu-danger="" onClick={onRemove}>
          Remove
        </Button>
      </Popover>
    </span>
  );
}

/**
 * What an entry says (real-stack review 6, #10). Normal mode is one plain line a person who is not an engineer
 * understands — the gist the server stored, or worked out on read for an entry kept from before — with the entry's
 * words under it only when they are plain too; the note as written (its title, its words and any evidence) is
 * Technical mode's.
 */
function MemoryHeadline({ entry }: { entry: MemoryEntry }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const gist = useMemo(() => memoryGist(entry.title, entry.body, entry.gist), [entry.title, entry.body, entry.gist]);
  const plainBody = useMemo(() => {
    const words = memoryBody(entry.body);
    return words && !isEngineering(entry.body) && words.replace(/\.$/, "") !== gist ? words : null;
  }, [entry.body, gist]);
  if (technical)
    return (
      <>
        <span data-memory-title className="font-semibold" title={memoryTitle(entry.title) !== entry.title ? entry.title : undefined}>
          {memoryTitle(entry.title)}
        </span>
        <MemoryWords body={entry.body} />
      </>
    );
  return (
    <>
      <span data-memory-gist className="font-semibold">
        {gist}
      </span>
      {plainBody && <MemoryWords body={entry.body} />}
    </>
  );
}

/**
 * A memory's words as a person reads them (real-stack 50): at most three lines, with the rest a press away; where
 * the Runner wrote machine text (a cut evaluator's fault, the calls an app made with their ids), the sentence
 * before it, and the evidence itself kept whole in a monospace block that opens on request.
 */
function MemoryWords({ body }: { body: string }) {
  // Normal mode reads sentences only (real-stack review 5, #1); the code, paths and calls behind them are technical mode's.
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const { words, evidence } = useMemo(() => (technical ? splitMemory(body) : { words: memoryBody(body), evidence: null }), [body, technical]);
  const [whole, setWhole] = useState(false);
  const [proof, setProof] = useState(false);
  const [cut, setCut] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const proofId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [words]);
  return (
    <>
      {words && (
        <span ref={ref} className={cn("whitespace-pre-line text-ink-body", !whole && "line-clamp-3")}>
          {words}
        </span>
      )}
      {(cut || whole || evidence) && (
        <span className="-ml-3 flex flex-wrap">
          {(cut || whole) && (
            <Button size="sm" variant="quiet" aria-expanded={whole} onClick={() => setWhole((x) => !x)}>
              {whole ? "Show less" : "Read all of it"}
            </Button>
          )}
          {evidence && (
            <Button size="sm" variant="quiet" aria-expanded={proof} aria-controls={proofId} onClick={() => setProof((x) => !x)}>
              {proof ? "Hide the evidence" : "Show the evidence"}
            </Button>
          )}
        </span>
      )}
      {evidence && proof && (
        <pre id={proofId} aria-label="The evidence" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xs border bg-ground px-3 py-2.5 font-mono text-xs text-ink-body">
          {evidence}
        </pre>
      )}
    </>
  );
}

function MemoryForm({ employee, entry, includeArchived, onDone, className }: { employee: Employee; entry?: MemoryEntry; includeArchived: boolean; onDone: () => void; className?: string }) {
  const [title, setTitle] = useState(entry?.title ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [kind, setKind] = useState<MemoryKind>(entry?.kind ?? "fact");
  const [add, adding] = useAddMemoryMutation();
  const [correct, correcting] = useCorrectMemoryMutation();
  const [error, setError] = useState<string | null>(null);
  const id = entry?.id ?? "new";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      if (entry)
        await correct({
          id: employee.id,
          entryId: entry.id,
          title: title.trim(),
          body: body.trim(),
          kind,
          includeArchived,
        }).unwrap();
      else
        await add({
          id: employee.id,
          title: title.trim(),
          body: body.trim(),
          kind,
          includeArchived,
        }).unwrap();
      onDone();
    } catch (e) {
      setError(`${entry ? "The correction" : "It"} was not saved: ${describeError(e as never)}`);
    }
  };

  return (
    <ConfirmCard
      label={entry ? "Correct this memory" : "Add to the memory"}
      question={entry ? "Correct this memory" : `Add something ${employee.name} should know`}
      confirm={entry ? "Save the correction" : "Add it"}
      cancel="Cancel"
      destructive={false}
      busy={adding.isLoading || correcting.isLoading}
      needs={stillNeeded(["a few words", title], [`what ${employee.name} should remember`, body])}
      onSubmit={(e) => void submit(e)}
      onCancel={onDone}
      className={className}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field id={`title-${id}`} label="In a few words" className="sm:col-span-2">
          <Input id={`title-${id}`} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field id={`kind-${id}`} label="Kind">
          <Select id={`kind-${id}`} value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)}>
            {MEMORY_KINDS.map((k) => (
              <option key={k} value={k}>
                {MEMORY_KIND[k]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field id={`body-${id}`} label={`What ${employee.name} should remember`}>
        <Textarea id={`body-${id}`} value={body} onChange={(e) => setBody(e.target.value)} rows={3} className={GROWING} />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-attention-text">
          {error}
        </p>
      )}
    </ConfirmCard>
  );
}

/** Every change to the memory, newest first: what changed, who changed it, and when (MEM-01). */
function MemoryHistory({ changes, entries, onRetry }: { changes: ViewState<MemoryChange[]>; entries: MemoryEntry[]; onRetry: () => void }) {
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="memory-history-title" className="flex flex-col gap-2">
      <h3 id="memory-history-title" className="text-base font-semibold">
        What changed in it
      </h3>
      {changes.kind === "loading" && (
        <Loading label="Loading what changed" className="flex flex-col gap-2">
          <Skeleton className="h-10 rounded-xs" />
          <Skeleton className="h-10 rounded-xs" />
        </Loading>
      )}
      {changes.kind === "failed" && <Failed title="What changed in the memory could not be loaded" reason={changes.reason} status={changes.status} onRetry={onRetry} />}
      {changes.kind === "loaded" &&
        (changes.data.length === 0 ? (
          <p data-state="empty" className="text-sm text-ink-muted">
            Nothing has changed in it yet.
          </p>
        ) : (
          <>
            <ol aria-label="Changes to the memory" className="flex flex-col divide-y rounded-md border bg-surface">
              {(all ? changes.data : changes.data.slice(0, 8)).map((c) => {
                const title = memoryChangeTitle(c, entries);
                const why = memoryChangeWhy(c);
                return (
                  <li key={c.id} className="grid grid-cols-1 gap-x-4 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <span className="min-w-0 text-sm">
                      <span className="font-medium">{memoryChangeLine(c)}</span>
                      {title ? `: ${title}` : ""}
                      {why && <span className="block text-xs text-ink-body">“{why}”</span>}
                    </span>
                    <span className="flex flex-wrap gap-x-3 text-xs text-ink-muted sm:justify-end">
                      <time dateTime={c.at} className="whitespace-nowrap">
                        {timeAgo(c.at)}
                      </time>
                      {c.runId && (
                        <Link href={paths.run(c.runId)} className={cn(LINK, "whitespace-nowrap")}>
                          the work it came from
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            {changes.data.length > 8 && (
              <Button size="sm" variant="quiet" className="self-start" onClick={() => setAll((x) => !x)}>
                {/* The log is read up to its cap: at the cap it says so, never "all" of more than it holds (real-stack review 6, #6). */}
                {all ? "Show the latest only" : changes.data.length >= MEMORY_CHANGES_READ ? `Show the latest ${formatNumber(changes.data.length)} changes` : `Show all ${plural(changes.data.length, "change")}`}
              </Button>
            )}
          </>
        ))}
    </section>
  );
}

function ReviewPanel({ employee, changes, onRetry, editable }: { employee: Employee; changes: ViewState<MemoryChange[]>; onRetry: () => void; editable: boolean }) {
  const [review, state] = useReviewMemoryMutation();
  const [queued, setQueued] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    try {
      const run = await review(employee.id).unwrap();
      setQueued(run.id);
    } catch (e) {
      setError(`The review did not start: ${describeError(e as never)}`);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {/* The sentence whole, the button under it (console-desktop 7 #16: "0 notes merged, … 0 / habits corrected." wrapped against it). */}
      <div className="flex flex-col items-start gap-3">
        <div className="min-w-0">
          {changes.kind === "loading" && (
            <Loading label="Loading the last review" className="flex flex-col gap-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-56" />
            </Loading>
          )}
          {changes.kind === "failed" && (
            <div role="alert" data-state="failed" className="flex flex-col gap-1 text-sm text-attention-text">
              The last review could not be loaded: {changes.reason}
              <Button size="sm" variant="quiet" className="self-start" onClick={onRetry}>
                Try again
              </Button>
            </div>
          )}
          {changes.kind === "loaded" && <ReviewLine changes={changes.data} />}
        </div>
        {editable && (
          <div className="flex flex-wrap items-center gap-3">
            {queued && (
              <Link href={paths.run(queued)} className={cn(LINK, "text-sm")}>
                Review started — watch it
              </Link>
            )}
            <Button size="sm" variant="secondary" onClick={() => void start()} disabled={state.isLoading || queued !== null}>
              Review now
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-attention-text">
          {error}
        </p>
      )}
    </div>
  );
}

function ReviewLine({ changes }: { changes: MemoryChange[] }) {
  const last = lastReview(changes);
  if (!last) {
    return (
      <p data-state="empty" className="text-ink-body">
        <span className="font-semibold">Not reviewed yet.</span> A review merges what repeats, removes what is stale and corrects bad habits.
      </p>
    );
  }
  const parts = [plural(last.merged, "note") + " merged", `${formatNumber(last.removed)} removed as out of date`, plural(last.corrected, "habit") + " corrected"];
  return (
    <p className="flex flex-col gap-0.5">
      <span className="font-semibold">Last review, {timeAgo(last.at)}</span>
      <span className="text-sm text-ink-body">
        {parts.join(", ")}.
        {last.runId && (
          <>
            {" "}
            <Link href={paths.run(last.runId)} className={LINK}>
              See the review
            </Link>
          </>
        )}
      </span>
    </p>
  );
}
