import { useEffect, useState, type RefObject } from "react";

/** A question still open in the thread: its Approve and Decline are drawn (an answered one keeps a receipt instead). */
const OPEN_QUESTION = "[data-approval-actions]";

/**
 * The open question in a thread that is scrolled out of sight above what can be seen, if any (conversation 26): a
 * question asked days up a long history would otherwise wait with nothing at the foot of the thread saying so.
 */
export function useWaitingAbove(ref: RefObject<HTMLElement | null>, drawn = true): HTMLElement | null {
  const [above, setAbove] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const log = ref.current;
    if (!log || !drawn) return;
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = log.getBoundingClientRect().top;
        const open = [...log.querySelectorAll<HTMLElement>(OPEN_QUESTION)].filter((el) => el.getBoundingClientRect().bottom < top);
        setAbove(open[open.length - 1] ?? null);
      });
    };
    read();
    log.addEventListener("scroll", read, { passive: true });
    const mutations = new MutationObserver(read);
    mutations.observe(log, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      log.removeEventListener("scroll", read);
      mutations.disconnect();
    };
  }, [ref, drawn]);
  return above;
}
