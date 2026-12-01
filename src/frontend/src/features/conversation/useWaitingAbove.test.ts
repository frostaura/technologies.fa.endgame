import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollFor, scrollToWaiting } from "./useWaitingAbove";

/** A thread whose card sits `at` px down its content, laid out as a browser would: the card's top moves as the thread scrolls. */
function thread(at: number) {
  const log = document.createElement("div");
  const card = document.createElement("article");
  card.setAttribute("data-standalone-approval", "");
  const heading = document.createElement("h4");
  heading.setAttribute("data-approval-question", "");
  heading.textContent = "Keep the apps here always on?";
  card.append(heading);
  const actions = document.createElement("div");
  actions.setAttribute("data-approval-actions", "");
  const approve = document.createElement("button");
  approve.textContent = "Approve";
  actions.append(approve);
  card.append(actions);
  log.append(card);
  document.body.append(log);
  let top = 12_000;
  Object.defineProperty(log, "scrollTop", { get: () => top, set: (v: number) => (top = v), configurable: true });
  log.getBoundingClientRect = () => ({ top: 100, bottom: 500, left: 0, right: 400, width: 400, height: 400, x: 0, y: 100, toJSON: () => null });
  card.getBoundingClientRect = () => ({ top: 100 + at - top, bottom: 300 + at - top, left: 0, right: 400, width: 400, height: 200, x: 0, y: 100 + at - top, toJSON: () => null });
  return { log, card, actions, approve, heading };
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("taking the thread to a question waiting above (conversation 11)", () => {
  it("puts the card's top just under the thread's top", () => {
    expect(scrollFor({ top: 100, scrollTop: 12_000 }, 100 + 4_000 - 12_000)).toBe(4_000 - 24);
    expect(scrollFor({ top: 100, scrollTop: 50 }, 60)).toBe(0);
  });

  it("scrolls the THREAD's own box, never the window and never through scrollIntoView", () => {
    const { log, card, actions, approve, heading } = thread(4_000);
    const intoView = vi.fn();
    Element.prototype.scrollIntoView = intoView;
    const windowScroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    scrollToWaiting(log, actions, 0);
    expect(log.scrollTop).toBe(4_000 - 24);
    expect(card.getBoundingClientRect().top - log.getBoundingClientRect().top).toBe(24);
    expect(intoView).not.toHaveBeenCalled();
    expect(windowScroll).not.toHaveBeenCalled();
    expect(window.scrollY).toBe(0);
    // The eye and the keyboard land on it: marked for a moment, its HEADING focused — never Approve, which one stray
    // Enter would press (conversation 4).
    expect(card.dataset.sought).toBe("");
    expect(document.activeElement).toBe(heading);
    expect(document.activeElement).not.toBe(approve);
  });

  it("does nothing for a question no longer in the thread", () => {
    const { log } = thread(4_000);
    const stray = document.createElement("div");
    scrollToWaiting(log, stray, 0);
    expect(log.scrollTop).toBe(12_000);
  });
});

describe("the rail knows an answer is waiting (conversation 5)", () => {
  it("finds a question asked and not answered in any of the conversation's runs", async () => {
    const { answerWaiting } = await import("./useWaitingAbove");
    const asked = { events: [{ type: "approval.requested", payload: { approvalId: "a1" } }] };
    const answered = { events: [...asked.events, { type: "approval.answered", payload: { approvalId: "a1" } }] };
    const ended = { events: [...asked.events, { type: "run.finished", payload: {} }] };
    expect(answerWaiting({ r1: asked }, ["r1"])).toBe(true);
    expect(answerWaiting({ r1: answered }, ["r1"])).toBe(false);
    expect(answerWaiting({ r1: ended }, ["r1"])).toBe(false);
    expect(answerWaiting({ r1: asked }, ["r2"])).toBe(false);
  });
});
