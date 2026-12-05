import { useEffect, useState } from "react";
import type { TerminalStep } from "../content/scripts.ts";
import { useReducedMotion } from "../lib/motion.ts";
import { ScrollPane } from "./ScrollPane.tsx";
import { Glyphs } from "../components/InfoGlyph.tsx";
import { FitZoom } from "./FitZoom.tsx";
import { zoomMost } from "./geometry.ts";

/** A terminal that types the step's command, then prints what it really prints. Keyed by its parent to replay. */
export function Terminal({ step, scale = 1 }: { step: TerminalStep; /** The console's scale in the frame. */ scale?: number }) {
  const reduced = useReducedMotion();
  const total = step.command.length + step.output.length;
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => {
      setCount((n) => {
        if (n + 1 >= total) window.clearInterval(timer);
        return Math.min(n + 1, total);
      });
    }, 28);
    return () => window.clearInterval(timer);
  }, [reduced, total]);

  const shown = reduced ? total : count;
  const typed = Math.min(shown, step.command.length);
  const lines = Math.max(0, shown - step.command.length);
  // The house palette: a light pane filling the stage's own frame from the top, never a dark slab.
  // Every line is laid out from the start, those not yet printed unseen, so the pane never reflows as it types and can
  // be drawn as large as the frame has room for (academy #17).
  return (
    // On the frame's ground, the terminal window (academy #8).
    <ScrollPane className="bg-ground p-4 sm:p-6" label={`Terminal: ${step.command}`} testId="terminal">
      {/* A terminal window filling the frame, as a terminal does: its output from the top, never a few lines over an empty frame (frame #17). */}
      <div className="min-h-full rounded-md border bg-surface px-5 py-4 shadow-card">
        <FitZoom watch={step} most={zoomMost(scale, 1.5)}>
          <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-ink sm:text-sm">
            <span className="font-semibold text-primary">$ </span>
            <Words text={step.command} visible={typed} />
            {typed < step.command.length && <span className="relative"><span className="absolute left-0 animate-pulse text-primary">▍</span></span>}
            {"\n"}
            {step.output.map((l, i) => (
              <span key={i} className={`block text-ink-body ${i < lines ? "" : "invisible"}`}>{l ? <Words text={l} /> : " "}</span>
            ))}
          </pre>
        </FitZoom>
      </div>
    </ScrollPane>
  );
}

/** Where a long token may break: after these, never inside a word ("TELEMETRY_OPT/OUT", "endgame-cons/ole": academy #18). */
const SAFE = /(?<=[=/@,:&?])/;

/**
 * A line set so it wraps only between words, or at a safe point inside a long token — after "=", "/", "@", ",", ":" — so
 * a flag ("--nologo"), a name or a path is never broken at its own hyphen or mid-word (academy #18). A piece still
 * longer than the pane scrolls sideways with it. `visible`: how many of its characters are typed so far (the rest are
 * laid out, unseen).
 */
function Words({ text, visible = text.length }: { text: string; visible?: number }) {
  // Each token, cut at its safe points, with where it starts in the line: what is typed so far shows, the rest is laid out unseen.
  const tokens: ({ space: string } | { pieces: { text: string; from: number }[] })[] = [];
  let at = 0;
  for (const w of text.split(/(\s+)/)) {
    if (!w) continue;
    if (/^\s+$/.test(w)) tokens.push({ space: w });
    else {
      const pieces: { text: string; from: number }[] = [];
      let from = at;
      for (const p of w.length > 16 ? w.split(SAFE) : [w]) {
        pieces.push({ text: p, from });
        from += p.length;
      }
      tokens.push({ pieces });
    }
    at += w.length;
  }
  // "ℹ" is drawn as the printed handbook draws it (`InfoGlyph`): no monospace face has it, and a serif fallback set a bold "i".
  const piece = (p: { text: string; from: number }, key: string) => {
    const seen = Math.max(0, Math.min(p.text.length, visible - p.from));
    return (
      <span key={key} className="whitespace-pre">
        {seen > 0 && <Glyphs text={p.text.slice(0, seen)} />}
        {seen < p.text.length && <span className="invisible"><Glyphs text={p.text.slice(seen)} /></span>}
      </span>
    );
  };
  return (
    <>
      {tokens.map((t, i) =>
        "space" in t ? t.space : t.pieces.length === 1 && t.pieces[0] ? piece(t.pieces[0], String(i)) : <span key={i}>{t.pieces.map((p, j) => [j > 0 && <wbr key={`b${j}`} />, piece(p, `${i}-${j}`)])}</span>,
      )}
    </>
  );
}
