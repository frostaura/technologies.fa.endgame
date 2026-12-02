import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { formatTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The page's own building blocks (ARCH-011). The shell (`AppShell`) draws the frame — the header, the
 * page column, the side panel and the width cap — and a page fills it with these:
 *
 * - {@link PageHeader}: the one title style — words only, never an icon: a page is told apart by its title and
 *   the trail above it; icons belong to navigation, side cards and section headings — a line of lead text at
 *   a readable measure, and the page's actions.
 * - {@link ContentGrid}: independent sections set one under another, and two across from the `3xl` tier
 *   (1600) up, so a wide screen is used rather than left as one long column.
 * - {@link SideCard}: a card in the side panel. The side panel is a column of these; each ends with its
 *   content, and the column stays in view while the page scrolls when it fits the screen.
 * - {@link useShowAll}: a list longer than a screen shows its first few and "Show all".
 * - {@link Welcome}: a page that is one message (a first run, a person with no role): a centred composition.
 */

/** The one heading scale. `TITLE` is the page's h1; `SECTION` a section's h2. */
export const TITLE = "font-display text-3xl font-semibold leading-tight tracking-tight max-sm:text-2xl";
export const SECTION = "font-display text-lg font-semibold";
/** A card's own title (a side card's, a fold's): the display face, as every heading is — one face per heading level. */
export const SIDE_TITLE = "font-display text-base font-semibold";

export function PageHeader({
  title,
  eyebrow,
  lead,
  actions,
  titleId,
  className,
  children,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  titleId?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="flex min-w-0 max-w-prose flex-col gap-2">
        {eyebrow && <span className="text-eyebrow font-semibold uppercase text-ink-muted">{eyebrow}</span>}
        <h1 id={titleId} className={cn(TITLE, "min-w-0 break-words")}>
          {title}
        </h1>
        {lead && <div className="text-ink-body">{lead}</div>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * Independent sections: one column, then two across at 1600 and wider. `equal`: sibling cards in one row are the same
 * height (each card fills its cell; pin what ends a card to its foot with `mt-auto`), for a grid of like things — never
 * ragged bottoms along a row. Sections of very different heights that must flow down two columns without holes are a
 * measured masonry (`useMasonry` with `stack`, and `evenTwoColumns` for two that end together — `features/home/masonry`),
 * as the verdict's evidence and an app's sections are: CSS column balancing leaves holes, so this grid offers none.
 */
export function ContentGrid({ className, equal = false, label, children }: { className?: string; equal?: boolean; label?: string; children: ReactNode }) {
  return (
    <div aria-label={label} role={label ? "group" : undefined} className={cn("grid grid-cols-1 gap-6 3xl:grid-cols-2", equal ? "items-stretch [&>*]:h-full" : "items-start", className)}>
      {children}
    </div>
  );
}

/**
 * A page that is one message — a first run, a person who holds no role — as a centred composition rather than a
 * full-width card with its words in the left 800 px: a card at a reading width in the middle of the page column (and of
 * its height, where the page has nothing else), its mark or icon, a balanced title (no word left alone on its last
 * line), the words, and the one thing to do.
 */
export function Welcome({ label, mark, title, action, state, className, children }: { label: string; mark?: ReactNode; title: ReactNode; action?: ReactNode; state?: string; className?: string; children?: ReactNode }) {
  return (
    <section aria-label={label} data-state={state} className={cn("mx-auto my-auto flex w-full max-w-welcome flex-col items-center gap-4 rounded-lg border bg-surface px-6 py-10 text-center shadow-card sm:px-12 sm:py-12", className)}>
      {/*
        Every message page's mark in one frame (console-desktop 39): a 56 px tile, an icon at 28 px in it or the brand
        mark filling it — never three treatments for three pages of one kind.
      */}
      {mark && (
        <span data-welcome-mark="" className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary-tint text-primary [&>img]:size-full [&>img]:rounded-none [&>svg]:size-7">
          {mark}
        </span>
      )}
      <h1 className={cn(TITLE, "sm:text-balance")}>{title}</h1>
      {/* One line of words is centred under the title; more than one paragraph reads from one left edge, never as a
          centred block (console-small 7 #34, the page for a person with no role). */}
      {children && <div className={cn("flex max-w-prose flex-col gap-3 text-pretty text-base text-ink-body", Children.toArray(children).length > 1 && "self-stretch text-left")}>{children}</div>}
      {action && <div className="flex flex-wrap justify-center gap-3 pt-1">{action}</div>}
    </section>
  );
}

/** A card in the side panel: it ends where its content ends. */
export function SideCard({ title, label, className, children, testId }: { title?: ReactNode; label?: string; className?: string; children: ReactNode; testId?: string }) {
  return (
    <section aria-label={label} data-testid={testId} className={cn("flex min-w-0 flex-col gap-3 rounded-md border bg-surface p-5 shadow-card max-sm:p-4", className)}>
      {title && <h2 className={SIDE_TITLE}>{title}</h2>}
      {children}
    </section>
  );
}

/**
 * The first `limit` items of a long list, and a "Show all (n)" control that shows the rest. `shown` is
 * what to draw; `control` is the button, or null when everything already shows.
 */
export function useShowAll<T>(items: readonly T[], limit = 5, noun = "") {
  const [all, setAll] = useState(false);
  const extra = items.length - limit;
  const shown = all || extra <= 1 ? items : items.slice(0, limit);
  const control =
    extra > 1 ? (
      <button type="button" aria-expanded={all} onClick={() => setAll((was) => !was)} className="min-h-touch self-start rounded-xs font-semibold text-primary-link hover:text-primary-hover">
        {all ? "Show fewer" : `Show all ${items.length}${noun ? ` ${noun}` : ""}`}
      </button>
    ) : null;
  return { shown, control };
}

/**
 * Whether an element fits the screen below `top`, kept current as either changes: the side panel sticks
 * only when it does, so nothing in it is ever out of reach.
 */
export function useFitsScreen<T extends HTMLElement>(top = 24) {
  const ref = useRef<T | null>(null);
  const [fits, setFits] = useState(false);
  const measure = useCallback(() => {
    const el = ref.current;
    // The room under the shell's sticky header (`--shell-chrome`, kept current by the shell), not the whole window.
    const chrome = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--shell-chrome")) || 0;
    // Its own padding is left out: a stuck panel carries the page's air as padding, and counting it would
    // make a panel that just fits stop fitting once stuck, then fit again once loose — never settling.
    if (el) setFits(el.offsetHeight - (parseFloat(getComputedStyle(el).paddingTop) || 0) + top * 2 <= window.innerHeight - chrome);
  }, [top]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);
  return { ref, fits };
}

/**
 * When something was last read, said plainly and kept current: "Updated just now", "Updated 3 minutes ago" — muted,
 * the exact time in its tooltip. Never a bare clock ("Generated 13:18:34.") that reads like debug output. Place it at the
 * end of what it dates (right-aligned in a header or a footer row).
 */
export function Updated({ at, className, verb = "Updated" }: { at: string | number | Date; className?: string; verb?: string }) {
  const iso = new Date(at).toISOString();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(tick);
  }, []);
  return (
    <time dateTime={iso} title={`${verb} at ${formatTime(iso)}`} data-updated="" className={cn("text-sm text-ink-muted", className)}>
      {verb} {timeAgo(iso, now)}
    </time>
  );
}
