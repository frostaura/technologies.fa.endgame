import { describe, expect, it } from "vitest";
import { declineWords } from "./approvalModel";
import { formatBytes } from "./attachments";
import { openingScroll } from "./threadOpening";
import { keyboardInset } from "./useKeyboardInset";

describe("where the thread opens (real-stack 12, conversation 4)", () => {
  const view = { top: 100, scrollTop: 900 };
  it("moves up just far enough that the newest card's head is under the header when the card is cut by the top", () => {
    expect(openingScroll(view, { top: 40, bottom: 600 })).toBe(900 - (124 - 40));
  });
  it("stays at the foot when the card's head is already in view, or the card is wholly above (history)", () => {
    expect(openingScroll(view, { top: 300, bottom: 600 })).toBe(900);
    expect(openingScroll(view, { top: -400, bottom: 90 })).toBe(900);
    expect(openingScroll(view, null)).toBe(900);
  });
  it("never goes above the top of the thread", () => {
    expect(openingScroll({ top: 100, scrollTop: 10 }, { top: -500, bottom: 400 })).toBe(0);
  });
});

describe("what declining does, said once (conversation 28)", () => {
  it("takes the approval's own sentence about declining for the line under the buttons, and leaves it out of the detail", () => {
    const w = declineWords("Approving starts this change to Court booking: a plan, then the change. If you decline, nothing changes.", "continues");
    expect(w.detail).toBe("Approving starts this change to Court booking: a plan, then the change.");
    expect(w.declining).toBe("If you decline, nothing changes.");
    expect(w.declining).not.toMatch(/the work goes on/);
  });
  it("says what declining does to the work when the approval does not", () => {
    expect(declineWords("This changes Court booking.", "stops").declining).toBe("Declining stops this work.");
    expect(declineWords(null, "continues").declining).toBe("Declining skips only this step; the work goes on without it.");
  });
});

describe("the keyboard's cover (console-small 3)", () => {
  it("is what the visual viewport leaves uncovered at the window's foot, and nothing for a bar settling or no keyboard", () => {
    expect(keyboardInset(812, { height: 476, offsetTop: 0 })).toBe(336);
    expect(keyboardInset(812, { height: 476, offsetTop: 100 })).toBe(236);
    expect(keyboardInset(812, { height: 790, offsetTop: 0 })).toBe(0);
    expect(keyboardInset(812, null)).toBe(0);
  });
});

describe("a file's size on its chip (conversation 16)", () => {
  it("is short enough never to wrap", () => {
    expect(formatBytes(300)).toBe("300 B");
    expect(formatBytes(1)).toBe("1 B");
  });
});
