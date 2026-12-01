import { describe, expect, it } from "vitest";
import { pinFits, PIN_HEIGHT, PIN_INSET } from "./approvalPin";

/** A thread drawn from y 300 to 654 (354 px, the 1280×800 docked pane the review measured). */
const area = { areaTop: 300, areaBottom: 654 };
const barTop = 654 - PIN_INSET - PIN_HEIGHT;

describe("the one-row answer bar (conversation 1, 2)", () => {
  it("shows while the card's answer is below what can be seen and its head is clear above the bar", () => {
    expect(pinFits({ ...area, actionsBottom: 900, headBottom: 420, cardTop: 320 })).toBe(true);
  });

  it("never covers the card's head: a head that reaches the bar's line keeps the bar away", () => {
    expect(pinFits({ ...area, actionsBottom: 900, headBottom: barTop + 1, cardTop: 470 })).toBe(false);
  });

  it("gives way once the card's own Approve and Decline are in sight", () => {
    expect(pinFits({ ...area, actionsBottom: 600, headBottom: 200, cardTop: 0 })).toBe(false);
  });

  it("never takes more than 40% of a short thread", () => {
    expect(pinFits({ areaTop: 300, areaBottom: 430, actionsBottom: 900, headBottom: 310, cardTop: 300 })).toBe(false);
  });
});
