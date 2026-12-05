import { useId, useState } from "react";
import { TAP } from "@/lib/touch";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Failed, Loading, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ConfirmCard } from "@/components/ui/confirm";
import { Field, Input, StillNeeded } from "@/components/ui/field";
import { LINK } from "@/components/ui/layout";
import { formatDate, formatNumber, plural, timeAgo } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { SECTION, TITLE } from "@/components/ui/page";
import { Stat, StatRow } from "@/components/ui/stat";
import { RISE, stagger } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { ROLE_MAY, ROLE_NAME, roleRank } from "@/lib/roles";
import { paths } from "@/lib/router";
import { organisationsOf, useActiveOrganisation } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { useViewport } from "@/lib/useViewport";
import { useGetMeQuery, useGetMyPasskeysQuery, usePasskeyRegisterCompleteMutation, usePasskeyRegisterOptionsMutation, useRemoveMyPasskeyMutation, useRenameMyPasskeyMutation } from "@/store/api";
import type { Me, Membership, Passkey, PasskeyKind } from "@/store/types";
import { describePasskeyError, passkeysSupported, registrationJson, toCreationOptions } from "../auth/webauthn";
import { AppShell } from "../shell/AppShell";
import { OrganisationSwitcher } from "./OrganisationSwitcher";
import { personTag, StatusTag } from "@/components/ui/status";

const LEVEL_WORD: Record<Membership["level"], string> = { organisation: "the whole organisation", division: "a division", project: "a project", app: "an app" };

/** Your account (ID-08, ID-09): who you are, your passkeys and adding another, and every role you hold. */
export function AccountView() {
  const me = useGetMeQuery(undefined);
  const view = viewOf(me);
  return (
    <AppShell crumbs={[{ label: "Your account" }]}>
      {view.kind === "loading" && (
        <Loading label="Loading your account" className="flex flex-col gap-6">
          <Skeleton className="h-24 rounded-md" />
          <Skeleton className="h-48 rounded-md" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="Your account could not be loaded" reason={view.reason} status={view.status} onRetry={() => void me.refetch()} />}
      {view.kind === "loaded" && <AccountBody me={view.data} />}
    </AppShell>
  );
}

function AccountBody({ me }: { me: Me }) {
  const organisations = organisationsOf(me);
  const active = useActiveOrganisation();
  // On a phone your passkeys come straight under who you are, before the figures, so adding one is on the first
  // screen; from a tablet up the figures sit on top and the passkeys are the first row of the settings.
  const phone = useViewport() === "phone";
  const passkeys = (
    <ErrorBoundary name="Your passkeys">
      <Passkeys me={me} />
    </ErrorBoundary>
  );
  return (
    <>
      {/*
        Who you are, with the three figures beside it in the same card (real-stack 38, console-small 5): three boxed
        tiles each holding "1" across a wide screen said little, and on a phone the third was stranded under two.
      */}
      <header className={cn("flex min-w-0 flex-col gap-5 rounded-lg border bg-surface px-6 py-5 shadow-card max-sm:px-4 max-sm:py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-10", RISE)}>
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={me.user.displayName} seed={me.user.id} size="lg" className="max-sm:size-12 max-sm:text-xl" />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className={cn(TITLE, "break-words")}>{me.user.displayName}</h1>
              {me.isOperator && <StatusTag tag={personTag("operator")} />}
            </div>
            {me.user.email && <span className="break-all text-ink-body">{me.user.email}</span>}
          </div>
        </div>
        <StatRow cols={3} label="Your account at a glance" className="min-w-0 max-sm:grid-cols-3 max-sm:gap-x-3 lg:max-w-xl lg:flex-1 lg:border-l lg:pl-10">
          <Stat plain label="Passkeys" value={formatNumber(me.passkeys)} caption={me.passkeys === 0 ? "None yet" : me.passkeys === 1 ? "One device" : me.passkeys === 2 ? "Both work" : "Any one works"} />
          <Stat
            plain
            // One label size across the row (console-small 6 #44): a phone says it short rather than stepping the word down.
            label={
              <>
                <span className="sm:hidden">Orgs</span>
                <span className="max-sm:hidden">Organisations</span>
              </>
            }
            value={formatNumber(organisations.length)} caption={organisations.length > 0 ? organisations.map((o) => o.name).join(", ") : "None yet"} />
          <Stat plain label="Roles" value={formatNumber(me.memberships.length)} caption={me.memberships.length === 1 ? "One grant" : "Each where it was set"} />
        </StatRow>
      </header>

      {phone && passkeys}

      {/*
        A settings page (console-desktop 45): each part is a row — what it is and why, at a reading measure on
        the left, and the thing itself on the right — so a wide screen is used across, and no card sits beside
        an unequal, mostly empty neighbour. One column on a phone and a tablet.
      */}
      <div className="flex flex-col gap-10 max-sm:gap-8">
        {!phone && passkeys}
        <section aria-labelledby="roles-title" className={cn(SETTING, RISE, stagger(3))}>
          <div className="flex flex-col gap-2">
            <h2 id="roles-title" className={SECTION}>
              Your roles
            </h2>
            <p className="max-w-prose text-ink-body">A role holds where it was granted and everywhere beneath it. The Owner may do everything; an Admin manages people and budgets where their grant is set.</p>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {organisations.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-surface px-5 py-4 shadow-card max-sm:px-4">
                <span className="text-ink-body">You belong to {plural(organisations.length, "organisation")}. The console shows one at a time.</span>
                <OrganisationSwitcher />
              </div>
            )}
            {organisations.length === 0 ? (
              <p data-state="empty" className="max-w-prose py-1 text-ink-muted">
                You hold no role in any organisation yet. {me.isOperator ? "As an operator you enter organisations from Every organisation." : "Whoever invited you grants one."}
              </p>
            ) : (
              <ul aria-label="Your roles in each organisation" className="flex flex-col gap-4">
                {organisations.map((org) => {
                  const grants = me.memberships.filter((m) => m.organisationSlug === org.slug).sort((a, b) => a.scope.localeCompare(b.scope));
                  return (
                    <li key={org.slug} className="overflow-hidden rounded-md border bg-surface shadow-card">
                      <span className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 max-sm:px-4">
                        <span className="flex min-w-0 items-center gap-2 font-semibold">
                          <Icon name="organisation" className="size-4 shrink-0 text-ink" />
                          <span className="truncate">{org.name}</span>
                        </span>
                        {active.organisation?.slug === org.slug && <StatusTag tag={personTag("current")} />}
                      </span>
                      <ul className="flex flex-col divide-y">
                        {grants.map((g) => (
                          // What the role may do under the role, never 1,000 px across from it at 2560 (console-desktop 7 #45).
                          <li key={g.id} className="flex flex-col gap-0.5 px-5 py-3 max-sm:px-4">
                            <span>
                              <span className="font-medium">{ROLE_NAME[g.role]}</span> of {g.level === "organisation" ? LEVEL_WORD.organisation : `${LEVEL_WORD[g.level]}, ${g.scope.split("/").slice(1).join(" / ")}`}
                            </span>
                            <span className="text-sm text-ink-muted">{ROLE_MAY[g.role]}</span>
                          </li>
                        ))}
                      </ul>
                      {grants.some((g) => roleRank(g.role) >= roleRank("admin")) && (
                        <div className="border-t px-5 py-3 max-sm:px-4 touch:py-1.5">
                          <Link href={paths.people(org.slug)} className={cn(LINK, "inline-flex items-center text-sm", TAP)}>
                            People in {org.name}
                          </Link>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

/** One part of the account: its words on the left (a third), the thing itself on the right, from a desktop's width. */
const SETTING = "grid grid-cols-1 items-start gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:border-t lg:pt-8";

/** What a saved passkey means, by how many there now are. */
function savedPasskey(total: number): string {
  if (total <= 1) return "The passkey is saved. It signs you in now.";
  return total === 2 ? "The new passkey is saved. Either one signs you in now." : "The new passkey is saved. Any of them signs you in now.";
}

/** How many passkeys the account holds, above the list of them. */
function passkeyLine(total: number): string {
  if (total === 0) return "No passkey is registered to this account yet.";
  const which = total === 1 ? "It signs" : total === 2 ? "Either one signs" : "Any of them signs";
  return `${plural(total, "passkey")} ${total === 1 ? "is" : "are"} registered to this account. ${which} you in.`;
}

/** Where a passkey lives, in words (`PasskeyService.KindOf`). */
const KIND_WORDS: Record<PasskeyKind, string> = {
  synced: "Synced by a password manager to your other devices",
  device: "Kept on one device only",
  "security-key": "A security key you plug in or tap",
  phone: "On a phone, used by scanning a code",
  unknown: "Where it lives was not reported",
};

/** What a passkey is called until you name it. */
const KIND_NAME: Record<PasskeyKind, string> = {
  synced: "Synced passkey",
  device: "Device passkey",
  "security-key": "Security key",
  phone: "Phone passkey",
  unknown: "Passkey",
};

/** Why the last passkey's Remove is off. */
export const LAST_PASSKEY = "Your only passkey: add another before you remove this one, or you could not sign in.";

/** The longest name a passkey takes (`PasskeyService.MaxNameLength`). */
const MAX_NAME = 60;

/** One passkey: its name, where it lives, when it was made and last used, and renaming or removing it. */
function PasskeyRow({ passkey, only }: { passkey: Passkey; only: boolean }) {
  const [rename, renaming] = useRenameMyPasskeyMutation();
  const [remove, removing] = useRemoveMyPasskeyMutation();
  const [open, setOpen] = useState<"rename" | "remove" | null>(null);
  const [name, setName] = useState(passkey.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const whyId = useId();
  const nameId = useId();
  const shown = passkey.name ?? KIND_NAME[passkey.kind];
  const trimmed = name.trim();
  const needs = trimmed.length === 0 ? "Give it a name first." : trimmed.length > MAX_NAME ? `A name is at most ${MAX_NAME} characters.` : trimmed === (passkey.name ?? "") ? "Change the name first." : null;
  const busy = renaming.isLoading || removing.isLoading;
  const act = async (work: () => Promise<unknown>, what: string) => {
    setError(null);
    try {
      await work();
      setOpen(null);
    } catch (e) {
      setError(`Could not ${what}: ${describeError(e as never)}`);
    }
  };
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      {/* The actions follow the words, never a screen's width away from them at 2560 (as the roles below: console-desktop 7 #45). */}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-0.5 sm:max-w-xl sm:flex-1">
          <span className="break-words font-medium text-ink">{shown}</span>
          <span className="text-sm text-ink-body">{KIND_WORDS[passkey.kind]}</span>
          <span className="text-sm text-ink-muted">
            Added {formatDate(passkey.createdAt)} · {passkey.lastUsedAt ? `last signed you in ${timeAgo(passkey.lastUsedAt)}` : "has not signed you in yet"}
          </span>
        </div>
        <span className="flex shrink-0 flex-wrap gap-2 max-sm:w-full">
          <Button variant="secondary" size="sm" aria-expanded={open === "rename"} disabled={busy} onClick={() => { setError(null); setName(passkey.name ?? ""); setOpen((x) => (x === "rename" ? null : "rename")); }} className="max-sm:flex-1">
            Rename
          </Button>
          <Button variant="danger-outline" size="sm" aria-expanded={open === "remove"} disabled={busy || only} aria-describedby={only ? whyId : undefined} onClick={() => { setError(null); setOpen((x) => (x === "remove" ? null : "remove")); }} className="max-sm:flex-1">
            Remove
          </Button>
        </span>
      </div>
      {only && <StillNeeded id={whyId} why={LAST_PASSKEY} />}
      {open === "rename" && (
        <ConfirmCard
          label={`Rename ${shown}`}
          question={`Rename ${shown}`}
          confirm="Save the name"
          cancel="Cancel"
          destructive={false}
          busy={busy}
          needs={needs}
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => rename({ id: passkey.id, name: trimmed }).unwrap(), "rename it");
          }}
          onCancel={() => setOpen(null)}
        >
          <Field id={nameId} label="Name" hint="Something that tells you which device or password manager holds it, such as “Work laptop”.">
            <Input id={nameId} value={name} maxLength={MAX_NAME + 20} onChange={(e) => setName(e.target.value)} aria-describedby={`${nameId}-hint`} />
          </Field>
        </ConfirmCard>
      )}
      {open === "remove" && (
        <ConfirmCard
          label={`Confirm removing ${shown}`}
          question={`Remove ${shown}?`}
          detail="It stops signing you in to Endgame at once. The passkey itself stays on its device or in its password manager until you delete it there."
          confirm="Yes, remove it"
          cancel="Keep it"
          busy={busy}
          onConfirm={() => void act(() => remove({ id: passkey.id }).unwrap(), "remove it")}
          onCancel={() => setOpen(null)}
        />
      )}
      {error && (
        <p role="alert" className="rounded-xs bg-attention-tint px-4 py-3 text-sm text-attention-text">
          {error}
        </p>
      )}
    </li>
  );
}

/** Every passkey on the account (console-desktop #27), or why they could not be read. */
function PasskeyList({ total }: { total: number }) {
  const list = useGetMyPasskeysQuery(undefined);
  const view = viewOf(list);
  if (view.kind === "loading")
    return (
      <Loading label="Loading your passkeys" className="flex flex-col gap-3">
        {Array.from({ length: Math.max(1, total) }, (_, i) => (
          <Skeleton key={i} className="h-14 rounded-xs" />
        ))}
      </Loading>
    );
  if (view.kind === "failed") return <Failed title="Your passkeys could not be listed" reason={view.reason} status={view.status} back={false} onRetry={() => void list.refetch()} />;
  if (view.data.length === 0) return null;
  return (
    <ul aria-label="Your passkeys" className="flex flex-col divide-y">
      {view.data.map((p) => (
        <PasskeyRow key={p.id} passkey={p} only={view.data.length === 1} />
      ))}
    </ul>
  );
}

/** Your passkeys: each one, renaming and removing it, and adding another on this device (ID-08, console-desktop #27). */
function Passkeys({ me }: { me: Me }) {
  const [options] = usePasskeyRegisterOptionsMutation();
  const [complete] = usePasskeyRegisterCompleteMutation();
  const [state, setState] = useState<{ kind: "idle" } | { kind: "working" } | { kind: "done"; total: number } | { kind: "failed"; reason: string }>({ kind: "idle" });
  const supported = passkeysSupported();

  const add = async () => {
    // How many there are once this one is saved: the words differ for a first passkey (ID-08).
    const total = me.passkeys + 1;
    setState({ kind: "working" });
    try {
      // Signed in, the control plane registers the new passkey on this account; the name and e-mail are its own.
      const { publicKey } = await options({ displayName: me.user.displayName, email: me.user.email ?? "" }).unwrap();
      const credential = (await navigator.credentials.create({ publicKey: toCreationOptions(publicKey) })) as PublicKeyCredential | null;
      if (!credential) throw new Error("No passkey was created.");
      await complete({ credential: registrationJson(credential) }).unwrap();
      setState({ kind: "done", total });
    } catch (e) {
      setState({ kind: "failed", reason: e && typeof e === "object" && "status" in e ? describeError(e as never) : describePasskeyError(e) });
    }
  };

  return (
    <section aria-labelledby="passkeys-title" className={cn(SETTING, RISE, stagger(2))}>
      <div className="flex flex-col gap-2">
        <h2 id="passkeys-title" className={SECTION}>
          Your passkeys
        </h2>
        <p className="max-w-prose text-ink-body">Endgame signs you in with a passkey only. Your device unlocks it with its screen lock, and its secret is never sent to Endgame — there is no password to steal.</p>
      </div>
      {/* The key beside the card's first line, and every part of the card on ONE left edge after it (console-small 7 #30:
          the key floated mid-height beside the first paragraph and the second began at the card's edge). */}
      <div className="flex min-w-0 items-start gap-3 rounded-md border bg-surface p-5 shadow-card max-sm:p-4">
        <Icon name="secrets" className="mt-0.5 size-5 shrink-0 text-ink" />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
        <p className="text-ink">{passkeyLine(me.passkeys)}</p>
        {/* Adding one comes first, the list of them after it: on a phone the list put "Add another passkey" a screen down. */}
        <p className="max-w-prose text-ink-body">Add one from each phone and computer you use, so losing one never locks you out. A passkey in your phone&rsquo;s or browser&rsquo;s password manager comes with you to your other devices too.</p>
        {!supported && (
          <p role="alert" className="rounded-xs bg-attention-tint px-4 py-3 text-sm text-attention-text">
            This browser cannot make passkeys. Open Endgame in a current browser on a device with a screen lock.
          </p>
        )}
        <Button className="self-start" disabled={!supported || state.kind === "working"} onClick={() => void add()}>
          {state.kind === "working" ? "Waiting for your device…" : me.passkeys === 0 ? "Add a passkey" : "Add another passkey"}
        </Button>
        {state.kind === "done" && (
          <p role="status" className="text-success-text">
            {savedPasskey(state.total)}
          </p>
        )}
        {state.kind === "failed" && (
          <p role="alert" className="rounded-xs bg-attention-tint px-4 py-3 text-sm text-attention-text">
            No passkey was added: {state.reason}
          </p>
        )}
        {me.passkeys > 0 && <PasskeyList total={me.passkeys} />}
        </div>
      </div>
    </section>
  );
}
