import { useState, useId } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Button } from "@/components/ui/button";
import { CHIP } from "@/components/ui/chip";
import { Input, Select } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { PageHeader, SECTION, SIDE_TITLE } from "@/components/ui/page";
import { RISE, stagger } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { effectiveRole } from "@/lib/roles";
import { navigate, paths, useLocation } from "@/lib/router";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { useAppSelector } from "@/store";
import { useClearAutonomyMutation, useClearRuleSetMutation, useGetAutonomyQuery, useGetMeQuery, useSetAutonomyMutation, useSetRuleSetMutation } from "@/store/api";
import type { Autonomy, RuleSet, Tree } from "@/store/types";
import { Fold } from "@/components/Fold";
import { formatNumber, plural } from "@/lib/format";
import { AppShell } from "../shell/AppShell";
import { KNOWN_TOOLS, scopeName, toolLabel } from "../workforce/workforceModel";
import { placeName, placeOptions } from "@/lib/places";
import { groupRules } from "./autonomyModel";
import { setHere, StatusTag } from "@/components/ui/status";

const CHECKPOINTS: { key: "start" | "plan" | "hire"; label: string; detail: string }[] = [
  { key: "start", label: "Before work starts", detail: "Wait for your word once the estimate is known." },
  { key: "plan", label: "Before the plan is carried out", detail: "Show you the plan and wait for you to agree it." },
  { key: "hire", label: "Before anyone is hired", detail: "Every hire waits for you, even inside the budget." },
];

const STAGES: Record<string, string> = {
  all: "Every stage",
  research: "Research",
  plan: "Planning",
  build: "Building",
  evaluate: "Checking the work",
  review: "Security review",
  conversation: "The conversation",
};

function stageLabel(stage: string): string {
  return STAGES[stage] ?? stage;
}

/** Where a value came from, said plainly: set here, inherited from a level above, or not set anywhere. */
function Origin({ setAtPath, scope, tree, fallback }: { setAtPath: string | null; scope: string; tree: Tree | undefined; fallback: string }) {
  if (!setAtPath) return <span className="text-sm text-ink-muted">{fallback}</span>;
  if (setAtPath === scope) return <StatusTag tag={setHere()} />;
  return <span className="text-sm text-ink-muted">Inherited from {scopeName(tree, setAtPath)}</span>;
}

/**
 * "Use the inherited setting": a quiet action beside the "Set here" it undoes, drawn as the link it is. At the
 * organisation there is nothing above to inherit, so it says what clearing it really does (real-stack 36).
 */
function UseInherited({ busy, onClick, root }: { busy: boolean; onClick: () => void; root: boolean }) {
  return (
    // Its words, not its padding, line up with the words around it: ending on the rows' right edge from sm (console-desktop 8
    // #30), starting where the "Set here" line starts on a phone (console-small 8 #35).
    <Button size="sm" variant="quiet" disabled={busy} onClick={onClick} className="max-sm:-ml-3 sm:-mr-3">
      {root ? "Use the default" : "Use the inherited setting"}
    </Button>
  );
}

/** Autonomy, checkpoints and stage rule sets at any level of the tree. */
export function AutonomyView() {
  const { search } = useLocation();
  // In God mode, the organisation the operator entered (OP-04).
  const tree = useActiveTree();
  const me = useGetMeQuery(undefined);
  const org = tree.data?.organisation;
  const scope = search.get("scope") ?? org?.slug ?? "";
  const query = useGetAutonomyQuery(scope, { skip: !scope });
  const view = scope ? viewOf(query) : tree.isError ? { kind: "failed" as const, reason: "The organisation could not be read.", status: null } : { kind: "loading" as const };
  // The role at this level, as the server resolves it: the deepest grant wins (PPL-01).
  const role = effectiveRole(tree.data, me.data, scope);
  const admin = role === "admin" || role === "owner";
  const readOnly = useId();

  return (
    <AppShell scope={scope.includes("/") ? scope : undefined} crumbs={[...(org && !scope.includes("/") ? [{ label: org.name, href: paths.home() }] : []), { label: "Autonomy" }]} aside={<CascadeAside />}>
      <PageHeader
        className={RISE}
        title={`How much ${placeName(tree.data, scope)} does on its own`}
        lead="Set once for the organisation, narrowed for a division, project or app. The credit budget is the limit that is always on."
        actions={
          tree.data && (
            <span className="flex w-full flex-col gap-1 sm:w-auto">
              <label htmlFor="autonomy-scope" className="text-sm text-ink-muted">
                Level
              </label>
              <Select id="autonomy-scope" value={scope} onChange={(e) => navigate(paths.autonomy(e.target.value), { replace: true })} className="sm:w-64">
                {placeOptions(tree.data).map((p) => (
                  <option key={p.scope} value={p.scope}>
                    {p.option}
                  </option>
                ))}
              </Select>
            </span>
          )
        }
      />
      {!admin && view.kind === "loaded" && (
        // The reason every control below is disabled for this person (each names it: the controls sweep).
        <div id={readOnly}>
          <Alert role="note" title="You can read these. An Admin or the Owner sets them." />
        </div>
      )}
      {view.kind === "loading" && (
        <Loading label="Loading the autonomy settings" className="flex flex-col gap-4">
          <Skeleton className="h-32 rounded-md" />
          <Skeleton className="h-48 rounded-md" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The autonomy settings could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          <ErrorBoundary name="Autonomy and checkpoints">
            <ModeAndCheckpoints autonomy={view.data} tree={tree.data} admin={admin} why={admin ? undefined : readOnly} />
          </ErrorBoundary>
          <ErrorBoundary name="The rule sets">
            <RuleSets autonomy={view.data} tree={tree.data} admin={admin} />
          </ErrorBoundary>
        </>
      )}
    </AppShell>
  );
}

function ModeAndCheckpoints({ autonomy, tree, admin, why }: { autonomy: Autonomy; tree: Tree | undefined; admin: boolean; why?: string }) {
  const [set, setState] = useSetAutonomyMutation();
  const [clear, clearState] = useClearAutonomyMutation();
  const [error, setError] = useState<string | null>(null);
  const scope = autonomy.scope;
  const busy = setState.isLoading || clearState.isLoading;

  const run = async (work: () => Promise<unknown>) => {
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(`Not changed: ${describeError(e as never)}`);
    }
  };

  const modes = [
    { value: "auto" as const, title: "Auto-mode", detail: "The workforce runs the whole lifecycle on its own, inside the budget. A verdict of “do not build” still waits for you." },
    { value: "checkpoints" as const, title: "Checkpoints", detail: "The workforce stops for your sign-off at the checkpoints you switch on below." },
  ];

  return (
    <>
      <section aria-labelledby="mode-title" className={cn("flex flex-col gap-3", RISE, stagger(1))}>
        {/* Its controls end where the cards' words end (their px-5), so every "Use the default" shares one right edge. */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:pr-5">
          <h2 id="mode-title" className={SECTION}>
            How it works
          </h2>
          <span className="flex flex-wrap items-center gap-1">
            <Origin setAtPath={autonomy.autonomySetAtPath} scope={scope} tree={tree} fallback="Not set anywhere: auto-mode by default" />
            {admin && autonomy.autonomySetAtPath === scope && <UseInherited root={!scope.includes("/")} busy={busy} onClick={() => void run(() => clear({ scope, key: "autonomy" }).unwrap())} />}
          </span>
        </div>
        <div role="radiogroup" aria-label="How it works" className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {modes.map((m) => {
            const on = autonomy.autonomy === m.value;
            return (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={on}
                aria-describedby={why}
                disabled={!admin || busy}
                onClick={() => !on && void run(() => set({ scope, autonomy: m.value }).unwrap())}
                className={cn(
                  "flex flex-col gap-1.5 rounded-md border px-5 py-4 text-left transition-colors disabled:cursor-default",
                  on ? "border-primary bg-primary-tint ring-2 ring-primary" : "bg-surface hover:bg-ground",
                )}
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span aria-hidden className={cn("size-4 rounded-full border-2", on ? "border-primary bg-primary" : "border-border-strong")} />
                  {m.title}
                </span>
                <span className="text-ink-body">{m.detail}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="checkpoints-title" className={cn("flex flex-col gap-3", RISE, stagger(2))}>
        <h2 id="checkpoints-title" className={SECTION}>
          Checkpoints
        </h2>
        {autonomy.autonomy === "auto" && <p className="text-ink-muted">Checkpoints stop work only in checkpoints mode. They are kept for when you switch.</p>}
        <ul className="flex flex-col overflow-hidden rounded-md border bg-surface shadow-card">
          {CHECKPOINTS.map((c) => {
            const value = autonomy.checkpoints[c.key] ?? { on: false, setAtPath: null };
            return (
              <li key={c.key} className="grid grid-cols-lead-grow items-start gap-x-4 gap-y-1 border-b px-5 py-4 last:border-b-0 sm:grid-cols-lead-grow-end sm:items-center">
                <Switch label={c.label} on={value.on} disabled={!admin || busy} describedBy={why} onChange={(on) => void run(() => set({ scope, checkpoints: { [c.key]: on } }).unwrap())} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{c.label}</span>
                  <span className="text-sm text-ink-body">{c.detail}</span>
                </span>
                <span className="col-start-2 flex flex-wrap items-center gap-1 sm:col-start-3 sm:justify-end">
                  <Origin setAtPath={value.setAtPath} scope={scope} tree={tree} fallback="Not set anywhere: off" />
                  {admin && value.setAtPath === scope && <UseInherited root={!scope.includes("/")} busy={busy} onClick={() => void run(() => clear({ scope, key: `checkpoint.${c.key}` }).unwrap())} />}
                </span>
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="rounded-xs bg-attention-tint px-4 py-3 text-attention-text">
            {error}
          </p>
        )}
      </section>
    </>
  );
}

function Switch({ label, on, disabled, describedBy, onChange }: { label: string; on: boolean; disabled: boolean; describedBy?: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("relative inline-flex h-8 w-14 min-w-touch shrink-0 items-center rounded-full bg-clip-padding p-1 transition-colors disabled:opacity-60 phone:h-auto touch:min-h-touch phone:border-y-touch phone:border-transparent", on ? "bg-primary" : "bg-border-strong")}
    >
      <span aria-hidden className={cn("size-6 rounded-full bg-surface shadow-toggle transition-transform motion-reduce:transition-none", on ? "translate-x-6" : "translate-x-0")} />
      <span className="sr-only">{on ? "On" : "Off"}</span>
    </button>
  );
}

/** A stage with nothing of its own to show: no rule in any list, none set here, no checkpoint of its own. */
function quietStage(rule: RuleSet | null, scope: string): boolean {
  return !rule || (rule.deny.length === 0 && rule.ask.length === 0 && rule.allow.length === 0 && rule.setAtPath !== scope && rule.checkpoints.length === 0);
}

function RuleSets({ autonomy, tree, admin }: { autonomy: Autonomy; tree: Tree | undefined; admin: boolean }) {
  // The stage an Admin chose to set rules for from the one line of empty stages: it gets a row of its own, its form open.
  const [adding, setAdding] = useState<string | null>(null);
  // A stage whose rules were just removed here keeps its row for this visit, so it never vanishes from under the press.
  const [kept, setKept] = useState<readonly string[]>([]);
  const ruleOf = (stage: string) => autonomy.ruleSets.find((r) => r.stage === stage) ?? null;
  const quiet = autonomy.stages.filter((s) => quietStage(ruleOf(s), autonomy.scope) && s !== adding && !kept.includes(s));
  const shown = autonomy.stages.filter((s) => !quiet.includes(s));
  return (
    <section aria-labelledby="rules-title" className={cn("flex flex-col gap-3", RISE, stagger(3))}>
      <div className="flex flex-col gap-1">
        <h2 id="rules-title" className={SECTION}>
          Rules for each stage
        </h2>
        <p className="max-w-prose text-ink-body">What the workforce may not do, what needs your sign-off first, and what it may do freely. A stage's own rules add to those for every stage.</p>
      </div>
      <Fold title="The stages" summary={`${plural(autonomy.stages.length, "stage")}, ${formatNumber(autonomy.ruleSets.length)} with rules of their own`}>
        <Table label="Rules for each stage" columns={admin ? [...MATRIX, MATRIX_ACTION] : MATRIX}>
          {shown.map((stage) => (
            <StageRules key={stage} stage={stage} rule={ruleOf(stage)} scope={autonomy.scope} tree={tree} admin={admin} opened={stage === adding} onClosed={() => setAdding(null)} onRemoved={() => setKept((k) => [...k, stage])} />
          ))}
          {/* The stages with no rules of their own are one line, never a row each of "No rules set" and three dashes (real-stack 44). */}
          {quiet.length > 0 && (
            <li data-quiet-stages="" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5 text-sm text-ink-body max-sm:px-4">
              <span>{shown.length === 0 ? "No stage has rules of its own yet" : "No rules of their own"}{admin ? ". Set some for:" : `: ${listStages(quiet)}.`}</span>
              {admin && (
                <span className="flex flex-wrap gap-2">
                  {quiet.map((stage) => (
                    <Button key={stage} size="sm" variant="secondary" aria-label={`Set rules for ${stageLabel(stage)}`} onClick={() => setAdding(stage)}>
                      {stageLabel(stage)}
                    </Button>
                  ))}
                </span>
              )}
            </li>
          )}
        </Table>
      </Fold>
    </section>
  );
}

type ListName = "deny" | "ask" | "allow";

/** Each list, with a rule it might hold: the technical editor's placeholder, short enough to show whole. */
const LISTS: { key: ListName; title: string; example: string }[] = [
  { key: "deny", title: "May not", example: "run(rm -rf *)" },
  { key: "ask", title: "Asks you first", example: "run(npm install*)" },
  { key: "allow", title: "May do", example: "edit_file" },
];

/** The stage matrix's columns: the stage and where its rules were set, the three lists, and (for an Admin) its one action. */
const MATRIX: Column[] = [{ key: "stage", header: "Stage", kind: "text" }, ...LISTS.map((l) => ({ key: l.key, header: l.title, kind: "text" as const }))];
// A fixed track: each row is its own grid, so "Change" beside "Set rules here" moved every list's column (real-stack 36).
const MATRIX_ACTION: Column = { key: "change", header: "Change", kind: "action", hideHeader: true, track: "9.5rem" };

/** One list's cell in a stage's row: each tool once, and in technical mode the rules beneath it as the harness reads them. */
function RuleCell({ rules, mode }: { rules: string[]; mode: "normal" | "technical" }) {
  const groups = groupRules(rules);
  return (
    <>
      {groups.length === 0 ? (
        <span className="text-ink-muted">—</span>
      ) : (
        <ul className="flex min-w-0 flex-col gap-1.5">
          {groups.map((g) => (
            <li key={g.tool} title={mode === "normal" && g.limited ? g.rules.join(", ") : undefined} className="flex min-w-0 flex-col text-sm">
              <span>{g.label}</span>
              {mode === "technical" &&
                g.rules.map((r) => (
                  <code key={r} className="break-all font-mono text-xs text-ink-muted">
                    {r}
                  </code>
                ))}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** "Research, Planning and Security review". */
function listStages(stages: string[]): string {
  const names = stages.map(stageLabel);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function StageRules({ stage, rule, scope, tree, admin, opened = false, onClosed, onRemoved }: { stage: string; rule: RuleSet | null; scope: string; tree: Tree | undefined; admin: boolean; opened?: boolean; onClosed?: () => void; onRemoved?: () => void }) {
  const mode = useAppSelector((s) => s.ui.mode);
  const [editing, setEditingState] = useState(opened);
  // Closing the form of a stage opened from the line of empty stages, with nothing saved, puts it back on that line.
  const setEditing = (on: boolean) => {
    setEditingState(on);
    if (!on) onClosed?.();
  };
  const [draft, setDraft] = useState<Record<ListName, string[]>>({ deny: rule?.deny ?? [], ask: rule?.ask ?? [], allow: rule?.allow ?? [] });
  const [save, saveState] = useSetRuleSetMutation();
  const [clear, clearState] = useClearRuleSetMutation();
  const [error, setError] = useState<string | null>(null);
  const busy = saveState.isLoading || clearState.isLoading;
  const setHere = rule?.setAtPath === scope;
  const empty = !rule || (rule.deny.length === 0 && rule.ask.length === 0 && rule.allow.length === 0);

  const start = () => {
    setDraft({ deny: rule?.deny ?? [], ask: rule?.ask ?? [], allow: rule?.allow ?? [] });
    setError(null);
    setEditing(true);
  };

  const submit = async () => {
    setError(null);
    setEditingState(false);
    try {
      await save({ scope, stage, ...draft, checkpoints: rule?.checkpoints ?? [] }).unwrap();
      // Saved, the stage keeps its row (its rules are set here now); a refusal keeps it too, with what went wrong under it.
    } catch (e) {
      setError(`The rules were not saved: ${describeError(e as never)} They are as they were.`);
    }
  };

  const remove = async () => {
    setError(null);
    try {
      await clear({ scope, stage }).unwrap();
      onRemoved?.();
    } catch (e) {
      setError(`Not removed: ${describeError(e as never)}`);
    }
  };

  const notes = (setHere && rule && rule.overrides.length > 0) || (rule && rule.checkpoints.length > 0);
  return (
    <TableRow
      data-stage={stage}
      after={
        notes || editing || error ? (
          <>
            {notes && (
              <div className="flex flex-col gap-1 text-sm text-ink-body">
                {setHere && rule && rule.overrides.length > 0 && <p className="text-ink-muted">Replaces the rules set at {rule.overrides.map((p) => scopeName(tree, p)).join(", ")}.</p>}
                {rule && rule.checkpoints.length > 0 && <p>Also stops for you at: {rule.checkpoints.join(", ")}.</p>}
              </div>
            )}
            {editing && (
              <div className="flex flex-col gap-4 rounded-xs bg-ground p-4">
                <RuleEditor draft={draft} onChange={setDraft} mode={mode} stage={stage} />
                {/* Saving, the way back, and — where the rules are set here — taking them away, on one line. */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => void submit()} disabled={busy}>
                    Save for {scopeName(tree, scope)}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  {setHere && (
                    <Button size="sm" variant="danger-outline" className="sm:ml-auto" onClick={() => void remove()} disabled={busy}>
                      Remove here
                    </Button>
                  )}
                </div>
              </div>
            )}
            {error && (
              <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
                {error}
              </p>
            )}
          </>
        ) : undefined
      }
    >
      <Cell col="stage" primary>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:flex-col sm:items-start">
          <h3 className="font-semibold">{stageLabel(stage)}</h3>
          {rule && <Origin setAtPath={rule.setAtPath} scope={scope} tree={tree} fallback="" />}
          {empty && <span className="text-sm text-ink-muted">No rules set for this stage</span>}
        </span>
      </Cell>
      {LISTS.map((l) => (
        <Cell key={l.key} col={l.key}>
          <RuleCell rules={empty ? [] : (rule?.[l.key] ?? [])} mode={mode} />
        </Cell>
      ))}
      {admin && (
        <Cell col="change">
          {!editing && (
            <Button size="sm" variant="secondary" onClick={start} disabled={busy}>
              {setHere ? "Change" : "Set rules here"}
            </Button>
          )}
        </Cell>
      )}
    </TableRow>
  );
}

function RuleEditor({ draft, onChange, mode, stage }: { draft: Record<ListName, string[]>; onChange: (d: Record<ListName, string[]>) => void; mode: "normal" | "technical"; stage: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {LISTS.map((l) => (
        <RuleList key={l.key} title={l.title} example={l.example} rules={draft[l.key]} mode={mode} id={`${stage}-${l.key}`} onChange={(rules) => onChange({ ...draft, [l.key]: rules })} />
      ))}
    </div>
  );
}

function RuleList({ title, example, rules, mode, id, onChange }: { title: string; example: string; rules: string[]; mode: "normal" | "technical"; id: string; onChange: (rules: string[]) => void }) {
  const [next, setNext] = useState("");
  const add = () => {
    const rule = next.trim();
    if (!rule || rules.includes(rule)) return;
    onChange([...rules, rule]);
    setNext("");
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold">{title}</legend>
      <ul className="flex flex-wrap gap-1.5">
        {rules.map((r) => (
          <li key={r}>
            <button type="button" onClick={() => onChange(rules.filter((x) => x !== r))} className={cn(CHIP, "min-h-touch bg-surface px-3 hover:bg-attention-tint", mode === "technical" && "font-mono text-xs")}>
              {mode === "technical" ? r : toolLabel(r, mode)}
              <span aria-hidden>×</span>
              <span className="sr-only">Remove</span>
            </button>
          </li>
        ))}
      </ul>
      <label htmlFor={`add-${id}`} className="sr-only">
        Add to {title}
      </label>
      {mode === "technical" ? (
        <span className="flex gap-2">
          <Input
            id={`add-${id}`}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            placeholder={example}
            title="A tool, or a tool with a pattern"
            className="flex-1 font-mono"
          />
          <Button size="sm" variant="secondary" onClick={add}>
            Add
          </Button>
        </span>
      ) : (
        <span className="flex gap-2">
          <Select id={`add-${id}`} value={next} onChange={(e) => setNext(e.target.value)} className="flex-1">
            <option value="">Choose…</option>
            {KNOWN_TOOLS.filter((t) => !rules.includes(t)).map((t) => (
              <option key={t} value={t}>
                {toolLabel(t, "normal")}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" onClick={add} disabled={!next}>
            Add
          </Button>
        </span>
      )}
    </fieldset>
  );
}

function CascadeAside() {
  return (
    <>
      <section className={cn("flex flex-col gap-2.5", RISE)}>
        <h2 className={SIDE_TITLE}>One rule, used everywhere</h2>
        <p className="text-ink-body">Whatever is set at a level holds for everything beneath it, until a lower level narrows it. Each value says where it was set.</p>
      </section>
      <section className="flex flex-col gap-2.5">
        <h2 className={SIDE_TITLE}>What never changes</h2>
        <ul className="flex flex-col gap-2 text-ink-body">
          <li>The credit budget is always on.</li>
          <li>No one may make an app public but a person.</li>
          <li>Nothing is built over a red line.</li>
          <li>Repairing its own mistake is never billed.</li>
        </ul>
      </section>
    </>
  );
}

