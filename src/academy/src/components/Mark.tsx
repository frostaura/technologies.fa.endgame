/**
 * The Endgame mark, drawn inline in the console's own colours (the same shape as
 * `brand/endgame-mark.svg`): it paints with the page, so it can never fail to load on its own and
 * leave a broken-image box in the header.
 */
export function Mark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className} data-testid="mark">
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <path d="M21 17v30M21 17h24M21 32h18M21 47h12" fill="none" className="stroke-surface" strokeWidth="5.5" strokeLinecap="round" />
      <circle cx="45" cy="17" r="5" className="fill-surface" />
      <circle cx="39" cy="32" r="5" className="fill-surface" />
      <circle cx="33" cy="47" r="5" className="fill-live" />
    </svg>
  );
}
