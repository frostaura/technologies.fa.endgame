import { Children, createContext, isValidElement, useCallback, useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";

/**
 * The figure tile: every "big number" in the console is one of these (ARCH-011).
 *
 * The value slot holds only a short value — a number, a few characters such as "73%" or "—", or one
 * short word. Anything longer ("Not measured yet", "Usually 53% under the estimate") is the caption,
 * and the value is "—" or the bare figure. Values are set in the body face with tabular lining
 * figures, so columns of numbers line up and the display face's hooked "1" never reaches a figure.
 *
 * In a {@link StatRow} every tile has the same slots in the same places: label, value, caption, then a meter where the
 * tile has one, held to the tile's foot. Captions therefore start on one line, directly under their figures, and meters
 * side by side stand on one line; nothing is reserved in a tile with no meter, so it leaves no hole.
 *
 * Two looks only: boxed (a tile of its own) and `plain` (in a hero or a card already drawn). A value is
 * NEVER cut with an ellipsis: when its slot is too narrow its type steps down until it fits. A label wraps
 * rather than being cut, and only between words: a word too long for its slot steps the label's type down instead. A caption is one line from `sm` up (cut with its whole text in the tooltip, the
 * explanation belonging in the alert or text beside it); on a phone, where there is no tooltip to read, it
 * wraps instead and is never cut. It sits directly under the figure, never parked at the foot of its tile to line up
 * with a neighbour's meter (console-small #33); the meter is the tile's last slot, held to the tile's foot, so a
 * caption that wraps moves nothing above it and sibling tiles keep their tops, values and meters on the same lines.
 * Numbers come from `formatNumber` (one precision rule, a true minus sign).
 */

/** The caption: one line from `sm` up, wrapping (never cut) on a phone. Exported only for the guard test. */
export const STAT_CAPTION = "text-sm text-ink-body max-sm:break-words sm:truncate";

/** The value classes, exported only so the guard test can name them; use {@link Stat}. */
export const STAT_VALUE = {
  md: "text-2xl max-sm:text-xl",
  lg: "text-3xl max-sm:text-2xl",
  xl: "text-5xl max-sm:text-4xl",
} as const;

const RowContext = createContext<{ harmonise: () => void } | null>(null);

/** "—": what a figure slot shows when there is nothing measured to show. */
export const NO_VALUE = "—";

export function Stat({
  label,
  value,
  caption,
  meter,
  size = "md",
  tone = "ink",
  plain = false,
  valueAs: Value = "span",
  className,
  testId,
}: {
  /** The page's own title is a figure on one page (the balance): it is then the h1. */
  valueAs?: "span" | "h1";
  label: ReactNode;
  /** A short value only. Explanations go in `caption`. */
  value: ReactNode;
  caption?: ReactNode;
  /** A meter under the value: a percentage (0–100+) and what it says aloud. */
  meter?: { value: number; label: string; tone?: "primary" | "bad" } | null;
  size?: keyof typeof STAT_VALUE;
  /** `good` and `bad` colour the value; used sparingly, for money not charged or a balance below zero. */
  tone?: "ink" | "muted" | "good" | "warn" | "bad";
  /** No card of its own: a figure inside a hero or a card that is already drawn. */
  plain?: boolean;
  className?: string;
  testId?: string;
}) {
  const row = useContext(RowContext);
  const valueRef = useFitValue(row?.harmonise);
  const labelRef = useFitWords();
  return (
    <div
      data-testid={testId}
      className={cn(
        "flex min-w-0 flex-col gap-1",
        !plain && "rounded-md border bg-surface px-5 py-4 shadow-card max-sm:px-3.5 max-sm:py-3",
        className,
      )}
    >
      <span ref={labelRef} data-stat-label="" className="block break-normal text-sm text-ink-muted">
        {label}
      </span>
      <Value
        ref={valueRef}
        data-stat-value=""
        className={cn(
          "block overflow-hidden whitespace-nowrap font-sans font-semibold leading-tight tracking-tight tabular-nums",
          STAT_VALUE[size],
          { ink: "text-ink", muted: "text-ink-muted", good: "text-success-text", warn: "text-warn-text", bad: "text-attention-text" }[tone],
        )}
      >
        {value}
      </Value>
      {caption && (
        <span data-stat-caption="" title={typeof caption === "string" ? caption : undefined} className={STAT_CAPTION}>
          {caption}
        </span>
      )}
      {meter != null && (
        <span data-stat-meter="" className="mt-auto flex h-4 items-center">
          <Meter {...meter} />
        </span>
      )}
    </div>
  );
}

/**
 * A value that never ellipsises: while it is wider than its slot its type steps down (to no less than 12px),
 * re-measured whenever the slot changes size. The size it fits at is kept (`data-fit`), so a row can set its tiles side
 * by side at one size (`harmonise`).
 */
function useFitValue(harmonise?: () => void) {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      // Not laid out yet (a sheet still opening, a fold closed): there is nothing to fit, and stepping down against a
      // width of 0 left "1" and "6" at half size in the phone's header (real-stack 7 #44). It fits when it has a width.
      if (el.clientWidth === 0) return;
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize) || 24;
      while (el.scrollWidth > el.clientWidth + 0.5 && size > 12) {
        size = Math.max(12, size * 0.9);
        el.style.fontSize = `${size}px`;
      }
      el.dataset.fit = String(size);
      harmonise?.();
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  });
  return ref as RefObject<HTMLSpanElement & HTMLHeadingElement>;
}

/**
 * A label that wraps only between words: a word is never broken inside itself ("employee / s"). While one word is wider
 * than its slot, the label's type steps down (to no less than 11px) until it fits.
 */
function useFitWords() {
  const ref = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      if (el.clientWidth === 0) return;
      el.style.fontSize = "";
      let size = parseFloat(getComputedStyle(el).fontSize) || 14;
      while (el.scrollWidth > el.clientWidth + 0.5 && size > 11) {
        size = Math.max(11, size - 0.5);
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  });
  return ref;
}

/**
 * A meter is drawn at its real width from the first frame — a page captured, printed or seen as it opens never shows an
 * empty track — and eases to a new width when its value changes (no motion under reduced motion). Exported for the tests.
 */
export const METER_FILL = "block h-full rounded-full transition-width duration-500 ease-out motion-reduce:transition-none";

function Meter({ value, label, tone = "primary" }: { value: number; label: string; tone?: "primary" | "bad" }) {
  return (
    <span role="img" aria-label={label} className="block h-2 w-full overflow-hidden rounded-full bg-border">
      <span
        data-meter-fill=""
        className={cn(METER_FILL, tone === "bad" ? "bg-attention-text" : "bg-primary")}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </span>
  );
}

const COLS = {
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 xl:grid-cols-4",
} as const;

/**
 * Where a row's tiles would leave one stranded on a line of its own, they are laid out as three, then twos: an odd
 * number of tiles on two columns becomes 3 + 2 (+ 2…) on six, and five tiles on three columns 3 + 2. Literal strings, so
 * the token layer's scanner sees every class.
 */
function balanced(cols: keyof typeof COLS, n: number): string | null {
  const oddOnTwo = n > 1 && n % 2 === 1;
  if (cols === 2) return oddOnTwo ? "grid-cols-6 [&>*]:col-span-3 [&>*:nth-child(-n+3)]:col-span-2" : null;
  if (cols === 3) {
    const phone = oddOnTwo ? "max-sm:grid-cols-6 max-sm:[&>*]:col-span-3 max-sm:[&>*:nth-child(-n+3)]:col-span-2" : "";
    const wide = n % 3 === 2 && n > 3 ? "sm:grid-cols-6 sm:[&>*]:col-span-3 sm:[&>*:nth-child(-n+3)]:col-span-2" : n === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "";
    return [phone, wide].filter(Boolean).join(" ") || null;
  }
  return oddOnTwo ? "max-xl:grid-cols-6 max-xl:[&>*]:col-span-3 max-xl:[&>*:nth-child(-n+3)]:col-span-2" : null;
}

/**
 * A row of figure tiles with a fixed number of equal slots. Tiles side by side keep their labels the same height —
 * the label that wraps to two lines makes room on the others — so their figures stand on one line. An odd number of
 * tiles never leaves one alone on a line (see {@link balanced}); a page that sets its own columns keeps them.
 */
export function StatRow({ cols, label, className, children }: { cols: keyof typeof COLS; label?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useRowsWhenCramped(ref);
  useLevelLabels(ref);
  const harmonise = useCallback(() => harmoniseValues(ref.current), []);
  // Only the tiles count: a note a page sets under them (`col-span-full`) is not a tile, and counting it laid four
  // tiles out as three and one (console-small 25, real-stack 52).
  const n = Children.toArray(children).filter((c) => !(isValidElement<{ className?: string }>(c) && /\bcol-span-full\b/.test(c.props.className ?? ""))).length;
  const own = className && /\bgrid-cols-/.test(className) ? null : balanced(cols, n);
  return (
    <RowContext.Provider value={{ harmonise }}>
      <section ref={ref} data-stat-row="" aria-label={label} className={cn("grid items-stretch gap-3 sm:gap-4", COLS[cols], own, className)}>
        {children}
      </section>
    </RowContext.Provider>
  );
}

/**
 * Tiles side by side never set one label smaller than its neighbours, and never cut one: when a label's word does not fit
 * whole at the label's own size in a tile beside another, the row lays its tiles out as ROWS instead — one tile a line,
 * the label at the left and the figure at the right, the caption and meter under them (`data-layout="rows"`, drawn by the
 * token layer's plugin). God mode's three tiles at 320 cut "Organisations" and at 375 set it a size smaller
 * (console-small 7 #29). Decided on the row's width alone, re-decided only when that width changes, so the switch never
 * oscillates. A tile alone on its line keeps stepping its label down (there is no narrower layout for it).
 */
function useRowsWhenCramped(row: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    let width = -1;
    const decide = () => {
      const now = el.getBoundingClientRect().width;
      if (Math.abs(now - width) < 0.5) return;
      width = now;
      el.removeAttribute("data-layout");
      const labels = [...el.querySelectorAll<HTMLElement>("[data-stat-label]")].filter((l) => l.closest("[data-stat-row]") === el);
      const tops = labels.map((l) => Math.round(l.getBoundingClientRect().top));
      const shared = (i: number) => tops.some((t, j) => j !== i && Math.abs(t - (tops[i] ?? 0)) <= 2);
      const cramped = labels.some((l, i) => {
        if (!shared(i)) return false;
        l.style.fontSize = "";
        return l.scrollWidth > l.clientWidth + 0.5;
      });
      if (cramped) el.setAttribute("data-layout", "rows");
    };
    decide();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(decide);
    ro.observe(el);
    return () => ro.disconnect();
  });
}

/**
 * Tiles side by side show their values at ONE size: the smallest any of them had to step down to, so "14 of 16" is
 * never 18 px beside "403 credits" at 13 (console-small 25, real-stack 51). Each value's own fitted size is its
 * `data-fit`; a tile on a line of its own keeps its own.
 */
function harmoniseValues(row: HTMLElement | null) {
  if (!row) return;
  const values = [...row.querySelectorAll<HTMLElement>("[data-stat-value]")].filter((v) => v.closest("[data-stat-row]") === row && v.dataset.fit);
  const lines = new Map<number, HTMLElement[]>();
  for (const v of values) {
    const top = Math.round(v.getBoundingClientRect().top);
    const key = [...lines.keys()].find((k) => Math.abs(k - top) <= 4) ?? top;
    lines.set(key, [...(lines.get(key) ?? []), v]);
  }
  for (const line of lines.values()) {
    const least = Math.min(...line.map((v) => Number(v.dataset.fit)));
    for (const v of line) if (Number(v.dataset.fit) > least + 0.1) v.style.fontSize = `${least}px`;
  }
}

/** The labels of tiles that stand side by side are given the height of the tallest of them, kept current as the row resizes. */
function useLevelLabels(row: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const level = () => {
      const labels = [...el.querySelectorAll<HTMLElement>("[data-stat-label]")].filter((l) => l.closest("[data-stat-row]") === el);
      for (const l of labels) l.style.minHeight = "";
      const lines = new Map<number, HTMLElement[]>();
      for (const l of labels) {
        const top = Math.round(l.getBoundingClientRect().top);
        const key = [...lines.keys()].find((k) => Math.abs(k - top) <= 2) ?? top;
        lines.set(key, [...(lines.get(key) ?? []), l]);
      }
      for (const line of lines.values()) {
        if (line.length < 2) continue;
        const tallest = Math.max(...line.map((l) => l.getBoundingClientRect().height));
        for (const l of line) if (l.getBoundingClientRect().height < tallest - 0.5) l.style.minHeight = `${tallest}px`;
      }
    };
    level();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(level);
    ro.observe(el);
    return () => ro.disconnect();
  });
}
