import { useEffect } from "react";
import { CLIENT_LEVELS, type Level } from "../content/types.ts";
import { area, flow, printFor, scripts, site, track, type PrintPicture } from "../lib/data.ts";
import { Blocks } from "../components/Blocks.tsx";
import { Inline } from "../components/Inline.tsx";
import { Mark } from "../components/Mark.tsx";
import { Qr } from "../components/Qr.tsx";
import { Breakable } from "../components/Breakable.tsx";
import { stepOf } from "../bridge/player.ts";
import { sentence } from "../content/text.ts";
import type { ScriptStep } from "../content/scripts.ts";
import { printedWidthMm } from "../theme/tokens.ts";
import { ui } from "../components/ui.ts";

/** The page numbers each flow landed on, set by `tools/render-pdf.ts` on its second pass (`window.__pages`). */
function pagesOf(): Record<string, number> {
  return (window as unknown as { __pages?: Record<string, number> }).__pages ?? {};
}

/** A step's print picture (`make academy-shots`: the one element the step rings, alone), or a script's own image. */
type Paper = Partial<PrintPicture> & { file: string };
function paperImage(flowId: string, key: number | string, own?: string): Paper | undefined {
  if (own && !own.includes("/")) return { file: own };
  return printFor(flowId, key);
}

/**
 * A captured picture at its print size (`printedWidthMm`): its smallest text at the same size in
 * every picture but the tallest, under the step's words, set in under the step's number. A script's own image fills
 * the column. It carries what `tools/print-check.ts` holds it to: its pixels across (at least 200 to
 * the inch as printed), the lines its edge cuts (none) and the step it pictures (it prints once).
 */
const printedMm = (pic: Paper) => (pic.width ? printedWidthMm(pic.width, pic.height ?? 0, pic.font ?? 0) : undefined);
function Shot({ pic, alt, step }: { pic: Paper; alt: string; step: string }) {
  const mm = printedMm(pic);
  return (
    <img
      src={`./shots/${pic.file}`}
      alt={alt}
      className={`${mm ? "max-w-full" : "w-full"} rounded-xs border`}
      style={mm ? { width: `${mm.toFixed(1)}mm` } : undefined}
      loading="eager"
      data-print-step={step}
      data-pixels={pic.pixels}
      data-cuts={pic.cuts ?? 0}
      data-font={pic.font ?? 0}
      data-css-width={pic.width ?? 0}
    />
  );
}

/**
 * "ℹ" as terminal output prints it: no monospace face carries the glyph, and Chromium drew it from a serif fallback as a
 * bold "i" (round eight, academy, second pass 38). On paper it is drawn — an "i" in a ring, in the line's own colour.
 */
function InfoGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="inline-block h-3 w-3 align-middle" role="img" aria-label="ℹ">
      <circle cx="8" cy="8" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 7v4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="4.6" r="1" fill="currentColor" />
    </svg>
  );
}

/** A run of code with every "ℹ" drawn (`InfoGlyph`). */
function Glyphs({ text }: { text: string }) {
  if (!text.includes("ℹ")) return <>{text}</>;
  return <>{text.split("ℹ").flatMap((part, i) => (i ? [<InfoGlyph key={`g${i}`} />, part] : [part]))}</>;
}

const json = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));

/**
 * A line of code that may wrap only between its words: each run without a space (a value, a date,
 * a path) is kept whole — "2026-11-25T10:15" never splits at its hyphen — unless it is longer than a
 * line could hold, when it may break anywhere.
 */
function Words({ line }: { line: string }) {
  return (
    <>
      {line.split(/(\s+)/).map((w, i) => (w && !/^\s+$/.test(w) && w.length <= 40 ? <span key={i} className="whitespace-nowrap"><Glyphs text={w} /></span> : <Glyphs key={i} text={w} />))}
    </>
  );
}

/**
 * Code on paper: each line its own block, so a line too long for the page wraps under its own
 * indent (hanging two characters further) rather than back to the left edge, and JSON keeps its
 * shape. A long block may run on to the next page between lines, never through one.
 */
function Code({ text }: { text: string }) {
  const lines = text.split("\n");
  // A block whose every line fits the column needs no hanging indents: each line as written.
  // (About 90 characters of this type fit across the column.) A block that fits on a page is never
  // split: it moves whole to the next page. One longer than a page is cut between two of its lines,
  // its box closed and opened again on each side of the cut (src/index.css), and says so first
  // (`tools/render-pdf.ts`).
  if (lines.every((l) => l.length <= 88))
    return (
      <pre className="mt-2 break-inside-avoid break-words rounded-xs bg-ground p-3 font-mono text-xs" data-testid="print-code" data-pack="code">
        {lines.map((line, i) => <span key={i} className="block whitespace-pre-wrap">{line ? <Glyphs text={line} /> : "\u00a0"}</span>)}
      </pre>
    );
  // Longer lines hang under their own indent and wrap only between words.
  return (
    <pre className="mt-2 break-inside-avoid break-words rounded-xs bg-ground p-3 font-mono text-xs" data-testid="print-code" data-pack="code">
      {lines.map((line, i) => {
        const indent = line.length - line.trimStart().length;
        return (
          <span key={i} className="block whitespace-pre-wrap" style={{ paddingLeft: `${indent + 2}ch`, textIndent: "-2ch" }}>
            {line.trimStart() ? <Words line={line.trimStart()} /> : "\u00a0"}
          </span>
        );
      })}
    </pre>
  );
}

/** A terminal, request, code or e-mail step as it renders on the stage, set for paper. */
function PrintMedia({ step }: { step: ScriptStep }) {
  if (step.kind === "terminal") return <Code text={`$ ${step.command}${step.output.length ? `\n${step.output.join("\n")}` : ""}`} />;
  if (step.kind === "code") return <Code text={`${step.code}${step.output?.length ? `\n\n→ ${step.output.join("\n")}` : ""}`} />;
  if (step.kind === "request")
    return <Code text={`${step.method} ${step.path}${step.body !== undefined ? `\n${json(step.body)}` : ""}\n\n← ${step.response.status}${step.response.body !== undefined ? `\n${json(step.response.body)}` : ""}`} />;
  if (step.kind === "email")
    return (
      <div className="mt-2 break-inside-avoid rounded-xs border p-3 text-xs">
        <p className="font-semibold text-ink">{step.subject}</p>
        <p className="text-ink-muted">From {step.from} · to {step.to}</p>
        {step.body.map((p, i) => <p key={i} className="mt-1 text-ink-body">{p}</p>)}
      </div>
    );
  return null;
}

/**
 * The print version, which `make academy-pdf` renders to academy.pdf and operator-handbook.pdf: a
 * cover with the QR code, a contents page, then every flow as numbered steps, each with its
 * captured image (`make academy-shots`) beside its text where the site has a live frame; terminal,
 * request, code and e-mail steps print as they render, and each branch of "What else can happen"
 * that plays live prints with the picture of where it ends.
 */
export function PrintPage({ operator }: { operator: boolean }) {
  const levels: readonly Level[] = operator ? ["Operator"] : CLIENT_LEVELS;
  const sections = levels.map((l) => ({ level: l, title: track(l)?.title ?? l, flows: (track(l)?.flows ?? []).flatMap((id) => flow(id) ?? []) }));
  const pages = pagesOf();
  // A picture prints once in the whole document (round seven, academy 36): a later step that would
  // show the same picture again — in its own flow or another — points at nothing and keeps its words.
  const printed = new Set<string>();
  useEffect(() => {
    document.title = operator ? "Endgame operator handbook" : "The Endgame Academy";
    document.documentElement.dataset.print = "ready";
  }, [operator]);
  return (
    <div className="print-doc bg-surface text-ink" data-doc={operator ? "handbook" : "academy"}>
      {/* The cover, on a grid as tall as the sheet (`print-cover`: no running head, no number): the mark at the top, the title
          block in the middle, the QR card under the subtitle with the address beside it, the colophon at the foot. */}
      <section className="print-page print-cover grid min-h-screen grid-rows-cover gap-10 p-12">
        <Mark className="h-14 w-14" />
        <div className="self-center">
          <p className="text-eyebrow font-semibold uppercase text-primary">{operator ? "FrostAura only" : "Endgame"}</p>
          {/* The cover's title is not a heading: the PDF's outline is built from headings, and one here would hold every path under it as its only top-level entry. */}
          <p className="mt-3 whitespace-pre-wrap font-display text-cover font-bold">{operator ? "The operator handbook" : "The Endgame Academy"}</p>
          <p className="mt-6 max-w-read text-lead text-ink-body">
            {operator ? "God mode and running the platform, every flow step by step." : "Every flow in Endgame, step by step."}
          </p>
          <div className="mt-12 flex items-center gap-6 rounded-lg border p-5">
            <a href={site.siteUrl} aria-label={`Open ${site.siteUrl}`}>
              <Qr size="sm" />
            </a>
            <p className="max-w-read text-sm text-ink-body">
              The live version, with an interactive console beside every step, is at{" "}
              <a href={site.siteUrl} className="font-mono text-xs text-ink"><Breakable text={site.siteUrl.replace(/^https?:\/\//, "")} /></a>. Scan the code, or follow the address, to open it.
            </p>
          </div>
        </div>
        <p className="text-sm text-ink-muted">Built from docs/flows, read from the product's code.</p>
      </section>
      <section className="print-break px-12 pt-4" aria-labelledby="contents">
        <h2 id="contents" className="font-display text-title-sm font-bold keep-next">Contents</h2>
        {sections.map((s) => (
          <div key={s.level} className="mt-6">
            {/* Not a heading: the PDF's bookmarks are the paths and flows themselves, not the contents' copy of them. */}
            <p className="font-display text-xl font-semibold keep-next">{s.title}</p>
            <ol className="mt-2 text-xs">
              {s.flows.map((f) => (
                <li key={f.id} className="break-inside-avoid border-b border-border/60 py-1">
                  <a href={`#flow-${f.id}`} className="grid grid-cols-contents items-baseline gap-x-3 text-ink no-underline">
                    <span className={ui.id}>{f.id}</span>
                    {/* A title that wraps hangs under its own first word, clear of the id. */}
                    {/* Two flows of one title (one the organisation's, one the operator's) say where each sits. */}
                    <span className="min-w-0">{f.title}{s.flows.filter((o) => o.title === f.title).length > 1 && <span className="text-ink-muted"> · {area(f.area)?.title ?? `area ${f.area}`}</span>}</span>
                    <span className="tabular-nums text-ink-muted" data-page={f.id}>{pages[f.id] ?? ""}</span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>
      {sections.map((s) => (
        <section key={s.level} className="px-12">
          {/* Each path starts a page, so its title is never at the foot of one. */}
          <h2 className="print-break whitespace-pre-wrap pt-4 font-display text-title font-bold">{s.title}</h2>
          {s.flows.map((f, n) => {
            const steps = f.steps.map((st) => {
              const sc = stepOf(scripts[f.id], st.n);
              const found = sc?.kind === "image" ? paperImage(f.id, st.n, sc.file) : sc?.kind === "demo" ? paperImage(f.id, st.n, sc.shot?.file) : undefined;
              const pic = found && !printed.has(found.file) ? found : undefined;
              if (found) printed.add(found.file);
              const alt = sc?.kind === "image" ? sc.alt : sc?.kind === "demo" ? (sc.shot?.alt ?? sc.highlight?.note ?? sc.note ?? f.title) : "";
              const caption = sc && "note" in sc ? (sc.note ?? (sc.kind === "demo" ? sc.highlight?.note : undefined)) : undefined;
              const words = (
                <div className="flex min-w-0 gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-quiet text-xs font-semibold">{st.n}</span>
                  <div className="min-w-0 flex-1 text-sm">
                    <Inline text={st.text} plainIds />
                    {st.children.length > 0 && <Blocks blocks={st.children} />}
                    {/* The picture's own caption goes with the picture (below); with no picture printed here (the step before's already shows it), it closes the words. */}
                    {caption && found && !pic && <p className="mt-2 text-xs text-ink-muted"><Inline text={caption} plainIds /></p>}
                  </div>
                </div>
              );
              // What the step shows, always under its words and set in from the step's number, so
              // every step reads the same way: its picture, or its terminal, request, code or e-mail.
              const media = pic ? <Shot pic={pic} alt={alt} step={`${f.id}/${st.n}`} /> : sc && !found && sc.kind !== "demo" && sc.kind !== "image" ? <PrintMedia step={sc} /> : null;
              // A picture never splits, and its caption travels with it: the line that says what it shows sits
              // over it in the same block, so the two never part across a page. The step's own words may end a
              // page with the picture opening the next; `tools/print-pack.ts` draws a picture a little smaller
              // where that keeps it on the page it would leave a hole on.
              const under = media ? (
                <div className={`pl-9 ${pic ? "break-inside-avoid" : ""}`}>
                  {pic && caption && <p className="mb-2 text-xs text-ink-muted"><Inline text={caption} plainIds /></p>}
                  {media}
                </div>
              ) : null;
              return {
                item: (
                  <li key={st.n} className="space-y-2">
                    {/* Words that run long (a list, a table) may continue on the next page rather than leave a hole. */}
                    <div className={st.children.length ? "" : "break-inside-avoid"}>
                      {words}
                      {/* Where words that may break end: a mark the PDF's filling reads as the end of what came before (tools/print-pack.ts). */}
                      {st.children.length > 0 && <span className="block h-0 break-inside-avoid" aria-hidden="true" data-words-end="" />}
                    </div>
                    {under}
                  </li>
                ),
                // The first step's words travel with the flow's heading; what it shows follows, and may start the next page.
                words: <li key={st.n}>{words}</li>,
                under,
                pictured: !!pic,
              };
            });
            const variations = (scripts[f.id]?.variations ?? []).map((v, i) => {
              const found = paperImage(f.id, `v${i + 1}`);
              const pic = found && !printed.has(found.file) ? found : undefined;
              if (found) printed.add(found.file);
              const last = v.steps[v.steps.length - 1];
              const words = last ? (last.note ?? (last.kind === "demo" ? last.highlight?.note : undefined)) : undefined;
              return (
                <li key={v.title} className="break-inside-avoid space-y-2">
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold text-ink">{v.title}</p>
                    {words && <p className="mt-1 text-xs text-ink-muted"><Inline text={words} plainIds /></p>}
                  </div>
                  {pic && <Shot pic={pic} alt={words ?? v.title} step={`${f.id}/v${i + 1}`} />}
                </li>
              );
            });
            // A heading travels with what follows it by sharing one unbreakable block with its first
            // item: Chromium honours "break-after: avoid" by pushing whole runs of blocks to the next
            // page, which left pages half empty; this keeps the pair together and nothing more.
            const first = steps[0];
            // "You know it worked when" travels with what comes just before it — the last branch, or the last step — in one unbreakable
            // block, so it never opens a page on its own and leaves the flow's last page a lone card (round eight, academy 32). The
            // card is a light card, a hairline and the one accent for its eyebrow, as on the site.
            const worked = f.workedWhen ? (
              <div className="mt-5 rounded-md border bg-surface p-4" data-testid="print-worked">
                <p className="text-eyebrow font-semibold uppercase text-primary">You know it worked when</p>
                <p className="mt-1 text-sm text-ink-body"><Inline text={f.workedWhen} plainIds /></p>
              </div>
            ) : null;
            const lastStep = steps.length > 1 ? steps[steps.length - 1] : undefined;
            // A last step whose words run long (a list, a table), or that shows a block of code, may split across a page: the card
            // then follows on its own.
            const lastStepWhole = !!lastStep && !variations.length && !!worked && !(f.steps[f.steps.length - 1]?.children.length) && (!lastStep.under || lastStep.pictured);
            const middle = lastStepWhole ? steps.slice(1, -1) : steps.slice(1);
            const eyebrow = <p className="text-eyebrow font-semibold uppercase text-ink-muted">What else can happen · each plays live in the online academy</p>;
            return (
              <article key={f.id} id={`flow-${f.id}`} data-flow={f.id} className={`${n ? "mt-10 border-t pt-6" : "mt-6"}`}>
                <div className="break-inside-avoid">
                  <p className={`${ui.id} text-xs`}>{f.id}</p>
                  <h3 className="mt-1 whitespace-pre-wrap wrap-balance font-display text-2xl font-semibold">{f.title}</h3>
                  {f.whatYouLearn && <p className="mt-2 text-base text-ink-body"><Inline text={sentence(f.whatYouLearn)} plainIds /></p>}
                  {f.who && <p className="mt-2 text-xs text-ink-muted">Who: <Inline text={f.who} plainIds /> · Starts at: <Inline text={f.startsAt} plainIds /></p>}
                  {first && <ol className="mt-4">{first.words ?? first.item}</ol>}
                  {/* A flow of one step with nothing to show: its card closes the same block. */}
                  {steps.length === 1 && !first?.under && !variations.length && worked}
                </div>
                {first?.under && (
                  <div className={steps.length === 1 && !variations.length && worked && first.pictured ? "mt-2 break-inside-avoid" : "mt-2"}>
                    {first.under}
                    {steps.length === 1 && !variations.length && first.pictured && worked}
                  </div>
                )}
                {/* What a single step shows as a block of code stays free to run on across a page: the card follows it on its own. */}
                {steps.length === 1 && !variations.length && first?.under && !first.pictured && worked && <div className="break-inside-avoid">{worked}</div>}
                {middle.length > 0 && <ol className="mt-4 space-y-4">{middle.map((x) => x.item)}</ol>}
                {lastStepWhole && lastStep && (
                  <div className="mt-4 break-inside-avoid">
                    <ol>{lastStep.item}</ol>
                    {worked}
                  </div>
                )}
                {variations.length > 0 && (
                  <div className="mt-6">
                    {variations.length === 1 ? (
                      <div className="break-inside-avoid">
                        {eyebrow}
                        <ul className="mt-2">{variations[0]}</ul>
                        {worked}
                      </div>
                    ) : (
                      <>
                        <div className="break-inside-avoid">
                          {eyebrow}
                          <ul className="mt-2">{variations[0]}</ul>
                        </div>
                        {variations.length > 2 && <ul className="mt-3 space-y-3">{variations.slice(1, -1)}</ul>}
                        <div className="mt-3 break-inside-avoid">
                          <ul>{variations[variations.length - 1]}</ul>
                          {worked}
                        </div>
                      </>
                    )}
                  </div>
                )}
                {!variations.length && !lastStepWhole && steps.length > 1 && worked && <div className="break-inside-avoid">{worked}</div>}
              </article>
            );
          })}
        </section>
      ))}
      {/* The back cover, set like the front on the whole sheet: the mark, then in the middle the heading, the words and the code
          with its address beside it, then the colophon — never a third of a page with the rest left blank (round eight, academy 34). */}
      <section className="print-page print-break print-cover grid min-h-screen grid-rows-cover gap-10 p-12" data-testid="print-closing">
        <Mark className="h-14 w-14" />
        <div className="self-center">
          <h2 className="font-display text-title font-bold">Keep learning, live</h2>
          <p className="mt-6 max-w-read text-lead text-ink-body">Open the academy for the interactive console beside every step.</p>
          <div className="mt-12 flex items-center gap-8 self-start rounded-lg border p-6">
            <a href={site.siteUrl} aria-label={`Open ${site.siteUrl}`}>
              <Qr />
            </a>
            <p className="font-mono text-sm text-ink"><Breakable text={site.siteUrl.replace(/^https?:\/\//, "")} /></p>
          </div>
        </div>
        <p className="text-sm text-ink-muted">Built from docs/flows, read from the product's code.</p>
      </section>
    </div>
  );
}
