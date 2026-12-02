import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Link } from "./Link";

export interface NavItem {
  key: string;
  /** The word under the icon. */
  label: string;
  icon: ReactNode;
  /** A place: drawn as a link. */
  href?: string;
  /** An act (opening a sheet): drawn as a button. */
  onClick?: () => void;
  current?: boolean;
  /** Read out instead of the label when the label alone does not say enough ("Notifications, 3 unread"). */
  name?: string;
  /** For a button that opens a sheet. */
  expanded?: boolean;
  /**
   * A short figure shown as the tab's word, under its icon (the balance): the icon says what it is, so it never reads as
   * an unread count on an icon, and it sits inside its slot on a bar and on a rail alike. Red only at a real limit.
   */
  figure?: { text: string; tone?: "neutral" | "bad" | "muted" };
}

/**
 * The phone's bottom bar: the handful of places a person goes most, one tap each, always in reach of
 * a thumb. It sits above the home indicator's safe area; each item is a full-height touch target. It is opaque, with a
 * hairline on top: nothing of the page shows through it (console-small 6 #4).
 */
export function BottomNav({ items, label = "Main" }: { items: NavItem[]; label?: string }) {
  return (
    // A phone on its side (`rail:`): the same items as a slim rail down the left edge, so the page keeps its height.
    <nav
      aria-label={label}
      data-bottom-nav=""
      // While a field is typed into (`data-typing` on the root, set by the phone shell) the bar steps aside for the keyboard.
      // The rail of a phone on its side stays: it costs no height, and the page beside it never jumps sideways (console-small 6 #1).
      // A page with an action bar of its own (`data-barless` on the shell, a new idea) has the bar step aside too (console-small #40).
      className="fixed inset-x-0 bottom-0 z-40 [html[data-typing]_&]:hidden rail:[html[data-typing]_&]:block [[data-barless]_&]:hidden rail:[[data-barless]_&]:block border-t bg-surface pb-safe-b pl-safe-l pr-safe-r rail:inset-x-auto rail:inset-y-0 rail:left-0 rail:w-rail rail:border-r rail:border-t-0 rail:pb-safe-b rail:pr-0 rail:pt-safe-t"
    >
      {/* One equal slot per item, so a bar with fewer items (a first run's three) leaves no hole. */}
      <ul style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} className="mx-auto grid h-nav max-w-form items-stretch short:h-bar rail:flex rail:h-full rail:flex-col rail:justify-center rail:gap-1">
        {items.map((item) => {
          const body = (
            <>
              {/*
                Every tab is its icon over its word, on every persona's bar, so no tab changes shape (console-small 2): a
                balance is the word under the credits icon ("1,840"), red only at a real limit — never a mark over the icon.
              */}
              <span aria-hidden className="relative flex">
                {item.icon}
              </span>
              {item.figure ? (
                // In the same weight and colour as every other tab's word (console-small 5 #4): only a real limit turns it red.
                <span aria-hidden data-nav-figure="" className={cn("max-w-full truncate text-xs font-medium leading-tight tabular-nums", item.figure.tone === "bad" && "text-attention-text", item.figure.tone === "muted" && "text-ink-muted")}>
                  {item.figure.text}
                </span>
              ) : (
                <span className="max-w-full truncate text-xs font-medium leading-tight">{item.label}</span>
              )}
            </>
          );
          const cls = cn(
            "flex h-full min-h-touch w-full min-w-touch flex-col items-center justify-center gap-1 rounded-xs px-1 transition-colors short:flex-row short:gap-2 rail:h-auto rail:flex-col rail:gap-0.5 rail:py-1.5",
            item.current ? "text-primary" : "text-ink-muted hover:text-ink",
          );
          return (
            <li key={item.key} className="flex min-w-0 rail:flex-none">
              {item.href ? (
                <Link href={item.href} aria-label={item.name} aria-current={item.current ? "page" : undefined} data-nav={item.key} className={cls}>
                  {body}
                </Link>
              ) : (
                <button type="button" onClick={item.onClick} aria-label={item.name} aria-expanded={item.expanded} aria-current={item.current && !item.expanded ? "page" : undefined} data-nav={item.key} className={cls}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
