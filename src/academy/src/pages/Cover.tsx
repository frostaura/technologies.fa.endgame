import { CLIENT_LEVELS } from "../content/types.ts";
import { figures, flow, track } from "../lib/data.ts";
import { LEVEL_BLURB } from "../lib/labels.ts";
import { href } from "../lib/router.ts";
import { PDFS } from "../lib/site.ts";
import { catalogue, pathStart, useProgress, useResumeShown } from "../lib/progress.ts";
import { overallNext, trackStats } from "../progress/derive.ts";
import { plain, sentence } from "../content/text.ts";
import { ShareBand } from "../components/ShareCard.tsx";
import { ResumeCard } from "../components/ResumeCard.tsx";
import { NextFlow } from "../components/PathLinks.tsx";
import { Medal, ProgressRing } from "../components/ProgressMarks.tsx";
import { ui } from "../components/ui.ts";
import { useMedia } from "../lib/media.ts";

const PdfIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
);

/** The two downloads, in one style. */
export function PdfLinks({ className = "" }: { className?: string }) {
  if (!PDFS) return null;
  return (
    // Two pills of one width, side by side where both labels fit whole; stacked as wide as the column where they do not.
    // On a very wide screen each pill is as wide as its words: never two 340 px pills holding a short label.
    <p className={`grid grid-cols-pdfs gap-2 2xl:flex 2xl:flex-wrap ${className}`} data-testid="pdf-links">
      <a className={`${ui.small} w-full whitespace-nowrap 2xl:w-auto`} href="./academy.pdf" download><PdfIcon />The academy (PDF)</a>
      <a className={`${ui.small} w-full whitespace-nowrap 2xl:w-auto`} href="./operator-handbook.pdf" download><PdfIcon />Operator handbook (PDF)</a>
    </p>
  );
}

/** A page of the PDF, drawn small: the anchor of the downloads' card, in the QR code's place on the share card beside it. */
function DocTile({ className = "" }: { className?: string }) {
  return (
    <div className={`shrink-0 rounded-md border bg-surface p-2 ${className}`} aria-hidden="true" data-testid="doc-tile">
      <svg viewBox="0 0 40 40" className="block h-auto w-qr-sm">
        <path d="M10 4h15l7 7v25H10z" className="fill-ground stroke-border-strong" strokeWidth="1" strokeLinejoin="round" />
        <path d="M25 4v7h7" className="fill-none stroke-border-strong" strokeWidth="1" strokeLinejoin="round" />
        <rect x="13" y="8" width="9" height="2" rx="1" className="fill-primary" />
        <rect x="13" y="14" width="16" height="9" rx="1.5" className="fill-primary-tint stroke-primary-line" strokeWidth="0.75" />
        <rect x="13" y="26" width="16" height="1.5" rx="0.75" className="fill-border-strong" />
        <rect x="13" y="29.5" width="12" height="1.5" rx="0.75" className="fill-border-strong" />
      </svg>
    </div>
  );
}

/**
 * The downloads as a card's content, set as the share card beside it is (round eight, academy 3): its anchor where the QR
 * code stands, then an eyebrow, a heading, what they are and the two links, from the card's top — never a lone label
 * centred in an empty slab.
 */
export function Downloads() {
  return (
    <div className="flex flex-wrap items-center gap-5" data-testid="downloads">
      <DocTile className="hidden mouse:block" />
      <div className="min-w-0 flex-1 basis-56">
        <p className={`${ui.eyebrow} text-primary`}>Read it offline</p>
        <p className="mt-1.5 wrap-balance font-display text-lg font-semibold text-ink">Every flow as a document to keep</p>
        <p className="mt-2 max-w-read text-sm text-ink-muted">Each step with its picture, ready to print. The operator handbook is for FrostAura alone.</p>
        <PdfLinks className="mt-4" />
      </div>
    </div>
  );
}

/** The academy's figures as a row of statistics: one typeface, fixed-width digits, the same numbers on every page. */
export function Figures({ className = "" }: { className?: string }) {
  const rows: [number, string][] = [
    [figures.flows, "flows"],
    [figures.steps, "steps"],
    [figures.areas, "areas"],
    [figures.paths, "paths"],
  ];
  return (
    // Four cells of one width; a rule between each, never before the first.
    <dl className={`grid grid-cols-4 gap-2 sm:gap-4 ${className}`} data-testid="figures">
      {rows.map(([n, label]) => (
        <div key={label} className="min-w-0 border-l pl-3 first:border-l-0 first:pl-0 sm:pl-4 sm:first:pl-0">
          <dd className={`${ui.figure} text-2xl sm:text-3xl`} data-figure={label}>{n}</dd>
          <dt className="mt-1 text-sm text-ink-muted">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

export function Cover() {
  const wide = useMedia("(min-width: 1024px)", true);
  // One primary action: once there is somewhere to pick up from, that card's button is it, and the way to the paths steps back.
  const resuming = useResumeShown();
  return (
    // Two columns on a wide screen: on the left the introduction, the way in and the figures; on the
    // right the four paths. Under both, as wide as the page, the card to hand the academy on — its QR
    // code, its address and the downloads side by side — so no column runs on alone past the other.
    // On a phone the paths come straight after the introduction, in the first screen.
    <>
    <section className={`${ui.container} grid gap-10 pt-8 sm:pt-12 lg:grid-cols-12 lg:items-start lg:gap-x-12 xl:gap-x-16`}>
      {/* From a laptop up the introduction sits centred against the paths: neither column stops short with a band of nothing under it. */}
      <div className="min-w-0 animate-rise lg:col-span-7 lg:self-center xl:col-span-5 4xl:col-span-4">
        <h1 className="wrap-balance font-display text-cover-sm font-bold text-ink short:text-title-sm 4xl:text-cover">The Endgame Academy</h1>
        <p className="mt-4 max-w-read text-pretty text-lead-sm text-ink-body sm:mt-5 sm:text-lead">
          Every flow in Endgame, taught step by step beside a live copy of the console, so you watch the product change and then try it yourself.
        </p>
        <ResumeCard className="mt-6 max-w-read" />
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={href("/learn")} className={`${resuming ? ui.outline : ui.primary} px-6 text-base`}>{resuming ? "Choose a path" : "Start learning"}</a>
          <a href={href("/demo")} className={`${ui.outline} px-6 text-base`}>Open the live demo</a>
        </div>
        {wide && <Figures className="mt-10 max-w-read" />}
      </div>
      {/* From 1,280 the introduction keeps its reading measure in five twelfths and the paths take the rest: never a band of nothing between them (round eight, academy 4). */}
      <div className="min-w-0 lg:col-span-5 lg:col-start-8 xl:col-span-7 xl:col-start-6 4xl:col-span-8 4xl:col-start-5">
        <h2 className="font-display text-xl font-semibold text-ink">Four paths, in order</h2>
        <p className="mt-1 text-sm text-ink-muted">Each puts every “learn first” ahead of the flow that needs it.</p>
        <PathRows className="mt-4" />
        {!wide && <Figures className="mt-8" />}
      </div>
    </section>
    <div className={`${ui.container} pb-10 pt-10`}>
      <ShareBand>{PDFS ? <Downloads /> : null}</ShareBand>
    </div>
    <StartHere />
    </>
  );
}

/**
 * Where to begin, under the hero: the first flows of the path to learn next (Foundation for someone
 * new), so the first screen of a tall window is the academy's content, never an empty band.
 */
function StartHere() {
  const progress = useProgress();
  const next = overallNext(progress, catalogue, CLIENT_LEVELS);
  const level = next?.flow.level && CLIENT_LEVELS.includes(next.flow.level) ? next.flow.level : "Foundation";
  const t = track(level);
  if (!t) return null;
  const ids = t.flows;
  const from = next ? Math.max(0, ids.indexOf(next.flow.id)) : 0;
  const flows = ids.slice(from, from + 6).flatMap((id) => flow(id) ?? []);
  return (
    <section className={`${ui.container} pb-12`} aria-labelledby="start-here">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-t pt-8">
        <h2 id="start-here" className="font-display text-xl font-semibold text-ink">{from ? `Next on ${level}` : `Start here: ${level}`}</h2>
        <a href={href(`/path/${level}`)} className={`inline-flex min-h-touch items-center text-sm ${ui.textLink}`}>All {ids.length} flows on {level}</a>
      </div>
      {/* Cards of one height per row; each description sits right under its own title, never a gap where a sibling's title wrapped. */}
      <ol className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {flows.map((f, i) => (
          <li key={f.id} className="min-w-0">
            <a href={href(`/flow/${f.id}`)} className={ui.cardLink}>
              <span className="flex items-center gap-3 text-xs text-ink-muted">
                <span className="font-semibold tabular-nums">{from + i + 1}</span>
                <span className={ui.id}>{f.id}</span>
              </span>
              <span className="mt-2 wrap-balance font-display text-lg font-semibold text-ink group-hover:text-primary-link">{f.title}</span>
              <span className="mt-1.5 line-clamp-3 text-sm text-ink-muted">{f.whatYouLearn ? sentence(plain(f.whatYouLearn)) : ""}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The four paths as one list of rows: what each covers, on two lines, and how far along it is, once. */
function PathRows({ className = "" }: { className?: string }) {
  const progress = useProgress();
  return (
    <ol className={`divide-y overflow-hidden rounded-lg border bg-surface shadow-card ${className}`}>
      {CLIENT_LEVELS.map((level, i) => {
        const t = track(level);
        if (!t) return null;
        const s = trackStats(progress, t);
        return (
          <li key={level}>
            {/* Inside a list that clips its corners: the focus ring is drawn inside the row, never cut by the list. */}
            <a href={href(`/path/${level}`)} className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-ground focus-visible:ring-inset focus-visible:ring-offset-0">
              <span className="w-6 shrink-0 self-start pt-1 text-sm font-semibold tabular-nums text-ink-muted">0{i + 1}</span>
              <span className="min-w-0 flex-1">
                {/* How far along it is sits beside its count, on the path's own line: never a word parked at the row's far end (round eight, academy 5). */}
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-display text-lg font-semibold text-ink group-hover:text-primary-link">{level}</span>
                  <span className="text-xs tabular-nums text-ink-muted">{t.flows.length} flows</span>
                  {!s.done && <span className="text-xs text-ink-muted" data-testid="not-started">· Not started</span>}
                </span>
                <span className="mt-0.5 block text-pretty text-sm text-ink-muted">{LEVEL_BLURB[level]}</span>
              </span>
              {/* Nothing done yet draws no ring, never an empty one that looks like a spinner (round seven, academy 21). */}
              {s.done > 0 && <ProgressRing done={s.done} total={s.total} label={`${level}: ${s.done} of ${s.total} flows done`} />}
            </a>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The four client paths as cards: what each covers, its first flows, how much of it is done, and the
 * path's own next flow. The cards share their rows (a subgrid), so the description, the list and the
 * footer start on one line across the row whatever each one's length; a tall window lists more flows.
 */
export function PathCards() {
  const progress = useProgress();
  return (
    <ol className="mt-8 grid grid-cols-1 gap-x-4 sm:grid-cols-2 xl:grid-cols-4">
      {CLIENT_LEVELS.map((level, i) => {
        const t = track(level);
        if (!t) return null;
        const s = trackStats(progress, t);
        const start = pathStart(progress, t);
        const shown = t.flows.slice(0, 10).flatMap((id) => flow(id) ?? []);
        const steps = t.flows.reduce((n, id) => n + (flow(id)?.steps.length ?? 0), 0);
        const more = (n: number) => t.flows.length - Math.min(n, shown.length);
        return (
          <li key={level} className="row-span-6 mb-4 grid min-w-0 grid-rows-subgrid">
            <a href={href(`/path/${level}`)} className={`${ui.cardLink} row-span-6 grid grid-rows-subgrid gap-0`}>
              <span className="flex items-start justify-between gap-3">
                <span className="text-sm font-semibold tabular-nums text-ink-muted">0{i + 1}</span>
                {s.complete && <Medal earned emblem="path-1" label={`${level} badge, earned`} />}
              </span>
              <span className="mt-2 font-display text-2xl font-semibold text-ink group-hover:text-primary-link">{level}</span>
              <span className="mt-2 text-pretty text-sm text-ink-body">{LEVEL_BLURB[level]}</span>
              <span className="mt-4 text-xs font-medium tabular-nums text-ink-muted">{t.flows.length} flows · {steps} steps</span>
              <ul className="mt-3 space-y-1.5 border-t pt-3 text-sm text-ink-body">
                {/* A taller window lists more of each path, so the page fills it rather than leaving a band above the footer. */}
                {/* Each title whole, never cut to "…" (round seven, academy 24): fewer of them rather than parts of more. */}
                {shown.map((f, n) => (
                  <li key={f.id} className={`gap-2 ${n < 3 ? "flex" : n < 6 ? "hidden tall:flex" : "hidden taller:flex"}`}><span className={`${ui.id} w-14 shrink-0 text-xs leading-5`}>{f.id}</span><span className="min-w-0">{f.title}</span></li>
                ))}
                {more(3) > 0 && <li className={`pl-16 text-xs text-ink-muted ${more(6) !== more(3) ? "tall:hidden" : ""}`}>and {more(3)} more</li>}
                {more(6) > 0 && more(6) !== more(3) && <li className={`hidden pl-16 text-xs text-ink-muted tall:block ${more(10) !== more(6) ? "taller:hidden" : ""}`}>and {more(6)} more</li>}
                {more(10) > 0 && more(10) !== more(6) && <li className="hidden pl-16 text-xs text-ink-muted taller:block">and {more(10)} more</li>}
              </ul>
              {/* The foot starts on one line across the row (its rule level with its siblings'), and "Next" never runs past two lines. */}
              {/* "Next" keeps room for its lines on every card (`NextFlow`), so the ring and the words sit at one height across the row however the titles wrap. */}
              <span className="mt-5 flex items-start gap-3 self-start border-t pt-4">
                <ProgressRing done={s.done} total={s.total} label={`${level}: ${s.done} of ${s.total} flows done`} />
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold tabular-nums text-ink">{s.done} of {s.total} done</span>
                  {s.complete || !start ? <span className="block min-h-14 text-ink-muted">Path complete</span> : <NextFlow start={start} />}
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
