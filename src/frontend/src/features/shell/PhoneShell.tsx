import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { nowhereStore } from "@/lib/nowhere";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, House } from "lucide-react";
import { BottomNav, type NavItem } from "@/components/BottomNav";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Sheet } from "@/components/Sheet";
import type { IconName } from "@/components/iconNames";
import { formatNumber } from "@/lib/format";
import { effectiveRole, highestGrant, roleRank } from "@/lib/roles";
import { navigate, paths, useLocation } from "@/lib/router";
import { useActiveOrganisation, useActiveTree, useOrganisationUnknown } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store";
import { selected } from "@/store/uiSlice";
import { useGetCreditsQuery, useGetMeQuery } from "@/store/api";
import { OrganisationSwitcher } from "@/features/account/OrganisationSwitcher";
import { BellIcon } from "../notifications/NotificationFeed";
import { useUnread } from "../notifications/useUnread";
import type { Crumb } from "./AppShell";
import { crumbShort } from "./crumbs";
import { isTypingField, phoneTab } from "./phoneModel";
import { ModeToggle, SignOut } from "./shellControls";
import { askToOpenTalkOnArrival } from "./talkContext";
import { TalkIcon } from "./talk";

/**
 * The phone's header: one row. The way up a level (or the mark, at the top), where you are — the
 * place's name in full, the levels above it in small type over it — and your account. Tapping where
 * you are lists every level above, each one tap away.
 */
export function PhoneHeader({ crumbs, signedIn }: { crumbs: Crumb[]; signedIn: boolean }) {
  const [trail, setTrail] = useState(false);
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const { pathname } = useLocation();
  const scrolledAway = useTuckOnScroll();
  const typing = useTyping();
  // While a field is typed into, the header steps aside too, so the field keeps the room above the keyboard (console-small 3).
  const tucked = scrolledAway || typing;
  const { away, title } = useTitleScrolledAway();
  const here = crumbs[crumbs.length - 1];
  const above = crumbs.slice(0, -1);
  const parent = above[above.length - 1];
  // A page whose title IS the level above (the org chart, titled with the organisation's name, showing the whole organisation) keeps that
  // one name as it scrolls: never the organisation's name at the top and "Whole organisation" further down (console-small 5 #3).
  const titleAway = away && !(parent && title !== null && title.trim() === parent.label);
  // A page the bottom bar reaches in one tap (Alerts, Credits) is a top level of its own: no way "up" from it.
  const tab = pathname === paths.notifications() || pathname === paths.credits();
  const up = tab ? undefined : [...above].reverse().find((c) => c.href || c.onSelect);
  // One name, never the page's own title twice: the parent while the page's title is in view, then — once the
  // title has scrolled under the header — this place's short name.
  // At the top of the tree there is no level above: the header names where you are (the organisation), never "Endgame".
  const shown = titleAway || !parent ? (here ? crumbShort(here) : null) : crumbShort(parent);
  // The sheet takes you anywhere in the tree, so it opens wherever there is somewhere to go: a level above, or places below.
  const tree = useActiveTree();
  const placesBelow = (tree.data?.divisions?.length ?? 0) > 0;
  const titleBody = here && (
    <span data-phone-title={titleAway ? "here" : "parent"} className={cn("max-w-full truncate font-display text-base font-semibold leading-snug", titleAway ? "text-ink" : "text-ink-body")}>
      {shown ?? "Endgame"}
    </span>
  );
  return (
    // Sticky, and tucked away while the page is read downward: it comes back as soon as the person scrolls up.
    <header
      data-tucked={tucked || undefined}
      // Tucked, it slides up AND fades out, so wherever the bar sits (under the demo's strip, a notch) no slice of its
      // title is ever left showing at the top while a field is typed into (console-small 5 #1).
      // Typed into, it gives its room back too (console-small 6 #1: tucked by a transform, it left a 60 px empty band over
      // the field); scrolled away, it slides off and returns on any scroll up.
      className={cn(
        "sticky top-0 z-30 border-b bg-surface pl-safe-l pr-safe-r pt-safe-t transition duration-200 motion-reduce:transition-none",
        tucked && "pointer-events-none -translate-y-full opacity-0",
        typing && "hidden",
      )}
    >
      <div className="flex min-h-bar items-center gap-1 px-1.5 py-1 short:min-h-touch short:py-0">
        {up ? (
          <Step crumb={up} className="flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-xs text-ink hover:bg-ground" label={`Up to ${up.label}`}>
            <ChevronLeft aria-hidden className="size-6" />
          </Step>
        ) : (
          <Link href={paths.home()} aria-label="Endgame home" className="flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-xs">
            <img src="/brand/endgame-mark.svg" alt="" width={28} height={28} className="size-7" />
          </Link>
        )}
        {!here ? (
          <span className="flex-1 px-1 font-display text-lg font-bold tracking-tight">Endgame</span>
        ) : above.length > 0 || placesBelow ? (
          <button
            type="button"
            onClick={() => setTrail(true)}
            aria-haspopup="dialog"
            aria-label={`Where you are: ${crumbs.map((c) => c.label).join(", then ")}`}
            className="flex min-h-touch min-w-0 flex-1 items-center gap-1 rounded-xs px-1 text-left"
          >
            {/* It opens where you are (and, with two organisations, which one): a chevron says it is pressable (console-small 5 #2). */}
            <span className="flex min-w-0 flex-col items-start justify-center">{titleBody}</span>
            <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-muted" />
          </button>
        ) : (
          <div aria-current="page" className="flex min-h-touch min-w-0 flex-1 flex-col items-start justify-center px-1">
            {titleBody}
          </div>
        )}
        {/*
          A phone on its side folds God mode into this row as a chip (console-small 6 #6: the band and the header took 135 of
          390 px): the same red, the crown, and a tap to every organisation. Upright, the band above says it in full.
        */}
        {me.data?.isOperator && (
          <Link
            href={paths.operator()}
            aria-label={active.entered && active.organisation ? `God mode: inside ${active.organisation.name}, logged for its Owner. Every organisation` : "God mode: every organisation"}
            data-god-mode-chip=""
            className="hidden min-h-touch shrink-0 items-center gap-1.5 rounded-xs bg-attention-text px-2.5 text-xs font-semibold text-primary-ink rail:flex"
          >
            <Icon name="god-mode" className="size-4" />
            God mode
          </Link>
        )}
        {signedIn && (
          <Link href={paths.account()} aria-label="Your account" className="flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-xs text-ink-muted hover:text-ink">
            <Icon name="employee" className="size-5" />
          </Link>
        )}
      </div>
      <Sheet open={trail} onClose={() => setTrail(false)} title="Where you are">
        <nav aria-label="Where you are" className="pb-2">
          <ol className="flex flex-col">
            {crumbs.map((crumb, i) => {
              const last = i === crumbs.length - 1;
              const row = "flex min-h-touch w-full items-center gap-3 rounded-xs py-2 text-left";
              return (
                <li key={`${i}-${crumb.label}`} className="border-b last:border-b-0">
                  {!last && (crumb.href || crumb.onSelect) ? (
                    // One row style on every page (console-small 8 #6): dark words, a chevron to go there, a check on where you are.
                    <Step crumb={crumb} className={cn(row, "font-medium text-ink hover:bg-ground")} onDone={() => setTrail(false)}>
                      <span className="min-w-0 flex-1 break-words">{crumb.label}</span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                    </Step>
                  ) : (
                    <span aria-current={last ? "page" : undefined} className={cn(row, last ? "font-semibold text-ink" : "text-ink")}>
                      <span className="min-w-0 flex-1 break-words">{crumb.label}</span>
                      {/* Where you are is marked by more than weight (console-small 7 #8). */}
                      {last && <Check aria-hidden data-here="" className="size-4 shrink-0 text-primary" />}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
        {/* The rest of the tree, so this sheet can take you anywhere in it, not only up (real-stack 8 #13: on the org chart it
            listed the organisation twice and nothing else). */}
        <TreePlaces here={here?.label} onDone={() => setTrail(false)} />
        {/* With more than one organisation, this is where you change which one too (nothing is drawn with one). */}
        <OrganisationSwitcher stacked className="mt-4" />
      </Sheet>
    </header>
  );
}

/**
 * Whether a field on the page is being typed into (`isTypingField`): the phone's bar and header step aside for the
 * keyboard (console-small 3). The root carries `data-typing` (the bar hides on it) and `--nav-safe` drops to the safe
 * area, so a page's sticky action bar docks to the keyboard.
 */
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const check = () => setTyping(isTypingField(document.activeElement));
    // A press that takes the focus from a field (a form's "Not now" under it) is held until it has been released: the bar
    // and header coming back at the press moved the page under the finger, so the button it pressed was no longer under
    // it when the finger lifted, and the first tap did nothing (the controls sweep).
    let pressing = false;
    const down = () => {
      pressing = true;
    };
    const up = () => {
      pressing = false;
      window.setTimeout(check, 0);
    };
    // Focus moving from one field to the next passes through the body: read where it landed once it has.
    const later = () =>
      window.setTimeout(() => {
        if (!pressing) check();
      }, 0);
    // Into a field: at once. Out of one: after the press that moved the focus has finished — a tap's mouseup and click
    // follow its focus change in the same task, so redrawing at the focus change moved the button before its click.
    const enter = () => (isTypingField(document.activeElement) ? check() : later());
    document.addEventListener("focusin", enter);
    document.addEventListener("focusout", later);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("focusin", enter);
      document.removeEventListener("focusout", later);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      root.removeAttribute("data-typing");
      root.style.removeProperty("--nav-safe");
    };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (typing) {
      root.setAttribute("data-typing", "");
      root.style.setProperty("--nav-safe", "env(safe-area-inset-bottom, 0px)");
    } else {
      root.removeAttribute("data-typing");
      root.style.removeProperty("--nav-safe");
    }
  }, [typing]);
  return typing;
}

/**
 * Whether the header is tucked away: the page has been scrolled down past the header's own height and
 * the last move was down. Any move up, the top of the page, or a sheet opening brings it back.
 */
function useTuckOnScroll() {
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      // Near the top it is always there; any move up brings it back.
      if (y <= 80) {
        setTucked(false);
        last = y;
        return;
      }
      if (Math.abs(y - last) < 6) return;
      setTucked(y > last && !document.documentElement.hasAttribute("data-sheet-open"));
      last = y;
    };
    // A finger drawn down the screen asks to go back up: the header returns at once, even where the page cannot scroll
    // further (the top's bounce) or the browser holds its scroll events until a fling ends.
    let fingerY: number | null = null;
    const onTouchStart = (e: TouchEvent) => {
      fingerY = e.touches[0]?.clientY ?? null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (fingerY !== null && y !== undefined && y - fingerY > 12) setTucked(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, []);
  return tucked;
}

/**
 * Whether the page's own title (its h1) has scrolled up under the header. A page with no title counts as
 * scrolled, so the header names the place.
 */
function useTitleScrolledAway(): { away: boolean; title: string | null } {
  const { pathname, search } = useLocation();
  const [away, setAway] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    let watch: IntersectionObserver | null = null;
    let seen: Element | null = null;
    const attach = () => {
      const h1 = document.querySelector("main h1");
      setTitle(h1?.textContent ?? null);
      if (h1 === seen) return;
      seen = h1;
      watch?.disconnect();
      if (!h1) return setAway(true);
      if (typeof IntersectionObserver === "undefined") return setAway(false);
      watch = new IntersectionObserver(([e]) => setAway(!!e && !e.isIntersecting && e.boundingClientRect.top < 64), { rootMargin: "-64px 0px 0px 0px" });
      watch.observe(h1);
    };
    attach();
    const appear = typeof MutationObserver === "undefined" ? null : new MutationObserver(attach);
    const main = document.querySelector("main");
    if (main) appear?.observe(main, { childList: true, subtree: true });
    return () => {
      watch?.disconnect();
      appear?.disconnect();
    };
  }, [pathname, search]);
  return { away, title };
}

/** A level of where you are: a link to it, or — on the org chart — selecting it in place. */
/**
 * Every division, project and app of the organisation, as rows in the "Where you are" sheet: a division or a project opens
 * the org chart with it chosen, an app its page. The place you are on carries the check, as in the trail above it.
 */
function TreePlaces({ here, onDone }: { here?: string; onDone: () => void }) {
  const tree = useActiveTree();
  const active = useActiveOrganisation();
  const dispatch = useAppDispatch();
  const org = tree.data?.organisation;
  if (!org || !tree.data || tree.data.divisions.length === 0) return null;
  const home = active.entered ? paths.homeOf(org.slug) : paths.home();
  const choose = (scope: string, kind: "division" | "project", trail: string[]) => () => void dispatch(selected({ scope, kind, trail }));
  const rows: { key: string; label: string; depth: number; crumb: Crumb }[] = [];
  for (const d of tree.data.divisions) {
    const dScope = `${org.slug}/${d.slug}`;
    rows.push({ key: dScope, label: d.name, depth: 0, crumb: { label: d.name, href: home, onSelect: choose(dScope, "division", [org.name, d.name]) } });
    for (const p of d.projects) {
      const pScope = `${dScope}/${p.slug}`;
      rows.push({ key: pScope, label: p.name, depth: 1, crumb: { label: p.name, href: home, onSelect: choose(pScope, "project", [org.name, d.name, p.name]) } });
      for (const a of p.apps) if (a.name !== p.name) rows.push({ key: `${pScope}/${a.slug}`, label: a.name, depth: 2, crumb: { label: a.name, href: paths.app(a.id) } });
    }
  }
  return (
    <nav aria-label={`Everywhere in ${org.name}`} className="mt-4 border-t pt-3">
      <h3 className="pb-1 text-sm font-semibold text-ink-muted">Everywhere in {org.name}</h3>
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.key} className={cn(r.depth === 1 && "pl-4", r.depth === 2 && "pl-8")}>
            <Step crumb={r.crumb} className={cn("flex min-h-touch w-full items-center gap-3 rounded-xs py-2 text-left hover:bg-ground", r.depth === 0 ? "font-medium text-ink" : "text-ink")} onDone={onDone}>
              <span className="min-w-0 flex-1 break-words">{r.label}</span>
              {r.label === here ? <Check aria-hidden className="size-4 shrink-0 text-primary" /> : <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />}
            </Step>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Step({ crumb, className, label, onDone, children }: { crumb: Crumb; className: string; label?: string; onDone?: () => void; children: ReactNode }) {
  if (crumb.onSelect && !crumb.href)
    return (
      <button
        type="button"
        aria-label={label}
        className={className}
        onClick={() => {
          crumb.onSelect?.();
          onDone?.();
        }}
      >
        {children}
      </button>
    );
  return (
    <Link
      href={crumb.href ?? paths.home()}
      aria-label={label}
      className={className}
      onClick={() => {
        crumb.onSelect?.();
        onDone?.();
      }}
    >
      {children}
    </Link>
  );
}

/**
 * The phone's bottom bar: the org chart, the conversation, what is new, the balance and everything
 * else. "Talk" opens this page's conversation; a page without one goes to the org chart and opens its.
 */
export function PhoneNav({ creditsScope, talkLabel, talkOpen, onTalk, waiting = false }: { creditsScope: string | null; talkLabel: string | null; talkOpen: boolean; onTalk: () => void; waiting?: boolean }) {
  const { pathname, search } = useLocation();
  const active = useActiveOrganisation();
  const org = active.organisation;
  const [more, setMore] = useState(false);
  // While the organisation cannot be read, the bar's counts are greyed — no unread badge, the balance muted — rather than
  // contradict a page that says nothing is known until it loads (console-small 8 #8).
  const unknown = useOrganisationUnknown();
  const counted = useUnread(org?.slug ?? null);
  const unread = unknown ? null : counted;
  const credits = useGetCreditsQuery(creditsScope ?? "", { skip: !creditsScope, pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const home = org && active.entered ? paths.homeOf(org.slug) : paths.home();
  const balance = credits.data?.balance;
  // While a sheet is open (the conversation, More) that sheet is where you are; otherwise the page's own tab.
  const nowhere = useSyncExternalStore(nowhereStore.subscribe, nowhereStore.get, () => false);
  const tab = talkOpen || more || nowhere ? null : phoneTab(pathname, search);
  const items: NavItem[] = [
    { key: "home", label: "Home", icon: <House className="size-5" />, href: home, current: tab === "home" },
    // With no organisation (a fresh install, no role anywhere, an operator with none of their own) there is no
    // conversation to open: "Talk" took you to a home with none and did nothing (the controls sweep).
    ...(talkLabel || org
      ? [
          {
            key: "talk",
            label: "Talk",
            icon: <TalkIcon waiting={waiting} />,
            name: `${talkLabel ?? "Talk: open the conversation on the org chart"}${waiting ? ", an answer is waiting for you" : ""}`,
            current: talkOpen,
            onClick: () => {
              if (talkLabel) onTalk();
              else {
                askToOpenTalkOnArrival();
                navigate(home);
              }
            },
          },
        ]
      : []),
    ...(org
      ? [
          {
            key: "alerts",
            label: "Alerts",
            icon: <BellIcon unread={unread} />,
            href: paths.notifications(),
            name: unread ? `Alerts: ${unread} unread notifications` : "Alerts: notifications",
            current: tab === "alerts",
          },
        ]
      : []),
    ...(creditsScope
      ? [
          {
            key: "credits",
            // The tab is "Credits"; the balance stands in the icon's place, red only at a real limit. An organisation never
            // topped up has no balance to show: the icon, not a "0" that reads like a count.
            label: "Credits",
            ...(balance !== undefined && !credits.data?.neverToppedUp
              ? { figure: { text: compactNumber(balance), tone: unknown ? ("muted" as const) : credits.data && credits.data.available <= 0 ? ("bad" as const) : ("neutral" as const) } }
              : {}),
            icon: <Icon name="credits" className="size-5" />,
            href: paths.credits(),
            name: balance !== undefined ? `Credits: ${formatNumber(balance)} left` : credits.isError ? "Credits: the balance could not be read" : "Credits",
            current: tab === "credits",
          },
        ]
      : []),
    { key: "more", label: "More", icon: <Ellipsis className="size-5" />, name: "More: every page, your account and the mode", expanded: more, onClick: () => setMore(true), current: more || tab === "more" },
  ];
  return (
    <>
      <BottomNav items={items} />
      <MoreSheet open={more} onClose={() => setMore(false)} />
    </>
  );
}

/** A balance short enough for a bar's slot: "1,840", "12k", "−120". */
function compactNumber(n: number): string {
  return Math.abs(n) >= 10_000 ? `${n < 0 ? "\u2212" : ""}${Math.round(Math.abs(n) / 1000)}k` : formatNumber(n);
}

interface Destination {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  /** The line under its name: every row has one, so every row is one height (console-small 6 #7). */
  note: string;
}

/**
 * Everything the bar has no room for: the organisation's pages and System status first, then you — your account, the
 * mode, signing out. A tablet opens the same sheet from its header's "Menu" (console-small 6 #10: six pages were reachable
 * only from a strip at the foot of Home).
 */
export function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="More">
      <MorePages onClose={onClose} />
    </Sheet>
  );
}

/**
 * What More holds — the organisation's pages, then you — drawn in a phone's sheet ({@link MoreSheet}) and, on a tablet,
 * in a popover under the header's "Menu: every page" beside the account menu and the bell (console-small 7 #2: at 768 it
 * was a phone's full-width bottom sheet beside two small popovers).
 */
export function MorePages({ onClose }: { onClose: () => void }) {
  const me = useGetMeQuery(undefined);
  const active = useActiveOrganisation();
  const tree = useActiveTree();
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const org = active.organisation;
  // The organisation, or for someone granted only part of it, the highest level they hold.
  const scope = org ? (!active.entered && active.role === null ? (highestGrant(me.data?.memberships ?? [], org.slug)?.scope ?? org.slug) : org.slug) : null;
  const role = scope ? effectiveRole(tree.data, me.data, scope) : null;
  const admin = roleRank(role) >= roleRank("admin");
  const ownerOfOrganisation = org ? effectiveRole(tree.data, me.data, org.slug) === "owner" && !active.entered : false;
  const entered = active.entered ? org?.slug : undefined;
  const pages: Destination[] = scope
    ? [
        { key: "manage", label: "Manage the organisation", icon: "organisation", href: paths.manage(scope, entered), note: "Divisions, projects and apps" },
        { key: "hiring", label: "Hiring", icon: "contractors", href: paths.hires(scope), note: "Proposals and roles that recur" },
        { key: "autonomy", label: "Autonomy", icon: "plan", href: paths.autonomy(scope), note: "What runs without asking" },
        { key: "ideas", label: "Ideas from your portfolio", icon: "research", href: paths.suggestions(scope), note: "Suggested from what you run" },
        ...(admin ? [{ key: "people", label: "People", icon: "employee" as const, href: paths.people(scope), note: "Who can see and change what" }] : []),
        ...(admin ? [{ key: "secrets", label: "Secrets", icon: "secrets" as const, href: paths.secrets(scope), note: "Keys your apps read" }] : []),
        { key: "assistants", label: technical ? "MCP access" : "AI assistants", icon: "assistants", href: paths.assistants(), note: "Let your own AI tools in" },
        ...(ownerOfOrganisation ? [{ key: "operator-access", label: "Operator access", icon: "god-mode" as const, href: paths.operatorAccess(), note: "When FrostAura came in" }] : []),
      ]
    : [];
  if (me.data?.isOperator) pages.push({ key: "operator", label: "God mode", icon: "god-mode", href: paths.operator(), note: "Every organisation" });
  // "Is Endgame working?" in either mode: the one place a phone reaches it from.
  pages.push({ key: "system", label: "System status", icon: "health", href: paths.system(), note: technical ? "Every part, and whether it answers" : "Is Endgame working?" });
  return (
    <div className="flex flex-col gap-4">
        {/* Where to go first — the organisation's pages — then you: your account, the mode, signing out. */}
        {pages.length > 0 && (
          <nav aria-label="Pages">
            <ul className="flex flex-col">
              {pages.map((p) => (
                <li key={p.key} className="border-b last:border-b-0">
                  {/* Every row one height, with a line under its name or without (console-small 7). */}
                  <Link href={p.href} onClick={onClose} className="flex min-h-14 items-center gap-3 rounded-xs py-2 text-ink">
                    <Icon name={p.icon} tinted className="size-5" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{p.label}</span>
                      <span className="text-sm text-ink-muted">{p.note}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <section aria-label="You" className="flex flex-col gap-3 rounded-md bg-ground p-4">
          {me.data && (
            <Link href={paths.account()} onClick={onClose} className="flex min-h-touch items-center gap-3 rounded-xs">
              <Icon name="employee" tinted className="size-5" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">Your account</span>
                <span className="truncate text-sm text-ink-muted">{me.data.user.email}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
            </Link>
          )}
          <OrganisationSwitcher stacked />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Mode</span>
            <ModeToggle fill />
          </div>
          {me.data && <SignOut className={cn(buttonVariants({ variant: "secondary" }), "w-full")} />}
        </section>
    </div>
  );
}
