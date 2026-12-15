import { useState, type ComponentType } from "react";
import { href } from "../lib/router.ts";
import { Page } from "../components/Shell.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { ui } from "../components/ui.ts";
import { CONCEPTS, concept, type Concept } from "../alternatives/concepts.ts";
import { ConceptFrame } from "../alternatives/parts.tsx";
import { JustAsk } from "../alternatives/JustAsk.tsx";
import { Today } from "../alternatives/Today.tsx";
import { Street } from "../alternatives/Street.tsx";
import { Road } from "../alternatives/Road.tsx";
import { NotFound } from "./NotFound.tsx";

/**
 * `#/alternatives`: other ways Endgame's console could look, each one a working concept you can
 * try on a sample business. They sit in the academy so they can be compared before any of them
 * reaches the product; the console itself is unchanged by them.
 */

const NOT_THE_PRODUCT = "These are concepts, not the product. Nothing here changes the console: each plays on a made-up business, in your browser, and spends nothing. Try them, then choose — the chosen one is then built into Endgame properly.";

const PLAY: Record<Concept["id"], ComponentType> = { ask: JustAsk, today: Today, street: Street, road: Road };

export function Alternatives() {
  return (
    <Page>
      <PageHeader eyebrow="Alternatives" title="Other ways Endgame could look" lede="Four complete ways of running a business on Endgame, each designed for someone who has never built software. Each does what the console does today; where a design needs something Endgame cannot do yet, it says so." />
      <p className="mt-6 max-w-read rounded-md border border-warn bg-warn-tint px-4 py-3 text-sm text-warn-text" data-testid="alternatives-note">{NOT_THE_PRODUCT}</p>

      <ul className="mt-10 grid gap-5 md:grid-cols-2" aria-label="The concepts">
        {CONCEPTS.map((c, i) => (
          <li key={c.id}>
            <a href={href(`/alternatives/${c.id}`)} className={ui.cardLink}>
              <span className="text-sm font-semibold tabular-nums text-ink-muted">Concept {i + 1}</span>
              <span className="mt-1 font-display text-2xl font-semibold text-ink group-hover:text-primary-link">{c.name}</span>
              <span className="mt-2 text-ink-body">{c.tagline}</span>
              <span className="mt-4 text-sm text-ink-muted"><span className="font-semibold text-ink">Best for:</span> {c.bestFor}</span>
              <span className="mt-auto pt-5 text-sm font-semibold text-primary-link">Try it →</span>
            </a>
          </li>
        ))}
      </ul>

      <h2 className="mt-16 font-display text-2xl font-semibold text-ink">Side by side</h2>
      <div className="mt-4 overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">The concepts compared</caption>
          <thead className="bg-ground">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold text-ink"> </th>
              {CONCEPTS.map((c) => <th key={c.id} scope="col" className="px-4 py-3 font-semibold text-ink">{c.name}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y">
            {([["What you see first", "first"], ["How you find something", "finding"]] as const).map(([label, key]) => (
              <tr key={key}>
                <th scope="row" className="w-40 px-4 py-3 align-top font-semibold text-ink">{label}</th>
                {CONCEPTS.map((c) => <td key={c.id} className="min-w-44 px-4 py-3 align-top text-ink-body">{c[key]}</td>)}
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-4 py-3 align-top font-semibold text-ink">New things it needs</th>
              {CONCEPTS.map((c) => <td key={c.id} className="px-4 py-3 align-top tabular-nums text-ink-body">{c.needs.length}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
    </Page>
  );
}

export function AlternativePage({ id }: { id: string }) {
  const c = concept(id);
  const [run, setRun] = useState(0);
  if (!c) return <NotFound />;
  const Play = PLAY[c.id];
  const i = CONCEPTS.indexOf(c);
  const prev = CONCEPTS[i - 1];
  const next = CONCEPTS[i + 1];
  return (
    <Page>
      <PageHeader crumbs={[{ label: "Alternatives", to: "/alternatives" }, { label: c.name }]} tag={`Concept ${i + 1} of ${CONCEPTS.length}`} title={c.name} lede={c.tagline} />
      <p className="mt-4 max-w-read text-sm text-ink-muted">{NOT_THE_PRODUCT}</p>

      <div className="mt-8 grid gap-8 xl:grid-cols-about-wide">
        <div className="min-w-0">
          <ConceptFrame name={c.name} onReset={() => setRun((r) => r + 1)}>
            <Play key={run} />
          </ConceptFrame>
        </div>
        <aside className="min-w-0 space-y-8" aria-label={`About ${c.name}`}>
          <section>
            <h2 className="font-display text-xl font-semibold text-ink">The idea</h2>
            <p className="mt-2 text-ink-body">{c.idea}</p>
            <p className="mt-3 text-sm text-ink-muted"><span className="font-semibold text-ink">Best for:</span> {c.bestFor}</p>
          </section>
          <section>
            <h2 className="font-display text-xl font-semibold text-ink">What Endgame would need</h2>
            <p className="mt-1 text-sm text-ink-muted">Things this design asks for that Endgame does not do today.</p>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-body">{c.needs.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
          <section>
            <h2 className="font-display text-xl font-semibold text-ink">What it leaves out</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-body">{c.leavesOut.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
          <section>
            <h2 className="font-display text-xl font-semibold text-ink">While you try it, ask yourself</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-body">{c.judge.map((n) => <li key={n}>{n}</li>)}</ul>
          </section>
        </aside>
      </div>

      <nav aria-label="Other concepts" className="mt-12 flex flex-wrap justify-between gap-4 border-t pt-6">
        {prev ? <a className={ui.quiet} href={href(`/alternatives/${prev.id}`)}>← {prev.name}</a> : <a className={ui.quiet} href={href("/alternatives")}>← All alternatives</a>}
        {next ? <a className={ui.primary} href={href(`/alternatives/${next.id}`)}>Next: {next.name} →</a> : <a className={ui.primary} href={href("/alternatives")}>All alternatives →</a>}
      </nav>
    </Page>
  );
}
