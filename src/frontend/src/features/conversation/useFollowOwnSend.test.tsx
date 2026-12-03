import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useFollowOwnSend } from "./useFollowOwnSend";

/** The thread's growth, as a ResizeObserver on its column reports it: called by hand here. */
let grow: (() => void) | null = null;

/** A thread 400 px tall over `content` px of turns, scrolled as a browser scrolls it (a scroll event after each move). */
function thread(content: number) {
  const log = document.createElement("div");
  const column = document.createElement("div");
  log.append(column);
  document.body.append(log);
  let top = 0;
  let height = content;
  Object.defineProperty(log, "clientHeight", { get: () => 400, configurable: true });
  Object.defineProperty(log, "scrollHeight", { get: () => height, configurable: true });
  Object.defineProperty(log, "scrollTop", {
    get: () => top,
    set: (v: number) => {
      const next = Math.max(0, Math.min(v, height - 400));
      if (next === top) return;
      top = next;
      log.dispatchEvent(new Event("scroll"));
    },
    configurable: true,
  });
  return {
    log,
    /** The answer drawn further: the thread is taller, and its column says so. */
    grows: (by: number) => {
      height += by;
      grow?.();
    },
  };
}

class FakeResizeObserver {
  constructor(cb: () => void) {
    grow = cb;
  }
  observe() {}
  disconnect() {
    grow = null;
  }
}

afterEach(() => {
  document.body.innerHTML = "";
  grow = null;
  vi.unstubAllGlobals();
});

describe("after the person's own send, the thread keeps to its foot (conversation 22)", () => {
  function setUp() {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const t = thread(2_000);
    const ref = { current: t.log };
    const toLatest = () => (t.log.scrollTop = t.log.scrollHeight);
    const { result } = renderHook(() => useFollowOwnSend(ref, toLatest));
    return { ...t, send: result.current };
  }

  it("follows the answer down as it is drawn", () => {
    const { log, grows, send } = setUp();
    act(() => send());
    expect(log.scrollTop).toBe(1_600);
    grows(300);
    expect(log.scrollTop).toBe(1_900);
  });

  it("is handed back when something else moves the thread off its foot (a lesson, a link, the scroll bar), and is not pulled down again", () => {
    const { log, grows, send } = setUp();
    act(() => send());
    // A card an earlier turn holds is brought into view by something other than this hook (TALK-21 step 4).
    log.scrollTop = 900;
    grows(300);
    expect(log.scrollTop).toBe(900);
  });

  it("is handed back by a wheel in the thread, as before", () => {
    const { log, grows, send } = setUp();
    act(() => send());
    log.dispatchEvent(new Event("wheel"));
    grows(300);
    expect(log.scrollTop).toBe(1_600);
  });
});
