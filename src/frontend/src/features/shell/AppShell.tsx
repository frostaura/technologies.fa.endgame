import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Ellipsis, MessageCircle } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { Popover } from "@/components/ui/popover";
import { useMinWidth, useViewport, useWideHeader } from "@/lib/useViewport";
import { breakpoints, layout } from "@/lib/tokens";
import { Link } from "@/components/Link";
import { Icon } from "@/components/Icon";
import { navigate, paths, useLocation } from "@/lib/router";
import { Loading, Skeleton } from "@/components/states";
import { cn } from "@/lib/utils";
import { useFitsScreen } from "@/components/ui/page";
import { conversationTrail, crumbShort, normaliseCrumbs, scopeTrail, trailFromScope, type Place } from "./crumbs";
import { useAppDispatch } from "@/store";
import { selected } from "@/store/uiSlice";
import { highestGrant } from "@/lib/roles";
import { useActiveOrganisation, useActiveTree } from "@/lib/useActiveOrganisation";
import { useGetMeQuery } from "@/store/api";
import type { Tree } from "@/store/types";
import type { Selection } from "@/store/uiSlice";
import { busyHere } from "../home/busyModel";
import { CollapsedRail } from "../home/CollapsedRail";
import { GodModeBand } from "./GodModeBand";
import { NotificationsBell } from "./NotificationsBell";
import { OrganisationSwitcher } from "@/features/account/OrganisationSwitcher";
import { MorePages, PhoneHeader, PhoneNav } from "./PhoneShell";
import { barless } from "./phoneModel";
import { AccountMenu, CreditsPill, ModeToggle, SignOut, SystemLink } from "./shellControls";
import { TalkIcon, TalkInSheet } from "./talk";
import { DockLayoutContext, useDockState } from "../conversation/dockLayout";
import { askToOpenTalkOnArrival, ShellTalkContext, takeOpenTalkOnArrival } from "./talkContext";

export interface Crumb {
  label: string;
  /** A short name for the header and the trail, when the label is a long title (a run named for its whole idea). */
  short?: string;
  href?: string;
  /** Instead of a link: select this level in place (the home screen's breadcrumb). */
  onSelect?: () => void;
  /** The place in the tree this step IS (`org/division/project/app`), when it is one rather than a page: set by `scopeTrail`. */
  place?: string;
}

/** The conversation a screen holds beside it on a desktop, and in a sheet on a phone or a tablet. */
export interface ShellConversation {
  /** What the button that opens it says: "Talk to {the level}". */
  label: string;
  content: ReactNode;
}

/**
 * The console frame, as drawn: the mark, where you are, the mode toggle and the balance. The page
 * below is full width; each screen decides its own columns.
 *
 * Three layouts, by the width of the console's own viewport (`useViewport`), and one conversation
 * placement each (ARCH-012) for the pages that have one (`talk`):
 * - desktop: the header bar, the page column (capped and centred, its side cards beside or under the
 *   page), and the conversation docked at the window's right edge, full height under the header;
 * - tablet: the same header, the side panel under the page, and the conversation in a drawer from
 *   the right, opened from the header's icon;
 * - phone: a one-row header (where you are, in full, with the way up), the bottom bar (Home, Talk,
 *   Alerts, Credits, More), and the conversation in a full-screen sheet. The mode, the organisation
 *   and signing out are under More.
 */
/** Whether the page column has drawn its title (its h1) yet, for the address it is on. */
function usePageTitled(pathname: string): boolean {
  const [titled, setTitled] = useState(false);
  useEffect(() => {
    // Watched only until the title is there: a page streaming a conversation is not read on every change.
    let watch: MutationObserver | null = null;
    const check = () => {
      const found = !!document.querySelector("main h1");
      setTitled(found);
      if (found) watch?.disconnect();
    };
    check();
    if (typeof MutationObserver === "undefined" || document.querySelector("main h1")) return;
    watch = new MutationObserver(check);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch?.disconnect();
  }, [pathname]);
  return titled;
}

/** The pages that hold a conversation beside them (ARCH-012): the org chart, a run, an app, an idea, an employee. */
const TALK_PAGES = /^\/(?:$|runs\/|apps\/|ideas\/|employees\/)/;

/**
 * `scope`: the place in the tree the page is about (`org/division/project/app`). Given it, the shell builds the trail
 * itself — the organisation, every level down to the scope by name, each linked to its page under Manage — and the
 * page's `crumbs` are only what it adds below (console-desktop 6 #9, #19, #28). Without it, the page's crumbs as given.
 */
export function AppShell({ crumbs, scope, aside, talk, children }: { crumbs: Crumb[]; scope?: string | null; aside?: ReactNode; talk?: ShellConversation; children: ReactNode }) {
  const { data: me, isLoading: meLoading } = useGetMeQuery(undefined);
  // Signed in, or still finding out: the pane's column is held from the first paint either way, so a desktop page never
  // reflows narrower the moment the person is known (conversation #42, at 1,280 and 1,512).
  const maybeSignedIn = !!me || meLoading;
  // The balance and the bell are the organisation's being shown: in God mode, the one entered.
  const active = useActiveOrganisation();
  const org = active.organisation;
  // Someone whose roles all sit below the organisation reads the balance at their own level, as the
  // Credits page does: it is still the organisation's balance, and the read is one they may make.
  const creditsScope = org && !active.entered && active.role === null ? (highestGrant(me?.memberships ?? [], org.slug)?.scope ?? org.slug) : org?.slug;
  const viewport = useViewport();
  const phone = viewport === "phone";
  const tablet = viewport === "tablet";
  // A phone and a tablet draw the conversation in the shell's sheet; a desktop docks it.
  const compact = phone || tablet;
  const wideHeader = useWideHeader();
  // From 2xl (1,536) the trail sits in the header's row; below it, on a row of its own. One trail either way. At 1,280 the
  // mode switch, the balance and the controls left the trail about 330 px, and a long place's trail was cut to almost
  // nothing (console-desktop 5 #5 and #6, round four #46): it has the window's width on its own row until 1,536.
  const trailInRow = useMinWidth(breakpoints["2xl"]);

  // The conversation's sheet. "Talk" pressed on a page with none: home opens its conversation as it arrives.
  const [arrivedForTalk] = useState(takeOpenTalkOnArrival);
  const [talkChosen, setTalkOpen] = useState<boolean | null>(null);
  const [talkTarget, setTalkTarget] = useState<HTMLElement | null>(null);
  const openTalk = useCallback(() => setTalkOpen(true), []);
  const closeTalk = useCallback(() => setTalkOpen(false), []);
  const talkLabel = talk?.label ?? null;
  // Something in the conversation asked to be shown (the academy pointing into it): open its sheet.
  useEffect(() => {
    if (!talkTarget) return;
    const reveal = () => setTalkOpen(true);
    talkTarget.addEventListener("endgame:reveal", reveal);
    return () => talkTarget.removeEventListener("endgame:reveal", reveal);
  }, [talkTarget]);
  const talkOpen = talkChosen ?? (arrivedForTalk && compact && talkLabel !== null);
  // A tablet's way to every page the bar does not name: the phone's More, opened from the header (console-small 6 #10).
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // Whether an answer waits in the page's conversation: its dock says so, and Talk's icon carries the dot (conversation 12).
  const [talkWaiting, setTalkWaiting] = useState(false);
  const shell = useMemo(() => ({ compact, target: talkTarget, label: talkLabel, open: openTalk, setWaiting: setTalkWaiting }), [compact, talkTarget, talkLabel, openTalk]);

  // A desktop docks the conversation at the window's right edge, full height under a header that stays put (ARCH-012).
  // A page that also has side cards keeps them in the page column: beside the page from 3xl, under it below that.
  // A page that holds a conversation (the org chart, a run, an app, an idea, an employee) has its pane's column from the
  // first paint, with a skeleton in it while the page reads what it needs, so nothing reflows 416 px narrower once the
  // conversation arrives (conversation 5 #10).
  // The reservation lasts while the page is still reading (no title yet): a page that turns out to hold no conversation
  // (a contractor, a run that is not there) gives the column back once its title is drawn, never a skeleton for good.
  const { pathname } = useLocation();
  const titled = usePageTitled(pathname);
  const bare = phone && barless(pathname);
  const awaitsTalk = viewport === "desktop" && !talk && maybeSignedIn && !titled && TALK_PAGES.test(pathname);
  const docked = viewport === "desktop" && (!!talk || awaitsTalk);
  const dock = useDockState(me?.user.id ?? null);
  // The header stays put on a tablet and a desktop on EVERY page, not only beside the docked pane (real-stack 1): the
  // balance, the bell and the way out are always in reach, and a page never scrolls them away while a pane stays. Its
  // height is the page's scroll padding, so whatever a page scrolls into view (an add form, a confirmation) lands under it.
  const sticky = !phone;
  const chrome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chrome.current;
    const root = document.documentElement;
    if (!sticky || !el) return;
    const measure = () => {
      const h = `${el.getBoundingClientRect().height}px`;
      root.style.setProperty("--shell-chrome", h);
      root.style.scrollPaddingTop = h;
    };
    measure();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    sizes?.observe(el);
    return () => {
      sizes?.disconnect();
      root.style.removeProperty("--shell-chrome");
      root.style.scrollPaddingTop = "";
    };
  }, [sticky]);

  // Every page's trail starts at the organisation and never names the same place twice in a row.
  const home = org && active.entered ? paths.homeOf(org.slug) : paths.home();
  // Read only for a page that names its scope: the pages that do already read the tree, so this is the same cached read.
  const tree = useActiveTree({ skip: !scope });
  // The organisation's tree for the rail a page with no conversation keeps (who is at work there): the same cached read.
  const orgTree = useActiveTree({ skip: !org || viewport !== "desktop" || !!talk });
  // A scope in another organisation the person belongs to (an app of their second organisation) starts the trail at THAT
  // organisation, by its name, never at the one the switcher is on.
  const scopeOrg = scope?.split("/")[0];
  const otherOrg = scopeOrg && org && scopeOrg !== org.slug ? me?.memberships.find((m) => m.organisationSlug === scopeOrg) : undefined;
  const orgCrumb = otherOrg && scopeOrg ? { label: otherOrg.organisationName, href: paths.homeOf(scopeOrg) } : org ? { label: org.name, href: home } : null;
  // Each level of the trail opens its OWN page (console-desktop 8 #13): an app its page; a division or a project the org
  // chart with that level chosen — never Manage, whose own trail is these levels with "Manage" after them.
  const dispatch = useAppDispatch();
  const toPlace = (_: string, place: Place): Pick<Crumb, "href" | "onSelect"> =>
    place.level === "app" && place.appId
      ? { href: paths.app(place.appId) }
      : // A link to the org chart (a real address: opened in a new tab it still lands there), choosing the level as it goes.
        { href: home, onSelect: () => void dispatch(selected({ scope: place.path, kind: place.level, trail: place.names })) };
  const given = scope ? trailFromScope(orgCrumb, scopeTrail(tree.data, scope, toPlace), crumbs) : crumbs;
  const trail = normaliseCrumbs(given, orgCrumb);
  const pageTrail = normaliseCrumbs(given, orgCrumb, true);
  // The conversation filling the page: the trail names it, and the place it is about leads back to the page.
  const linkedTrail = docked && dock.full ? conversationTrail(pageTrail, () => dock.setFull(false)) : pageTrail;
  // Beside the docked pane the page's side cards sit beside the page only from 3xl; collapsed to its rail, from lg.
  const besideFrom = !docked || dock.collapsed ? "lg" : "3xl";

  return (
    <ShellTalkContext.Provider value={shell}>
      {/*
        A phone on its side (`rail:`): the bar becomes a rail at the left, and the page is one full-width column beside it.
        While a field is typed into the rail stays, and so does its gutter: the page never jumps sideways (console-small 6 #1).
      */}
      {/*
        A page with an action bar of its own (a new idea, `barless`): the bottom bar steps aside on a phone, and the bar's
        room (`--nav-safe`) drops to the safe area, so the page's action bar docks to the screen's foot (console-small #40).
      */}
      <div
        data-shell={viewport}
        data-barless={bare ? "" : undefined}
        style={bare ? ({ "--nav-safe": layout.safe.bottom } as CSSProperties) : undefined}
        className={cn("flex min-h-dvh flex-col", phone && "pb-nav-safe rail:pb-0 rail:pl-rail")}
      >
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-xs focus:bg-surface focus:px-4 focus:py-2">
          Skip to the content
        </a>
        <div ref={chrome} className={sticky ? "sticky top-0 z-30" : "contents"}>
        {me?.isOperator && <GodModeBand />}
        {phone ? (
          <PhoneHeader crumbs={trail} signedIn={!!me} />
        ) : (
          <header className="border-b bg-surface">
            {/*
              Tablet and desktop: one bar that never wraps — the mark, where you are (on its own row below xl),
              and the controls, every one 44px. From hd (1,100) the mode switch and Sign out sit in the bar;
              below it they are in the account menu. The organisation switcher is always in the bar, and the
              set of icons is the same on every page. The bar (and the trail's row under it) runs the window's
              whole width on every page, with or without the docked pane, so the mark and the controls never move
              sideways between pages; only the page column below is capped.
            */}
            <div className="flex w-full flex-nowrap items-center gap-2 px-4 py-3 sm:px-8 xl:gap-3">
              <Link href={paths.home()} aria-label="Endgame home" className="-ml-2 flex min-h-touch min-w-touch shrink-0 items-center gap-2.5 rounded-xs px-2 text-ink">
                <img src="/brand/endgame-mark.svg" alt="" width={30} height={30} className="size-8" />
                <span className={cn("font-display text-lg font-bold tracking-tight", trail.length > 0 && "hidden xl:inline")}>Endgame</span>
              </Link>
              {trail.length > 0 && trailInRow && (
                <div className="flex min-w-0 flex-1">
                  <Breadcrumb crumbs={linkedTrail} />
                </div>
              )}
              <div className="ml-auto flex min-w-0 shrink items-center justify-end gap-2 xl:gap-3">
                {wideHeader && <ModeToggle />}
                {me && <OrganisationSwitcher compact className="min-w-0 max-w-56 shrink" />}
                {creditsScope && <CreditsPill scope={creditsScope} />}
                {/* With no organisation there is no conversation anywhere: "Talk" went to a home with none (the controls sweep). */}
                {tablet && (talkLabel || org) && <TalkHere label={talkLabel} open={talkOpen} onOpen={openTalk} home={home} waiting={talkWaiting && !!talkLabel} />}
                {org && <NotificationsBell organisation={org.slug} />}
                {tablet && me && (
                  <button
                    ref={menuTrigger}
                    type="button"
                    onClick={() => setMenuOpen((x) => !x)}
                    aria-label="Menu: every page"
                    title="Menu: every page"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    aria-controls={menuId}
                    data-tablet-menu=""
                    className="flex size-11 shrink-0 items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink"
                  >
                    <Ellipsis aria-hidden className="size-5" />
                  </button>
                )}
                {wideHeader && <SystemLink />}
                {me &&
                  (wideHeader ? (
                    <>
                      <Link href={paths.account()} aria-label="Your account" title="Your account" className="flex size-11 shrink-0 items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink">
                        <Icon name="employee" className="size-5" />
                      </Link>
                      <SignOut compact />
                    </>
                  ) : (
                    <AccountMenu />
                  ))}
              </div>
            </div>
            {trail.length > 0 && !trailInRow && (
              <div className="flex w-full px-4 pb-2.5 sm:px-8">
                <Breadcrumb crumbs={linkedTrail} />
              </div>
            )}
          </header>
        )}
        </div>
        {/* The device's safe area (a notch, in landscape) is kept clear of the page, outside its own gutter. */}
        <div className="flex w-full flex-1 flex-col pl-safe-l pr-safe-r lg:flex-row rail:pl-0">
          {/*
            The page column, capped and centred in the room the pane leaves; the pane itself is docked to the window's
            right edge at every width. Inside the page column, a page's side cards sit beside the page from 3xl (1,600 px:
            the page keeps at least 640 px beside a wide pane and the cards) and under it below that; with the pane
            collapsed they go beside the page from lg, as on any other page.
          */}
          <div data-page-frame="" className={cn("flex min-w-0 flex-1 flex-col", docked && dock.full && "hidden")}>
            {/*
              The page column runs the window's width, at the header's own gutters, at every width: never a column capped
              and centred under a header that spans the window (console-desktop 5 #4, round four #22). A page keeps its
              words at a readable measure itself (max-w-prose) and uses the room with its own columns.
            */}
            <div data-page-column="" className={cn("flex w-full min-w-0 flex-1 flex-col", besideFrom === "lg" ? "lg:flex-row" : "3xl:flex-row")}>
              {/*
                Where the side cards sit UNDER the page (below lg; below 3xl beside the open pane), the page ends with its
                content, so a short page leaves no dead band above them (console-small 45). With nothing under it, it fills
                the frame (a page that centres itself, such as "not found").
              */}
              <main
                id="main"
                tabIndex={-1}
                className={cn(
                  "page-column flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 outline-none max-sm:gap-5 max-sm:py-5 sm:px-8 sm:py-8 lg:py-10 rail:gap-4 rail:px-5 rail:py-4",
                  aside && "max-lg:flex-none",
                  aside && besideFrom === "3xl" && "lg:max-3xl:flex-none",
                )}
              >
                {children}
              </main>
              {aside && (
                <SidePanel beside={besideFrom} below={docked && !dock.collapsed}>
                  {aside}
                </SidePanel>
              )}
            </div>
          </div>
          {awaitsTalk && (
            <aside
              aria-label="Conversation pane"
              aria-busy="true"
              data-dock="reserved"
              className={cn("sticky top-chrome z-20 flex h-dock shrink-0 flex-col self-start border-l bg-surface", dock.collapsed ? "w-dock-rail" : dock.wide ? "w-dock-wide 4xl:w-dock-xwide" : "w-dock")}
            >
              {!dock.collapsed && (
                <Loading label="Loading the conversation" className="flex flex-col gap-3 p-5">
                  <Skeleton className="h-10 rounded-xs" />
                  <Skeleton className="h-24 rounded-md" />
                  <Skeleton className="h-16 rounded-md" />
                </Loading>
              )}
            </aside>
          )}
          {/*
            A page with no conversation of its own keeps the pane's collapsed rail (console-desktop 6 #37): the page column is
            the same width as beside a collapsed pane, so moving between pages never jumps sideways, and the conversation is
            one press away — the organisation's, opened on the org chart.
          */}
          {/* With no organisation (a first run, someone not invited) there is no conversation to open: no rail (desktop 7 #44). */}
          {viewport === "desktop" && !docked && maybeSignedIn && (meLoading || !!org) && (
            <aside aria-label="Conversation pane" data-dock="rail-only" className="sticky top-chrome z-20 flex h-dock w-dock-rail shrink-0 flex-col self-start border-l bg-surface">
              {/* The same rail a collapsed pane draws (desktop #32): the organisation's avatar, the chat mark, "Talk to {org}" and
                  who is at work — pressed, the org chart's conversation opens. Until the organisation is known, the plain rail. */}
              {org && orgTree.data?.organisation ? (
                <CollapsedRail
                  selection={orgSelection(orgTree.data)}
                  name={orgTree.data.organisation.name}
                  live={false}
                  busy={busyHere(orgTree.data, orgSelection(orgTree.data)).length}
                  runIds={NO_RUNS}
                  onOpen={() => {
                    askToOpenTalkOnArrival();
                    navigate(home);
                  }}
                />
              ) : (
              <button
                type="button"
                onClick={() => {
                  askToOpenTalkOnArrival();
                  navigate(home);
                }}
                aria-label="Talk: open the conversation on the org chart"
                title="Talk: open the conversation on the org chart"
                className="flex h-full w-full flex-col items-center gap-3 py-4 text-ink-muted hover:bg-ground hover:text-ink"
              >
                <MessageCircle aria-hidden className="size-5 text-primary" />
                <span className="text-vertical whitespace-nowrap text-sm font-semibold text-ink">Talk</span>
              </button>
              )}
            </aside>
          )}
          {docked && talk && (
            <DockLayoutContext.Provider value={dock}>
              <aside
                aria-label="Conversation pane"
                data-dock={dock.full ? "full" : dock.collapsed ? "collapsed" : dock.wide ? "wide" : "narrow"}
                className={cn(
                  "sticky top-chrome z-20 flex h-dock shrink-0 flex-col self-start bg-surface",
                  dock.full ? "flex-1" : "border-l",
                  dock.full ? "" : dock.collapsed ? "w-dock-rail" : dock.wide ? "w-dock-wide 4xl:w-dock-xwide" : "w-dock",
                )}
              >
                {talk.content}
              </aside>
            </DockLayoutContext.Provider>
          )}
        </div>
        {compact && talk && <TalkInSheet>{talk.content}</TalkInSheet>}
        {compact && (
          // A phone: the whole screen. A tablet: a drawer from the right, the page still in sight behind it.
          <Sheet open={talkOpen} onClose={closeTalk} title={talkLabel ?? "Conversation"} side={phone ? "full" : "side"} keepMounted hideTitle fill testId="talk-sheet">
            <div ref={setTalkTarget} data-talk-target="" className="flex h-full min-h-0 flex-col" />
          </Sheet>
        )}
        {tablet && (
          <Popover id={menuId} anchor={menuTrigger} open={menuOpen} onClose={closeMenu} aria-label="Menu: every page" className="w-80 p-3">
            <MorePages onClose={closeMenu} />
          </Popover>
        )}
        {phone && <PhoneNav creditsScope={creditsScope ?? null} talkLabel={talkLabel} talkOpen={talkOpen} onTalk={openTalk} waiting={talkWaiting && !!talkLabel} />}
      </div>
    </ShellTalkContext.Provider>
  );
}

/**
 * The side panel: a column of cards (`SideCard`), each ending with its content, beside the page from
 * `lg` up and wider from `3xl`. While the column fits the screen it stays in view as the page scrolls;
 * a column taller than the screen scrolls with the page, so nothing in it is ever out of reach. On a
 * tablet the cards sit under the page, two across.
 */
function SidePanel({ children, beside = "lg", below = false }: { children: ReactNode; beside?: "lg" | "3xl"; below?: boolean }) {
  const { ref, fits } = useFitsScreen<HTMLDivElement>();
  return (
    <aside
      aria-label="Beside this page"
      className={cn(
        "min-w-0 px-4 pb-8 sm:px-8 rail:px-5",
        beside === "lg" ? "lg:w-aside lg:shrink-0 lg:py-10 lg:pl-0 3xl:w-aside-wide" : "3xl:w-aside-wide 3xl:shrink-0 3xl:py-10 3xl:pl-0",
      )}
    >
      <div ref={ref} data-side-panel="" className={cn(
          // A tablet, and a phone on its side (one full-width column beside the rail): the cards under the page, two across.
          "flex flex-col gap-5 md:max-lg:grid md:max-lg:grid-cols-2 md:max-lg:items-start rail:gap-4",
          // Under the page beside the docked conversation (lg to 3xl): two across, as on a tablet.
          beside === "3xl" && "lg:max-3xl:grid lg:max-3xl:grid-cols-2 lg:max-3xl:items-start",
          // Every block a page puts here is drawn as a card that ends with its content.
          "[&>*]:min-w-0 [&>*]:rounded-md [&>*]:border [&>*]:bg-surface [&>*]:p-5 [&>*]:shadow-card max-sm:[&>*]:p-4",
          // A fold is its own card: no padding around it. A lone card under the page takes the whole row.
          "[&>[data-fold]]:!p-0 [&>*:only-child]:col-span-full",
          // A fieldset's legend would sit on the card's edge: it is the card's title instead.
          "[&>fieldset>legend]:float-left [&>fieldset>legend]:mb-3 [&>fieldset>legend]:w-full [&>fieldset>legend+*]:clear-both",
          // Stuck under the sticky header, with the page's own 24 px of air above it (the padding the margin gives back).
          fits && (below ? "3xl:sticky 3xl:top-chrome 3xl:-mt-6 3xl:pt-6" : beside === "lg" ? "lg:sticky lg:top-chrome lg:-mt-6 lg:pt-6" : "3xl:sticky 3xl:top-chrome 3xl:-mt-6 3xl:pt-6"),
        )}>
        {children}
      </div>
    </aside>
  );
}


/**
 * A tablet's "Talk": opens the conversation's drawer from the right, its message box ready. On a page with no
 * conversation it goes to the org chart and opens its conversation there, as the phone's bar does — so the
 * header's icons are the same on every page.
 */
function TalkHere({ label, open, onOpen, home, waiting = false }: { label: string | null; open: boolean; onOpen: () => void; home: string; waiting?: boolean }) {
  const go = () => {
    if (label) {
      onOpen();
      return;
    }
    askToOpenTalkOnArrival();
    navigate(home);
  };
  const name = `${label ?? "Talk: open the conversation on the org chart"}${waiting ? ", an answer is waiting for you" : ""}`;
  return (
    // An icon, as the bell beside it is: the bar has no room for another word on a tablet.
    <button
      type="button"
      onClick={go}
      aria-label={name}
      title={name}
      aria-haspopup={label ? "dialog" : undefined}
      aria-expanded={label ? open : undefined}
      className="flex size-11 shrink-0 items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink"
    >
      <TalkIcon waiting={waiting} />
    </button>
  );
}

/**
 * The current place, in ink. Where the row is short the trail cuts it first (it is the h1 in full), and then its whole
 * name is its tooltip — measured, so a cut by CSS is never a name half-read with nothing to hover (desktop 7).
 */
function LastCrumb({ label, whole }: { label: string; whole: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setCut(el.scrollWidth > el.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [label]);
  return (
    <span ref={ref} data-last-crumb="" aria-current="page" title={cut || label !== whole ? whole : undefined} className="min-w-0 truncate font-medium text-ink">
      {label}
    </span>
  );
}

export function Breadcrumb({ crumbs }: { crumbs: Crumb[] }) {
  // On a phone only the last two steps show, after an ellipsis, so the header stays two rows.
  const firstShownOnPhone = Math.max(0, crumbs.length - 2);
  return (
    <nav aria-label="Where you are" className="min-w-0 flex-1">
      {/* ONE height whatever the trail holds (console-desktop 7 #3, real-stack 7 #38: choosing a division put a 44 px button
          in it and the sticky header grew 24 px). A step's thumb-sized target on touch overhangs the row, never grows it. */}
      <ol data-trail="" className="flex h-5 min-w-0 items-center gap-2 text-ink-muted">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          const middle = i > 0 && !last;
          // A step is a name, not a paragraph: a run titled with its whole idea is cut to a line.
          const label = crumbShort(crumb, 48);
          return (
            <li
              key={`${i}-${crumb.label}`}
              title={label !== crumb.label || middle ? crumb.label : undefined}
              className={cn(
                "min-w-0 items-center gap-2",
                i < firstShownOnPhone ? "hidden sm:flex" : "flex",
                // Off a phone the row is one line. The organisation keeps its words. Where the row is short, the
                // current place gives way first (it is the h1 in full), down to a few words; only then do the places
                // between shorten, each to an ellipsis and never to nothing (console-desktop 5 #6: at 1280 a middle
                // step drawn at basis 0 took no room at all beside a long last one, "<Org> / / A spoiler-safe…").
                i === 0 && !last && "sm:shrink-0",
                middle && "sm:min-w-12 sm:shrink-[0.01]",
                last && i > 0 && "sm:min-w-24 sm:shrink-[100]",
                // The steps hidden on a phone leave an ellipsis, drawn by CSS with empty alternative text so it is never read out.
                i === firstShownOnPhone && i > 0 && "before:shrink-0 before:[content:'…_/'_/_''] sm:before:[content:none]",
              )}
            >
              {i > 0 && <span aria-hidden className={cn("shrink-0 text-ink-muted", i === firstShownOnPhone && "hidden sm:inline")}>/</span>}
              {crumb.onSelect && !crumb.href && !last ? (
                <button type="button" onClick={crumb.onSelect} className="min-w-0 truncate rounded-xs text-primary-link hover:text-primary-hover touch:min-h-touch touch:leading-touch">
                  {label}
                </button>
              ) : crumb.href && !last ? (
                <Link href={crumb.href} onClick={crumb.onSelect} className="min-w-0 truncate rounded-xs text-primary-link hover:text-primary-hover touch:min-h-touch touch:leading-touch">
                  {label}
                </Link>
              ) : last ? (
                <LastCrumb label={label} whole={crumb.label} />
              ) : (
                <span className="min-w-0 truncate">{label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** No run of its own: a page with no conversation has nothing that waits on an answer here. */
const NO_RUNS: string[] = [];

/** The organisation as the conversation's level: what the rail on a page with no conversation talks to. */
function orgSelection(tree: Tree): Selection {
  const org = tree.organisation;
  return { scope: org?.slug ?? "", kind: "organisation", trail: [org?.name ?? ""] };
}
