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
 * The least scale the laptop's console is drawn at beside the steps. Its body text is 14 px and its
 * small text 12 px; at 0.8 they read at 11.2 and 9.6 px, the smallest a learner reads without
 * leaning in. At 0.575 (a 1280 × 800 window, before this rule) they were 8 and 6.9 px.
 */
export const MIN_SCALE = 0.8;
/**
 * The least it is drawn at anywhere: with the site's header kept in view (the player never scrolls
 * the page), a 1366 × 768 laptop gives 0.71 and a 1280 × 800 one 0.75.
 */
export const FLOOR_SCALE = 0.7;
/** The most the laptop's console is enlarged: past it, on a 4K screen, it stops being a laptop's screen. */
export const DESK_MOST = 1.25;
/** The most the phone's console is enlarged: past it, a phone on a big screen is a poster, not a phone. */
export const PHONE_MOST = 1.25;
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
  /** The title band over the side-by-side player: the crumbs, then one line of title, at `xl:py-4`. */
  band: 90,
  /** The caption-and-controls bar under a laptop's console (`h-bar`), and the gap above it. */
  bar: 64,
  barGap: 10,
  /** The player's foot (`pb-4`). */
  foot: 16,
  /** The page's gutters at `lg:px-10`, the header's own edge: beside the steps and with the steps under the frame alike. */
  gutters: 80,
  stackGutters: 80,
  /** The gap between the frame's column and the steps column (`xl:gap-8`), and that column's least width (22 rem). */
  gap: 32,
  side: 352,
  /** Over the frame when the steps are under it and the rail has no room for the title: the one-line title row (`h-title-row`). */
  titleRow: 40,
  /** With the steps under the frame: the gap under the header (`pt-2`) and the gap over the bar (`gap-2`). */
  stackGaps: 16,
  /** With the steps under the frame: the room kept under the bar, at the window's foot. */
  stackFoot: 8,
} as const;

/** The scale the laptop's console gets beside the steps column in a window this size. */
export function sideScale(win: { width: number; height: number }): number {
  const c = CONSOLE.desk;
  const width = win.width - PLAYER.gutters - PLAYER.gap - PLAYER.side - 2 * c.bezel;
  const height = win.height - PLAYER.header - PLAYER.band - PLAYER.barGap - PLAYER.bar - PLAYER.foot - c.chrome - 2 * c.bezel;
  return Math.min(width / c.width, height / c.height);
}

/** The scale the laptop's console gets with the steps under it (`stackPlan`). */
export function stackScale(win: { width: number; height: number }): number {
  return stackPlan(win).fit.scale;
}

/** The least width of the steps rail beside a laptop's console with the steps under it: the flow's title and its steps, a few words a line. */
export const RAIL_MIN = 200;
/** The gap between the frame and the rail (`gap-5`). */
export const RAIL_GAP = 20;

/** How the page is laid out with the steps under the laptop's console: the frame, where the title goes, and the rail's width. */
export interface StackPlan {
  fit: FrameFit;
  /** The flow's title heads the rail beside the frame; else it is a one-line row over the frame. */
  titleBeside: boolean;
  /** The rail's width beside the frame (0: no rail, "Steps" in the bar opens them). */
  rail: number;
}

/**
 * The steps-under layout (`stack`), chosen from the window alone, never by a flow or a step. The
 * page is never scrolled by the player (visual review 5, frame #2): the site's header stays, and the
 * frame, its bar and the title all fit under it. The frame is as large as the window's height
 * allows under the header and over the bar; where that leaves room at its right, the title and the
 * steps rail stand there, the title heading the rail; where it does not (a window about as wide as
 * the frame), the title is a one-line row over the frame and the frame takes the height left.
 */
export function stackPlan(win: { width: number; height: number }): StackPlan {
  const width = win.width - PLAYER.stackGutters;
  const height = win.height - PLAYER.header - PLAYER.stackGaps - PLAYER.bar - PLAYER.stackFoot;
  const beside = fitFrame({ width, height }, "desk", DESK_MOST, FLOOR_SCALE);
  const room = width - beside.width - RAIL_GAP;
  if (room >= RAIL_MIN) return { fit: beside, titleBeside: true, rail: Math.floor(room) };
  const over = fitFrame({ width, height: height - PLAYER.titleRow - PLAYER.stackGaps / 2 }, "desk", DESK_MOST, FLOOR_SCALE);
  const left = width - over.width - RAIL_GAP;
  return { fit: over, titleBeside: false, rail: left >= RAIL_MIN ? Math.floor(left) : 0 };
}

/** The width a window leaves beside the laptop's console with the steps under it for the rail (0: none). */
export function railRoom(win: { width: number; height: number }): number {
  return stackPlan(win).rail;
}

/**
 * How a laptop window lays the player out: `side`, the frame beside the steps column, wherever that
 * gives the laptop's console 0.8 or more; else `stack`, the frame across the page with the steps
 * under it and the caption and controls in a bar fixed to the window's foot. The console is the
 * laptop's either way: the page changes shape, never the console.
 */
export function laptopLayout(win: { width: number; height: number }): "side" | "stack" {
  return sideScale(win) >= MIN_SCALE ? "side" : "stack";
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
export function chooseConsole(space: { width: number; height: number; caption: number; nav?: number }, device: ConsoleSize, least = 0.05): ConsoleChoice {
  const nav = space.nav ?? 0;
  if (device === "desk") return { fit: fitFrame({ width: space.width, height: space.height - space.caption - nav }, "desk", DESK_MOST, least), arrangement: "stacked" };
  const phone = fitFrame({ width: space.width, height: space.height - space.caption - nav }, "phone", PHONE_MOST);
  const besideRoom = space.width - BESIDE_MIN - BESIDE_GAP;
  const beside = besideRoom >= 200 ? fitFrame({ width: besideRoom, height: space.height - nav }, "phone", PHONE_MOST) : null;
  return beside && (beside.scale >= MIN_SCALE || beside.scale > phone.scale) ? { fit: beside, arrangement: "beside" } : { fit: phone, arrangement: "stacked" };
}

/** A long id in an address (a run, an app) shortened in its middle, so the frame's bar stays readable. */
export function shortAddress(address: string): string {
  return address.replace(/([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "$1…");
}
