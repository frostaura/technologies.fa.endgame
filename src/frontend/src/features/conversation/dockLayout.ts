import { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";

/**
 * How the docked conversation is drawn on a desktop (ARCH-012): narrow or wide, open or collapsed
 * to a rail, or across the whole width. Width and collapsed are remembered per person on this
 * device — a convenience, never state anyone else reads — so it opens as they left it.
 */
export interface DockLayout {
  /** Wide, as drawn: a stored choice of wide holds only where the window is wide enough for it ({@link WIDER_FROM}). */
  wide: boolean;
  /** Whether "wider" is offered here: from {@link WIDER_FROM} it pushes the page aside; below it the page has no room to give, so it is not offered at all. */
  canWiden: boolean;
  /**
   * A window under {@link DRAWER_UNTIL}: the docked pane is its rail on every page, and opening it lays it over the page's
   * edge as a drawer with the page dimmed behind it, so the page keeps its whole width (console-small 1 and 53).
   */
  drawer: boolean;
  /** The drawer is open (a window under {@link DRAWER_UNTIL} only; never remembered, so every page opens with its rail). */
  drawerOpen: boolean;
  /** Collapsed to the rail, as the shell lays it out: always, under {@link DRAWER_UNTIL}, unless it is full width. */
  collapsed: boolean;
  /** Across the whole width, the page hidden behind it; not remembered, so the page is never lost. */
  full: boolean;
  setWide: (wide: boolean) => void;
  setCollapsed: (collapsed: boolean) => void;
  setFull: (full: boolean) => void;
}

export const DockLayoutContext = createContext<DockLayout | null>(null);

/** The dock's layout, where the conversation is docked; null on a tablet, a phone, or a page that places it inline. */
export function useDockLayout(): DockLayout | null {
  return useContext(DockLayoutContext);
}

const KEY = "endgame.dock";

/** The viewport width from which the pane opens wide until someone chooses. */
export const WIDE_FROM = 1880;

/** The narrowest window that offers the wide pane: below it the page would keep less than about 960 pixels. */
export const WIDER_FROM = 1500;

/** Below this window width the docked pane would leave the page under about 800 pixels, and words would break: it is a rail and a drawer. */
export const DRAWER_UNTIL = 1200;

function matches(query: string, fallback: boolean): boolean {
  return typeof window === "undefined" || typeof window.matchMedia !== "function" ? fallback : window.matchMedia(query).matches;
}

function subscribeTo(query: string) {
  return (listener: () => void) => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
    const q = window.matchMedia(query);
    q.addEventListener("change", listener);
    return () => q.removeEventListener("change", listener);
  };
}

const WIDER_QUERY = `(min-width: ${WIDER_FROM}px)`;
const DRAWER_QUERY = `(max-width: ${DRAWER_UNTIL - 0.02}px)`;
const subscribeWider = subscribeTo(WIDER_QUERY);
const subscribeDrawer = subscribeTo(DRAWER_QUERY);

/** Whether the window is wide enough for the wide pane. */
export function useCanWiden(): boolean {
  return useSyncExternalStore(subscribeWider, () => matches(WIDER_QUERY, true), () => true);
}

/** Whether the window is narrow enough that the docked pane is a rail and a drawer. */
export function useDrawerWindow(): boolean {
  return useSyncExternalStore(subscribeDrawer, () => matches(DRAWER_QUERY, false), () => false);
}

interface Stored {
  wide: boolean;
  collapsed: boolean;
}

function keyFor(person: string | null): string {
  return person ? `${KEY}.${person}` : KEY;
}

export function readDock(person: string | null): Stored {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(keyFor(person));
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (value && typeof value === "object") {
      const v = value as Record<string, unknown>;
      return { wide: v.wide === true, collapsed: v.collapsed === true };
    }
  } catch {
    // Storage can be refused (a private window): the dock opens at its default.
  }
  // Until someone chooses, a wide screen opens the wide pane: on 1,880 pixels and more the narrow one leaves the page a sea of space.
  return { wide: typeof window !== "undefined" && window.innerWidth >= WIDE_FROM, collapsed: false };
}

function hasDock(person: string): boolean {
  try {
    return window.localStorage.getItem(keyFor(person)) !== null;
  } catch {
    return false;
  }
}

function storeDock(person: string | null, value: Stored) {
  try {
    window.localStorage.setItem(keyFor(person), JSON.stringify(value));
  } catch {
    // Refused storage: the choice holds for this page.
  }
}

/** The dock's layout state for one person; `person` is their user id, or null before it is known. */
export function useDockState(person: string | null): DockLayout {
  const [held, setHeld] = useState<{ person: string | null; value: Stored }>(() => ({ person, value: readDock(person) }));
  const [full, setFullState] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useDrawerWindow();
  // Signed in as someone else on this tab: their own choice, not the last person's.
  // A choice made in the moment before the person is known is theirs too, unless they already hold one of their own.
  if (held.person !== person) setHeld({ person, value: held.person === null && person !== null && !hasDock(person) ? held.value : readDock(person) });
  const stored = held.value;
  const update = useCallback(
    (next: Partial<Stored>) =>
      setHeld((was) => {
        const value = { ...was.value, ...next };
        storeDock(person, value);
        return { person, value };
      }),
    [person],
  );
  const setWide = useCallback((wide: boolean) => update({ wide }), [update]);
  const setCollapsed = useCallback(
    (collapsed: boolean) => {
      // Under DRAWER_UNTIL, opening and closing is the drawer's, never stored: a wide window keeps its own choice.
      if (drawer) setDrawerOpen(!collapsed);
      else update({ collapsed });
      if (collapsed) setFullState(false);
    },
    [update, drawer],
  );
  const setFull = useCallback(
    (value: boolean) => {
      setFullState(value);
      setDrawerOpen(false);
      if (value && !drawer) update({ collapsed: false });
    },
    [update, drawer],
  );
  const canWiden = useCanWiden();
  return {
    wide: stored.wide && canWiden,
    canWiden,
    drawer,
    drawerOpen: drawer && drawerOpen && !full,
    collapsed: drawer ? !full : stored.collapsed,
    full,
    setWide,
    setCollapsed,
    setFull,
  };
}
