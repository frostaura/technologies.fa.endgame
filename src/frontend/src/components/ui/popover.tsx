import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { MENU } from "./layout";

/**
 * The one menu and popover (ARCH-011): drawn in the top layer of the page, over everything the page holds — a card, a
 * sticky header, the bottom bar — and placed beside the control that opened it. It opens below its trigger, 8 px off it;
 * when there is not room for it below and there is more above, it opens upward instead, ending under the page's sticky
 * header rather than over it; when it fits on neither side it runs the window's height, lifted to show all it holds;
 * only a panel taller than the window scrolls inside, ending on a whole item.
 * It follows its trigger as the page scrolls or resizes.
 *
 * It is always mounted (hidden while closed), so a lesson can still find what it holds and ask it to open
 * (`endgame:reveal`, through `onReveal`). A press outside it and its trigger, or Escape, closes it; Escape gives the focus
 * back to the trigger. Use it for every menu or popover a control opens in place: the account menu, a row's "More", a
 * quick-links overflow. A sheet (`Sheet`) is for a phone.
 */
export function Popover({
  anchor,
  open,
  onClose,
  onReveal,
  align = "end",
  className,
  style,
  children,
  ...rest
}: {
  /** The control that opens it: where it is placed, and what a press on does not count as "outside". */
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  /** Asked to show itself (a lesson pointing at something inside it). */
  onReveal?: () => void;
  /** Which edge of the trigger it lines up with: its right edge (`end`, a control at the right of a bar) or its left. */
  align?: "start" | "end";
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  const panel = useRef<HTMLDivElement>(null);
  const [at, setPlace] = useState<CSSProperties>({ top: 0, left: 0 });
  const [side, setSide] = useState<"below" | "above">("below");

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const at = place(anchor.current, panel.current, align);
      if (!at) return;
      setSide(at.side);
      setPlace(at.style);
    };
    measure();
    // It follows its trigger: a page that scrolls under it, a window that changes size, what it holds changing.
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (panel.current) ro?.observe(panel.current);
    return () => {
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [open, anchor, align]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      anchor.current?.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose, anchor]);

  useEffect(() => {
    const el = panel.current;
    if (!el || !onReveal) return;
    el.addEventListener("endgame:reveal", onReveal);
    return () => el.removeEventListener("endgame:reveal", onReveal);
  }, [onReveal]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={panel}
      hidden={!open}
      data-popover={side}
      className={cn(MENU, "fixed z-50 mt-0", className)}
      style={{ ...style, ...at }}
      {...rest}
    >
      {children}
    </div>,
    document.body,
  );
}

/**
 * The bottom edge of the shell's sticky header, when the trigger is not in it: a panel opened upward from the page ends
 * under the header, never over it. A trigger inside the header (the account menu) opens below it and needs no ceiling.
 */
function ceilingFor(trigger: HTMLElement): number {
  const header = document.querySelector("header");
  if (!header || header.contains(trigger)) return 0;
  return Math.max(0, header.getBoundingClientRect().bottom);
}

/**
 * Where the panel goes: below its trigger, or above it when there is not room for it below and there is more above; its
 * edge lined up with the trigger's, kept 8 px inside the window and under the sticky header; never taller than the room
 * it has.
 */
function place(trigger: HTMLElement | null, el: HTMLElement | null, align: "start" | "end"): { side: "below" | "above"; style: CSSProperties } | null {
  if (!trigger || !el) return null;
  const r = trigger.getBoundingClientRect();
  const gap = 8;
  const margin = 8;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  // Its natural height: what it holds, scrolled or not.
  const natural = el.scrollHeight;
  const ceiling = Math.max(margin, ceilingFor(trigger));
  const below = vh - r.bottom - gap - margin;
  const above = r.top - gap - ceiling;
  const width = el.offsetWidth;
  const left = Math.round(Math.min(Math.max(margin, align === "end" ? r.right - width : r.left), Math.max(margin, vw - width - margin)));
  // Room on neither side (a phone on its side: 390 px tall, the trigger mid-screen): the panel may run the window's whole
  // height under the header, lifted as far as it must to show all it holds, so no item — "Let go" least of all — is ever
  // left under a clipped edge (console-small 6 #9). Only a panel taller than the whole window scrolls.
  if (natural > below && natural > above) {
    const full = vh - ceiling - margin;
    const top = Math.max(ceiling, Math.min(r.bottom + gap, vh - margin - Math.min(natural, full)));
    // Its cap set here, over the menu's own (half the screen's height), which is what cut it at 124 px.
    return { side: "below", style: { left, top: Math.round(top), maxHeight: Math.round(full) } };
  }
  const up = natural > below && above > below;
  const room = Math.max(96, up ? above : below);
  const style: CSSProperties = {
    left,
    // The room it has is its cap, set here over the menu's own half-a-screen, so a menu that fits is never cut short.
    maxHeight: Math.round(room),
    ...(up ? { bottom: Math.round(vh - r.top + gap) } : { top: Math.round(r.bottom + gap) }),
  };
  return { side: up ? "above" : "below", style };
}
