import { Children, isValidElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "../Avatar";

/**
 * Chips (ARCH-011): a chip is one line. It never wraps — a label too long for its room is cut short with
 * the whole of it in the tooltip — and it is solid: a dashed outline is for a drop zone, never for a
 * thing that exists. A status is a `Badge` (the status tag), not a chip. One height: 32px (44 where it is
 * pressed by touch), one tone (the ground fill). Pills are chips; a button is never a pill.
 */

/** The look of every chip, for a control that has to be its own element (a link, a select). */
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
 * every screen), their name and what they do, and anything after (a status tag). Pressable when it
 * selects them.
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
  const look = cn(CHIP, "h-8 pl-1 pr-3", onSelect && "touch:h-auto touch:min-h-touch", className);
  if (!onSelect)
    return (
      <span title={title ?? whole} className={look}>
        {body}
      </span>
    );
  return (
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
}

/**
 * A row of chips and tags: they wrap inline, side by side, one under another only when the row is full — never one per
 * line. `limit`: at most that many show, and the rest are one "+N" chip, every name in its tooltip.
 */
export function ChipRow({ children, limit, label, className }: { children: ReactNode; limit?: number; label?: string; className?: string }) {
  const items = Children.toArray(children);
  const shown = limit !== undefined && items.length > limit ? items.slice(0, Math.max(0, limit - 1)) : items;
  const hidden = items.length - shown.length;
  const names = items
    .slice(shown.length)
    .map((c) => (isValidElement<{ title?: string; children?: ReactNode }>(c) ? (c.props.title ?? (typeof c.props.children === "string" ? c.props.children : "")) : ""))
    .filter(Boolean)
    .join(", ");
  return (
    <div role={label ? "group" : undefined} aria-label={label} data-chip-row="" className={cn("flex min-w-0 flex-wrap items-center gap-1.5", className)}>
      {shown}
      {hidden > 0 && (
        <span title={names || undefined} className={cn(CHIP, "h-6 px-2.5 text-xs font-semibold text-ink-muted")}>
          +{hidden}
        </span>
      )}
    </div>
  );
}
