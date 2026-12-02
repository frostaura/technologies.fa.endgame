/**
 * "ℹ" as terminal output prints it: no monospace face carries the glyph, and Chromium drew it from a serif fallback as a
 * bold "i" (round eight, academy, second pass 38). On paper and in the web terminal (OPS-27) it is drawn — an "i" in a ring, in the line's own colour.
 */
export function InfoGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="inline-block h-3 w-3 align-middle" role="img" aria-label="ℹ">
      <circle cx="8" cy="8" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 7v4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="4.6" r="1" fill="currentColor" />
    </svg>
  );
}

/** A run of code with every "ℹ" drawn (`InfoGlyph`). */
export function Glyphs({ text }: { text: string }) {
  if (!text.includes("ℹ")) return <>{text}</>;
  return <>{text.split("ℹ").flatMap((part, i) => (i ? [<InfoGlyph key={`g${i}`} />, part] : [part]))}</>;
}
