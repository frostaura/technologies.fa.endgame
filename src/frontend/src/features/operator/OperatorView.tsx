import { useId, useState, type FormEvent } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Link } from "@/components/Link";
import { OneTime } from "@/components/OneTime";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { ConfirmCard } from "@/components/ui/confirm";
import { PageHeader, SECTION, SIDE_TITLE } from "@/components/ui/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, filled, Input, Select, StillNeeded, stillNeeded, Textarea } from "@/components/ui/field";
import { formatCredits, formatDate, formatNumber, isValidSlug, signedNumber, slugify, timeAgo } from "@/lib/format";
import { RISE } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { useAppDispatch, useAppSelector } from "@/store";
import {
  useCloseTopUpRequestMutation,
  useEnterOrganisationMutation,
  useGetMeQuery,
  useGetOperatorOrganisationsQuery,
  useGetOperatorTopUpRequestsQuery,
  useGetOperatorTopUpsQuery,
  useGetPricingQuery,
  useSetOperatorOverdraftMutation,
  useSetPricingMutation,
  useTopUpMutation,
} from "@/store/api";
import { provisionOrganisation } from "@/store/sensitive";
import type { OperatorEntry, OperatorOrganisation, OrganisationProvisioned, Pricing, TopUpRequest } from "@/store/types";
import { parseCredits } from "../credits/creditsModel";
import { Disclosure, Fold } from "@/components/Fold";
import { Stat, StatRow } from "@/components/ui/stat";
import { AppShell } from "../shell/AppShell";
import { NotFoundPage } from "@/components/states";
import { overdraftWhose, pricingRows, STANDING } from "./operatorModel";

/**
 * God mode (UC-111), for FrostAura operators only and distinctly marked: every organisation with its
 * balance and standing; provisioning one for an invited Owner; entering one (logged for its Owner);
 * top-ups and the requests for them; each organisation's deepest overdraft; and the prices.
 */
export function OperatorView() {
  const me = useGetMeQuery(undefined);
  const operator = me.data?.isOperator === true;
  return (
    <AppShell
      crumbs={[{ label: "God mode" }]}
      aside={
        operator ? (
          <Fold title="Set up an organisation" summary="For a person FrostAura has invited">
            <ProvisionAside />
          </Fold>
        ) : undefined
      }
    >
      {/* Someone who is not an operator gets the not-found page, never a heading that promises every organisation above a lone refusal (real-stack 39). */}
      {me.data && !operator ? (
        <NotFoundPage title="God mode is for FrostAura operators">Your account is not one of FrostAura&rsquo;s operators, so these screens are closed to you.</NotFoundPage>
      ) : operator ? (
        <>
          <PageHeader className={RISE} title="God mode" lead="Every organisation on Endgame. Entering one, topping it up or changing its overdraft is written to a log its Owner reads — operator access is never silent." />
          <ErrorBoundary name="Every organisation">
            <Organisations />
          </ErrorBoundary>
          <div className="grid grid-cols-1 items-start gap-6 2xl:grid-cols-2">
            <ErrorBoundary name="Top-up requests">
              <Requests />
            </ErrorBoundary>
            <Fold title="Top-ups made" summary="Every top-up, newest first">
              <ErrorBoundary name="Top-ups made">
                <TopUps />
              </ErrorBoundary>
            </Fold>
          </div>
          <Fold title="The prices" summary="Credits per dollar, the margin and the hosting rates">
            <ErrorBoundary name="The prices">
              <PricingPanel />
            </ErrorBoundary>
          </Fold>
        </>
      ) : null}
    </AppShell>
  );
}

function Organisations() {
  const query = useGetOperatorOrganisationsQuery(undefined, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const view = viewOf(query);
  return (
    <section aria-labelledby="orgs-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="orgs-title" className={SECTION}>
          Every organisation
        </h2>
        <p className="text-sm text-ink-muted">Entering one is logged where its Owner can read it.</p>
      </div>
      {view.kind === "loading" && (
        <Loading label="Loading every organisation" className="flex flex-col gap-3">
          <Skeleton className="h-48 rounded-md" />
          <Skeleton className="h-48 rounded-md" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The organisations could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {view.data.length === 0 ? (
            <Empty icon="organisation" title="No organisations yet">
              Provision the first one for an invited Owner.
            </Empty>
          ) : (
            <ul aria-label="Organisations" className="flex flex-col gap-3">
              {view.data.map((o) => (
                <OrganisationCard key={o.id} org={o} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function OrganisationCard({ org }: { org: OperatorOrganisation }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [enter, entering] = useEnterOrganisationMutation();
  const [entry, setEntry] = useState<OperatorEntry | null>(null);
  const [action, setAction] = useState<"top-up" | "overdraft" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What a closed form came to, said on the card until the next action here.
  const [saved, setSaved] = useState<string | null>(null);
  const standing = STANDING[org.standing];
  const open = (next: "top-up" | "overdraft") => {
    setSaved(null);
    setAction(action === next ? null : next);
  };

  const go = async () => {
    setProblem(null);
    setSaved(null);
    try {
      setEntry(await enter(org.slug).unwrap());
    } catch (e) {
      setProblem(`You did not enter ${org.name}: ${describeError(e as never)}`);
    }
  };

  return (
    <li data-org={org.slug} className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 rounded-md border bg-surface p-5 shadow-card lg:grid-cols-name-wide">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="break-words font-display text-lg font-semibold">{org.name}</span>
          <Badge tone={standing.tone}>{standing.label}</Badge>
        </span>
        <span className="text-sm text-ink-muted">
          {org.slug} · since {formatDate(org.createdAt)}
          {org.status !== "active" ? ` · ${org.status}` : ""}
        </span>
        {technical && <code className="break-all font-mono text-xs text-ink-muted">{org.id}</code>}
        {org.openTopUpRequests > 0 && (
          <p className="flex items-center gap-2 pt-1 text-sm font-medium text-ink">
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-warn" />
            {org.openTopUpRequests === 1 ? "One top-up request is waiting." : `${org.openTopUpRequests} top-up requests are waiting.`}
          </p>
        )}
      </div>
      {/* Every card has the same four figures in the same places. */}
      <StatRow cols={4} className="gap-x-6 sm:gap-x-6 page-split:row-span-2">
        <Stat plain label="Balance" value={formatNumber(org.balance)} tone={org.balance < 0 ? "bad" : "ink"} />
        <Stat
          plain
          label="Overdraft allowed"
          value={`${formatNumber(Math.min(org.overdraft.frostauraLimit, org.overdraft.ownLimit ?? Number.POSITIVE_INFINITY))} below zero`}
          // The figure is the limit that holds; the caption only says whose it is, short enough for its slot (console-desktop 38).
          caption={overdraftWhose(org.overdraft.ownLimit, org.overdraft.frostauraLimit)}
        />
        <Stat plain label="Apps" value={formatNumber(org.apps)} />
        <Stat plain label="Last active" value={org.lastActivityAt ? timeAgo(org.lastActivityAt) : "Never"} />
      </StatRow>
      {entry && (
        <div role="status" className="flex flex-col gap-2 rounded-sm border bg-ground px-4 py-3 lg:col-span-2">
          <p className="font-semibold">You entered {org.name} as an Admin, {timeAgo(entry.enteredAt)}.</p>
          <p className="text-ink-body">{entry.logged ? `Logged: ${entry.logged}` : "This entry is logged where its Owner can read it."}</p>
          <Link href={paths.homeOf(org.slug)} className={cn(buttonVariants({ size: "sm" }), "self-start")}>
            Open its org chart
          </Link>
        </div>
      )}
      {/*
        On a phone entering runs across the top and the other two share the row under it, each growing to half; where two
        do not fit side by side (320), each takes the whole row rather than cutting its words (console-small 5 #37).
      */}
      {/*
        Where the page column is wide (page-split) the actions sit under the name, beside the figures, so a wide card
        has no empty foot to its right (console-desktop 33); narrower, along the card's foot.
      */}
      <div className="flex flex-wrap content-start gap-2 lg:col-span-2 page-split:col-span-1 page-split:col-start-1">
        {!entry && (
          <Button size="sm" variant="secondary" className="max-sm:basis-full" onClick={() => void go()} disabled={entering.isLoading}>
            {entering.isLoading ? "Entering…" : `Enter ${org.name}`}
          </Button>
        )}
        <Button size="sm" variant="secondary" className="max-sm:grow max-sm:basis-0" aria-expanded={action === "top-up"} onClick={() => open("top-up")}>
          Top up
        </Button>
        <Button size="sm" variant="secondary" className="max-sm:grow max-sm:basis-0" aria-expanded={action === "overdraft"} onClick={() => open("overdraft")}>
          Overdraft limit
        </Button>
      </div>
      {action === "top-up" && (
        <div className="flex flex-col lg:col-span-2">
          <TopUpForm organisation={org.slug} name={org.name} onDone={() => setAction(null)} />
        </div>
      )}
      {action === "overdraft" && (
        <div className="flex flex-col lg:col-span-2">
          <OverdraftForm
            org={org}
            onDone={() => setAction(null)}
            onSaved={(text) => {
              setAction(null);
              setSaved(text);
            }}
          />
        </div>
      )}
      {saved && (
        <p role="status" className="text-sm text-success-text lg:col-span-2">
          {saved}
        </p>
      )}
      {problem && (
        <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text lg:col-span-2">
          {problem}
        </p>
      )}
    </li>
  );
}

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

/** A top-up, optionally answering a request. The key is made once per form, so a double press adds once. */
function TopUpForm({ organisation, name, request, onDone, onAdded }: { organisation: string; name: string; request?: TopUpRequest; onDone: () => void; onAdded?: (text: string) => void }) {
  const [topUp, sending] = useTopUpMutation();
  const ids = { credits: useId(), note: useId() };
  const [key] = useState(newKey);
  const [amount, setAmount] = useState(request ? String(request.credits) : "");
  const [note, setNote] = useState(request ? `Answering the request of ${formatDate(request.requestedAt)}` : "");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const n = parseCredits(amount);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!n || n <= 0 || !note.trim()) return;
    setResult(null);
    try {
      await topUp({ organisation, credits: n, note: note.trim(), idempotencyKey: key, ...(request ? { requestId: request.id } : {}) }).unwrap();
      const text = `Added ${formatCredits(n)} to ${name}${request ? " and closed the request" : ""}. Its Owner can read that you did.`;
      setResult({ ok: true, text });
      // A fulfilled request leaves the waiting list, so the outcome is said above it too.
      onAdded?.(text);
    } catch (e) {
      setResult({ ok: false, text: `Nothing was added: ${describeError(e as never)}` });
    }
  };

  // Added, the form has done its work: what it came to is said in its place.
  if (result?.ok)
    return (
      <p role="status" className="text-success-text">
        {result.text}
      </p>
    );
  return (
    <ConfirmCard
      label={`Top up ${name}`}
      question={`Top up ${name}`}
      detail="A top-up settles any debt first and restarts everything paused at once."
      confirm={sending.isLoading ? "Adding…" : request ? "Add it and close the request" : "Add the credits"}
      cancel="Not now"
      destructive={false}
      busy={sending.isLoading}
      needs={stillNeeded(["the credits to add", amount], ["a note", note])}
      onSubmit={(e) => void submit(e)}
      onCancel={onDone}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id={ids.credits} label="Credits to add" problem={amount.trim() && !n ? "Type a number of credits." : null}>
          <Input id={ids.credits} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field id={ids.note} label="Note" hint="Shown to the Owner beside the top-up.">
          <Input id={ids.note} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} aria-describedby={`${ids.note}-hint`} />
        </Field>
      </div>
      {result && (
        <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
          {result.text}
        </p>
      )}
    </ConfirmCard>
  );
}

/** The deepest overdraft. Saved, it closes, and the card says what now holds (D57). */
function OverdraftForm({ org, onDone, onSaved }: { org: OperatorOrganisation; onDone: () => void; onSaved: (text: string) => void }) {
  const [setOverdraft, saving] = useSetOperatorOverdraftMutation();
  const id = useId();
  const [value, setValue] = useState(String(org.overdraft.frostauraLimit));
  const [failure, setFailure] = useState<string | null>(null);
  const n = parseCredits(value);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (n === null) return;
    setFailure(null);
    try {
      await setOverdraft({ slug: org.slug, credits: n }).unwrap();
      onSaved(`${org.name} may now go ${formatNumber(n)} below zero at most. Its own limit can only be tighter.`);
    } catch (e) {
      setFailure(`The overdraft was not changed: ${describeError(e as never)} It is back to ${formatNumber(org.overdraft.frostauraLimit)}.`);
    }
  };

  return (
    <ConfirmCard
      label={`Overdraft limit for ${org.name}`}
      question={`Overdraft limit for ${org.name}`}
      confirm={saving.isLoading ? "Saving…" : "Save"}
      cancel="Not now"
      destructive={false}
      busy={saving.isLoading}
      needs={stillNeeded(["how far below zero it may go", value])}
      onSubmit={(e) => void submit(e)}
      onCancel={onDone}
    >
      <Field id={id} label="The most it may go below zero" hint="No interest and no fees, ever. At the limit its employees stop and its apps pause; nothing is deleted." problem={value.trim() && n === null ? "Type a number of credits." : null}>
        <Input id={id} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} aria-describedby={`${id}-hint`} />
      </Field>
      {failure && (
        <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
          {failure}
        </p>
      )}
    </ConfirmCard>
  );
}

function Requests() {
  const query = useGetOperatorTopUpRequestsQuery(undefined, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const view = viewOf(query);
  const open = view.kind === "loaded" ? view.data.filter((r) => r.status === "open") : [];
  const closed = view.kind === "loaded" ? view.data.filter((r) => r.status !== "open") : [];
  const [done, setDone] = useState<string | null>(null);
  return (
    <section aria-labelledby="requests-title" className="flex flex-col gap-3">
      <h2 id="requests-title" className={SECTION}>
        Top-up requests
      </h2>
      {done && (
        <p role="status" className="rounded-xs bg-success-tint px-4 py-3 text-success-text">
          {done}
        </p>
      )}
      {view.kind === "loading" && (
        <Loading label="Loading the top-up requests" className="flex flex-col gap-2">
          <Skeleton className="h-20 rounded-sm" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The top-up requests could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {open.length === 0 ? (
            <Empty icon="credits" title="No request is waiting" className="p-5">
              When an Owner asks for credits, it appears here to answer.
            </Empty>
          ) : (
            <ul aria-label="Waiting requests" className="flex flex-col gap-3">
              {open.map((r) => (
                <RequestRow key={r.id} request={r} onAdded={setDone} />
              ))}
            </ul>
          )}
          {closed.length > 0 && (
            <Disclosure title={`Answered (${closed.length})`}>
              <ul aria-label="Answered requests" className="flex flex-col divide-y">
                {closed.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span>
                      {r.organisationName || r.organisation} · {formatCredits(r.credits)}
                    </span>
                    <Badge tone={r.status === "fulfilled" ? "good" : "neutral"}>{r.status === "fulfilled" ? "Added" : "Declined"}</Badge>
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </>
      )}
    </section>
  );
}

function RequestRow({ request, onAdded }: { request: TopUpRequest; onAdded: (text: string) => void }) {
  const [mode, setMode] = useState<"fulfil" | "decline" | null>(null);
  const [close, closing] = useCloseTopUpRequestMutation();
  const [why, setWhy] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const whyId = useId();
  const decline = async () => {
    setProblem(null);
    try {
      await close({ id: request.id, status: "declined", ...(why.trim() ? { note: why.trim() } : {}) }).unwrap();
    } catch (e) {
      setProblem(`The request is still open: ${describeError(e as never)}`);
    }
  };
  return (
    <li data-request={request.id} className="flex flex-col gap-2 rounded-md border bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">
          {request.organisationName || request.organisation} asks for {formatCredits(request.credits)}
        </span>
        <span className="text-sm text-ink-muted">{timeAgo(request.requestedAt)}</span>
      </div>
      {request.note && <p className="break-words text-ink-body">{request.note}</p>}
      {request.requestedByEmail && <span className="break-all text-sm text-ink-muted">From {request.requestedByEmail}</span>}
      {mode === "fulfil" ? (
        <TopUpForm organisation={request.organisation} name={request.organisationName || request.organisation} request={request} onDone={() => setMode(null)} onAdded={onAdded} />
      ) : mode === "decline" ? (
        <ConfirmCard
          label={`Decline ${request.organisationName || request.organisation}'s request`}
          question="Decline the request?"
          confirm="Decline it"
          cancel="Not now"
          busy={closing.isLoading}
          onSubmit={(e) => {
            e.preventDefault();
            void decline();
          }}
          onCancel={() => setMode(null)}
        >
          <Field id={whyId} label="Why (the Owner reads this)">
            <Textarea id={whyId} rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />
          </Field>
        </ConfirmCard>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setMode("fulfil")}>
            Add the credits
          </Button>
          <Button size="sm" variant="danger-outline" onClick={() => setMode("decline")}>
            Decline
          </Button>
        </div>
      )}
      {problem && (
        <p role="alert" className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">
          {problem}
        </p>
      )}
    </li>
  );
}

function TopUps() {
  const query = useGetOperatorTopUpsQuery(undefined);
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const view = viewOf(query);
  return (
    <section aria-labelledby="topups-title" className="flex flex-col gap-3">
      <h2 id="topups-title" className={SECTION}>
        Top-ups made
      </h2>
      {view.kind === "loading" && (
        <Loading label="Loading the top-ups" className="flex flex-col gap-2">
          <Skeleton className="h-12 rounded-sm" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The top-ups could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" &&
        (view.data.length === 0 ? (
          <Empty icon="credits" title="No top-ups yet" className="p-5" />
        ) : (
          <ul aria-label="Top-ups" className="flex flex-col overflow-hidden rounded-md border bg-surface shadow-card">
            {view.data.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3 last:border-b-0">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    {t.organisationName || t.organisation}
                    {technical && <code className="ml-2 font-mono text-xs text-ink-muted">{t.organisation}</code>}
                  </span>
                  <span className="break-words text-sm text-ink-body">{t.note}</span>
                  <span className="break-all text-xs text-ink-muted">
                    {formatDate(t.at)}
                    {t.byEmail ? ` · by ${t.byEmail}` : ""}
                  </span>
                </span>
                <span className="whitespace-nowrap font-semibold tabular-nums">{signedNumber(t.credits)}</span>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

function PricingPanel() {
  const query = useGetPricingQuery(undefined);
  const view = viewOf(query);
  // Kept here: a saved change reloads the form with the new figures.
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section aria-labelledby="pricing-title" className="flex flex-col gap-3">
      <h2 id="pricing-title" className={SECTION}>
        The prices
      </h2>
      <p className="max-w-prose text-ink-body">Credits are priced at what the work costs plus one margin, so every bill can be explained line by line. A change applies everywhere within a minute and is kept in the history below.</p>
      {view.kind === "loading" && (
        <Loading label="Loading the prices" className="flex flex-col gap-2">
          <Skeleton className="h-64 rounded-md" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="The prices could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        // The form across the page's width, its fields three across where there is room, and the changes under it (console-desktop 53).
        <div className="flex flex-col gap-6">
          {view.stale && <Stale reason={view.stale.reason} />}
          <PricingForm key={JSON.stringify(view.data.pricing)} pricing={view.data.pricing} source={view.data.source} updatedAt={view.data.updatedAt} result={result} onResult={setResult} />
          <div className="flex flex-col gap-2">
            <h3 className="font-display text-base font-semibold">Changes</h3>
            {view.data.history.length === 0 ? (
              <p data-state="empty" className="text-ink-muted">
                Never changed: the defaults hold.
              </p>
            ) : (
              <ol aria-label="Price changes" className="flex flex-col overflow-hidden rounded-md border bg-surface shadow-card">
                {view.data.history.map((h, i) => (
                  <li key={`${h.at}-${i}`} className="grid grid-cols-1 gap-x-6 gap-y-1 border-b px-5 py-3 last:border-b-0 lg:grid-cols-name-wide">
                    <span className="text-sm font-medium">
                      {formatDate(h.at)}
                      {h.byEmail ? ` · ${h.byEmail}` : ""}
                    </span>
                    <ul className="flex flex-col text-sm text-ink-body">
                      {pricingRows(h.before, h.after).map((r) => (
                        <li key={r.label}>
                          {r.label}: {r.before} → {r.after}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const FIELDS: { key: string; label: string; hint: string; read: (p: Pricing) => number; write: (p: Pricing, v: number) => Pricing }[] = [
  { key: "creditsPerUsd", label: "Credits per US dollar", hint: "What one dollar of cost is in credits.", read: (p) => p.creditsPerUsd, write: (p, v) => ({ ...p, creditsPerUsd: v }) },
  { key: "margin", label: "Margin", hint: "A factor on every cost: 1.0 is no margin, 1.2 adds a fifth.", read: (p) => p.margin, write: (p, v) => ({ ...p, margin: v }) },
  { key: "awake", label: "Dollars per awake hour", hint: "Hosting: each hour an app is awake.", read: (p) => p.hosting.usdPerAwakeHour, write: (p, v) => ({ ...p, hosting: { ...p.hosting, usdPerAwakeHour: v } }) },
  { key: "memory", label: "Dollars per gigabyte-hour of memory", hint: "Hosting: memory an awake app holds.", read: (p) => p.hosting.usdPerGbHourMemory, write: (p, v) => ({ ...p, hosting: { ...p.hosting, usdPerGbHourMemory: v } }) },
  { key: "storage", label: "Dollars per gigabyte-month stored", hint: "Hosting: each app's data.", read: (p) => p.hosting.usdPerGbMonthStorage, write: (p, v) => ({ ...p, hosting: { ...p.hosting, usdPerGbMonthStorage: v } }) },
  { key: "requests", label: "Dollars per million requests", hint: "Hosting: traffic.", read: (p) => p.hosting.usdPerMillionRequests, write: (p, v) => ({ ...p, hosting: { ...p.hosting, usdPerMillionRequests: v } }) },
  { key: "appModels", label: "Each app's AI allowance, credits a month", hint: "The default cap on an app's own model calls.", read: (p) => p.defaultAppModelMonthlyCredits, write: (p, v) => ({ ...p, defaultAppModelMonthlyCredits: v }) },
];

function PricingForm({
  pricing,
  source,
  updatedAt,
  result,
  onResult: setResult,
}: {
  pricing: Pricing;
  source: string;
  updatedAt: string | null;
  result: { ok: boolean; text: string } | null;
  onResult: (r: { ok: boolean; text: string } | null) => void;
}) {
  const [setPricing, saving] = useSetPricingMutation();
  const base = useId();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(f.read(pricing))])));
  const [confirm, setConfirm] = useState(false);
  const parsed = FIELDS.map((f) => ({ f, n: Number((values[f.key] ?? "").trim()) }));
  const bad = parsed.filter(({ f, n }) => !(values[f.key] ?? "").trim() || !Number.isFinite(n) || n < 0 || (f.key === "margin" && n < 1)).map(({ f }) => f.key);
  const next = parsed.reduce((p, { f, n }) => f.write(p, n), pricing);
  const changed = JSON.stringify(next) !== JSON.stringify(pricing);

  const save = async () => {
    setConfirm(false);
    setResult(null);
    try {
      await setPricing(next).unwrap();
      setResult({ ok: true, text: "The new prices hold from now on, for every organisation." });
    } catch (e) {
      setResult({ ok: false, text: `The prices were not changed: ${describeError(e as never)}` });
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Enabled once every field holds a figure (ARCH-011's one rule): sent unchanged, it says so rather than doing nothing.
        if (!changed) setResult({ ok: true, text: "These are the prices already: change a figure to set new ones." });
        else if (bad.length === 0) setConfirm(true);
      }}
      className="flex flex-col gap-4 rounded-md border bg-surface p-5 shadow-card"
      noValidate
    >
      <p className="text-sm text-ink-muted">{source === "stored" && updatedAt ? `Last changed ${formatDate(updatedAt)}.` : "These are the defaults; they have never been changed."}</p>
      {/* As many fields to a row as their 20rem fits, so a price box is never 650 px wide at 2560 (console-desktop 7 #38). */}
      <div className="grid grid-cols-card-fill items-start gap-4">
        {FIELDS.map((f) => (
          <Field key={f.key} id={`${base}-${f.key}`} label={f.label} hint={f.hint} problem={bad.includes(f.key) ? (f.key === "margin" ? "At least 1.0: a margin below one would sell at a loss." : "A number, zero or more.") : null}>
            <Input id={`${base}-${f.key}`} inputMode="decimal" value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} aria-describedby={`${base}-${f.key}-hint`} aria-invalid={bad.includes(f.key)} />
          </Field>
        ))}
      </div>
      {confirm ? (
        <ConfirmCard
          role="alertdialog"
          label="Confirm the new prices"
          question="Change the prices for every organisation?"
          detail="Work already estimated keeps its estimate; new work is priced with these figures. The change is recorded with your name."
          confirm="Change the prices"
          cancel="Keep them as they are"
          destructive={false}
          onConfirm={() => void save()}
          onCancel={() => setConfirm(false)}
        />
      ) : (
        <Button type="submit" className="self-start" disabled={!filled(...parsed.map(({ f }) => values[f.key])) || bad.length > 0 || saving.isLoading}
          // Off while a figure is wrong, and it names which: the problem said beside that field.
          aria-describedby={bad.length > 0 ? bad.map((k) => `${base}-${k}-problem`).join(" ") : undefined}>
          {saving.isLoading ? "Saving…" : "Save the prices"}
        </Button>
      )}
      {result && (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-success-text" : "rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text"}>
          {result.text}
        </p>
      )}
    </form>
  );
}

/** Fewest characters in "What it does": enough to screen against the red lines (the control plane's own rule). */
const MIN_DESCRIPTION = 10;
/** Fewest characters in a manual screening's reason. */
const MIN_REASON = 10;

function ProvisionAside() {
  const dispatch = useAppDispatch();
  const ids = { name: useId(), slug: useId(), email: useId(), owner: useId(), does: useId(), decision: useId(), reason: useId() };
  const [does, setDoes] = useState("");
  // Shown only when no model could be reached to screen it: the operator's own decision, with a reason.
  const [manual, setManual] = useState(false);
  const [decision, setDecision] = useState<"clear" | "breach">("clear");
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [email, setEmail] = useState("");
  const [owner, setOwner] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<OrganisationProvisioned | null>(null);
  const shownSlug = slugTouched ? slug : slugify(name);
  const slugOk = isValidSlug(shownSlug);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const doesOk = does.trim().length >= MIN_DESCRIPTION;
  const reasonOk = !manual || reason.trim().length >= MIN_REASON;
  const needs = stillNeeded(["its name", name], ["its address name", shownSlug], ["the Owner's e-mail", email], ["what it does", does], ...(manual ? [["your reason", reason] as [string, string]] : []));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !slugOk || !emailOk || !doesOk || !reasonOk) return;
    setSending(true);
    setProblem(null);
    setMade(null);
    const outcome = await dispatch(provisionOrganisation(name, shownSlug, email, owner, does, manual ? { decision, reason } : null));
    setSending(false);
    if (outcome.ok) {
      setMade(outcome.data);
      setName("");
      setSlug("");
      setSlugTouched(false);
      setEmail("");
      setOwner("");
      setDoes("");
      setManual(false);
      setDecision("clear");
      setReason("");
    } else {
      // No model could be reached to screen it: the operator may record their own decision instead.
      if (outcome.status === 503 && /screen/i.test(outcome.reason)) setManual(true);
      setProblem(`${name.trim() || "The organisation"} was not set up: ${outcome.reason}`);
    }
  };

  return (
    <section aria-labelledby="provision-title" className="flex flex-col gap-3">
      <h2 id="provision-title" className={SIDE_TITLE}>
        Set up an organisation
      </h2>
      <p className="text-ink-body">For a person FrostAura has invited. They become its Owner; there is no self-serve sign-up.</p>
      {made &&
        (made.ownerInvitationCode ? (
          <OneTime label="The Owner's invitation code" value={made.ownerInvitationCode} onDone={() => setMade(null)}>
            {made.name} is set up for {made.ownerEmail}. {made.invitationEmailed ? "The code was e-mailed to them too." : "E-mail is not set up here, so give them this code yourself."} They use it to make their passkey
            {made.invitationExpiresAt ? ` before ${formatDate(made.invitationExpiresAt)}` : ""}.{made.nameCheck?.note ? ` ${made.nameCheck.note}` : ""}
            {screeningLine(made)}
            {made.creditsNote ? ` ${made.creditsNote}` : ""}
          </OneTime>
        ) : (
          <p role="status" className="rounded-sm border border-success-text bg-success-tint px-4 py-3">
            {made.name} is set up. {made.ownerEmail} already has a passkey, so they can sign in as its Owner now.{screeningLine(made)}
            {made.creditsNote ? ` ${made.creditsNote}` : ""}
          </p>
        ))}
      {problem && (
        <p role="alert" data-state="failed" className="rounded-xs border border-attention-line bg-attention-tint px-4 py-3 text-attention-text">
          {problem}
        </p>
      )}
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3" noValidate>
        <Field id={ids.name} label="Its name">
          <Input id={ids.name} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id={ids.slug} label="Its address name" hint={shownSlug ? `Its apps live at /${shownSlug}/… and ${shownSlug}.<domain>.` : "Lowercase letters, digits and hyphens."} problem={shownSlug && !slugOk ? "2 to 40 lowercase letters, digits and hyphens." : null}>
          <Input
            id={ids.slug}
            value={shownSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
            aria-describedby={`${ids.slug}-hint`}
          />
        </Field>
        <Field id={ids.email} label="The Owner's e-mail" problem={email.trim() && !emailOk ? "That does not look like an e-mail address." : null}>
          <Input id={ids.email} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field id={ids.owner} label="The Owner's name" hint="Optional.">
          <Input id={ids.owner} value={owner} onChange={(e) => setOwner(e.target.value)} />
        </Field>
        <Field
          id={ids.does}
          label="What it does"
          hint="A sentence or two on what the organisation does or will build. FrostAura does not set up anything that crosses a red line."
          problem={does.trim() && !doesOk ? `At least ${MIN_DESCRIPTION} characters, so it can be screened.` : null}
        >
          <Textarea id={ids.does} value={does} maxLength={1000} rows={3} onChange={(e) => setDoes(e.target.value)} aria-describedby={`${ids.does}-hint`} />
        </Field>
        {manual && (
          <fieldset className="flex flex-col gap-3 rounded-sm border border-border-strong bg-ground px-4 py-3">
            <legend className="px-1 font-semibold">Screen it yourself</legend>
            <p className="text-sm text-ink-body">No model could be reached to screen it. Decide yourself whether what it does crosses one of FrostAura&rsquo;s red lines, and say why; your decision and reason are written to its operator log.</p>
            <Field id={ids.decision} label="Your decision">
              <Select id={ids.decision} value={decision} onChange={(e) => setDecision(e.target.value === "breach" ? "breach" : "clear")}>
                <option value="clear">It crosses no red line</option>
                <option value="breach">It crosses a red line: do not set it up</option>
              </Select>
            </Field>
            <Field id={ids.reason} label="Why" problem={reason.trim() && !reasonOk ? `At least ${MIN_REASON} characters.` : null}>
              <Textarea id={ids.reason} value={reason} maxLength={1000} rows={2} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </fieldset>
        )}
        <p className="text-sm text-ink-muted">What it does is screened against FrostAura&rsquo;s red lines before it is set up, its name is checked against FrostAura&rsquo;s own addresses, and every idea it has is screened again.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={!!needs || sending} aria-describedby={needs ? `${ids.name}-needs` : undefined}>
            {sending ? "Setting it up…" : "Set it up"}
          </Button>
          <StillNeeded id={`${ids.name}-needs`} why={needs} />
        </div>
      </form>
    </section>
  );
}

/** How it was screened against the red lines, in a sentence after the hand-over. */
function screeningLine(made: OrganisationProvisioned): string {
  if (!made.screening) return "";
  return made.screening.method === "manual"
    ? ` You screened it against the red lines yourself: ${made.screening.reason}`
    : ` It was screened against the red lines and crosses none: ${made.screening.reason}`;
}
