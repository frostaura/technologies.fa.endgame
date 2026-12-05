import { useId, useState, type FormEvent } from "react";
import { Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ConfirmCard } from "@/components/ui/confirm";
import { Field, Input, stillNeeded, Textarea } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { describeError, viewOf } from "@/lib/queryState";
import { useAppSelector } from "@/store";
import { useGetCascadeBelowQuery, useGetCascadeQuery, useRemoveCascadeMutation, useSetCascadeMutation } from "@/store/api";
import type { CascadeValue, ScopeLevel } from "@/store/types";
import { Outcome } from "./NodeControls";
import { contextKeyFrom, contextLabel, contextText, isContextKey } from "./treeManage";
import { fromAbove, setHere, StatusTag } from "@/components/ui/status";

const VALUE_LIMIT = 4000;

/**
 * "What this is": the context a level's work reads — set here, or inherited from above, each saying
 * which level set it — and what levels beneath it replace. A Builder adds, changes and removes the
 * entries set at this level; anyone with a role here reads them.
 */
export function ContextPanel({ scope, name, level, canWrite, nameOf }: { scope: string; name: string; level: ScopeLevel; canWrite: boolean; nameOf: (path: string) => string }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const query = useGetCascadeQuery({ scope, kind: "context" });
  const below = useGetCascadeBelowQuery({ scope, kind: "context" }, { skip: level === "app" });
  const view = viewOf(query);
  const belowView = viewOf(below);
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState<CascadeValue | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const keyName = (key: string) => (technical ? key : contextLabel(key));

  return (
    <section aria-labelledby={`${scope}-what`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={`${scope}-what`} className="font-display text-base font-semibold">
          What this is
        </h3>
        <p className="text-ink-body">What {name} is, said once. Everything beneath it reads this, unless a lower level says it differently.</p>
      </div>
      {refused && <Outcome ok={false}>{refused}</Outcome>}
      {view.kind === "loading" && (
        <Loading label="Loading what this is" className="flex flex-col gap-2">
          <Skeleton className="h-16 rounded-xs" />
          <Skeleton className="h-16 rounded-xs" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed back={false} title="What this is could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {view.data.length === 0 ? (
            <p data-state="empty" className="py-1 text-ink-muted">
              Nothing is said about {name} yet{level === "organisation" ? "" : ", here or above it"}.
            </p>
          ) : (
            <ul aria-label={`What ${name} is`} className="flex flex-col gap-2">
              {view.data.map((entry) =>
                replacing?.key === entry.key ? (
                  <li key={entry.key}>
                    <ContextForm scope={scope} name={name} entry={entry} onDone={() => setReplacing(null)} onRefused={setRefused} />
                  </li>
                ) : (
                  <ContextRow key={entry.key} entry={entry} scope={scope} name={name} label={keyName(entry.key)} canWrite={canWrite} nameOf={nameOf} onChange={() => setReplacing(entry)} />
                ),
              )}
            </ul>
          )}
        </>
      )}
      {canWrite ? (
        adding ? (
          <ContextForm scope={scope} name={name} flat onDone={() => setAdding(false)} onRefused={setRefused} />
        ) : (
          <Button variant="secondary" size="sm" className="self-start" onClick={() => setAdding(true)}>
            Say something about {name}
          </Button>
        )
      ) : (
        <p className="text-sm text-ink-muted">A Builder or above changes what is said here.</p>
      )}

      {level !== "app" && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <h3 className="font-display text-base font-semibold">Said differently beneath it</h3>
          {belowView.kind === "loading" && (
            <Loading label="Loading what lower levels say" className="flex flex-col gap-2">
              <Skeleton className="h-10 rounded-xs" />
            </Loading>
          )}
          {belowView.kind === "failed" && <Failed back={false} title="What lower levels say could not be loaded" reason={belowView.reason} status={belowView.status} onRetry={() => void below.refetch()} />}
          {belowView.kind === "loaded" &&
            (belowView.data.length === 0 ? (
              <p data-state="empty" className="text-sm text-ink-muted">
                Nothing beneath {name} replaces or adds to this.
              </p>
            ) : (
              <ul aria-label={`Said beneath ${name}`} className="flex flex-col gap-1.5">
                {belowView.data.map((entry) => {
                  const replaces = view.kind === "loaded" && view.data.some((x) => x.key === entry.key);
                  return (
                    <li key={`${entry.setAtPath}#${entry.key}`} className="flex flex-col gap-0.5 rounded-xs bg-ground px-3 py-2">
                      {/* Where it is said, as words that wrap beside the name: a long division name is never a cut tag on a line of its own (console-small 28). */}
                      <span className="break-words">
                        <span className="font-medium">{keyName(entry.key)}</span>
                        <span className="text-sm text-ink-muted"> · {replaces ? `${nameOf(entry.setAtPath)} replaces it` : `only for ${nameOf(entry.setAtPath)}`}</span>
                      </span>
                      <span className="break-words text-sm text-ink-body">{contextText(entry.value)}</span>
                      {technical && <code className="break-all font-mono text-xs text-ink-muted">{entry.setAtPath}</code>}
                    </li>
                  );
                })}
              </ul>
            ))}
        </div>
      )}
    </section>
  );
}

function ContextRow({ entry, scope, name, label, canWrite, nameOf, onChange }: { entry: CascadeValue; scope: string; name: string; label: string; canWrite: boolean; nameOf: (path: string) => string; onChange: () => void }) {
  const [remove, removing] = useRemoveCascadeMutation();
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const here = entry.setAtPath === scope;
  const replaced = entry.overrides.filter((p) => p !== scope);

  const drop = async () => {
    setConfirming(false);
    setProblem(null);
    try {
      await remove({ scope, kind: "context", key: entry.key }).unwrap();
    } catch (e) {
      setProblem(`It was not removed: ${describeError(e as never)} It is still said here.`);
    }
  };

  return (
    <li data-context={entry.key} className="flex flex-col gap-1.5 rounded-xs border border-border-strong bg-surface px-4 py-3">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <StatusTag tag={here ? setHere("Said here") : fromAbove(nameOf(entry.setAtPath))} />
      </span>
      <span className="whitespace-pre-line break-words text-ink-body">{contextText(entry.value)}</span>
      <span className="text-xs text-ink-muted">
        {entry.setAt ? `Set ${formatDate(entry.setAt)}` : "Set"}
        {here && replaced.length > 0 ? ` · Replaces what ${replaced.map(nameOf).join(" and ")} says` : ""}
      </span>
      {canWrite && !confirming && (
        <span className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="secondary" onClick={onChange}>
            {here ? "Change" : "Say it differently here"}
          </Button>
          {here && (
            <Button size="sm" variant="danger-outline" disabled={removing.isLoading} onClick={() => setConfirming(true)}>
              {replaced.length > 0 ? `Remove it; ${nameOf(replaced[0] ?? "")}'s applies again` : "Remove it"}
            </Button>
          )}
        </span>
      )}
      {confirming && (
        <ConfirmCard
          role="alertdialog"
          focus
          label={`Remove ${label}?`}
          question={`Remove ${label} from ${name}?`}
          detail={replaced.length > 0 ? `What ${nameOf(replaced[0] ?? "")} says applies here again.` : `Nothing is said about ${label.toLowerCase()} here once it is gone.`}
          confirm="Yes, remove it"
          cancel="Keep it"
          onConfirm={() => void drop()}
          onCancel={() => setConfirming(false)}
        />
      )}
      {problem && <Outcome ok={false}>{problem}</Outcome>}
    </li>
  );
}

function ContextForm({ scope, name, entry, flat = false, onDone, onRefused }: { scope: string; name: string; entry?: CascadeValue; flat?: boolean; onDone: () => void; onRefused: (reason: string | null) => void }) {
  const [save, saving] = useSetCascadeMutation();
  const [label, setLabel] = useState(entry ? contextLabel(entry.key) : "");
  const [text, setText] = useState(entry ? contextText(entry.value) : "");
  const ids = { label: useId(), text: useId() };
  const key = entry?.key ?? contextKeyFrom(label);
  const keyProblem = !entry && label.trim() && !isContextKey(key) ? "Name it with letters or digits." : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isContextKey(key) || !text.trim() || text.length > VALUE_LIMIT) return;
    onRefused(null);
    onDone(); // Optimistic: the entry shows at once, and goes back if it is refused.
    try {
      await save({ scope, kind: "context", key, value: text.trim() }).unwrap();
    } catch (e) {
      onRefused(`${contextLabel(key)} was not saved: ${describeError(e as never)} What was said before is back.`);
    }
  };

  return (
    <ConfirmCard
      label={entry ? `Change ${contextLabel(entry.key)}` : "Say something about this level"}
      question={entry ? contextLabel(entry.key) : `Say something about ${name}`}
      confirm={entry ? "Save it" : "Add it"}
      cancel="Cancel"
      destructive={false}
      flat={flat}
      busy={saving.isLoading}
      needs={stillNeeded(...(entry ? [] : [["what it is about", label] as [string, string]]), ["what it says", text])}
      onSubmit={(e) => void submit(e)}
      onCancel={onDone}
    >
      {entry ? null : (
        <Field id={ids.label} label="What it is about" hint="For example: Purpose, Audience, House style." problem={keyProblem}>
          <Input id={ids.label} value={label} onChange={(e) => setLabel(e.target.value)} aria-describedby={`${ids.label}-hint`} />
        </Field>
      )}
      <Field id={ids.text} label="What it says" problem={text.length > VALUE_LIMIT ? `At most ${VALUE_LIMIT} characters.` : null}>
        <Textarea id={ids.text} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
    </ConfirmCard>
  );
}
