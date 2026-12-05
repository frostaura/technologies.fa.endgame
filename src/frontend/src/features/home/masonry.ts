import { useCallback, useLayoutEffect, useRef, useState } from "react";

/**
 * A masonry of columns: as many columns as fit the container at `min` pixels each (never more than
 * `max`), and each item placed under whichever column is shortest so far — so a short division never
 * leaves a hole under it and a long one never runs alone far below the rest.
 *
 * Heights are measured once drawn (an item's height does not depend on which column it is in, since
 * every column is as wide as the others); until then `estimate` stands in, so the first frame is
 * already close to the last. The number of columns is the width's alone (as many as fit, never more than there are items),
 * and the items keep their own order — the first row is always the first few, left to right, at every width. That
 * layout then holds until the number of columns that fit, or the items or their `shape`, change — never because a
 * height drifted — so nothing moves under someone about to press it.
 */
export function useMasonry<T>(
  items: readonly T[],
  key: (item: T) => string,
  estimate: (item: T) => number,
  {
    min,
    gap,
    max,
    shape = () => "",
    choose,
    place = placeInColumns,
    hold = false,
  }: {
    min: number;
    gap: number;
    max: number;
    shape?: (item: T) => string;
    /** How many of the columns that fit to use, from the width alone and the items' shape: never a measured height. */
    choose?: (most: number, width: number) => number;
    /**
     * While true the columns hold whatever the heights do (only a change in the items themselves lays them out again): set it
     * while someone is acting inside, so a section that grows because they opened a confirmation in it never jumps to the
     * other column under their pointer.
     */
    hold?: boolean;
    /** How items are put into columns; by default each under the shortest column so far. */
    place?: <U>(items: readonly U[], count: number, height: (item: U) => number, gap: number) => U[][];
  },
) {
  const container = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const observed = useRef(new Map<string, HTMLElement>());
  const observer = useRef<ResizeObserver | null>(null);
  const [layout, setLayout] = useState<{ signature: string; count: number; used: Record<string, number> } | null>(null);

  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      setHeights((was) => {
        let next = was;
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.masonryItem;
          const h = Math.round((entry.target as HTMLElement).offsetHeight);
          if (id && was[id] !== h) next = { ...next, [id]: h };
        }
        return next;
      });
    });
    observer.current = ro;
    for (const el of observed.current.values()) ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** The ref each item's wrapper takes, so its height is measured. */
  const measure = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      const was = observed.current.get(id);
      if (was && was !== el) observer.current?.unobserve(was);
      if (el) {
        el.dataset.masonryItem = id;
        observed.current.set(id, el);
        observer.current?.observe(el);
        // Its height is read as it is attached, before the frame is painted, not left to the observer's next callback
        // (real-stack R8 #1): the 1 px rows are spanned by the heights in hand, so a height held from an estimate — an item
        // the observer never reported, such as one first drawn inside a folded section — held a band of empty rows open.
        if (el.getClientRects().length > 0) {
          const h = Math.round(el.offsetHeight);
          setHeights((was) => (was[id] === h ? was : { ...was, [id]: h }));
        }
      } else observed.current.delete(id);
    },
    [],
  );

  const fit = width > 0 ? Math.floor((width + gap) / (min + gap)) : 1;
  const fits = Math.max(1, Math.min(max, items.length, fit));
  const most = choose && width > 0 ? Math.max(1, Math.min(fits, choose(fits, width))) : fits;
  const height = (item: T) => heights[key(item)] ?? estimate(item);
  // What the layout is decided for: how many columns fit, and the items and their shape.
  const signature = `${most}|${items.map((item) => `${key(item)}:${shape(item)}`).join(",")}`;
  const same = layout !== null && layout.signature === signature;

  let columns: T[][];
  let heightOf = height;
  if (items.every((item) => heights[key(item)] !== undefined)) {
    // Every item measured. The layout is decided again only when what it was decided for changed, or an item's height
    // moved by more than a line (a project came or went) — never for a drift, so a division does not jump column under the
    // reader's pointer.
    const moved = !same || (!hold && items.some((item) => Math.abs((layout.used[key(item)] ?? -1e6) - height(item)) > MATERIAL));
    // The count is the width's and the order the organisation's (console-desktop 3, 5): never fewer columns, or the tallest
    // first, because the data happens to balance better that way.
    const decided = moved ? { count: most, used: { ...heights } } : layout;
    if (moved) setLayout({ signature, ...decided });
    const used = (item: T) => decided.used[key(item)] ?? height(item);
    columns = place(items, decided.count, used, gap);
    heightOf = height;
  } else {
    // The first frame, on estimates: every column that fits, in reading order.
    columns = place(items, same ? layout.count : most, height, gap);
  }
  return { container, columns, measure, heightOf, width };
}

/**
 * Where each item sits: its column and its top, each column's items stacked with `gap` between them. Drawn as one grid of
 * 1 px rows with every item a direct child, so an item that changes column is moved, never drawn anew — nothing someone
 * is about to press is swapped for a copy, and nothing rises in twice.
 */
export function stack<T>(columns: T[][], height: (item: T) => number, gap: number): { item: T; column: number; top: number; height: number }[] {
  return columns.flatMap((column, c) => {
    let top = 0;
    return column.map((item) => {
      const h = Math.max(1, Math.round(height(item)));
      const at = { item, column: c, top, height: h };
      top += h + gap;
      return at;
    });
  });
}

/** A change in an item's height worth laying the columns out again for: more than a line or two of text. */
const MATERIAL = 48;

/** Each item, in order, under whichever of `count` columns is shortest so far (the leftmost on a tie). */
export function placeInColumns<T>(items: readonly T[], count: number, height: (item: T) => number, gap = 0): T[][] {
  const columns: T[][] = Array.from({ length: Math.max(1, count) }, () => []);
  const tall = new Array<number>(columns.length).fill(0);
  for (const item of items) {
    let at = 0;
    for (let i = 1; i < columns.length; i += 1) if ((tall[i] ?? 0) < (tall[at] ?? 0)) at = i;
    columns[at]?.push(item);
    tall[at] = (tall[at] ?? 0) + height(item) + gap;
  }
  return columns;
}

/**
 * How many columns leave the least empty space under the short ones (desktop 1, real-stack 20): the room left under each
 * column, times its width, for every count from `most` down to half of it, on estimates at that width — so three divisions on
 * three columns, one short, become two columns that end together, the wider columns laying their projects side by side.
 * Ties keep more columns. Decided from the width and the items' estimates alone, so a drifting height never moves anything.
 */
export function balancedCount<T>(items: readonly T[], most: number, width: number, gap: number, heightAt: (item: T, columnWidth: number) => number): number {
  let best = most;
  let bestHole = Infinity;
  for (let k = most; k >= Math.max(1, Math.ceil(most / 2)); k -= 1) {
    const columnWidth = (width - gap * (k - 1)) / k;
    const h = (item: T) => heightAt(item, columnWidth);
    const columns = placeInColumns(items, k, h, gap);
    const tall = columns.map((c) => c.reduce((n, item) => n + h(item) + gap, 0));
    const top = Math.max(...tall);
    const hole = tall.reduce((n, t) => n + (top - t) * columnWidth, 0);
    // A fewer-column layout must save a real share of the hole to win: a near tie keeps the width's own count.
    if (hole < bestHole * 0.8 || bestHole === Infinity) {
      best = k;
      bestHole = hole;
    }
  }
  return best;
}

/**
 * Two columns that end as close together as the items allow (real-stack 42, desktop 15): the first item opens the left column
 * and the second the right, so the two ways to act stand side by side at the top; every other item goes to whichever column
 * makes the two end nearest, each column keeping the items' order. Tried exhaustively for a page's handful of sections; more
 * than 14, or other than two columns, falls back to the shortest column so far.
 */
export function evenTwoColumns<T>(items: readonly T[], count: number, height: (item: T) => number, gap = 0): T[][] {
  if (count !== 2 || items.length > 14 || items.length < 3) return placeInColumns(items, count, height, gap);
  const h = items.map((item) => height(item) + gap);
  const rest = items.length - 2;
  let best = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 1 << rest; mask += 1) {
    let left = h[0] ?? 0;
    let right = h[1] ?? 0;
    for (let i = 0; i < rest; i += 1) {
      if (mask & (1 << i)) right += h[i + 2] ?? 0;
      else left += h[i + 2] ?? 0;
    }
    const score = Math.abs(left - right);
    if (score < bestScore) {
      bestScore = score;
      best = mask;
    }
  }
  const columns: T[][] = [[], []];
  items.forEach((item, i) => {
    const right = i === 1 || (i > 1 && (best & (1 << (i - 2))) !== 0);
    columns[right ? 1 : 0]?.push(item);
  });
  return columns;
}

/**
 * Whether someone is acting inside an element (the focus is in it): the handlers to put on it, and the flag for `hold`.
 */
export function useActingInside(): { acting: boolean; onFocus: () => void; onPointerDown: () => void; onBlur: (e: { currentTarget: Element; relatedTarget: EventTarget | null }) => void } {
  const [acting, setActing] = useState(false);
  return {
    acting,
    onFocus: () => setActing(true),
    // A press counts too: a browser that does not focus a pressed button (Safari) is still someone acting here.
    onPointerDown: () => setActing(true),
    onBlur: (e) => {
      if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setActing(false);
    },
  };
}
