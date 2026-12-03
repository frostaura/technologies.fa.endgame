import { useCallback, useEffect, useRef, type RefObject } from "react";

/** How long after the person's own send the thread keeps to its foot while what was sent and its answer are drawn. */
const FOLLOW_MS = 20_000;

/** Said on the thread when the person sends: the opening placement (`threadOpening.ts`) stops placing it from then. */
export const OWN_SEND = "endgame:own-send";

/** How near its foot the thread may stand and still be where this hook put it (the foot moves as the answer is drawn). */
const AT_FOOT = 2;

/**
 * After the person's OWN send, the thread stays at its foot (conversation 22): what was sent, then its answer, as they
 * are drawn — also as the pictures in it load and grow, which no change to the thread's children announces, so the
 * thread would otherwise stop on the pictures with the reply below unseen. Scrolling, a key or a touch in the thread
 * hands it back to the person at once — and so does any move of the thread away from its foot that this hook did not
 * make (the scroll bar dragged, a link to an earlier card, a lesson bringing a card into view): kept to its foot after
 * that, the thread pulled what was just brought into view back out of it each time the answer grew (TALK-21 step 4 on
 * a phone, within 20 s of the send: the work card's ring cut to 12 % by the thread's edge). Returns what a send calls.
 */
export function useFollowOwnSend(ref: RefObject<HTMLElement | null>, toLatest: () => void, drawn = true): () => void {
  const until = useRef(0);
  /** Where this hook last put the thread (its scroll position then); -1 before it has. */
  const placed = useRef(-1);
  const latest = useRef(toLatest);
  useEffect(() => {
    latest.current = toLatest;
  });
  const follow = useCallback(() => {
    latest.current();
    if (ref.current) placed.current = ref.current.scrollTop;
  }, [ref]);
  useEffect(() => {
    const log = ref.current;
    const column = log?.firstElementChild;
    if (!log || !column) return;
    const stop = () => {
      until.current = 0;
    };
    const grew = () => {
      if (Date.now() < until.current) follow();
    };
    const moved = () => {
      if (until.current === 0 || log.clientHeight === 0) return;
      const atFoot = log.scrollHeight - log.scrollTop - log.clientHeight <= AT_FOOT;
      if (!atFoot && Math.abs(log.scrollTop - placed.current) > AT_FOOT) stop();
    };
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(grew);
    sizes?.observe(column);
    log.addEventListener("wheel", stop, { passive: true });
    log.addEventListener("touchstart", stop, { passive: true });
    log.addEventListener("keydown", stop);
    log.addEventListener("scroll", moved, { passive: true });
    return () => {
      sizes?.disconnect();
      log.removeEventListener("wheel", stop);
      log.removeEventListener("touchstart", stop);
      log.removeEventListener("keydown", stop);
      log.removeEventListener("scroll", moved);
    };
  }, [ref, drawn, follow]);
  return useCallback(() => {
    until.current = Date.now() + FOLLOW_MS;
    ref.current?.dispatchEvent(new Event(OWN_SEND));
    follow();
  }, [ref, follow]);
}
