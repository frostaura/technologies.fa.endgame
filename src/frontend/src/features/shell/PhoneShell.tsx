import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { nowhereStore } from "@/lib/nowhere";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, House } from "lucide-react";
import { BottomNav, type NavItem } from "@/components/BottomNav";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Sheet } from "@/components/Sheet";
import type { IconName } from "@/components/iconNames";
import { MenuLink } from "@/components/MenuLink";
import { formatNumber } from "@/lib/format";
import { effectiveRole, highestGrant, roleRank } from "@/lib/roles";
import { matchRoute, navigate, paths, useLocation } from "@/lib/router";
import { chooseOrganisation, organisationsOf, useActiveOrganisation, useActiveTree, useOrganisationUnknown } from "@/lib/useActiveOrganisation";
import { placeLabel, placeOptions, type PlaceOption } from "@/lib/places";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store";
import { selected } from "@/store/uiSlice";
import { useGetCreditsQuery, useGetMeQuery } from "@/store/api";
import { OrganisationSwitcher } from "@/features/account/OrganisationSwitcher";
import { BellIcon } from "../notifications/NotificationFeed";
import { useUnread } from "../notifications/useUnread";
import type { Crumb } from "./AppShell";
import { crumbShort, placeLine, trailPlaces } from "./crumbs";
import type { Tree } from "@/store/types";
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
  // The sheet takes you anywhere in the tree, so it opens wherever there is somewhere to go: a level above, places below, or
  // another organisation of yours (final review T2: with two, the sheet offered only the one you were in).
  const tree = useActiveTree();
  const placesBelow = (tree.data?.divisions?.length ?? 0) > 0;
  const otherOrganisations = active.entered ? [] : organisationsOf(me.data).filter((o) => o.slug !== active.organisation?.slug);
  const herePlace = useHerePlace(tree.data);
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
        ) : above.length > 0 || placesBelow || otherOrganisations.length > 0 ? (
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
        <WhereYouAre crumbs={crumbs} tree={tree.data} here={herePlace} others={otherOrganisations} onDone={() => setTrail(false)} />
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

/**
 * The place the page on screen IS, when it is one: an app's page is that app; the org chart is the level chosen on it (the
 * organisation until one is). Any other page — Hiring, a run, a person — is a page, not a place: null.
 */
function useHerePlace(tree: Tree | undefined): string | null {
  const { pathname } = useLocation();
  const selection = useAppSelector((s) => s.ui.selection);
  const org = tree?.organisation;
  if (!org) return null;
  const route = matchRoute(pathname);
  if (route.name === "app") {
    for (const d of tree.divisions) for (const p of d.projects) for (const a of p.apps) if (a.id === route.id) return `${org.slug}/${d.slug}/${p.slug}/${a.slug}`;
    return null;
  }
  if (route.name !== "home") return null;
  if (!selection) return org.slug;
  return selection.kind === "employee" ? null : selection.scope;
}

const SHEET_ROW = "flex min-h-touch w-full items-center gap-3 rounded-xs py-2 text-left";

/**
 * "Where you are", the phone's one sheet for going anywhere (final review T1, T2): every place once — never the trail at
 * the top AND the same places again in the list below it. The page you are on, when it is a page rather than a place
 * (Hiring, a run), leads, with the pages above it in the trail and the place it is in under its name. Then every place of
 * the organisation, the one you are in marked and not a link. Then your other organisations, one press to change to.
 */
function WhereYouAre({ crumbs, tree, here, others, onDone }: { crumbs: Crumb[]; tree: Tree | undefined; here: string | null; others: { slug: string; name: string }[]; onDone: () => void }) {
  const places = tree?.organisation ? trailPlaces(tree, crumbs, here) : crumbs.map(() => null);
  const pages = crumbs.map((crumb, i) => ({ crumb, last: i === crumbs.length - 1 })).filter((_, i) => places[i] === null);
  const within = [...places].reverse().find((p) => p !== null) ?? null;
  const inside = within ? placeLine(tree, within) || tree?.organisation?.name || "" : "";
  return (
    <>
      {pages.length > 0 && (
        <nav aria-label="This page" className="pb-2">
          <ol className="flex flex-col">
            {pages.map(({ crumb, last }, i) => (
              <li key={`${i}-${crumb.label}`} className="border-b last:border-b-0">
                {!last && (crumb.href || crumb.onSelect) ? (
                  // One row style on every page (console-small 8 #6): dark words, a chevron to go there, a check on where you are.
                  <Step crumb={crumb} className={cn(SHEET_ROW, "font-medium text-ink hover:bg-ground")} onDone={onDone}>
                    <span className="min-w-0 flex-1 break-words">{crumb.label}</span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                  </Step>
                ) : (
                  <span aria-current={last ? "page" : undefined} className={cn(SHEET_ROW, last ? "font-semibold text-ink" : "text-ink")}>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="break-words">{crumb.label}</span>
                      {last && inside && <span className="text-sm font-normal text-ink-muted">In {inside}</span>}
                    </span>
                    {/* Where you are is marked by more than weight (console-small 7 #8). */}
                    {last && <Check aria-hidden data-here="" className="size-4 shrink-0 text-primary" />}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {/* Short, so it is in sight on a phone on its side before the tree's long list (final review T2: it sat under it). */}
      {others.length > 0 && (
        <nav aria-label="Your other organisations" className={cn("pb-3", pages.length > 0 && "mt-2 border-t pt-3")}>
          <h3 className="pb-1 text-sm font-semibold text-ink-muted">Your other organisations</h3>
          <ul className="flex flex-col">
            {others.map((o) => (
              <li key={o.slug}>
                <button
                  type="button"
                  data-place={o.slug}
                  onClick={() => {
                    chooseOrganisation(o.slug);
                    navigate(paths.home());
                    onDone();
                  }}
                  className={cn(SHEET_ROW, "font-medium text-ink hover:bg-ground")}
                >
                  <span className="min-w-0 flex-1 break-words">{o.name}</span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <TreePlaces tree={tree} here={here} onDone={onDone} first={pages.length === 0 && others.length === 0} />
    </>
  );
}

/**
 * Every place of the organisation, as rows: the organisation itself, then each division, project and app (`placeOptions`,
 * the one builder of lists of places). A division or a project opens the org chart with it chosen, an app its page. An app
 * named for its project is that project's row, as the trail says it once; an app named otherwise is a row of its own, and
 * a name two places share says which is which. The place you are in is marked and is not a link (final review T1).
 */
function TreePlaces({ tree, here, onDone, first }: { tree: Tree | undefined; here: string | null; onDone: () => void; first: boolean }) {
  const active = useActiveOrganisation();
  const dispatch = useAppDispatch();
  const org = tree?.organisation;
  if (!org || !tree) return null;
  const home = active.entered ? paths.homeOf(org.slug) : paths.home();
  const all = placeOptions(tree);
  const names = (scope: string) => all.filter((p) => scope === p.scope || scope.startsWith(`${p.scope}/`)).map((p) => p.name);
  // An app named for its project is that project's row (the trail names the two once, as one).
  const twinOf = (p: PlaceOption) => (p.kind === "project" ? all.find((x) => x.kind === "app" && x.scope.startsWith(`${p.scope}/`) && x.name === p.name) : undefined);
  const twins = new Set(all.map(twinOf).filter((x): x is PlaceOption => !!x));
  const shown = all.filter((p) => !twins.has(p));
  const rows = shown.map((p) => {
    // A name two rows share says which is which ("Court booking (app)").
    const shared = shown.some((x) => x !== p && x.name === p.name);
    const label = p.kind === "organisation" ? `The whole of ${p.name}` : shared ? placeLabel(p.name, p.kind) : p.name;
    const twin = twinOf(p);
    const current = here !== null && (here === p.scope || here === twin?.scope);
    const crumb: Crumb =
      p.kind === "app" && p.appId
        ? { label, href: paths.app(p.appId) }
        : { label, href: home, onSelect: () => void dispatch(selected({ scope: p.scope, kind: p.kind === "app" ? "project" : p.kind, trail: names(p.scope) })) };
    return { ...p, label, current, crumb };
  });
  return (
    <nav aria-label={`Everywhere in ${org.name}`} className={cn(!first && "mt-4 border-t pt-3")}>
      <h3 className="pb-1 text-sm font-semibold text-ink-muted">Everywhere in {org.name}</h3>
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.scope} className={cn(r.depth === 2 && "pl-4", r.depth === 3 && "pl-8")}>
            {r.current ? (
              <span aria-current="page" data-place={r.scope} className={cn(SHEET_ROW, "font-semibold text-ink")}>
                <span className="min-w-0 flex-1 break-words">{r.label}</span>
                <Check aria-hidden data-here="" className="size-4 shrink-0 text-primary" />
              </span>
            ) : (
              <Step crumb={r.crumb} place={r.scope} className={cn(SHEET_ROW, "hover:bg-ground", r.depth <= 1 ? "font-medium text-ink" : "text-ink")} onDone={onDone}>
                <span className="min-w-0 flex-1 break-words">{r.label}</span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
              </Step>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Step({ crumb, className, label, place, onDone, children }: { crumb: Crumb; className: string; label?: string; place?: string; onDone?: () => void; children: ReactNode }) {
  if (crumb.onSelect && !crumb.href)
    return (
      <button
        type="button"
        data-place={place}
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
      data-place={place}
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
  const { pathname } = useLocation();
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
  const tab = talkOpen || more || nowhere ? null : phoneTab(pathname);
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
                  {/* Every row one height, with a line under its name or without (console-small 7). The page you are on is
                      marked, not a link (final review T4). */}
                  <MenuLink href={p.href} defaultScope={scope} onClick={onClose} className="flex min-h-14 items-center gap-3 rounded-xs py-2 text-ink">
                    <Icon name={p.icon} tinted className="size-5" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-medium">{p.label}</span>
                      <span className="text-sm text-ink-muted">{p.note}</span>
                    </span>
                  </MenuLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <section aria-label="You" className="flex flex-col gap-3 rounded-md bg-ground p-4">
          {me.data && (
            <MenuLink href={paths.account()} onClick={onClose} className="flex min-h-touch items-center gap-3 rounded-xs">
              <Icon name="employee" tinted className="size-5" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">Your account</span>
                <span className="truncate text-sm text-ink-muted">{me.data.user.email}</span>
              </span>
            </MenuLink>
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
