import { useState } from "react";
import { AUDIENCE_WORDS, DECISIONS, STATE_WORDS, WORLD, rulesAt, used, type App, type AppState, type Division } from "./world.ts";
import { Initial, Meter, StateDot } from "./parts.tsx";

/**
 * Concept 3, "The street": each part of the business is a building, each app a window — lit, resting,
 * scaffolded or with an idea's sign in it — and the people working there stand at its door. Step in
 * and you see what it holds, what it may spend, and which rules it keeps or sets for itself.
 */

const WINDOW: Record<AppState, string> = {
  live: "bg-live border-ink",
  asleep: "bg-quiet border-border-strong",
  building: "bg-warn-tint border-warn border-dashed",
  idea: "bg-primary-tint border-primary-line",
};

const waiting = (d: Division) => DECISIONS.filter((x) => x.where.startsWith(d.name)).length;

export function Street() {
  const [divisions, setDivisions] = useState<Division[]>(WORLD.divisions);
  const [open, setOpen] = useState<string | null>(null);
  const [lot, setLot] = useState(false);
  const here = divisions.find((d) => d.id === open);

  const plant = (division: string, idea: string) => {
    const app: App = { id: `idea-${Date.now()}`, name: idea, does: "A new idea, waiting for its research.", state: "idea", audience: "private", visitsToday: 0, creditsThisMonth: 0 };
    setDivisions((all) => all.map((d) => (d.id === division ? { ...d, apps: [...d.apps, app] } : d)));
  };
  const build = (name: string) => {
    const id = `part-${divisions.length + 1}`;
    setDivisions((all) => [...all, { id, name, limit: 0, spent: 0, apps: [], people: [], rules: [] }]);
    setLot(false);
    setOpen(id);
  };

  return (
    <div className="flex h-concept flex-col overflow-hidden lg:flex-row">
      <div className="relative min-h-0 flex-1 overflow-auto bg-ground">
        <div className="px-5 pt-5">
          <p className="font-display text-xl font-bold text-ink">{WORLD.name}</p>
          <p className="text-sm text-ink-muted">Step into a building to see inside. Lit windows are apps people are using.</p>
        </div>
        <ul aria-label="The street" className="flex min-w-max items-end gap-6 px-5 pb-0 pt-8">
          {divisions.map((d) => (
            <li key={d.id}>
              <Building division={d} selected={open === d.id} onOpen={() => { setOpen(d.id); setLot(false); }} />
            </li>
          ))}
          <li>
            <button type="button" onClick={() => { setLot(true); setOpen(null); }} aria-pressed={lot} className={`flex h-40 w-36 flex-col items-center justify-center rounded-t-md border-2 border-dashed px-3 text-center text-sm font-medium ${lot ? "border-primary text-primary-link" : "border-border-strong text-ink-muted hover:border-primary-line hover:text-primary-link"}`}>
              <span aria-hidden="true" className="text-2xl">+</span>
              Empty plot: start a new part of the business
            </button>
          </li>
        </ul>
        <div aria-hidden="true" className="h-3 min-w-max bg-ink" />
        <div aria-hidden="true" className="h-8 bg-border-strong" />
        <Legend />
      </div>

      <aside aria-label="Inside" className="max-h-80 shrink-0 overflow-y-auto border-t bg-surface p-5 lg:max-h-none lg:w-96 lg:border-l lg:border-t-0">
        {here ? <Inside division={here} onPlant={(idea) => plant(here.id, idea)} /> : lot ? <Plot onBuild={build} /> : <OrgSign />}
      </aside>
    </div>
  );
}

function Building({ division, selected, onOpen }: { division: Division; selected: boolean; onOpen: () => void }) {
  const n = waiting(division);
  const label = `${division.name}: ${division.apps.length} apps, ${division.people.length} people${n ? `, ${n} waiting on you` : ""}`;
  return (
    <button type="button" onClick={onOpen} aria-pressed={selected} aria-label={label} className="group relative block w-44 text-left focus-visible:outline-none">
      {n > 0 && <span aria-hidden="true" className="absolute -top-3 right-2 z-10 inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-attention px-2 text-xs font-bold text-primary-ink">{n}</span>}
      <svg aria-hidden="true" viewBox="0 0 176 40" className="block w-full" preserveAspectRatio="none">
        <path d="M4 40 L88 4 L172 40 Z" className={`${selected ? "fill-primary" : "fill-ink"} transition-colors group-hover:fill-primary-hover`} />
      </svg>
      <div className={`border-x-4 border-t-0 px-3 pb-0 pt-3 ${selected ? "border-primary bg-primary-tint" : "border-ink bg-surface"} group-focus-visible:ring-4 group-focus-visible:ring-primary-line`}>
        <p className="truncate text-center font-display text-sm font-semibold text-ink">{division.name}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {division.apps.map((a) => (
            <span key={a.id} title={`${a.name}: ${STATE_WORDS[a.state]}`} className={`flex h-9 items-center justify-center rounded-xxs border-2 text-xs font-bold ${WINDOW[a.state]}`}>
              {a.state === "idea" ? "?" : ""}
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-end justify-between">
          <span className="flex -space-x-2">{division.people.map((p) => <Initial key={p.name} name={p.name} small />)}</span>
          <span className="h-10 w-7 rounded-t-xs bg-ink" />
        </div>
      </div>
    </button>
  );
}

function Legend() {
  const items: Array<[AppState, string]> = [["live", "Lit: open and in use"], ["asleep", "Dark: resting"], ["building", "Scaffold: being built"], ["idea", "Sign: an idea"]];
  return (
    <ul aria-label="What the windows mean" className="flex flex-wrap gap-x-5 gap-y-2 px-5 py-4 text-xs text-ink-muted">
      {items.map(([s, words]) => (
        <li key={s} className="flex items-center gap-2"><span className={`h-4 w-4 rounded-xxs border-2 ${WINDOW[s]}`} />{words}</li>
      ))}
    </ul>
  );
}

function OrgSign() {
  const pct = used(WORLD.spentThisMonth, WORLD.monthlyLimit);
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-ink-muted">The whole street</p>
      <h4 className="mt-1 font-display text-xl font-semibold text-ink">{WORLD.name}</h4>
      <p className="mt-2 text-sm text-ink-body">Rules set for the whole street apply in every building, unless a building sets its own.</p>
      <dl className="mt-4 space-y-2 text-sm">
        {WORLD.rules.map((r) => (
          <div key={r.label} className="flex justify-between gap-3"><dt className="text-ink-muted">{r.label}</dt><dd className="text-right font-medium text-ink">{r.value}</dd></div>
        ))}
      </dl>
      <p className="mt-5 text-sm text-ink-body"><span className="tabular-nums font-semibold text-ink">{WORLD.spentThisMonth}</span> of {WORLD.monthlyLimit} credits used this month</p>
      <div className="mt-2"><Meter value={pct} label={`${pct}% of the organisation's monthly credits used`} /></div>
    </div>
  );
}

function Inside({ division, onPlant }: { division: Division; onPlant: (idea: string) => void }) {
  const [idea, setIdea] = useState("");
  const pct = used(division.spent, division.limit);
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-ink-muted">Inside</p>
      <h4 className="mt-1 font-display text-xl font-semibold text-ink">{division.name}</h4>

      <h5 className="mt-5 text-sm font-semibold text-ink">Windows</h5>
      {division.apps.length ? (
        <ul className="mt-2 space-y-2">
          {division.apps.map((a) => (
            <li key={a.id} className="rounded-md border p-3">
              <p className="flex items-center gap-2 font-medium text-ink"><StateDot state={a.state} />{a.name}</p>
              <p className="mt-1 text-sm text-ink-muted">{STATE_WORDS[a.state]} · {AUDIENCE_WORDS[a.audience]}{a.visitsToday ? ` · ${a.visitsToday} visits today` : ""}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">No windows yet. Put an idea in the first one below.</p>
      )}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!idea.trim()) return;
          onPlant(idea.trim());
          setIdea("");
        }}
      >
        <label className="sr-only" htmlFor="street-idea">An idea for {division.name}</label>
        <input id="street-idea" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="An idea for this building…" className="min-h-touch min-w-0 flex-1 rounded-full border border-border-field px-4 text-sm text-ink focus:border-primary focus:outline-none" />
        <button type="submit" disabled={!idea.trim()} className="inline-flex min-h-touch items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-ink disabled:opacity-40">Add</button>
      </form>

      {division.people.length > 0 && (
        <>
          <h5 className="mt-6 text-sm font-semibold text-ink">At the door</h5>
          <ul className="mt-2 space-y-3">
            {division.people.map((p) => (
              <li key={p.name} className="flex gap-3"><Initial name={p.name} /><span className="min-w-0 text-sm"><span className="font-medium text-ink">{p.name}</span> — {p.job}<span className="block text-ink-muted">Now: {p.doing}</span></span></li>
            ))}
          </ul>
        </>
      )}

      {division.limit > 0 && (
        <>
          <h5 className="mt-6 text-sm font-semibold text-ink">Spending</h5>
          <p className="mt-1 text-sm text-ink-body"><span className="tabular-nums">{division.spent}</span> of <span className="tabular-nums">{division.limit}</span> credits this month</p>
          <div className="mt-2"><Meter value={pct} label={`${division.name}: ${pct}% of this month's limit used`} /></div>
        </>
      )}

      <h5 className="mt-6 text-sm font-semibold text-ink">What applies here</h5>
      <dl className="mt-2 space-y-2 text-sm">
        {rulesAt(division).map((r) => (
          <div key={r.label} className="rounded-md bg-ground p-2.5">
            <dt className="text-ink-muted">{r.label}</dt>
            <dd className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-medium text-ink">{r.value}</span><span className={`text-xs ${r.from === division.name ? "font-semibold text-primary-link" : "text-ink-muted"}`}>{r.from === division.name ? "Set in this building" : `From ${r.from}`}</span></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Plot({ onBuild }: { onBuild: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-ink-muted">Empty plot</p>
      <h4 className="mt-1 font-display text-xl font-semibold text-ink">Start a new part of the business</h4>
      <p className="mt-2 text-sm text-ink-body">A new building keeps every rule of the street until you give it its own — who can see it, what it may spend.</p>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onBuild(name.trim());
        }}
      >
        <label className="sr-only" htmlFor="street-plot">Name of the new part</label>
        <input id="street-plot" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Catering" className="min-h-touch min-w-0 flex-1 rounded-full border border-border-field px-4 text-sm text-ink focus:border-primary focus:outline-none" />
        <button type="submit" disabled={!name.trim()} className="inline-flex min-h-touch items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-ink disabled:opacity-40">Build it</button>
      </form>
    </div>
  );
}
