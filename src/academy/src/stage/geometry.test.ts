import { describe, expect, it } from "vitest";
import { BESIDE_GAP, BESIDE_MIN, chooseConsole, DESK_MOST, fitFrame, FLOOR_SCALE, laptopLayout, MIN_SCALE, PHONE_MOST, PLAYER, RAIL_MIN, railRoom, shortAddress, sideScale, stackPlan, stackScale } from "./geometry.ts";
import { CONSOLE, LAPTOP_QUERY, SIDE_QUERY, STACK_QUERY } from "../theme/tokens.ts";

describe("the frame", () => {
  it("draws the desk console at 1280 × 800 and scales it to the space, whatever the window", () => {
    for (const space of [{ width: 760, height: 520 }, { width: 1060, height: 660 }, { width: 1960, height: 990 }]) {
      const fit = fitFrame(space, "desk");
      expect(fit.inner).toEqual({ width: 1280, height: 800 });
      expect(fit.width).toBeLessThanOrEqual(space.width);
      expect(fit.height).toBeLessThanOrEqual(space.height);
      expect((fit.height - CONSOLE.desk.chrome - 2 * CONSOLE.desk.bezel) / (fit.width - 2 * CONSOLE.desk.bezel)).toBeCloseTo(800 / 1280, 1);
    }
  });

  it("is the same for every step: it depends only on the space, never on what a step shows", () => {
    expect(fitFrame({ width: 900, height: 600 }, "desk")).toEqual(fitFrame({ width: 900, height: 600 }, "desk"));
  });

  it("draws the phone console at 390 × 640 in a phone-shaped frame", () => {
    const fit = fitFrame({ width: 343, height: 560 }, "phone");
    expect(fit.inner).toEqual({ width: 390, height: 640 });
    expect(fit.height / fit.width).toBeGreaterThan(1.5);
    expect(fit.width).toBeLessThanOrEqual(343);
  });

  it("is never drawn under its least scale, nor over its most", () => {
    expect(fitFrame({ width: 900, height: 400 }, "desk", DESK_MOST, FLOOR_SCALE).scale).toBe(FLOOR_SCALE);
    expect(fitFrame({ width: 5000, height: 5000 }, "desk", DESK_MOST).scale).toBe(DESK_MOST);
  });

  it("shortens a long id in the address bar", () => {
    expect(shortAddress("endgame/hires/e48d08c7-9e59-4e51-ada2-f02362159a5d")).toBe("endgame/hires/e48d08c7…");
  });
});

describe("a laptop window always gets the laptop's console; the page changes shape instead", () => {
  it("keeps the frame beside the steps only where that gives 0.8, from 1,490 × 930", () => {
    expect(sideScale({ width: 1490, height: 930 })).toBeCloseTo(MIN_SCALE, 3);
    for (const win of [{ width: 1920, height: 1080 }, { width: 2560, height: 1300 }, { width: 1490, height: 930 }]) expect(laptopLayout(win)).toBe("side");
    for (const win of [{ width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1512, height: 900 }, { width: 1440, height: 1200 }, { width: 1100, height: 900 }]) expect(laptopLayout(win)).toBe("stack");
  });

  it("puts the same numbers in the media queries the page lays itself out by", () => {
    expect(SIDE_QUERY).toBe("(min-width: 1490px) and (min-height: 930px)");
    expect(STACK_QUERY).toBe("(min-width: 1100px) and (max-width: 1489px), (min-width: 1490px) and (max-height: 929px)");
    expect(LAPTOP_QUERY).toBe("(min-width: 1100px)");
    expect(sideScale({ width: 1489, height: 2000 })).toBeLessThan(MIN_SCALE);
    expect(sideScale({ width: 3000, height: 929 })).toBeLessThan(MIN_SCALE);
  });

  it("with the steps under it, fits the frame and its bar under the site's header, so the page is never scrolled to make room", () => {
    for (const win of [{ width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1512, height: 900 }, { width: 1100, height: 900 }, { width: 1600, height: 880 }]) {
      const plan = stackPlan(win);
      const over = plan.titleBeside ? 0 : PLAYER.titleRow + PLAYER.stackGaps / 2;
      // Header, gap, (title row), frame, gap, bar, foot: all inside the window's height.
      expect(PLAYER.header + over + plan.fit.height + PLAYER.stackGaps + PLAYER.bar + PLAYER.stackFoot, `${win.width} × ${win.height}`).toBeLessThanOrEqual(win.height);
      expect(plan.fit.width + PLAYER.stackGutters + (plan.rail ? RAIL_MIN : 0)).toBeLessThanOrEqual(win.width);
      expect(plan.fit.scale).toBeGreaterThanOrEqual(FLOOR_SCALE);
    }
    expect(stackScale({ width: 1280, height: 800 })).toBeGreaterThan(0.75);
    expect(stackScale({ width: 1512, height: 900 })).toBeGreaterThan(0.85);
    expect(stackScale({ width: 1100, height: 900 })).toBeGreaterThanOrEqual(0.79);
    expect(stackScale({ width: 1366, height: 768 })).toBeGreaterThanOrEqual(FLOOR_SCALE);
    expect(stackScale({ width: 1200, height: 600 })).toBe(FLOOR_SCALE);
  });

  it("is chosen by the window alone: the same window always gets the same plan", () => {
    expect(stackPlan({ width: 1280, height: 800 })).toEqual(stackPlan({ width: 1280, height: 800 }));
    // Where the frame leaves room beside it the title heads the rail; where it does not, the title is a row over the frame.
    expect(stackPlan({ width: 1280, height: 800 }).titleBeside).toBe(true);
    expect(stackPlan({ width: 1100, height: 900 }).titleBeside).toBe(false);
  });

  it("draws the laptop's console over its bar whatever the box", () => {
    const c = chooseConsole({ width: 824, height: 627, caption: 0, nav: 74 }, "desk");
    expect(c.fit.device).toBe("desk");
    expect(c.arrangement).toBe("stacked");
  });
});

describe("the phone's console", () => {
  it("stays over its caption on a phone, and is never enlarged past a phone's size", () => {
    expect(chooseConsole({ width: 343, height: 620, caption: 70 }, "phone").arrangement).toBe("stacked");
    expect(chooseConsole({ width: 1840, height: 1100, caption: 70, nav: 54 }, "phone").fit.scale).toBeLessThanOrEqual(PHONE_MOST);
  });

  it("sits beside its caption on a tablet held upright and on its side (1024 × 768, under the laptop line)", () => {
    for (const space of [{ width: 718, height: 700, caption: 86 }, { width: 568, height: 580, caption: 70, nav: 54 }]) {
      const c = chooseConsole(space, "phone");
      expect(c.fit.device).toBe("phone");
      expect(c.arrangement).toBe("beside");
      expect(c.fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
      expect(space.width - c.fit.width - BESIDE_GAP).toBeGreaterThanOrEqual(BESIDE_MIN);
    }
  });
});

describe("the steps rail beside a laptop's console with the steps under it", () => {
  it("is drawn in the width the frame's height leaves at 1280–1512, so the console is never centred in empty gutters", () => {
    for (const win of [{ width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1512, height: 900 }]) {
      expect(railRoom(win), `${win.width} × ${win.height}`).toBeGreaterThanOrEqual(RAIL_MIN);
      // The console keeps its scale: the rail takes only what the frame leaves.
      expect(stackScale(win)).toBeGreaterThanOrEqual(FLOOR_SCALE);
    }
  });

  it("is not drawn where the frame takes the width (a 1,100 px window)", () => {
    expect(railRoom({ width: 1100, height: 900 })).toBe(0);
  });
});
