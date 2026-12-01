import { useCallback, useEffect, useRef, type RefObject } from "react";

/** How long after the person's own send the thread keeps to its foot while what was sent and its answer are drawn. */
const FOLLOW_MS = 20_000;

/** Said on the thread when the person sends: the opening placement (`threadOpening.ts`) stops placing it from then. */
export const OWN_SEND = "endgame:own-send";

/**
 * After the person's OWN send, the thread stays at its foot (conversation 22): what was sent, then its answer, as they
 * are drawn — also as the pictures in it load and grow, which no change to the thread's children announces, so the
 * thread would otherwise stop on the pictures with the reply below unseen. Scrolling, a key or a touch in the thread
 * hands it back to the person at once. Returns what a send calls.
 */
export function useFollowOwnSend(ref: RefObject<HTMLElement | null>, toLatest: () => void, drawn = true): () => void {
  const until = useRef(0);
  const latest = useRef(toLatest);
  useEffect(() => {
    latest.current = toLatest;
  });
  useEffect(() => {
    const log = ref.current;
    const column = log?.firstElementChild;
    if (!log || !column) return;
    const stop = () => {
      until.current = 0;
    };
    const grew = () => {
      if (Date.now() < until.current) latest.current();
    };
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(grew);
    sizes?.observe(column);
    log.addEventListener("wheel", stop, { passive: true });
    log.addEventListener("touchstart", stop, { passive: true });
    log.addEventListener("keydown", stop);
    return () => {
      sizes?.disconnect();
      log.removeEventListener("wheel", stop);
      log.removeEventListener("touchstart", stop);
      log.removeEventListener("keydown", stop);
    };
  }, [ref, drawn]);
  return useCallback(() => {
    until.current = Date.now() + FOLLOW_MS;
    ref.current?.dispatchEvent(new Event(OWN_SEND));
    latest.current();
  }, [ref]);
}
