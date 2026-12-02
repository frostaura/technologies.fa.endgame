import { describe, expect, it } from "vitest";
import { pinFits, pinQuestion, PIN_FADE, PIN_HEIGHT } from "./approvalPin";

/** A thread drawn from y 300 to 654 (354 px, the 1280×800 docked pane the review measured). */
const at = { areaTop: 300, bottom: 654 };
const line = 654 - PIN_HEIGHT - PIN_FADE;

describe("the answer bar at the thread's foot (conversation 1, round eight)", () => {
  it("shows, with the question, while the card's own question and buttons are both out of sight below", () => {
    expect(pinFits({ ...at, actionsBottom: 900, questionTop: 700 })).toEqual({ shown: true, question: true });
  });

  it("holds the buttons alone while the card's own question is in sight: the question is never on screen twice", () => {
    expect(pinFits({ ...at, actionsBottom: 900, questionTop: line - 40 })).toEqual({ shown: true, question: false });
  });

  it("gives way as soon as the card's own Approve and Decline would be in sight: one pair at a time", () => {
    expect(pinFits({ ...at, actionsBottom: line - 1, questionTop: line - 200 }).shown).toBe(false);
  });

  it("decides on one line whether it shows or not, so it never flickers", () => {
    // The same positions read the same way: the line is measured from where the thread would end without the bar.
    expect(pinFits({ ...at, actionsBottom: line + 1, questionTop: 0 }).shown).toBe(true);
    expect(pinFits({ ...at, actionsBottom: line, questionTop: 0 }).shown).toBe(false);
  });

  it("never takes more than 40% of a short thread", () => {
    expect(pinFits({ areaTop: 300, bottom: 430, actionsBottom: 900, questionTop: 900 }).shown).toBe(false);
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
