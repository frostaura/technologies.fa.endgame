import { CONSOLE, type ConsoleSize } from "../theme/tokens.ts";

/** The frame's size on screen, and the scale the console is drawn at inside it. */
export interface FrameFit {
  /** The frame's outer size, its address bar or bezel included, in screen pixels. */
  width: number;
  height: number;
  /** The console's own drawing size: always the device's fixed size. */
  inner: { width: number; height: number };
  scale: number;
  device: ConsoleSize;
}

/**
 * The largest frame for a device's fixed console that fits the space given, keeping the console's
 * shape, so the console is scaled whole — never cut, never reflowed. `least` is a scale it is never
 * drawn under, even when that leaves the space (the page then scrolls); `most` one it is never
 * drawn over.
 */
export function fitFrame(space: { width: number; height: number }, device: ConsoleSize, most = Infinity, least = 0.05): FrameFit {
  const c = CONSOLE[device];
  const edge = 2 * c.bezel;
  const byWidth = (space.width - edge) / c.width;
  const byHeight = (space.height - c.chrome - edge) / c.height;
  const scale = Math.max(least, Math.min(byWidth, byHeight, most));
  return {
    width: Math.floor(c.width * scale + edge),
    height: Math.floor(c.height * scale + c.chrome + edge),
    inner: { width: c.width, height: c.height },
    scale,
    device,
  };
}

/**
 * The scale a phone's console reads at beside its caption. (The laptop's console's body text is
 * 14 px and its small text 12 px; at 0.8 they read at 11.2 and 9.6 px.)
 */
export const MIN_SCALE = 0.8;
/**
 * The least the laptop's console is drawn at anywhere: with the site's header kept in view (the
 * player never scrolls the page) and the column beside it at its least readable width (`PLAYER.column`),
 * a 1280 × 800 laptop gives 0.67 and a 1366 × 768 one 0.71 (ARCH-010). The console at 0.75 left the
 * column 215 px, its steps four words a line and a milestone one word a line (visual review 7, academy #1).
 */
export const FLOOR_SCALE = 0.66;
/** The most the laptop's console is enlarged: past it, on a 4K screen, it stops being a laptop's screen. */
export const DESK_MOST = 1.25;
/** The most the phone's console is enlarged: past it, a phone on a big screen is a poster, not a phone. */
export const PHONE_MOST = 1.25;
/**
 * On a tablet the phone's console is drawn at its own size, never larger: at 1.15 its words were
 * bigger than the page's own and the bezel filled the column (visual review 7, frame #19).
 */
export const TABLET_MOST = 1;
/** The least width of the caption's column beside a phone's console. */
export const BESIDE_MIN = 220;
/** The gap between the frame and the caption beside it. */
export const BESIDE_GAP = 24;

/**
 * The player's fixed sizes, in CSS pixels, as its classes draw them (`theme/tokens.ts`, `FlowPage`,
 * `Stage`), so the layout can be chosen from the window alone, before anything is drawn.
 */
export const PLAYER = {
  /** The site's header (`h-header`). */
  header: 72,
  /** The page's widest content (`max-w-site`, 137.5 rem): past it the page's edges stay where the header's do. */
  site: 2200,
  /** The page's gutters at `lg:px-10`, the header's own edge. */
  gutters: 80,
  /** The gap under the header (`pt-2`), over the bar (`gap-2`) and under it at the window's foot (`pb-2`). */
  top: 8,
  barGap: 8,
  foot: 8,
  /** The caption-and-controls bar under a laptop's console (`h-bar`). */
  bar: 64,
  /** The gap between the frame and the column beside it (`gap-5`), and that column's least width: a step reads as sentences, a milestone card whole. */
  gap: 20,
  column: 320,
  /** Over the frame when no column fits beside it: the one-line title row (`h-title-row`). */
  titleRow: 40,
} as const;

/** How a laptop window lays the player out: the frame, and the column beside it (0: none, the title over the frame). */
export interface DeskPlan {
  fit: FrameFit;
  /** The column beside the frame: the flow's title, its steps in full, how it ends and its details. */
  beside: boolean;
  /** That column's width (0: no column; the title is a row over the frame and "Steps" opens them). */
  column: number;
}

/**
 * The one layout of the player in a laptop window (1,100 px and wider), chosen from the window alone —
 * never by a flow, a step or a branch — so a window has one frame geometry for every lesson. The page
 * is never scrolled by the player (visual review 5, frame #2): the site's header stays, the frame and
 * its bar fit under it, and the frame is as large as the window's height allows. The width it leaves
 * is the column beside it, headed by the flow's title — the same page at every width (visual review 6,
 * academy #4). Where the frame at that height would leave the column less than its least width, the
 * frame gives up width down to `FLOOR_SCALE`; where even that leaves no column (a window about as wide
 * as the frame), the title is a row over the frame and the steps follow under the player.
 */
export function deskPlan(win: { width: number; height: number }): DeskPlan {
  const width = Math.min(win.width, PLAYER.site) - PLAYER.gutters;
  const height = win.height - PLAYER.header - PLAYER.top - PLAYER.barGap - PLAYER.bar - PLAYER.foot;
  const tall = fitFrame({ width, height }, "desk", DESK_MOST, FLOOR_SCALE);
  const room = width - tall.width - PLAYER.gap;
  if (room >= PLAYER.column) return { fit: tall, beside: true, column: Math.floor(room) };
  const narrow = fitFrame({ width: width - PLAYER.gap - PLAYER.column, height }, "desk", DESK_MOST);
  if (narrow.scale >= FLOOR_SCALE) return { fit: narrow, beside: true, column: Math.floor(width - narrow.width - PLAYER.gap) };
  const over = fitFrame({ width, height: height - PLAYER.titleRow - PLAYER.top }, "desk", DESK_MOST, FLOOR_SCALE);
  return { fit: over, beside: false, column: 0 };
}

/** How the stage sets its caption: under the frame, or in a column beside it. */
export type Arrangement = "stacked" | "beside";

export interface ConsoleChoice {
  fit: FrameFit;
  arrangement: Arrangement;
}

/**
 * Where a phone's console sits in the box the stage has for it and its caption (`caption`, the
 * height the caption takes under the frame; `nav`, the controls under both): beside its caption
 * where the box is wide enough for the phone to read there, else over it. The laptop's console is
 * always over its caption bar, at the scale its layout gives it.
 */
export function chooseConsole(space: { width: number; height: number; caption: number; nav?: number }, device: ConsoleSize, least = 0.05, most = PHONE_MOST): ConsoleChoice {
  const nav = space.nav ?? 0;
  if (device === "desk") return { fit: fitFrame({ width: space.width, height: space.height - space.caption - nav }, "desk", DESK_MOST, least), arrangement: "stacked" };
  const phone = fitFrame({ width: space.width, height: space.height - space.caption - nav }, "phone", most);
  const besideRoom = space.width - BESIDE_MIN - BESIDE_GAP;
  const beside = besideRoom >= 200 ? fitFrame({ width: besideRoom, height: space.height - nav }, "phone", most) : null;
  return beside && (beside.scale >= MIN_SCALE || beside.scale > phone.scale) ? { fit: beside, arrangement: "beside" } : { fit: phone, arrangement: "stacked" };
}

/** A long id in an address (a run, an app) shortened in its middle, so the frame's bar stays readable. */
export function shortAddress(address: string): string {
  return address.replace(/([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "$1…");
}
