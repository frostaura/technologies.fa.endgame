import { useState } from "react";
import { CLIENT_LEVELS, type Level } from "../content/types.ts";
import { searchFlows } from "../lib/data.ts";
import { href } from "../lib/router.ts";
import { LevelBadge, ProgressWord, ReachChip } from "../components/Chips.tsx";
import { highlight } from "../components/highlight.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { stateOf, useProgress } from "../lib/progress.ts";
import { NoMatch, Search } from "../components/Search.tsx";
import { Inline } from "../components/Inline.tsx";
import { snippet } from "../lib/snippet.ts";
import { Page } from "../components/Shell.tsx";
import { ui } from "../components/ui.ts";

/**
 * The results of a search: the box to refine it and the results in the page's wide column, and
 * beside them, from a laptop up, the paths the results fall on — each one a filter — with how to
 * search. A query that finds nothing says so in the same card as the panel under the header's box.
 */
export function SearchPage({ q, operator }: { q: string; operator: boolean }) {
  const scope = operator ? "operator" : "client";
  const all = q ? searchFlows(q, scope, 60) : [];
  // The client paths in order; the handbook is one path of its own.
  const levels = (operator ? (["Operator"] as Level[]) : CLIENT_LEVELS).filter((l) => all.some((h) => h.flow.level === l));
  // A filter belongs to the query it was chosen for: a new search starts on every path.
  const [only, setFilter] = useState<{ q: string; level: Level | null }>({ q, level: null });
  const setOnly = (level: Level | null) => setFilter({ q, level });
  const on = only.q === q && only.level && levels.includes(only.level) ? only.level : null;
  const hits = on ? all.filter((h) => h.flow.level === on) : all;
  // How many the other side has: a count and a link, never the flows themselves (client search never lists the handbook's).
  const elsewhere = q ? searchFlows(q, operator ? "client" : "operator", 60).length : 0;
  const progress = useProgress();
  const named = q && hits[0]?.flow.id === q.trim().toUpperCase() ? hits[0] : undefined;
  return (
    <Page>
      <div className="grid gap-8 lg:grid-cols-3 lg:gap-12 2xl:grid-cols-4">
        <div className="min-w-0 lg:col-span-2 2xl:col-span-3">
          <PageHeader eyebrow={operator ? "Search the operator handbook" : "Search"} title={q ? <>Results for “{q}”</> : "Search the academy"} lede="Type a flow id, a word from a screen, or a message you saw. Every result is a flow that explains it." />
          <div className="mt-6 max-w-read"><Search key={q} scope={scope} wide autoFocus={!q} initial={q} /></div>
          {q && (
            // With nothing found, the card under it says so: the line stays for a screen reader only, never the same words twice.
            <p className={all.length ? "mt-8 text-sm text-ink-muted" : "sr-only"} role="status">
              {all.length ? (on ? `${hits.length} of ${all.length} flows, on ${on}` : `${all.length} flow${all.length === 1 ? "" : "s"}${named ? `: ${named.flow.id} itself${all.length > 1 ? ", then the flows that name it" : ""}` : ""}`) : `No flow mentions “${q}”.`}
            </p>
          )}
          {q && levels.length > 1 && (
            // Below a laptop the paths are a row of filters over the results; beside them from a laptop up.
            <div className="-mx-4 mt-3 overflow-x-auto px-4 sm:mx-0 sm:px-0 lg:hidden">
              <LevelFilter levels={levels} all={all} on={on} set={setOnly} />
            </div>
          )}
          {q && !all.length && <div className={`${ui.card} mt-8`}><NoMatch query={q} scope={scope} className="p-5 sm:p-6" /></div>}
          <ol className="mt-4 divide-y overflow-hidden rounded-lg border bg-surface shadow-card empty:hidden" data-testid="search-results">
            {hits.map((h) => (
              <li key={h.flow.id}>
                <a href={href(`/flow/${h.flow.id}`)} className="group flex flex-col gap-1 px-4 py-4 hover:bg-ground focus-visible:ring-inset focus-visible:ring-offset-0 sm:flex-row sm:gap-4 sm:px-6">
                  <span className="whitespace-nowrap font-mono text-xs font-semibold leading-6 text-primary-link sm:w-16 sm:shrink-0">{h.flow.id}</span>
                  {/* What it matched stays a readable line: on a very wide screen the chips take the room beside it. */}
                  <span className="min-w-0 flex-1 2xl:flex 2xl:items-start 2xl:gap-8">
                    <span className="block min-w-0 max-w-read 2xl:flex-1">
                      <span className="block text-base font-medium leading-6 text-ink group-hover:text-primary-link">{highlight(h.flow.title, h.terms)}</span>
                      <span className="mt-1 block text-sm text-ink-muted"><Inline text={snippet(h.flow, h.terms)} plainIds mark={h.terms} /></span>
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-2 2xl:ml-auto 2xl:mt-0.5 2xl:w-56 2xl:shrink-0 2xl:justify-end"><LevelBadge level={h.flow.level} />{h.flow.reach !== "screen" && <ReachChip reach={h.flow.reach} />}<ProgressWord state={stateOf(progress, h.flow.id)} /></span>
                  </span>
                </a>
              </li>
            ))}
          </ol>
          {q && elsewhere > 0 && (
            <p className="mt-4 text-sm text-ink-muted" data-testid="search-elsewhere">
              {operator ? (
                <>The client academy has {elsewhere} more. <a className={ui.textLink} href={href(`/search?q=${encodeURIComponent(q)}`)}>Search it</a></>
              ) : (
                <>The operator handbook, for FrostAura alone, has {elsewhere} more. <a className={ui.textLink} href={href(`/search?q=${encodeURIComponent(q)}&scope=operator`)}>Search the handbook</a></>
              )}
            </p>
          )}
        </div>
        <aside className="hidden min-w-0 lg:block lg:pt-2" aria-label="About these results">
          {q && levels.length > 1 && (
            <>
              <h2 className="font-display text-xl font-semibold text-ink">By path</h2>
              <div className="mt-4"><LevelFilter levels={levels} all={all} on={on} set={setOnly} column /></div>
            </>
          )}
          <h2 className={`font-display text-xl font-semibold text-ink ${q && levels.length > 1 ? "mt-10" : ""}`}>How to search</h2>
          <ul className="mt-4 space-y-3 text-sm text-ink-body">
            <li><span className="font-medium text-ink">A flow id</span> opens that flow first: <span className="font-mono text-xs font-semibold text-primary-link">ID-02</span>.</li>
            <li><span className="font-medium text-ink">Words from a screen</span> — a button, a heading, a message — find the flows that show them.</li>
            <li><span className="font-medium text-ink">Every word counts</span>: a result has all of them, and the ones that have them side by side come first.</li>
            <li><span className="font-medium text-ink">From anywhere</span>, press <kbd className="rounded-xxs border px-1.5 font-mono text-xs text-ink-muted">/</kbd> to search.</li>
          </ul>
        </aside>
      </div>
    </Page>
  );
}

/** The paths a search's results fall on, each a filter with its count: "All" first, the one on marked. */
function LevelFilter({ levels, all, on, set, column = false }: { levels: Level[]; all: { flow: { level: Level | null } }[]; on: Level | null; set: (l: Level | null) => void; column?: boolean }) {
  const choices: [Level | null, string, number][] = [[null, "All paths", all.length], ...levels.map((l): [Level, string, number] => [l, l, all.filter((h) => h.flow.level === l).length])];
  return (
    <div role="group" aria-label="Show only the results on" className={column ? "flex flex-col gap-1" : "inline-flex gap-1 rounded-full border bg-ground p-1"}>
      {choices.map(([l, label, n]) => (
        <button
          key={label}
          type="button"
          aria-pressed={on === l}
          onClick={() => set(l)}
          className={
            column
              ? `flex min-h-touch items-center justify-between gap-3 rounded-md px-3 text-left text-sm font-medium transition-colors ${on === l ? "bg-primary-tint text-primary-link" : "text-ink-body hover:bg-ground hover:text-ink"}`
              : `inline-flex min-h-touch items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors ${on === l ? "bg-surface text-ink shadow-toggle" : "text-ink-body hover:text-ink"}`
          }
        >
          {label} <span className="tabular-nums text-ink-muted">{n}</span>
        </button>
      ))}
    </div>
  );
}
