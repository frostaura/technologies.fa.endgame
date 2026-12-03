import { organisationsOf, useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { ConfirmCard } from "@/components/ui/confirm";
import { Fragment, useId, useState, type FormEvent } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Check, Copy } from "lucide-react";
import { OneTime } from "@/components/OneTime";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, StillNeeded, stillNeeded } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { lastUse } from "./assistantsModel";
import { RISE } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { ROLE_MAY, ROLE_NAME, highestIn, roleRank } from "@/lib/roles";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useAppDispatch, useAppSelector } from "@/store";
import { platformOrigin, useGetMeQuery, useGetTokensQuery, useRevokeTokenMutation } from "@/store/api";
import { createToken } from "@/store/sensitive";
import type { AccessToken, AccessTokenCreated, TokenRole, Tree } from "@/store/types";
import { PageHeader, SECTION, SIDE_TITLE, useShowAll } from "@/components/ui/page";
import { AppShell } from "../shell/AppShell";

const EXPIRY: { days: number | null; label: string }[] = [
  { days: 30, label: "In 30 days" },
  { days: 90, label: "In 90 days" },
  { days: 365, label: "In a year" },
  { days: null, label: "Never" },
];

const origin = platformOrigin;

/**
 * AI assistant access (UC-116): let an assistant work with the organisation as a person does, held
 * to a role no higher than yours. The key is shown once; the list shows when each was last used.
 */
export function AssistantsView() {
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const tree = useActiveTree();
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const org = active.organisation;
  // A key belongs to one organisation; the list holds keys for every one the person is in, each named.
  const orgName = (slug: string) => organisationsOf(me.data).find((o) => o.slug === slug)?.name ?? slug;
  const query = useGetTokensQuery(undefined, { skip: !org });
  const view = viewOf(query);
  const title = technical ? "MCP access tokens" : "Let an AI assistant work with your organisation";

  return (
    <AppShell crumbs={[...(org ? [{ label: org.name, href: active.entered ? paths.homeOf(org.slug) : paths.home() }] : []), { label: technical ? "MCP" : "AI assistants" }]} aside={org ? <Addresses tree={tree.data} technical={technical} /> : undefined}>
      <PageHeader
        className={RISE}
        title={title}
        lead={
          technical
            ? "Personal access tokens (egp_…) for the MCP endpoints: /mcp for the control plane's tools and /mcp/apps/{appId} for each app's own operations. A token acts as you, capped at its role; God mode is never available through one."
            : "Give an assistant a key and it can do what you can do here — read the org chart, start ideas, look after apps — but never more than the role you give it. It can never make an app public, change the overdraft, top up or download an app."
        }
      />

      {me.data && !org ? (
        <Empty icon="organisation" title="There is nothing to connect until your organisation is named" />
      ) : org ? (
        // The key form first, at a width its fields can use; the keys made beneath it, newest live ones first.
        <div className="flex min-w-0 flex-col gap-6">
          <ErrorBoundary name="Making a key">
            <NewToken organisation={org.slug} highest={highestIn(me.data, org.slug)} technical={technical} />
          </ErrorBoundary>
          <section aria-labelledby="keys-title" className="flex min-w-0 flex-col gap-3">
            <h2 id="keys-title" className={SECTION}>
              {technical ? "Tokens" : "Assistants you have let in"}
            </h2>
            {view.kind === "loading" && (
              <Loading label="Loading the assistants you let in" className="flex flex-col gap-2">
                <Skeleton className="h-16 rounded-sm" />
                <Skeleton className="h-16 rounded-sm" />
              </Loading>
            )}
            {view.kind === "failed" && <Failed title="The assistants you let in could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
            {view.kind === "loaded" && (
              <>
                {view.stale && <Stale reason={view.stale.reason} />}
                {view.data.length === 0 ? (
                  <Empty icon="assistants" title="No assistant has a key yet">
                    Make a key here, then give it and the address beside to your assistant.
                  </Empty>
                ) : (
                  <KeyList tokens={view.data} technical={technical} organisation={orgName} />
                )}
              </>
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}

/**
 * The keys, live ones first: the first ten, then "Show all {n} keys" — fifty keys are never one 5,000-pixel
 * column beside a short form.
 */
function KeyList({ tokens, technical, organisation }: { tokens: AccessToken[]; technical: boolean; organisation: (slug: string) => string }) {
  const sorted = [...tokens].sort((x, y) => Number(live(y)) - Number(live(x)));
  const { shown, control } = useShowAll(sorted, KEYS_SHOWN, "keys");
  return (
    <>
      <ul aria-label="Keys" className="flex flex-col overflow-hidden rounded-md border bg-surface shadow-card">
        {shown.map((t) => (
          <TokenRow key={t.id} token={t} technical={technical} organisation={organisation(t.organisation)} />
        ))}
      </ul>
      {control}
    </>
  );
}

/** How many keys the list opens on. */
const KEYS_SHOWN = 10;

/** A key that still works; a revoked or expired one is retired, drawn quietly after the live ones. */
function live(t: AccessToken): boolean {
  return !t.revokedAt && t.active;
}

function status(t: AccessToken): { label: string; tone: "good" | "neutral" } {
  if (t.revokedAt) return { label: "Revoked", tone: "neutral" };
  if (!t.active) return { label: "Expired", tone: "neutral" };
  return { label: "Active", tone: "good" };
}

/** When a key stops, as of now: a revoked key says when it was revoked, never an end it will not reach. */
function lifetime(t: AccessToken): string {
  if (t.revokedAt) return ` · revoked ${formatDate(t.revokedAt)}`;
  if (!t.expiresAt) return " · never ends";
  return ` · ${t.active ? "ends" : "ended"} ${formatDate(t.expiresAt)}`;
}

function TokenRow({ token, technical, organisation }: { token: AccessToken; technical: boolean; organisation: string }) {
  const [revoke, revoking] = useRevokeTokenMutation();
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const s = status(token);
  const drop = async () => {
    setConfirm(false);
    setProblem(null);
    try {
      await revoke(token.id).unwrap();
    } catch (e) {
      setProblem(`The key still works: ${describeError(e as never)}`);
    }
  };
  return (
    // The row, then — directly under it, in the same item — the confirmation its Revoke opened, anchored to it.
    <li data-token={token.id} className={cn("flex flex-col gap-3 border-b px-5 py-3.5 last:border-b-0", !live(token) && "bg-ground")}>
      {/* The tag sits beside the name; on a phone Revoke goes under the words, so the words keep the row's width
          (console-small 43). */}
      <div className="flex flex-col gap-2 sm:grid sm:grid-cols-grow-end sm:items-center sm:gap-x-4">
        <div className="flex min-w-0 flex-col">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("min-w-0 break-words font-semibold", !live(token) && "font-medium text-ink-muted")}>{token.name}</span>
            <Badge tone={s.tone}>{s.label}</Badge>
          </span>
          <span className={cn("text-sm", live(token) ? "text-ink-body" : "text-ink-muted")}>
            {ROLE_NAME[token.role]} in {organisation} · made {formatDate(token.createdAt)}
            {lifetime(token)}
          </span>
          <span className="text-sm text-ink-muted">{lastUse(token)}</span>
          {technical && <code className="font-mono text-xs text-ink-muted">{token.prefix}… · {token.id}</code>}
        </div>
        <div className="flex items-center gap-2 empty:hidden sm:justify-end">
          {token.active && !confirm && (
            // The house's one control that asks to remove, as Secrets' "Remove" is (console-desktop 17).
            <Button size="sm" variant="danger-outline" disabled={revoking.isLoading} onClick={() => setConfirm(true)}>
              Revoke
            </Button>
          )}
        </div>
      </div>
      {confirm && (
        <ConfirmCard
          label={`Confirm revoking ${token.name}`}
          question={`Revoke ${token.name}?`}
          detail="The assistant using it is shut out at once. This cannot be undone; make a new key to let it back in."
          confirm="Revoke it"
          cancel="Keep it"
          busy={revoking.isLoading}
          onConfirm={() => void drop()}
          onCancel={() => setConfirm(false)}
        />
      )}
      {problem && (
        <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
          {problem}
        </p>
      )}
    </li>
  );
}

function NewToken({ organisation, highest, technical }: { organisation: string; highest: ReturnType<typeof highestIn>; technical: boolean }) {
  const dispatch = useAppDispatch();
  const ids = { name: useId(), role: useId(), expiry: useId() };
  // An Owner's key is an Admin's; no one's is higher than their own role.
  const roles = (["admin", "builder", "viewer"] as TokenRole[]).filter((r) => roleRank(r) <= roleRank(highest));
  const [name, setName] = useState("");
  const [role, setRole] = useState<TokenRole>(roles.includes("builder") ? "builder" : (roles[0] ?? "viewer"));
  const [expiry, setExpiry] = useState<string>("90");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<AccessTokenCreated | null>(null);
  const needs = stillNeeded(["a name for the assistant", name]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setSending(true);
    setProblem(null);
    setMade(null);
    const outcome = await dispatch(createToken(name, organisation, role, expiry === "never" ? null : Number(expiry)));
    setSending(false);
    if (outcome.ok) {
      setMade(outcome.data);
      setName("");
    } else setProblem(`No key was made: ${outcome.reason}`);
  };

  if (roles.length === 0) {
    return <p className="text-ink-body">You hold no role in this organisation that a key could carry.</p>;
  }

  return (
    <section aria-labelledby={`${ids.name}-title`} className="flex flex-col gap-4 rounded-md border bg-surface p-5 shadow-card sm:p-6">
      <h2 id={`${ids.name}-title`} className={SECTION}>
        {technical ? "New token" : "Make a key"}
      </h2>
      {made && (
        <OneTime label={technical ? "The new token" : "The new key"} value={made.token} onDone={() => setMade(null)}>
          Give this key to {made.accessToken.name}, with the address for the whole organisation. It acts as you, as {ROLE_NAME[made.accessToken.role]}.
          {technical ? " Send it as Authorization: Bearer." : ""}
        </OneTime>
      )}
      {problem && (
        <p role="alert" data-state="failed" className="rounded-xs border border-attention-line bg-attention-tint px-4 py-3 text-attention-text">
          {problem}
        </p>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-wide-two">
          <Field id={ids.name} label="Which assistant is it for?" hint="A name you will recognise later, such as “My laptop assistant”." className="sm:col-span-2 xl:col-span-1">
            <Input id={ids.name} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-describedby={`${ids.name}-hint`} />
          </Field>
          <Field id={ids.role} label="What it may do" hint={highest === "owner" ? "As Owner, the most a key can carry is Admin." : "No more than your own role."}>
            <Select id={ids.role} value={role} onChange={(e) => setRole(e.target.value as TokenRole)} aria-describedby={`${ids.role}-hint`}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_NAME[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={ids.expiry} label="It stops working">
            <Select id={ids.expiry} value={expiry} onChange={(e) => setExpiry(e.target.value)}>
              {EXPIRY.map((x) => (
                <option key={x.label} value={x.days === null ? "never" : String(x.days)}>
                  {x.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button type="submit" disabled={!!needs || sending} aria-describedby={needs ? `${ids.name}-needs` : undefined}>
            {sending ? "Making the key…" : technical ? "Create token" : "Make the key"}
          </Button>
          <p className="max-w-prose text-sm text-ink-body">{ROLE_MAY[role]}</p>
          {/* What is missing, while it is, under the button (final review T6). */}
          <StillNeeded id={`${ids.name}-needs`} why={needs} className="basis-full" />
        </div>
      </form>
    </section>
  );
}

/** The two addresses an assistant needs: one for the whole organisation, one for each app. */
function Addresses({ tree, technical }: { tree: Tree | undefined; technical: boolean }) {
  const all = (tree?.divisions ?? []).flatMap((d) => d.projects.flatMap((p) => p.apps.map((a) => ({ id: a.id, name: a.name, project: p.name }))));
  // Each app by its name — and its project's beside it where two share a name — so no two rows read alike (real-stack 12).
  const apps = all.map((a) => ({ ...a, name: all.filter((b) => b.name === a.name).length > 1 ? `${a.name} · ${a.project}` : a.name }));
  return (
    <section aria-labelledby="addresses-title" className="flex flex-col gap-3">
      <h2 id="addresses-title" className={SIDE_TITLE}>
        {technical ? "Endpoints" : "The addresses to give it"}
      </h2>
      <Address label={technical ? "Control plane" : "The whole organisation"} value={`${origin()}/mcp`} />
      {apps.length === 0 ? (
        <p className="text-ink-muted">Each app gets an address of its own once it is built.</p>
      ) : (
        <ul aria-label="App addresses" className="flex flex-col gap-3">
          {apps.map((a) => (
            <li key={a.id}>
              <Address label={a.name} value={`${origin()}/mcp/apps/${a.id}`} whole={technical} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-ink-muted">
        {technical ? "Streamable HTTP, stateless; no OAuth — the token is made here." : "The organisation's address lets it do what you do in the console; an app's address lets it use that app the way its people do."}
      </p>
    </section>
  );
}

/**
 * An address with a copy button beside its name: shown whole, breaking only after a "/" — or, for an app's address in
 * Normal mode, one line cut at its end, the whole of it in its tooltip and the copy (real-stack 18).
 */
function Address({ label, value, whole = true }: { label: string; value: string; whole?: boolean }) {
  // A refused copy (an embedded page, a denied permission) says so and shows the address to select: a press that did
  // nothing at all read as a broken button (the controls sweep).
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  // An app's address is its name and Copy; the address itself — the same up to an id nobody reads — is shown on demand,
  // never six lines cut to the same "http://…/mcp…" (real-stack 12).
  const [shown, setShown] = useState(whole);
  const parts = value.split("/");
  return (
    <div className="flex min-w-0 flex-col gap-1" data-address-of={label}>
      {/* The name wraps between words beside its buttons, never cut to "Compressor Serv…" (real-stack 46). */}
      {/* Each row centred on its buttons, so a name never sits high beside them on touch (console-small #36). */}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 py-1 text-sm font-medium text-ink-body [overflow-wrap:anywhere] [text-wrap:pretty]" data-address-name="">
          {label}
        </span>
        <span className="-mr-2 flex shrink-0 items-center">
        {!whole && (
          <Button size="sm" variant="quiet" aria-expanded={shown} aria-label={`${shown ? "Hide" : "Show"} the address for ${label}`} onClick={() => setShown((v) => !v)}>
            {shown ? "Hide" : "Show"}
          </Button>
        )}
        <Button
          size="sm"
          variant="quiet"
          className="shrink-0"
          aria-label={`Copy the address for ${label}`}
          onClick={() =>
            void Promise.resolve()
              .then(() => navigator.clipboard.writeText(value))
              .then(
                () => setCopied("yes"),
                () => {
                  setCopied("failed");
                  setShown(true);
                },
              )
          }
        >
          {copied === "yes" ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
          {copied === "yes" ? "Copied" : "Copy"}
        </Button>
        </span>
      </div>
      {copied === "failed" && (
        <p role="status" className="text-sm text-attention-text">
          It could not be copied; select the address below and copy it by hand.
        </p>
      )}
      {/* Each segment is kept whole — an app's id never splits at its hyphens (real-stack 55) — and the address breaks only after a "/". */}
      {!shown ? null : (
      <code className="overflow-x-auto rounded-xs bg-ground px-2 py-2 font-mono text-xs leading-relaxed break-normal">
        {parts.map((part, i) => (
          <Fragment key={i}>
            <span className="whitespace-nowrap">
              {part}
              {i < parts.length - 1 && "/"}
            </span>
            {i < parts.length - 1 && <wbr />}
          </Fragment>
        ))}
      </code>
      )}
    </div>
  );
}
