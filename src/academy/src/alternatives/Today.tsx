import { useState } from "react";
import { DECISIONS, HAPPENINGS, STATE_WORDS, WORLD, used, type Decision } from "./world.ts";
import { Meter, StateDot } from "./parts.tsx";

/**
 * Concept 2, "Today": the interface is the decisions. One card at a time, each with a plain yes and
 * a plain no and what will happen; under them one calm line each for what went well and what was
 * spent; everything else behind "Show me everything".
 */

const KIND_WORDS: Record<Decision["kind"], string> = {
  verdict: "A recommendation",
  try: "Ready for you",
  budget: "Money",
  key: "A key is needed",
  public: "Only you can decide",
};

export function Today() {
  const [answers, setAnswers] = useState<Array<{ decision: Decision; yes: boolean }>>([]);
  const [why, setWhy] = useState(false);
  const [everything, setEverything] = useState(false);
  const left = DECISIONS.filter((d) => !answers.some((a) => a.decision.id === d.id));
  const current = left[0];
  const last = answers[answers.length - 1];
  const decide = (yes: boolean) => {
    if (!current) return;
    setAnswers((a) => [...a, { decision: current, yes }]);
    setWhy(false);
  };
  const spent = used(WORLD.spentThisMonth, WORLD.monthlyLimit);

  return (
    <div className="h-concept overflow-y-auto bg-surface">
      <div className="mx-auto max-w-2xl px-5 py-8">
        <p className="text-sm font-medium text-ink-muted">Tuesday morning · {WORLD.name}</p>
        <h3 className="mt-1 font-display text-3xl font-bold text-ink" data-testid="today-headline">
          {current ? `${left.length} ${left.length === 1 ? "thing needs" : "things need"} you today` : "You're all caught up"}
        </h3>

        {last && (
          <p role="status" className="mt-4 rounded-md bg-success-tint px-4 py-3 text-sm text-success-text">
            <strong>{last.yes ? last.decision.yes : last.decision.no}.</strong> {last.yes ? last.decision.afterYes : last.decision.afterNo}
          </p>
        )}

        {current ? (
          <article key={current.id} aria-label={current.title} className="mt-6 animate-rise rounded-lg border bg-surface p-6 shadow-raised">
            <div className="flex items-center justify-between gap-3 text-xs font-semibold uppercase">
              <span className="text-primary-link">{KIND_WORDS[current.kind]}</span>
              <span className="text-ink-muted">{current.where}</span>
            </div>
            <h4 className="mt-3 font-display text-2xl font-semibold text-ink">{current.title}</h4>
            <p className="mt-3 text-ink-body">{current.why}</p>
            {why && (
              <p className="mt-3 rounded-md bg-ground p-3 text-sm text-ink-body">
                If you say <strong>{current.yes.toLowerCase()}</strong>: {current.afterYes} If you say <strong>{current.no.toLowerCase()}</strong>: {current.afterNo}
              </p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => decide(true)} className="inline-flex min-h-touch items-center rounded-full bg-primary px-6 font-semibold text-primary-ink shadow-press hover:bg-primary-hover">
                {current.yes}
              </button>
              <button type="button" onClick={() => decide(false)} className="inline-flex min-h-touch items-center rounded-full border-2 border-ink px-6 font-semibold text-ink hover:bg-ground">
                {current.no}
              </button>
              {!why && (
                <button type="button" onClick={() => setWhy(true)} className="inline-flex min-h-touch items-center px-2 text-sm font-medium text-primary-link underline underline-offset-4">
                  What happens either way?
                </button>
              )}
            </div>
            <p className="mt-5 text-xs tabular-nums text-ink-muted">{DECISIONS.length - left.length + 1} of {DECISIONS.length}</p>
          </article>
        ) : (
          <div className="mt-6 rounded-lg border bg-ground p-6">
            <p className="text-ink-body">Nothing else needs you. The team carries on; anything new will be here tomorrow morning, and in your e-mail.</p>
            <ul className="mt-4 space-y-1 text-sm text-ink-muted">
              {answers.map((a) => (
                <li key={a.decision.id}>✓ {a.decision.title} — <span className="font-medium text-ink">{a.yes ? a.decision.yes : a.decision.no}</span></li>
              ))}
            </ul>
          </div>
        )}

        <section aria-labelledby="today-well" className="mt-10">
          <h4 id="today-well" className="text-xs font-semibold uppercase text-ink-muted">Going well</h4>
          <ul className="mt-3 space-y-2">
            {HAPPENINGS.map((h) => (
              <li key={h.what} className="flex gap-3 text-ink-body">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-success" />
                <span><strong className="text-ink">{h.who}</strong> {h.what} <span className="text-ink-muted">· {h.when}</span></span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="today-money" className="mt-8">
          <h4 id="today-money" className="text-xs font-semibold uppercase text-ink-muted">Money</h4>
          <p className="mt-3 text-ink-body">
            You have used <strong className="tabular-nums text-ink">{WORLD.spentThisMonth}</strong> of this month's <span className="tabular-nums">{WORLD.monthlyLimit}</span> credits — on pace. <span className="tabular-nums">{WORLD.balance}</span> left in the account.
          </p>
          <div className="mt-2"><Meter value={spent} label={`${spent}% of this month's credits used`} /></div>
        </section>

        <div className="mt-10 border-t pt-6">
          <button type="button" aria-expanded={everything} onClick={() => setEverything((e) => !e)} className="inline-flex min-h-touch items-center rounded-full border px-5 text-sm font-semibold text-ink hover:bg-ground">
            {everything ? "Hide everything" : "Show me everything"}
          </button>
          {everything && (
            <div className="mt-6 space-y-6">
              {WORLD.divisions.map((d) => (
                <section key={d.id} aria-label={d.name}>
                  <h4 className="font-display text-lg font-semibold text-ink">{d.name}</h4>
                  <ul className="mt-2 divide-y rounded-md border">
                    {d.apps.map((a) => (
                      <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                        <StateDot state={a.state} />
                        <span className="min-w-0 flex-1"><span className="font-medium text-ink">{a.name}</span><span className="block text-sm text-ink-muted">{a.does}</span></span>
                        <span className="hidden text-sm text-ink-muted sm:block">{STATE_WORDS[a.state]}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
