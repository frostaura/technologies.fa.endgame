import { Fragment, useId, useState, type FormEvent } from "react";
import { ConfirmCard } from "@/components/ui/confirm";
import { TAP } from "@/lib/touch";
import { Link } from "@/components/Link";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input, StillNeeded, stillNeeded } from "@/components/ui/field";
import { LINK } from "@/components/ui/layout";
import { PageHeader, SECTION, SIDE_TITLE } from "@/components/ui/page";
import { timeAgo } from "@/lib/format";
import { RISE, stagger } from "@/lib/motion";
import { describeError, errorStatus, viewOf, type ViewState } from "@/lib/queryState";
import { paths, useLocation } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useAppDispatch } from "@/store";
import { useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { useGetMeQuery, useGetSecretsQuery, useRemoveSecretMutation } from "@/store/api";
import { secretNameProblem, setSecret } from "@/store/sensitive";
import type { SecretList, SecretName, Tree } from "@/store/types";
import { AppShell, type Crumb } from "../shell/AppShell";
import { namesFor } from "../home/treeModel";
import { setHere as setHereTag, StatusTag } from "@/components/ui/status";

/**
 * The secrets that apply at one scope of the tree: their names, the level that set each, and those
 * set beneath it. A value is write-only — typed, sent, and gone; it is never shown or kept.
 */
export function SecretsView() {
  const { search } = useLocation();
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const tree = useActiveTree();
  const scope = search.get("scope") || active.organisation?.slug || "";
  const query = useGetSecretsQuery(scope, { skip: !scope });
  // With no scope named, the organisation's own is used; before one exists there is nothing to show.
  const view: ViewState<SecretList> | "no-organisation" = scope
    ? viewOf(query)
    : me.data
      ? "no-organisation"
      : me.isError
        ? { kind: "failed", reason: describeError(me.error), status: errorStatus(me.error) }
        : { kind: "loading" };
  const names = namesFor(tree.data, scope || null);
  const here = names[names.length - 1] ?? scope;
  const parts = scope.split("/");

  // Each level above goes to its own secrets; the level shown goes to that place itself (the org chart, or Manage at it) —
  // as a link to these same secrets it did nothing, and the phone's "Up to …" with it (the controls sweep).
  const crumbs: Crumb[] = [
    ...names.map((label, i) => {
      const at = parts.slice(0, i + 1).join("/");
      return { label, href: i < names.length - 1 ? paths.secrets(at) : at.includes("/") ? paths.manage(at) : paths.home() };
    }),
    { label: "Secrets" },
  ];
  // One outcome on the page at a time: the next action, anywhere on it, replaces the last one's words.
  const [notice, setNotice] = useState<Notice>(null);

  return (
    <AppShell crumbs={crumbs} aside={view !== "no-organisation" && view.kind === "loaded" ? <AddSecret scope={scope} where={here} existing={view.data.effective} notice={notice} onNotice={setNotice} /> : undefined}>
      {/* Before an organisation is named there is nothing to name the secrets for. */}
      <PageHeader
        className={RISE}
        title={here ? `Secrets for ${here}` : "Secrets"}
        lead="What applies here, and where each was set. A secret set higher up applies beneath unless a lower level sets its own. A value is never shown, not even to you: to change one, replace it."
      />

      {view === "no-organisation" ? (
        <Empty icon="organisation" title="There are no secrets until your organisation is named">
          <Link href={paths.start()} className={LINK}>
            Start
          </Link>
        </Empty>
      ) : (
        <>
          {view.kind === "loading" && (
            <Loading label="Loading the secrets" className="flex flex-col gap-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20 rounded-md" />
              ))}
            </Loading>
          )}
          {view.kind === "failed" && (
            <Failed title={view.status === 403 ? "You cannot see the secrets here" : "The secrets could not be loaded"} reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />
          )}
          {view.kind === "loaded" && (
            <>
              {view.stale && <Stale reason={view.stale.reason} />}
              <SecretsBody list={view.data} tree={tree.data} where={here} notice={notice} onNotice={setNotice} />
            </>
          )}
        </>
      )}
    </AppShell>
  );
}

/** What the last action on the page came to, and where it was taken; null once another starts. */
type Notice = { at: string; ok: boolean; text: string } | null;

interface NoticeProps {
  notice: Notice;
  onNotice: (notice: Notice) => void;
}

function NoticeLine({ notice, at }: { notice: Notice; at: string }) {
  if (notice?.at !== at) return null;
  return (
    <p role={notice.ok ? "status" : "alert"} data-state={notice.ok ? undefined : "failed"} className={cn("rounded-xs px-4 py-3", notice.ok ? "bg-success-tint text-success-text" : "border border-attention-line bg-attention-tint text-attention-text")}>
      {notice.text}
    </p>
  );
}

function SecretsBody({ list, tree, where, notice, onNotice }: { list: SecretList; tree: Tree | undefined; where: string } & NoticeProps) {
  const nameOf = (path: string) => namesFor(tree, path).slice(-1)[0] ?? path;
  return (
    <div className="grid grid-cols-1 items-start gap-6 2xl:grid-cols-3">
      <section aria-label="Secrets that apply here" className={cn("flex flex-col gap-3 2xl:col-span-2", RISE, stagger(1))}>
        <h2 className={SECTION}>Applies here</h2>
        {list.effective.length === 0 ? (
          <Empty icon="secrets" title={`No secrets apply to ${where}`}>
            Add one, and everything here and beneath it can read it by name.
          </Empty>
        ) : (
          <ul aria-label="Secrets" className="flex flex-col divide-y overflow-hidden rounded-md border bg-surface shadow-card">
            {list.effective.map((secret) => (
              <SecretRow key={secret.name} secret={secret} scope={list.scope} nameOf={nameOf} notice={notice} onNotice={onNotice} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Secrets set beneath" className={cn("flex flex-col gap-3", RISE, stagger(2))}>
        <h2 className={SECTION}>Set beneath</h2>
        {list.setBelow.length === 0 ? (
          <p data-state="empty" className="py-1 text-ink-muted">
            Nothing beneath {where} sets a secret of its own.
          </p>
        ) : (
          <ul aria-label="Set beneath" className="flex flex-col divide-y overflow-hidden rounded-md border bg-surface shadow-card">
            {list.setBelow.map((b) => (
              // The same row as "Applies here": the name, and under it where it was set (console-desktop 41) — never the
              // place 640 px away at the row's far edge.
              <li key={`${b.setAtPath}#${b.name}`} className="flex min-w-0 flex-col gap-1 px-5 py-4">
                <code className="break-words font-mono font-semibold">
                  <SecretName name={b.name} />
                </code>
                <span className="text-sm text-ink-muted">
                  Set at{" "}
                  <Link href={paths.secrets(b.setAtPath)} className={cn(LINK, TAP)}>
                    {nameOf(b.setAtPath)}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SecretRow({ secret, scope, nameOf, notice, onNotice }: { secret: SecretName; scope: string; nameOf: (path: string) => string } & NoticeProps) {
  const [mode, setModeState] = useState<"idle" | "replace" | "remove">("idle");
  const [remove, removing] = useRemoveSecretMutation();
  const setHere = !secret.inherited;
  const at = `row:${secret.name}`;
  // Opening or closing anything is a new action: what the last one came to no longer stands.
  const setMode = (next: "idle" | "replace" | "remove") => {
    onNotice(null);
    setModeState(next);
  };

  const confirmRemove = async () => {
    setMode("idle");
    try {
      await remove({ scope, name: secret.name }).unwrap();
    } catch (e) {
      onNotice({ at, ok: false, text: `${secret.name} was not removed: ${describeError(e as never)} It still applies.` });
    }
  };

  return (
    // The row, then — directly under it, in the same item — what its controls opened, anchored to them.
    <li className="flex flex-col gap-3 px-5 py-4">
      <div className="grid grid-cols-1 items-center gap-x-4 gap-y-3 sm:grid-cols-grow-end">
        <div className="flex min-w-0 flex-col gap-1">
          <code className="break-words font-mono font-semibold">
            <SecretName name={secret.name} />
          </code>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            {setHere ? (
              <StatusTag tag={setHereTag()} />
            ) : (
              <span>
                Inherited from{" "}
                <Link href={paths.secrets(secret.setAtPath)} className={cn(LINK, TAP)}>
                  {nameOf(secret.setAtPath)}
                </Link>
              </span>
            )}
            <span>
              {secret.setAtLevel.charAt(0).toUpperCase() + secret.setAtLevel.slice(1)} level · set {timeAgo(secret.setAt)}
            </span>
          </div>
          {secret.overrides.length > 0 && <span className="text-sm text-ink-body">Replaces the one set at {secret.overrides.map(nameOf).join(", ")}.</span>}
        </div>
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <Button size="sm" variant="secondary" onClick={() => setMode(mode === "replace" ? "idle" : "replace")} aria-expanded={mode === "replace"}>
            {setHere ? "Replace" : "Set its own here"}
          </Button>
          {setHere && (
            <Button size="sm" variant="danger-outline" disabled={removing.isLoading} onClick={() => setMode("remove")}>
              Remove
            </Button>
          )}
        </div>
      </div>

      <NoticeLine notice={notice} at={at} />

      {mode === "remove" && (
        <ConfirmCard
          label={`Confirm removing ${secret.name}`}
          question={secret.overrides.length > 0 ? `Remove ${secret.name} here?` : `Remove ${secret.name}?`}
          detail={secret.overrides.length > 0 ? `The one set at ${nameOf(secret.overrides[0] ?? "")} applies again.` : "Nothing here or beneath will have it, unless it sets its own."}
          confirm="Remove it"
          cancel="Keep it"
          onConfirm={() => void confirmRemove()}
          onCancel={() => setMode("idle")}
        />
      )}

      {/* A replaced secret closes its form; the saved message stays on the row. */}
      {mode === "replace" && (
        <SecretForm scope={scope} fixedName={secret.name} at={at} onNotice={onNotice} onSaved={() => setModeState("idle")} />
      )}
    </li>
  );
}

function AddSecret({ scope, where, existing, notice, onNotice }: { scope: string; where: string; existing: SecretName[] } & NoticeProps) {
  return (
    <section aria-label="Add a secret" className={cn("flex flex-col gap-3", RISE)}>
      <h2 className={SIDE_TITLE}>Add a secret</h2>
      <p className="text-ink-body">It applies to {where} and everything beneath it. Saving a name that already applies here replaces it.</p>
      <SecretForm scope={scope} existing={existing} at="add" onNotice={onNotice} />
      <NoticeLine notice={notice} at="add" />
    </section>
  );
}

/** Name and value. The value lives only in this form until it is sent, and is cleared as it goes. */
function SecretForm({ scope, fixedName, existing = [], at, onNotice, onSaved }: { scope: string; fixedName?: string; existing?: SecretName[]; at: string; onNotice: (notice: Notice) => void; onSaved?: () => void }) {
  const dispatch = useAppDispatch();
  const [name, setName] = useState(fixedName ?? "");
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameId = useId();
  const valueId = useId();
  const nameProblem = fixedName ? null : secretNameProblem(name);
  const replacing = fixedName !== undefined || existing.some((s) => s.name === name && !s.inherited);
  // The one rule (`filled`): off until every field it needs holds something — the name (unless it is fixed) AND the value
  // (console-small 8 #34: a value alone enabled "Save the secret" with the name empty) — and what is missing said beside it.
  const needs = stillNeeded(...(fixedName ? [] : [["its name", name] as [string, string]]), ["the value", value]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (nameProblem || value.length === 0) return;
    const sending = value;
    setValue("");
    setSaving(true);
    onNotice(null);
    const outcome = await dispatch(setSecret(scope, name, sending));
    setSaving(false);
    if (outcome.ok) {
      onNotice({ at, ok: true, text: `${name} is saved. Its value is sealed and will not be shown.` });
      if (!fixedName) setName("");
      setTouched(false);
      onSaved?.();
    } else onNotice({ at, ok: false, text: `${name} was not saved: ${outcome.reason} Nothing changed; type the value again to retry.` });
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
      {!fixedName && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameId} className="font-medium">
            Name
          </label>
          <Input
            id={nameId}
            value={name}
            onChange={(e) => setName(e.target.value.toUpperCase().replace(/[\s-]/g, "_"))}
            onBlur={() => setTouched(true)}
            autoComplete="off"
            spellCheck={false}
            placeholder="e.g. STRIPE_API_KEY"
            aria-invalid={touched && !!nameProblem}
            aria-describedby={touched && nameProblem ? `${nameId}-problem` : undefined}
            // An example, never mistaken for a name typed in: the placeholder in the body face, muted (console-small 8 #34).
            className="font-mono placeholder:font-sans"
          />
          {touched && nameProblem && (
            <span id={`${nameId}-problem`} className="text-sm text-attention-text">
              {nameProblem}
            </span>
          )}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={valueId} className="font-medium">
          {fixedName ? `New value for ${fixedName}` : "Value"}
        </label>
        <Input
          id={valueId}
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="new-password"
          spellCheck={false}
          className="font-mono"
        />
        {touched && value.length === 0 && !saving && <span className="text-sm text-attention-text">Type the value to store.</span>}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <Button type="submit" disabled={saving || !!needs} aria-describedby={needs ? `${valueId}-needs` : undefined}>
          {saving ? "Saving…" : replacing ? "Replace the secret" : "Save the secret"}
        </Button>
        {/* What is missing, while it is (final review T6). */}
        <StillNeeded id={`${valueId}-needs`} why={needs} />
      </div>
    </form>
  );
}

/** A secret's name, which breaks only after an underscore — never mid-word, "RESERVATIONS_PARTNER_TO/KEN" (console-small 30). */
function SecretName({ name }: { name: string }) {
  const parts = name.split("_");
  return (
    <>
      {parts.map((part, i) => (
        // Fragments, not spans: the name stays one run of text, read and found whole.
        <Fragment key={i}>
          {/* A long name breaks before an underscore, so the next line starts "_TOKEN" and no line ends on a dangling "_" (console-small 31). */}
          {i > 0 && <wbr />}
          {i > 0 && "_"}
          {part}
        </Fragment>
      ))}
    </>
  );
}
