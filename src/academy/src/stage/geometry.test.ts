import { describe, expect, it } from "vitest";
import { BESIDE_GAP, BESIDE_MIN, chooseConsole, fitFrame, MIN_SCALE, PHONE_MOST, shortAddress } from "./geometry.ts";
import { CONSOLE } from "../theme/tokens.ts";

describe("the frame", () => {
  it("draws the desk console at 1280 × 800 and scales it to the space, whatever the window", () => {
    for (const space of [{ width: 760, height: 520 }, { width: 1060, height: 660 }, { width: 1960, height: 990 }]) {
      const fit = fitFrame(space, "desk");
      expect(fit.inner).toEqual({ width: 1280, height: 800 });
      expect(fit.width).toBeLessThanOrEqual(space.width);
      expect(fit.height).toBeLessThanOrEqual(space.height);
      // The console keeps its shape: the frame less its bar and edge is 1280 × 800 at one scale.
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

  it("shortens a long id in the address bar", () => {
    expect(shortAddress("endgame/hires/e48d08c7-9e59-4e51-ada2-f02362159a5d")).toBe("endgame/hires/e48d08c7…");
  });
});

describe("which console the stage draws", () => {
  // The stage's box at each window (the player's left column under the title band), measured from the 1280-to-2560 player.
  const at = {
    w1280: { width: 824, height: 627, caption: 70, nav: 54 },
    w1512: { width: 1056, height: 727, caption: 70, nav: 54 },
    w1920: { width: 1392, height: 900, caption: 70, nav: 54 },
    w2560: { width: 1840, height: 1100, caption: 70, nav: 54 },
  };

  it("never draws the laptop's console below 0.8: on a laptop-height window it draws the phone's, beside its caption", () => {
    for (const space of [at.w1280, at.w1512]) {
      const c = chooseConsole(space, "desk");
      expect(c.fit.device).toBe("phone");
      expect(c.arrangement).toBe("beside");
      expect(c.fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
      expect(space.width - c.fit.width - BESIDE_GAP).toBeGreaterThanOrEqual(BESIDE_MIN);
    }
  });

  it("draws the laptop's console wherever it reads", () => {
    for (const space of [at.w1920, at.w2560]) {
      const c = chooseConsole(space, "desk");
      expect(c.fit.device).toBe("desk");
      expect(c.fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
      expect(c.arrangement).toBe("stacked");
    }
  });

  it("keeps a phone's console over its caption on a phone, and never enlarges it past a phone's size", () => {
    expect(chooseConsole({ width: 343, height: 620, caption: 70 }, "phone").arrangement).toBe("stacked");
    expect(chooseConsole({ width: 1840, height: 1100, caption: 70, nav: 54 }, "phone").fit.scale).toBeLessThanOrEqual(PHONE_MOST);
  });

  it("draws the phone's console on a tablet held upright, beside its caption", () => {
    const c = chooseConsole({ width: 718, height: 700, caption: 86 }, "desk");
    expect(c.fit.device).toBe("phone");
    expect(c.arrangement).toBe("beside");
    expect(c.fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
  });
});

describe("the stage at 1024 × 768", () => {
  it("still draws a readable console beside a narrow caption", () => {
    const c = chooseConsole({ width: 568, height: 580, caption: 70, nav: 54 }, "desk");
    expect(c.fit.device).toBe("phone");
    expect(c.fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
  });
});
