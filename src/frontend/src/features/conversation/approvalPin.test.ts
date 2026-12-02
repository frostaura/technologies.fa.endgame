import { describe, expect, it } from "vitest";
import { pinFits, pinQuestion, PIN_FADE, PIN_HEIGHT } from "./approvalPin";

/** A thread drawn from y 300 to 654 (354 px, the 1280×800 docked pane the review measured). */
const at = { areaTop: 300, bottom: 654 };
const line = 654 - PIN_HEIGHT - PIN_FADE;

describe("the answer bar at the thread's foot (conversation 1, round eight; round nine #6)", () => {
  it("shows while the card's own buttons are out of sight below — whether or not the card's question is in sight", () => {
    expect(pinFits({ ...at, actionsTop: 860, actionsBottom: 900 })).toBe(true);
    expect(pinFits({ ...at, actionsTop: line - 10, actionsBottom: line + 30 })).toBe(true);
  });

  it("gives way as soon as the card's own Approve and Decline would be wholly in sight: one Approve at a time", () => {
    expect(pinFits({ ...at, actionsTop: line - 41, actionsBottom: line - 1 })).toBe(false);
  });

  it("shows again when the card's buttons are scrolled away above the thread's top", () => {
    expect(pinFits({ ...at, actionsTop: 200, actionsBottom: 240 })).toBe(true);
    expect(pinFits({ ...at, actionsTop: 300 + PIN_FADE - 1, actionsBottom: 360 })).toBe(true);
    expect(pinFits({ ...at, actionsTop: 300 + PIN_FADE, actionsBottom: 360 })).toBe(false);
  });

  it("decides on one line whether it shows or not, so it never flickers", () => {
    expect(pinFits({ ...at, actionsTop: 400, actionsBottom: line + 1 })).toBe(true);
    expect(pinFits({ ...at, actionsTop: 400, actionsBottom: line })).toBe(false);
  });

  it("measures the line from the bar's own drawn height, so a two-row bar never hides buttons it lets through", () => {
    expect(pinFits({ ...at, bar: 90, actionsTop: 500, actionsBottom: 654 - 90 - PIN_FADE + 1 })).toBe(true);
  });

  it("still shows on a short thread: no room is too little for the one Approve in sight", () => {
    expect(pinFits({ areaTop: 300, bottom: 430, actionsTop: 860, actionsBottom: 900 })).toBe(true);
  });
});

describe("the bar's question (conversation 2)", () => {
  it("is whole when short", () => {
    expect(pinQuestion("Accept this plan for the change?")).toBe("Accept this plan for the change?");
  });

  it("is cut only at a whole word, never mid-word", () => {
    const q = "Let the agent search the web for what other racquet clubs charge for a waitlist place and how they run it?";
    const said = pinQuestion(q, 40);
    expect(said.endsWith("…")).toBe(true);
    const words = said.slice(0, -1).split(" ");
    for (const w of words) expect(q.split(" ")).toContain(w);
  });
});
