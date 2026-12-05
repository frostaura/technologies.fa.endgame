import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { TAP } from "@/lib/touch";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Failed, Loading, Skeleton, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { CHIP } from "@/components/ui/chip";
import { filled, Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { ACTION_LINK, LINK } from "@/components/ui/layout";
import { PageHeader, SideCard, Welcome } from "@/components/ui/page";
import { NO_VALUE, Stat, StatRow } from "@/components/ui/stat";
import { enoughToSay, estimateFigure } from "@/lib/estimates";
import { formatCredits, formatNumber, isValidSlug, plural, possessive, slugify } from "@/lib/format";
import { RISE, stagger } from "@/lib/motion";
import { describeError, viewOf } from "@/lib/queryState";
import { ROLE_NAME, effectiveRole, roleRank } from "@/lib/roles";
import { navigate, paths, useLocation } from "@/lib/router";
import { useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { useViewport } from "@/lib/useViewport";
import { breakpoints } from "@/lib/tokens";
import { platformHost, useCreateIdeaMutation, useCreateOrganisationMutation, useEstimateIdeaMutation, useGetAutonomyQuery, useGetCreditsQuery, useGetMeQuery, useGetSuggestionsQuery } from "@/store/api";
import type { Autonomy, IdeaEstimate, MemberRole, Tree } from "@/store/types";
import { isArchived } from "../tree/treeManage";
import { NEVER_TOPPED_UP, exampleIdeas, nextSteps, researchPromise, roomFor, shortfall, shownRoom } from "./startModel";
import { AppShell } from "../shell/AppShell";

/** Things an idea commonly has to respect, offered as one-tap constraints. They are the owner's words, sent as text. */
const CONSTRAINT_OPTIONS = ["Members sign in", "Works on a phone", "Sends email", "Uses AI inside the app", "Receives data from a device"] as const;

const MIN_IDEA = 12;

type EstimateState = { kind: "idle" } | { kind: "loading" } | { kind: "loaded"; estimate: IdeaEstimate } | { kind: "failed"; reason: string };

/** An estimate answer, remembered against the exact idea and constraints it was for. */
type EstimateResult = { key: string } & ({ ok: true; estimate: IdeaEstimate } | { ok: false; reason: string });

/**
 * A new idea: the form, and beside it what happens next, what research costs here and ideas to start
 * from. The fields keep one order at every width — the idea, what it must respect, where it goes, its estimate,
 * the start — and from 1280 the form is two columns (the idea beside how it starts), so a wide screen is used
 * rather than left as a narrow column. On a phone the start stays above the bottom bar however long the idea is.
 */
export function StartView() {
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const org = active.organisation;
  const { search } = useLocation();
  const tree = useActiveTree();
  // The organisation field is for the very first one only: once one exists, organisations are provisioned by FrostAura.
  const firstRun = me.data ? me.data.organisation === null && !active.entered && tree.data?.firstRun !== false : false;
  const phone = useViewport() === "phone";
  // From 1280 the form is two columns, and what happens next stands under the estimate in the right one (desktop #28).
  const beside = useMinWidth(breakpoints.xl);
  const roleOf = (scope: string): MemberRole | null => effectiveRole(tree.data, me.data, scope);
  // Where it may go: the whole organisation and each active division, wherever the person may start work.
  const places = org
    ? [
        { scope: org.slug, label: `The whole of ${org.name}` },
        ...(tree.data?.divisions ?? []).filter((d) => !isArchived(d)).map((d) => ({ scope: `${org.slug}/${d.slug}`, label: d.name })),
      ].filter((p) => roleRank(roleOf(p.scope)) >= roleRank("builder"))
    : [];
  const [picked, setPicked] = useState<string | null>(search.get("scope"));
  const place = places.find((p) => p.scope === picked) ?? places[0] ?? null;
  const scope = firstRun ? undefined : place?.scope;
  const blocked = !firstRun && !!me.data && !!org && places.length === 0 && (tree.isSuccess || tree.isError || roleRank(roleOf(org.slug)) < roleRank("builder"));
  // No organisation, and none may be named here: an idea has nowhere to live (ORG-03).
  const unplaced = !firstRun && !!me.data && !org && !active.isLoading && tree.data?.firstRun === false;
  const [orgName, setOrgName] = useState("");
  const [idea, setIdea] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [result, setResult] = useState<EstimateResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [estimateIdea] = useEstimateIdeaMutation();
  const [createOrganisation, orgState] = useCreateOrganisationMutation();
  const [createIdea, ideaState] = useCreateIdeaMutation();
  const ids = { org: useId(), idea: useId(), other: useId(), orgHint: useId(), place: useId(), placeHint: useId(), why: useId() };
  const ideaBox = useRef<HTMLTextAreaElement>(null);

  const constraints = [...chosen, ...(other.trim() ? [other.trim()] : [])];
  const text = idea.trim();
  const key = JSON.stringify([text, constraints, scope ?? null]);
  const slug = slugify(orgName);
  const host = platformHost();

  // Ask for the research estimate once the idea has settled; nothing is charged for asking.
  // The state is derived: an answer only counts for the exact text it was given.
  useEffect(() => {
    if (text.length < MIN_IDEA) return;
    let current = true;
    const timer = setTimeout(() => {
      const [, asked, where] = JSON.parse(key) as [string, string[], string | null];
      // The estimate names the same place the idea will, so the figure shown is the figure recorded.
      estimateIdea({ text, constraints: asked, ...(where ? { scope: where } : {}) })
        .unwrap()
        .then((e) => current && setResult({ key, ok: true, estimate: e }))
        .catch((err: unknown) => current && setResult({ key, ok: false, reason: describeError(err as never) }));
    }, 500);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, text, estimateIdea]);

  const estimate: EstimateState =
    text.length < MIN_IDEA
      ? { kind: "idle" }
      : result?.key !== key
        ? { kind: "loading" }
        : result.ok
          ? { kind: "loaded", estimate: result.estimate }
          : { kind: "failed", reason: result.reason };
  const ready = filled(text, firstRun ? orgName : scope) && estimate.kind === "loaded" && (!firstRun || isValidSlug(slug));
  const submitting = orgState.isLoading || ideaState.isLoading;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || submitting) return;
    setSubmitError(null);
    try {
      if (firstRun) await createOrganisation({ name: orgName.trim(), slug }).unwrap();
      const created = await createIdea({ text, constraints, ...(scope ? { scope } : {}) }).unwrap();
      navigate(paths.run(created.runId));
    } catch (err) {
      setSubmitError(describeError(err as never));
    }
  };

  const toggle = (c: string) => setChosen((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  const startFrom = (example: string) => {
    if (ideaBox.current) ideaBox.current.value = example;
    setIdea(example);
    ideaBox.current?.focus();
  };
  const refused = unplaced || (blocked && !!org);

  // One card, in one place: under the form, three across, it left about 350 px of nothing beside the idea at 1512 (desktop
  // #28), so from 1280 it is the right column's last card, one step under another; narrower it follows the start.
  const next = (
    <section aria-label="What happens next" className={cn("flex flex-col gap-4 rounded-md border bg-surface p-5 shadow-card max-sm:p-4", !beside && "sm:p-6", RISE, stagger(6))}>
      <NextSteps scope={firstRun ? null : (scope ?? null)} division={place && place.scope !== org?.slug ? place.label : null} column={beside} />
    </section>
  );
  return (
    <AppShell
      crumbs={org ? [{ label: org.name, href: active.entered ? paths.homeOf(org.slug) : paths.home() }, { label: "New idea" }] : [{ label: "Start" }]}
      aside={
        // Beside the form: what research costs here, and ideas to start from. What happens next is the page's own, under the
        // form, so the page and its side end near each other rather than a short form beside a long column (real-stack 27).
        refused ? undefined : (
          [
            !firstRun && scope && (
              <SideCard key="costs" title={<span className="font-display">What research costs here</span>}>
                <Costs scope={scope} estimate={estimate.kind === "loaded" ? estimate.estimate.credits : null} />
              </SideCard>
            ),
            !firstRun && org && <Examples key="examples" organisation={org.slug} tree={tree.data ?? null} onPick={startFrom} />,
          ].filter(Boolean)
        )
      }
    >
      {unplaced ? (
        <Welcome
          label="Organisations are set up by FrostAura"
          state="refused"
          mark={<Icon name="organisation" tinted className="size-8" />}
          title="Organisations are set up by FrostAura"
          action={
            <Link href={paths.home()} className={cn(ACTION_LINK, TAP)}>
              Back to the org chart
            </Link>
          }
        >
          <p>An idea lives in an organisation, and you hold no role in one yet. FrostAura sets one up for each person it invites; if someone already works here, ask them to give you a role.</p>
        </Welcome>
      ) : blocked && org ? (
        <Welcome
          label="Only a Builder or above starts an idea"
          state="refused"
          mark={<Icon name="employee" tinted className="size-8" />}
          title="Only a Builder or above starts an idea"
          action={
            <Link href={active.entered ? paths.homeOf(org.slug) : paths.home()} className={cn(ACTION_LINK, TAP)}>
              Back to the org chart
            </Link>
          }
        >
          <p>{`${active.role ? `You are ${article(active.role)} ${ROLE_NAME[active.role]} in ${org.name}` : `You hold no role over the whole of ${org.name}`}, and no division gives you more. An Admin or the Owner can make you a Builder; until then, you can follow everything that is being built.`}</p>
        </Welcome>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex w-full max-w-page flex-col gap-8" aria-describedby={submitError ? "start-error" : undefined}>
          <PageHeader className={RISE} title="What do you want to build?" lead="Describe it the way you would to a friend. Endgame researches it first, tells you plainly whether it is worth building, then builds and runs it." />

          {/*
            One order at every width: what it is (the idea, what it must respect), then where it goes, its estimate
            and the start. From 1280 that is two columns — the idea beside how it starts — so a wide screen is used,
            and read left then right it is still the same order.
          */}
          {/* The two columns end together: the idea's box grows to the height of what stands beside it (desktop #28). */}
          <div className="flex flex-col gap-8 xl:grid xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-stretch xl:gap-10">
            {/* Each column is `contents` below 1280, so its fields sit in the one column and the phone's start can stay in view. */}
            <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
              <div className={cn("flex flex-col gap-2 xl:flex-1", RISE, stagger(1))}>
                <label htmlFor={ids.idea} className="font-medium">
                  The idea
                </label>
                <Textarea
                  ref={ideaBox}
                  id={ids.idea}
                  required
                  rows={5}
                  // Uncontrolled: the box owns what is typed and the page only reads it. Controlled, React wrote its last
                  // committed value back into the box after each key (restoring a controlled value), and when a key arrived
                  // before the previous one's render had committed — a demo tick or a read landing mid-word — that write took
                  // the previous key away: one character lost in 5 of 5 fast runs (small 42).
                  defaultValue=""
                  onChange={(e) => setIdea(e.target.value)}
                  className="min-h-32 resize-y py-3 text-base leading-relaxed xl:min-h-60 xl:flex-1"
                />
              </div>

              <fieldset className={cn("flex flex-col gap-2.5", RISE, stagger(2))}>
                <legend className="mb-2.5 font-medium">
                  Anything it must respect? <span className="font-normal text-ink-muted">Optional</span>
                </legend>
                <div className="flex flex-wrap gap-2" data-constraints="">
                  {CONSTRAINT_OPTIONS.map((c) => {
                    const on = chosen.includes(c);
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(c)}
                        className={cn(CHIP, "min-h-8 px-3.5 transition-colors touch:min-h-touch touch:px-4", on ? "bg-primary text-primary-ink" : "border border-border-strong bg-surface hover:bg-ground")}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
                <label htmlFor={ids.other} className="mt-2 text-sm text-ink-muted">
                  Anything else, in your own words
                </label>
                <Input id={ids.other} value={other} onChange={(e) => setOther(e.target.value)} />
              </fieldset>
            </div>

            <div className="contents xl:sticky xl:top-chrome xl:-mt-6 xl:pt-6 xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
              {me.isLoading && <Skeleton className="h-20" />}
              {firstRun && (
                <div className={cn("flex flex-col gap-2", RISE, stagger(3))}>
                  <label htmlFor={ids.org} className="font-medium">
                    Your organisation
                  </label>
                  <Input
                    id={ids.org}
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    aria-describedby={ids.orgHint}
                    aria-invalid={orgName.length > 0 && !isValidSlug(slug)}
                    className="min-h-12 text-base"
                  />
                  <span id={ids.orgHint} className={cn("text-sm", orgName.length > 0 && !isValidSlug(slug) ? "text-attention-text" : "text-ink-muted")}>
                    {orgName.length > 0 && !isValidSlug(slug)
                      ? "Use at least two letters or digits."
                      : `Everything you make lives under this name. Its apps appear at ${host}/${slug || "your-name"}.`}
                  </span>
                </div>
              )}

              {!firstRun && org && (
                <div className={cn("flex flex-col gap-2", RISE, stagger(3))}>
                  <label htmlFor={ids.place} className="font-medium">
                    Where it goes
                  </label>
                  {tree.isLoading ? (
                    <Skeleton className="h-11" />
                  ) : (
                    <Select id={ids.place} value={place?.scope ?? ""} onChange={(e) => setPicked(e.target.value)} aria-describedby={ids.placeHint}>
                      {places.map((p) => (
                        <option key={p.scope} value={p.scope}>
                          {p.label}
                        </option>
                      ))}
                    </Select>
                  )}
                  <span id={ids.placeHint} className="text-sm text-ink-muted">
                    {tree.isError
                      ? "The divisions could not be loaded, so for now it can only go to the whole organisation."
                      : place && place.scope !== org.slug
                        ? `It is researched for ${place.label}, and built there if it is built.`
                        : "Endgame suggests a division for it once it is researched."}
                  </span>
                </div>
              )}

              <EstimatePanel state={estimate} scope={scope ?? null} firstRun={firstRun} />

              {/* From 1280, what happens next stands in this column under the estimate, one step under another: under the form,
                  three across, it left about 350 px of nothing beside the idea (desktop #28). Narrower it follows the start. */}
              {beside && next}

              {submitError && (
                <div id="start-error" data-state="failed">
                  <Alert tone="bad" title={`Research did not start: ${submitError} Nothing was charged.`} />
                </div>
              )}
            </div>
          </div>

          {/* Under the form it submits, at its left edge, at every width — never floating mid-right under a side card with a dead
              column below it (real-stack 19). On a phone it stays in view above the bottom bar, however long the idea is. */}
          {/* It is drawn as a bar (an edge and the surface) only while it is pinned above the bottom bar: where it rests under the
              form it is the form's own last row, never a grey band across the page (console-small 35, r4 15). */}
          <StartBar>
            {/* A disabled button names its reason (final review T6): the bar's own words beside it. */}
            <Button type="submit" disabled={!ready || submitting} aria-describedby={!ready && !submitting ? ids.why : undefined} className="phone:shrink-0">
              {/* On a phone the cost being worked out is said in the button itself, on one line: beside it, the words wrapped to two
                  lines next to a spinner (small #30). */}
              {submitting ? "Starting research…" : phone && estimate.kind === "loading" ? (
                <>
                  <Spinner inherit />
                  Working out the cost…
                </>
              ) : "Research this idea"}
            </Button>
            <span className="text-ink-muted phone:text-sm">
              {estimate.kind === "loaded" && <span className="phone:hidden">Takes a few minutes. You can leave and come back.</span>}
              {/* Beside the button at every width while it waits, the bar says why (small 23, 40): "Working out the cost…" with a
                  spinner, never a pale button with no reason. Once it can start, a phone says what it will cost. */}
              <span id={ids.why} data-testid="start-bar-state" className={cn("items-center gap-2 phone:whitespace-nowrap", estimate.kind === "loaded" && ready ? "hidden phone:inline-flex" : "inline-flex", estimate.kind === "loading" && "phone:sr-only")}>
                {estimate.kind === "loaded" && !ready && firstRun ? (
                  "Name the organisation first"
                ) : estimate.kind === "loaded" ? (
                  `${formatCredits(estimate.estimate.credits)} for research`
                ) : estimate.kind === "loading" ? (
                  <>
                    <Spinner />
                    Working out the cost…
                  </>
                ) : estimate.kind === "failed" ? (
                  "No estimate, so it cannot start"
                ) : text.trim().length > 0 ? (
                  "Describe the idea in a few more words"
                ) : (
                  "Describe the idea first"
                )}
              </span>
            </span>
          </StartBar>

          {!beside && next}
        </form>
      )}
    </AppShell>
  );
}

const article = (role: MemberRole) => (role === "admin" || role === "owner" ? "an" : "a");

function EstimatePanel({ state, scope, firstRun }: { state: EstimateState; scope: string | null; firstRun: boolean }) {
  const autonomy = useGetAutonomyQuery(scope ?? "", { skip: !scope });
  // What there is to spend, read at the organisation so every cap on the way down is seen. A read that fails says
  // nothing here: the run itself still waits, and says why, if there is not enough (IDEA-04).
  const credits = useGetCreditsQuery(scope?.split("/")[0] ?? "", { skip: !scope || state.kind !== "loaded" });
  const short =
    state.kind !== "loaded"
      ? null
      : firstRun
        ? `A new organisation starts with no credits, and this needs about ${formatCredits(state.estimate.credits)}. Research starts, then waits for a top-up before it spends anything.`
        : scope && credits.data?.neverToppedUp
          ? NEVER_TOPPED_UP
          : scope && credits.data
            ? shortfall(roomFor(credits.data, scope), state.estimate.credits)
            : null;
  return (
    // On a phone the start's row is this card's foot (small #30): the card opens at its bottom into it.
    <section aria-label="Research estimate" aria-live="polite" className={cn("flex flex-col gap-2.5 rounded-md border bg-surface px-5 py-4 shadow-card phone:rounded-b-none phone:border-b-0 phone:pb-3 phone:shadow-none rail:rounded-b-md rail:border-b rail:pb-4 rail:shadow-card", RISE, stagger(4))}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold">Research comes first</span>
        {state.kind === "loaded" && (
          <span data-state="loaded" className="font-semibold tabular-nums">
            Estimated {formatCredits(state.estimate.credits)}
          </span>
        )}
        {state.kind === "loading" && (
          <span role="status" data-state="loading" className="flex items-center gap-2 text-sm text-ink-muted">
            <Spinner />
            Working out the estimate…
          </span>
        )}
      </div>
      {state.kind === "failed" ? (
        <p role="alert" data-state="failed" className="text-attention-text">
          The estimate could not be worked out: {state.reason} Research cannot start until it is shown.
        </p>
      ) : (
        <span className="text-ink-body">
          {state.kind === "idle"
            ? "Describe the idea and the research estimate appears here before anything is charged."
            : `${researchPromise(scope ? (autonomy.data ?? null) : null)} If the estimate turns out wrong, you see by how much.${state.kind === "loaded" && state.estimate.basis ? ` ${state.estimate.basis}` : ""}`}
        </span>
      )}
      {short && (
        <p data-testid="estimate-shortfall" className="flex flex-col gap-1 rounded-xs border border-attention-line bg-surface px-3 py-2 text-ink">
          {short}
          {!firstRun &&
            (credits.data?.neverToppedUp ? (
              <Link href={paths.credits()} className={cn(LINK, "self-start")}>
                Ask for a top-up
              </Link>
            ) : (
              <Link href={paths.credits()} className={cn(LINK, "self-start")}>
                See credits
              </Link>
            ))}
        </p>
      )}
    </section>
  );
}

/** What happens next, as the autonomy at the chosen place will actually do it: a stepper, first step current. */
function NextSteps({ scope, division, column = false }: { scope: string | null; division: string | null; column?: boolean }) {
  const query = useGetAutonomyQuery(scope ?? "", { skip: !scope });
  const view = viewOf(query);
  const autonomy: Autonomy | null = scope ? (view.kind === "loaded" ? view.data : null) : null;
  return (
    <>
      <h2 className="font-display text-lg font-semibold">What happens next</h2>
      {scope && view.kind === "loading" && (
        <Loading label="Loading how much happens on its own here" className="flex flex-col gap-4">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </Loading>
      )}
      {scope && view.kind === "failed" && <Failed title="What happens next could not be worked out" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {(!scope || view.kind === "loaded") && (
        // One column of steps joined by a line; where the page has the room, three across in two rows, read left to right.
        // In a column of its own (beside the form from 1280) always one step under another.
        <ol aria-label="Steps" className={cn("flex flex-col", !column && "page-medium:grid page-medium:grid-cols-2 page-medium:gap-x-8 page-medium:gap-y-5 page-wide:grid-cols-3")}>
          {nextSteps(autonomy, division).map(([title, text], i, all) => (
            <li key={title} className={cn("relative flex gap-3.5 pb-4 last:pb-0", !column && "page-medium:pb-0", RISE, stagger(i))}>
              {/* The line that joins each step to the next, in the one column only. */}
              {i < all.length - 1 && <span aria-hidden className={cn("absolute bottom-0 left-3.5 top-8 w-px -translate-x-1/2 bg-border-strong", !column && "page-medium:hidden")} />}
              <span
                aria-hidden
                className={cn(
                  "relative flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                  i === 0 ? "bg-primary text-primary-ink" : "border border-border-strong bg-surface text-ink-body",
                )}
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-0.5 pt-0.5">
                <span className="font-semibold">{title}</span>
                <span className="text-sm text-ink-body">{text}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** What research costs here, from this organisation's own figures: what can be spent at the place, and how estimates have landed. */
function Costs({ scope, estimate }: { scope: string; estimate: number | null }) {
  const credits = useGetCreditsQuery(scope.split("/")[0] ?? "", { skip: !scope });
  if (credits.isLoading) return <Skeleton className="h-28" />;
  if (!credits.data) return <p className="text-sm text-ink-muted">The figures could not be read just now. The estimate is still shown before anything is charged.</p>;
  const c = credits.data;
  const room = roomFor(c, scope);
  // The room counts the overdraft the organisation may still use, so it can be more than the balance the header shows: it says
  // so, rather than reading as a second balance (real-stack 26).
  const overdraft = Number.isFinite(room) && room > Math.max(0, c.balance - (c.heldCredits ?? 0)) + 0.5;
  const record = c.research ? c.research.estimates : c.estimates;
  const whose = c.research ? `${possessive(c.research.name)} ` : "this month’s ";
  return (
    // Two across and the third under both, in the side card's own width: three across there cut every caption (desktop 21).
    <StatRow cols={2} className="grid-cols-2">
      <Stat
        plain
        label="This idea"
        value={estimate === null ? NO_VALUE : formatNumber(estimate)}
        caption={estimate === null ? "once described" : "credits, estimated"}
      />
      <Stat
        plain
        label="Can be spent here"
        value={c.neverToppedUp ? "0" : Number.isFinite(room) ? formatNumber(shownRoom(c, room)) : NO_VALUE}
        caption={c.neverToppedUp ? "none added yet" : overdraft ? "overdraft included" : "credits left here"}
      />
      {/* The researcher's own record, every piece — what their page shows (real #45: this read "Only 1 piece" from the
          credits page's month while Iris's page counted 15). Before anyone researches here, the month's figure, said as such. */}
      {record && record.pieces > 0 && (
        <Stat
          plain
          className="col-span-2"
          label="Estimates here"
          value={estimateFigure(record)}
          tone={enoughToSay(record) ? undefined : "muted"}
          caption={enoughToSay(record) ? `across ${plural(record.pieces, "piece")} of ${whose}work` : `only ${plural(record.pieces, "piece")} of ${whose}work scored so far`}
        />
      )}
    </StatRow>
  );
}

/** Two or three ideas to start from: this organisation's own suggestions first, else ideas around the apps it already runs. */
function Examples({ organisation, tree, onPick }: { organisation: string; tree: Tree | null; onPick: (idea: string) => void }) {
  const suggestions = useGetSuggestionsQuery(organisation);
  const open = (suggestions.data ?? []).filter((s) => s.status === "open");
  const examples = exampleIdeas(open, tree);
  if (examples.length === 0) return null;
  return (
    <SideCard title={<span className="font-display">Start from what you run</span>}>
      <ul className="flex flex-col gap-2">
        {examples.map((e) => (
          <li key={e.idea}>
            <button
              type="button"
              onClick={() => onPick(e.idea)}
              className="flex w-full min-w-0 flex-col items-start gap-0.5 rounded-sm border bg-surface px-3.5 py-2.5 text-left hover:border-primary hover:bg-ground"
            >
              <span className="text-sm text-ink-muted">{e.from}</span>
              <span className="text-ink">{e.idea}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* The ideas above are mostly ones around the apps it runs; the link says how many the portfolio itself holds (real-stack 28). */}
      <Link href={paths.suggestions(organisation)} className={cn(LINK, "self-start", TAP)}>
        Ideas from your portfolio{open.length > 0 ? ` (${formatNumber(open.length)} open)` : ""}
      </Link>
    </SideCard>
  );
}

/**
 * The start's row. On a phone it stays in view above the bottom bar while the form is on screen; it knows whether it is
 * pinned there (its place in the page is below it) and only then wears a bar's edge and surface.
 */
function StartBar({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const after = useRef<HTMLSpanElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const measure = () => {
      const b = bar.current?.getBoundingClientRect();
      const a = after.current?.getBoundingClientRect();
      setPinned(!!b && !!a && a.top - b.bottom > 1);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <>
      <div
        ref={bar}
        data-start-bar=""
        data-pinned={pinned || undefined}
        className={cn(
          "flex flex-wrap items-center gap-x-4 gap-y-2",
          // Resting in the page on a phone it is the foot of "Research comes first", inside that card (small #30): never a row
          // alone in a band between two cards. Pinned above the bottom bar it is a bar across the screen.
          "phone:sticky phone:bottom-nav-safe phone:z-10 phone:-mt-8 phone:flex-nowrap phone:rounded-b-md phone:border phone:border-t-0 phone:bg-surface phone:px-5 phone:pb-4 phone:pt-1",
          "phone:data-[pinned]:-mx-4 phone:data-[pinned]:rounded-none phone:data-[pinned]:border-x-0 phone:data-[pinned]:border-b-0 phone:data-[pinned]:border-t phone:data-[pinned]:px-4 phone:data-[pinned]:py-3",
          "rail:static rail:mx-0 rail:mt-0 rail:rounded-none rail:border-0 rail:bg-transparent rail:px-0 rail:py-0",
          RISE,
          stagger(5),
        )}
      >
        {children}
      </div>
      {/* Where the row rests in the page: once it is pinned, this mark is below it. */}
      <span ref={after} aria-hidden className="-mt-8 block h-0" />
    </>
  );
}

/** Whether the window is at least `px` wide; false where it cannot be asked (a test's document). */
function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  return useSyncExternalStore(
    (listener) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
      const q = window.matchMedia(query);
      q.addEventListener("change", listener);
      return () => q.removeEventListener("change", listener);
    },
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  );
}
