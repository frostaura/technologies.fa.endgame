import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/iconNames";
import { Link } from "@/components/Link";
import { Disclosure } from "@/components/Fold";
import { buttonVariants } from "@/components/ui/button";
import { useViewport } from "@/lib/useViewport";
import { cn } from "@/lib/utils";
import { MENU, MENU_ITEM } from "@/components/ui/layout";

export interface QuickLink {
  key: string;
  href: string;
  icon: IconName;
  label: string;
}

const ITEM = cn(buttonVariants({ variant: "quiet", size: "sm" }), "shrink-0 text-ink-body hover:text-ink");
/** Room kept for "More" when anything is in it, and the space between two links. */
const MORE_WIDTH = 84;
const GAP = 4;

/**
 * The pages for the level selected, as a secondary navigation: one line that never wraps. What does
 * not fit goes into "More", in order, so the first links (Manage, Hiring, Autonomy) are always in view.
 * A phone's More sheet already holds the organisation's pages: there, only a level below the top gets
 * its own, folded under one row — and at the top nothing is drawn, though a lesson that points at a
 * link can still open it (`endgame:reveal`).
 */
export function QuickLinks({ links, name, atTop, className }: { links: QuickLink[]; name: string; atTop: boolean; className?: string }) {
  const phone = useViewport() === "phone";
  if (phone) return <PhoneLinks links={links} name={name} atTop={atTop} className={className} />;
  return <WideLinks links={links} className={className} />;
}

function WideLinks({ links, className }: { links: QuickLink[]; className?: string }) {
  const nav = useRef<HTMLElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(links.length);
  const signature = links.map((l) => l.label).join("|");

  const measure = useCallback(() => {
    const box = nav.current;
    const row = ruler.current;
    if (!box || !row) return;
    const room = box.clientWidth - 8;
    const widths = [...row.children].map((c) => (c as HTMLElement).offsetWidth);
    if (room <= 0 || widths.every((w) => w === 0)) return setFit(links.length);
    // All of them, if all of them fit with no "More"; otherwise as many as fit beside "More".
    const total = widths.reduce((sum, w, i) => sum + w + (i > 0 ? GAP : 0), 0);
    if (total <= room) return setFit(widths.length);
    let used = 0;
    let n = 0;
    for (const w of widths) {
      const next = used + (n > 0 ? GAP : 0) + w;
      if (next + GAP + MORE_WIDTH > room) break;
      used = next;
      n += 1;
    }
    setFit(n);
  }, [links.length]);

  useLayoutEffect(() => {
    measure();
    const box = nav.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    // The links' own widths change once the web fonts arrive: measure again then, and whenever the ruler changes.
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (ruler.current) ro.observe(ruler.current);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
  }, [measure, signature]);

  const shown = links.slice(0, fit);
  const more = links.slice(fit);
  return (
    <nav ref={nav} aria-label="Manage" className={cn("relative flex min-w-0 items-center gap-1 rounded-md border bg-surface p-1 shadow-card", className)}>
      {/* The ruler: every link's width, measured where nobody sees it. Plain text, so no one can land on it. */}
      <div aria-hidden className="pointer-events-none invisible absolute inset-0 overflow-hidden">
        <div ref={ruler} className="flex w-max gap-1 whitespace-nowrap">
          {links.map((l) => (
            <span key={l.key} className={ITEM}>
              <span className="size-4" />
              {l.label}
            </span>
          ))}
        </div>
      </div>
      {shown.map((l) => (
        <Link key={l.key} href={l.href} className={ITEM}>
          <Icon name={l.icon} className="size-4" />
          {l.label}
        </Link>
      ))}
      {more.length > 0 && <MoreMenu links={more} />}
    </nav>
  );
}

/** The room the More list keeps from the window's edges, and from its trigger (the house menu's 8 px). */
const EDGE = 12;
const OFFSET = 8;

interface Place {
  top: number;
  right: number;
  maxHeight: number;
  above: boolean;
}

/**
 * Where the open list sits: fixed to the window, under "More" with its right edges aligned — or above it when there is
 * more room there than below (console-desktop 1, real-stack 1). It is drawn in the page's top layer (a portal on the
 * body), so no card later in the page can paint over it, whatever stacking context the bar is in.
 */
function placeUnder(trigger: DOMRect, height: number, ceiling: number): Place {
  const below = window.innerHeight - trigger.bottom - OFFSET - EDGE;
  const above = trigger.top - OFFSET - Math.max(EDGE, ceiling);
  const up = height > below && above > below;
  const room = Math.max(120, up ? above : below);
  return {
    top: up ? Math.max(Math.max(EDGE, ceiling), trigger.top - OFFSET - Math.min(height, room)) : trigger.bottom + OFFSET,
    right: Math.max(EDGE, window.innerWidth - trigger.right),
    maxHeight: room,
    above: up,
  };
}

/** "More": the links that did not fit, in a list that opens under it (or over it). Escape, a click elsewhere or a choice closes it. */
function MoreMenu({ links }: { links: QuickLink[] }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const reveal = () => setOpen(true);
    el.addEventListener("endgame:reveal", reveal);
    return () => el.removeEventListener("endgame:reveal", reveal);
  }, []);
  // Placed before it is painted, and again whenever the page under it scrolls or the window changes size.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const t = trigger.current?.getBoundingClientRect();
      // Never over the shell's sticky header: flipped up, it ends under it.
      const ceiling = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      if (t) setPlace(placeUnder(t, panel.current?.scrollHeight ?? 0, ceiling));
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, links.length]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const list = (
    <div
      ref={panel}
      id={id}
      data-fold-body=""
      data-more-menu=""
      data-above={place?.above || undefined}
      hidden={!open}
      style={place ? { position: "fixed", top: place.top, right: place.right, maxHeight: place.maxHeight, marginTop: 0 } : { position: "fixed", top: 0, right: 0, marginTop: 0 }}
      className={cn(MENU, "min-w-60")}
    >
      <ul className="flex flex-col">
        {links.map((l) => (
          <li key={l.key}>
            <Link href={l.href} onClick={() => setOpen(false)} className={MENU_ITEM}>
              <Icon name={l.icon} className="size-4" />
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div ref={root} className="ml-auto shrink-0">
      <button ref={trigger} type="button" data-more-trigger="" aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)} className={cn(ITEM, open && "bg-ground")}>
        More
        <ChevronDown aria-hidden className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      {typeof document === "undefined" ? list : createPortal(list, document.body)}
    </div>
  );
}

function PhoneLinks({ links, name, atTop, className }: { links: QuickLink[]; name: string; atTop: boolean; className?: string }) {
  const list = (
    <ul className="flex flex-col divide-y rounded-md border bg-surface">
      {links.map((l) => (
        <li key={l.key}>
          <Link href={l.href} className="flex min-h-touch items-center gap-3 px-4 py-2 text-ink">
            <Icon name={l.icon} className="size-4 text-ink-muted" />
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
  if (atTop) return <HiddenUntilAsked className={className}>{list}</HiddenUntilAsked>;
  return (
    <nav aria-label="Manage" className={className}>
      <Disclosure title={`Pages for ${name}`} summary={links.map((l) => l.label).join(" · ")}>
        {list}
      </Disclosure>
    </nav>
  );
}

/** Not drawn — the More sheet holds the same pages — until a lesson points at one of them. */
function HiddenUntilAsked({ className, children }: { className?: string; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const reveal = () => setShown(true);
    el.addEventListener("endgame:reveal", reveal);
    return () => el.removeEventListener("endgame:reveal", reveal);
  }, []);
  return (
    <nav aria-label="Manage" className={cn(!shown && "hidden", className)}>
      <div ref={box} data-fold-body="" hidden={!shown}>
        {children}
      </div>
    </nav>
  );
}
