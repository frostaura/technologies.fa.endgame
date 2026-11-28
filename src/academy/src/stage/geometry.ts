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
 * shape, so the console is scaled whole — never cut, never reflowed. The frame is set at the top
 * of its space, centred across it; whatever the space has left over is the page's, never the
 * frame's, so nothing empty is drawn inside the frame.
 */
export function fitFrame(space: { width: number; height: number }, device: ConsoleSize, most = Infinity): FrameFit {
  const c = CONSOLE[device];
  const edge = 2 * c.bezel;
  const byWidth = (space.width - edge) / c.width;
  const byHeight = (space.height - c.chrome - edge) / c.height;
  const scale = Math.max(0.05, Math.min(byWidth, byHeight, most));
  return {
    width: Math.floor(c.width * scale + edge),
    height: Math.floor(c.height * scale + c.chrome + edge),
    inner: { width: c.width, height: c.height },
    scale,
    device,
  };
}

/**
 * The least scale the laptop's console is ever drawn at. Its body text is 14 px and its small text
 * 12 px; at 0.8 they read at 11.2 and 9.6 px, the smallest a learner can read without leaning in.
 * At 0.575 (a 1280 × 800 window) they were 8 and 6.9 px.
 */
export const MIN_SCALE = 0.8;
/** The most the phone's console is enlarged: past it, a phone on a big screen is a poster, not a phone. */
export const PHONE_MOST = 1.25;
/** The least width of the caption's column beside a phone's console. */
export const BESIDE_MIN = 220;
/** The gap between the frame and the caption beside it. */
export const BESIDE_GAP = 24;

/** How the stage sets its caption: under the frame, or in a column beside it. */
export type Arrangement = "stacked" | "beside";

export interface ConsoleChoice {
  fit: FrameFit;
  arrangement: Arrangement;
}

/**
 * Which console the stage draws, and where its caption goes. `space` is the whole box the stage has
 * for the frame and its caption (and, under both, the controls: `nav`); `caption` is the height the
 * caption takes under the frame. The flow's own console (`preferred`) is drawn when it reads: the
 * laptop's at `MIN_SCALE` or more. A laptop's console that would be drawn smaller is not drawn at
 * all: the phone's is, beside its caption where the box is wide enough, else over it — a phone's
 * console at 0.9 teaches; a laptop's at 0.57 cannot be read.
 */
export function chooseConsole(space: { width: number; height: number; caption: number; nav?: number }, preferred: ConsoleSize): ConsoleChoice {
  const nav = space.nav ?? 0;
  const stacked = (device: ConsoleSize) => fitFrame({ width: space.width, height: space.height - space.caption - nav }, device, device === "phone" ? PHONE_MOST : Infinity);
  const besideRoom = space.width - BESIDE_MIN - BESIDE_GAP;
  const beside = besideRoom >= 200 ? fitFrame({ width: besideRoom, height: space.height - nav }, "phone", PHONE_MOST) : null;
  if (preferred === "desk") {
    const laptop = stacked("desk");
    if (laptop.scale >= MIN_SCALE) return { fit: laptop, arrangement: "stacked" };
    const best = phoneChoice();
    return best.fit.scale > laptop.scale ? best : { fit: laptop, arrangement: "stacked" };
  }
  return phoneChoice();

  // A phone's console sits beside its caption wherever that still reads (the column beside it
  // would otherwise be empty page), over it where only that does.
  function phoneChoice(): ConsoleChoice {
    const phone = stacked("phone");
    return beside && (beside.scale >= MIN_SCALE || beside.scale > phone.scale) ? { fit: beside, arrangement: "beside" } : { fit: phone, arrangement: "stacked" };
  }
}

/** A long id in an address (a run, an app) shortened in its middle, so the frame's bar stays readable. */
export function shortAddress(address: string): string {
  return address.replace(/([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "$1…");
}
