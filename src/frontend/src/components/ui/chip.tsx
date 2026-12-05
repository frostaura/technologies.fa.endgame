import { Children, isValidElement, useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "../Avatar";

/**
 * Chips (ARCH-011): a chip is one line. It never wraps — a label too long for its room is cut short with
 * the whole of it in the tooltip — and it is solid: a dashed outline is for a drop zone, never for a
 * thing that exists. A status is a `Badge` (the status tag), not a chip. One height: 32px (44 where it is
 * pressed by touch), one tone (the ground fill). Pills are chips; a button is never a pill.
 */

/** The look of every chip, for a control that has to be its own element (a link, a select). */
/**
 * An inline chip a person presses (a person, app or idea named in a reply): on touch its hit area is a thumb's height,
 * drawn by an invisible `::after` above and below it, so the 26 px chip stays a chip among the words and is still a
 * 44 px target (conversation 5 #46). The element carries no overflow clip, so its cut words never cut the hit area.
 */
export const CHIP_HIT = "relative touch:after:absolute touch:after:inset-x-0 touch:after:-inset-y-2.5 touch:after:content-['']";

export const CHIP = "inline-flex max-w-full min-w-0 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-ground text-sm text-ink";

/** A plain chip: a name, a count, a setting. */
export function Chip({ children, icon, title, className }: { children: ReactNode; icon?: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title ?? (typeof children === "string" ? children : undefined)} className={cn(CHIP, "h-8 px-3", className)}>
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

/**
 * A person: their avatar (coloured from their stable id, so the same person is the same colour on
 * every screen), their name and what they do, and anything after (words read out only). Pressable when it
 * selects them. Their state (`status`: a tag or two, "Paused") is drawn BESIDE the chip, never inside it, so
 * it never cuts their name or role short.
 */
export function PersonChip({
  name,
  id,
  label,
  place,
  selected,
  onSelect,
  title,
  after,
  status,
  className,
}: {
  name: string;
  /** The person's stable id: what their colour is derived from. */
  id: string;
  /** What the chip says; their name by default ("Ruth · Software engineer"). */
  label?: string;
  /**
   * Where they work, after their name in muted type ("Theo · Dive Trip Ready"): given wherever two people of one name can
   * meet on a screen, so they are told apart by more than their colour.
   */
  place?: string;
  selected?: boolean;
  onSelect?: () => void;
  title?: string;
  after?: ReactNode;
  /** Their state, beside the chip on its centre line: one or two status tags. */
  status?: ReactNode;
  className?: string;
}) {
  const text = label ?? name;
  const whole = place ? `${text} · ${place}` : text;
  const body = (
    <>
      <Avatar name={name} seed={id} size="xs" />
      <span className="min-w-0 truncate">
        {text}
        {place && <span className="text-ink-muted"> · {place}</span>}
      </span>
      {after}
    </>
  );
  // Beside a status the chip gives way (its words cut, whole in the tooltip), so the pair never runs past its column.
  // The avatar's own round end stands for the left padding, and the words keep as much of the row as they can (small 4:
  // "Kasper · Software engin…" was cut by 2 px at 320 while the card had the room): a tighter gap and right end than a
  // plain chip's, so a name and role fit whole wherever they nearly did.
  const look = cn(CHIP, "h-8 gap-1.5 pl-1 pr-2.5", onSelect && "touch:h-auto touch:min-h-touch", status && "shrink", className);
  const chip = !onSelect ? (
    <span title={title ?? whole} className={look}>
      {body}
    </span>
  ) : (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      title={title ?? whole}
      className={cn(look, "relative z-10 transition-colors hover:bg-primary-tint", selected && "bg-primary-tint ring-2 ring-primary")}
    >
      {body}
    </button>
  );
  if (!status) return chip;
  return (
    <span data-person-status="" className="inline-flex min-w-0 max-w-full items-center gap-1.5">
      {chip}
      {status}
    </span>
  );
}

/** What a chip or tag says, for the "+N" that folds it: its tooltip, or its words. */
const nameOf = (c: ReactNode): string => (isValidElement<{ title?: string; children?: ReactNode }>(c) ? (c.props.title ?? (typeof c.props.children === "string" ? c.props.children : "")) : "");

/** The gap between two chips (6 px), and the room kept for "+N" when any are folded on a line. */
const GAP = 6;
const MORE = 40;

/**
 * A row of chips and tags: they wrap inline, side by side, one under another only when the row is full — never one per
 * line. `limit`: at most that many show, and the rest are one "+N" chip, every name in its tooltip.
 *
 * `line`: ONE line that never wraps (an app's tags, console-desktop 2): as many as fit, in order — always the first, so a
 * state is never folded away — and the rest in the "+N", named in its tooltip and to a screen reader. Each is measured
 * while it is drawn and its width kept, so the line never flickers between one length and another.
 */
export function ChipRow({ children, limit, line = false, label, className }: { children: ReactNode; limit?: number; line?: boolean; label?: string; className?: string }) {
  const items = Children.toArray(children);
  const { box, fit } = useFit(line, items.map(nameOf).join("|"), items.length);
  const cap = line ? fit : limit !== undefined && items.length > limit ? Math.max(0, limit - 1) : items.length;
  const hidden = items.length - cap;
  const names = items.slice(cap).map(nameOf).filter(Boolean).join(", ");
  const more = hidden > 0 && (
    <span title={names || undefined} className={cn(CHIP, "h-6 shrink-0 px-2.5 text-xs font-semibold text-ink-muted")}>
      <span aria-hidden>+{hidden}</span>
      <span className="sr-only">{names ? `, and ${names}` : `, and ${hidden} more`}</span>
    </span>
  );
  if (line)
    return (
      <div ref={box} role={label ? "group" : undefined} aria-label={label} data-chip-row="" data-chip-line="" className={cn("flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden", className)}>
        {items.map((c, i) => (
          <span key={i} data-chip="" className={cn("flex shrink-0", i >= cap && "hidden")}>
            {c}
          </span>
        ))}
        {more}
      </div>
    );
  return (
    <div role={label ? "group" : undefined} aria-label={label} data-chip-row="" className={cn("flex min-w-0 flex-wrap items-center gap-1.5", className)}>
      {items.slice(0, cap)}
      {more}
    </div>
  );
}

/** How many of a line's chips fit its width (all of them when the row is not a line), measured as it resizes. */
function useFit(on: boolean, signature: string, count: number): { box: RefObject<HTMLDivElement | null>; fit: number } {
  const box = useRef<HTMLDivElement>(null);
  // Each chip's own width, kept from when it was last drawn: a folded chip is not drawn, and its width does not change.
  const widths = useRef(new Map<number, number>());
  const [fit, setFit] = useState(count);
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>(":scope > [data-chip]").forEach((c, i) => {
      if (c.offsetWidth > 0) widths.current.set(i, c.offsetWidth);
    });
    const room = el.clientWidth;
    const all = Array.from({ length: count }, (_, i) => widths.current.get(i) ?? 0);
    if (room <= 0 || all.some((w) => w === 0)) return setFit(count);
    const total = all.reduce((sum, w, i) => sum + w + (i > 0 ? GAP : 0), 0);
    if (total <= room) return setFit(count);
    let used = 0;
    let n = 0;
    for (const w of all) {
      const next = used + (n > 0 ? GAP : 0) + w;
      if (next + GAP + MORE > room) break;
      used = next;
      n += 1;
    }
    setFit(Math.max(1, n));
  }, [count]);
  useLayoutEffect(() => {
    if (!on) return;
    widths.current.clear();
    measure();
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [on, signature, measure]);
  return { box, fit: on ? Math.min(fit, count) : count };
}
