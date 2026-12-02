import { describe, expect, it } from "vitest";
import { BESIDE_GAP, BESIDE_MIN, chooseConsole, deskPlan, DESK_MOST, fitFrame, FLOOR_SCALE, MIN_SCALE, PHONE_MOST, PLAYER, READ_SCALE, shortAddress, TABLET_MOST } from "./geometry.ts";
import { CONSOLE, LAPTOP_QUERY } from "../theme/tokens.ts";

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

describe("a laptop window always gets the laptop's console, and one page around it", () => {
  const windows = [{ width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1512, height: 900 }, { width: 1600, height: 880 }, { width: 1920, height: 1080 }, { width: 2560, height: 1300 }, { width: 1100, height: 900 }];

  it("fits the frame and its bar under the site's header, so the page is never scrolled to make room", () => {
    for (const win of windows) {
      const plan = deskPlan(win);
      const over = plan.beside ? 0 : PLAYER.titleRow + PLAYER.top;
      const tight = plan.fit.bare === true;
      // Header, gap, (title row), frame, gap, bar, foot: all inside the window's height.
      expect(PLAYER.header + (tight ? PLAYER.railTop : PLAYER.top) + over + plan.fit.height + PLAYER.barGap + PLAYER.bar + (tight ? PLAYER.railFoot : PLAYER.foot), `${win.width} × ${win.height}`).toBeLessThanOrEqual(win.height);
      expect(plan.fit.width + (tight ? PLAYER.railGutters : PLAYER.gutters) + (plan.beside ? (tight ? PLAYER.railGap : PLAYER.gap) + plan.column : 0), `${win.width} × ${win.height}`).toBeLessThanOrEqual(Math.min(win.width, PLAYER.site));
      expect(plan.fit.scale).toBeGreaterThanOrEqual(FLOOR_SCALE);
      expect(plan.fit.scale).toBeLessThanOrEqual(DESK_MOST);
    }
  });

  it("gives the console the window's height, and the column beside it the width that leaves", () => {
    // At 1280 × 800 the console reads (0.8 or more, no address bar) beside a rail with the step being read (visual review 8, frame #16).
    const short = deskPlan({ width: 1280, height: 800 });
    expect(short.fit.scale).toBeGreaterThanOrEqual(READ_SCALE);
    expect(short.rail).toBe(true);
    expect(short.fit.bare).toBe(true);
    expect(short.column).toBeGreaterThanOrEqual(PLAYER.rail);
    // At 1512 × 900 the column takes its comfortable 360 px and the console still reads (academy #20).
    expect(deskPlan({ width: 1512, height: 900 }).fit.scale).toBeGreaterThanOrEqual(READ_SCALE);
    expect(deskPlan({ width: 1512, height: 900 }).column).toBeGreaterThanOrEqual(PLAYER.roomy);
    expect(deskPlan({ width: 1920, height: 1080 }).fit.scale).toBeGreaterThan(1.1);
    expect(deskPlan({ width: 2560, height: 1300 }).fit.scale).toBe(DESK_MOST);
    expect(deskPlan({ width: 1366, height: 768 }).fit.scale).toBeGreaterThanOrEqual(FLOOR_SCALE);
    for (const win of windows.slice(0, 7)) {
      const plan = deskPlan(win);
      expect(plan.beside, `${win.width} × ${win.height}`).toBe(true);
      expect(plan.column, `${win.width} × ${win.height}`).toBeGreaterThanOrEqual(plan.rail ? PLAYER.rail : PLAYER.column);
      // Never under about 0.8 where the window's height allows it: a console whose words are 8 px teaches nothing.
      expect(plan.fit.scale, `${win.width} × ${win.height}`).toBeGreaterThanOrEqual(win.height >= 800 ? READ_SCALE - 0.02 : FLOOR_SCALE);
    }
    // The column uses the width a wide window has, up to the page's own edge (the header's): never a narrow strip beside a capped console.
    expect(deskPlan({ width: 2560, height: 1300 }).column).toBeGreaterThan(480);
  });

  it("is chosen by the window alone: the same window always gets the same plan", () => {
    expect(deskPlan({ width: 1280, height: 800 })).toEqual(deskPlan({ width: 1280, height: 800 }));
  });

  it("puts the title over the frame only in a window about as wide as the frame (1,100 px)", () => {
    const plan = deskPlan({ width: 1100, height: 900 });
    expect(plan.beside).toBe(false);
    expect(plan.column).toBe(0);
    expect(LAPTOP_QUERY).toBe("(min-width: 1100px)");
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

describe("a tablet's phone console", () => {
  it("is drawn at the phone's own size at most, never enlarged past the page's own words (frame #19)", () => {
    const space = { width: 720, height: 900, caption: 70 };
    expect(chooseConsole(space, "phone").fit.scale).toBeGreaterThan(1);
    expect(chooseConsole(space, "phone", 0.05, TABLET_MOST).fit.scale).toBeLessThanOrEqual(1);
  });
});
