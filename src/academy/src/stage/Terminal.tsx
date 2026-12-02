import { useEffect, useState } from "react";
import type { TerminalStep } from "../content/scripts.ts";
import { useReducedMotion } from "../lib/motion.ts";
import { ScrollPane } from "./ScrollPane.tsx";
import { Glyphs } from "../components/InfoGlyph.tsx";

/** A terminal that types the step's command, then prints what it really prints. Keyed by its parent to replay. */
export function Terminal({ step }: { step: TerminalStep }) {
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
  const typed = step.command.slice(0, Math.min(shown, step.command.length));
  const lines = Math.max(0, shown - step.command.length);
  // The house palette: a light pane filling the stage's own frame from the top, never a dark slab.
  return (
    // On the frame's ground, the terminal window (academy #8).
    <ScrollPane className="bg-ground p-4 sm:p-6" label={`Terminal: ${step.command}`} testId="terminal">
      {/* A terminal window filling the frame, as a terminal does: its output from the top, never a few lines over an empty frame (frame #17). */}
      <pre className="min-h-full overflow-x-auto whitespace-pre-wrap rounded-md border bg-surface px-5 py-4 font-mono text-xs leading-relaxed text-ink shadow-card sm:text-sm">
        <span className="font-semibold text-primary">$ </span>
        <Words text={typed} />
        {shown < step.command.length && <span className="animate-pulse text-primary">▍</span>}
        {"\n"}
        {step.output.slice(0, lines).map((l, i) => (
          <span key={i} className="block text-ink-body">{l ? <Words text={l} /> : " "}</span>
        ))}
      </pre>
    </ScrollPane>
  );
}

/**
 * A line set so it wraps only between words: a flag ("--nologo") or a path is never broken at its own
 * hyphen or slash, and one longer than the pane scrolls with it (academy #18: "--" / "nologo" on a phone).
 */
function Words({ text }: { text: string }) {
  // "ℹ" is drawn as the printed handbook draws it (`InfoGlyph`): no monospace face has it, and a serif fallback set a bold "i".
  // A token too long for any pane (an environment assignment, a package name) may break anywhere rather than run off the card.
  return <>{text.split(/(\s+)/).map((w, i) => (/^\s+$/.test(w) || !w ? w : <span key={i} className={w.length > 24 ? "break-all" : "whitespace-pre"}><Glyphs text={w} /></span>))}</>;
}
