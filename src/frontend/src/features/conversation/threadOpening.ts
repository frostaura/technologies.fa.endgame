import { useEffect, type RefObject } from "react";

/** The room kept above a card's head when the thread opens on it: clear of the thread's top fade. */
const HEAD_ROOM = 24;

/** How long after opening the thread keeps placing itself while what it holds fills in (cards read their logs). */
const SETTLE_MS = 4000;

/** What a thread opens on: the newest work card, or an approval standing alone in the thread. */
const CARD = "[data-work-card], [data-standalone-approval]";

/**
 * Where the thread should stand when it opens (real-stack 12, conversation 4): at its foot — unless the newest card is
 * cut by the top of the view, when it moves up just far enough that the card's head (what the work is, its status, its
 * meter) sits under the header, clear of the fade. A card wholly above the view is history and leaves the foot alone.
 * Returns the scroll position to take; it never moves down from the foot.
 */
export function openingScroll(view: { top: number; scrollTop: number }, card: { top: number; bottom: number } | null): number {
  if (!card) return view.scrollTop;
  const line = view.top + HEAD_ROOM;
  if (card.bottom <= view.top || card.top >= line) return view.scrollTop;
  return Math.max(0, view.scrollTop - (line - card.top));
}

/** The first thing in the thread still in view, and how far its top stands from the view's: what a reader is reading. */
function anchorOf(log: HTMLElement): { el: Element; offset: number } | null {
  const top = log.getBoundingClientRect().top;
  const column = log.firstElementChild;
  if (!column) return null;
  for (const el of column.children) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.bottom > top) return { el, offset: r.top - top };
  }
  return null;
}

/**
 * Opens a conversation's thread where it should stand (see {@link openingScroll}), keeps it there while the history and
 * its cards fill in, and again each time the thread is shown (a sheet or a drawer opened). Once the person scrolls, it
 * leaves the thread to them — and when the pane changes width (wider, full width, back), what they were reading stays
 * where it was instead of the thread jumping (conversation 5). Runs after {@link useFollowLatest}, which it refines.
 */
export function useOpenAtLatestCard(ref: RefObject<HTMLElement | null>, key: string, drawn = true): void {
  useEffect(() => {
    const log = ref.current;
    if (!log) return;
    let touched = false;
    let until = Date.now() + SETTLE_MS;
    let width = log.clientWidth;
    let shown = log.clientHeight > 0;
    let anchor: { el: Element; offset: number } | null = null;
    /** Where this hook last put the thread: a scroll anywhere else (not the foot) was someone else's — a person, a link, a lesson. */
    let placed = -1;

    const place = () => {
      if (touched || log.clientHeight === 0 || Date.now() > until) return;
      log.scrollTop = log.scrollHeight;
      const cards = log.querySelectorAll(CARD);
      const card = cards[cards.length - 1]?.getBoundingClientRect() ?? null;
      log.scrollTop = openingScroll({ top: log.getBoundingClientRect().top, scrollTop: log.scrollTop }, card);
      placed = log.scrollTop;
    };
    const byHand = () => {
      touched = true;
    };
    const onScroll = () => {
      const atFoot = log.scrollHeight - log.scrollTop - log.clientHeight <= 2;
      if (!touched && log.clientHeight > 0 && Math.abs(log.scrollTop - placed) > 2 && !atFoot) touched = true;
      if (touched) anchor = anchorOf(log);
    };
    const onContent = () => place();
    const onResize = () => {
      const nowShown = log.clientHeight > 0;
      if (nowShown && !shown) {
        // Shown again: placed afresh, as if just opened.
        touched = false;
        until = Date.now() + SETTLE_MS;
        requestAnimationFrame(place);
      } else if (log.clientWidth !== width) {
        if (!touched || Date.now() <= until) requestAnimationFrame(place);
        else if (anchor?.el.isConnected) {
          const a = anchor;
          const drift = a.el.getBoundingClientRect().top - log.getBoundingClientRect().top - a.offset;
          log.scrollTop += drift;
        }
      }
      shown = nowShown;
      width = log.clientWidth;
    };

    requestAnimationFrame(place);
    // Anything the person does in the pane — scrolling the thread, typing, a press — hands the thread to them.
    const pane = log.closest("section") ?? log;
    log.addEventListener("wheel", byHand, { passive: true });
    log.addEventListener("touchstart", byHand, { passive: true });
    pane.addEventListener("keydown", byHand);
    pane.addEventListener("pointerdown", byHand);
    log.addEventListener("scroll", onScroll, { passive: true });
    const mutations = new MutationObserver(onContent);
    mutations.observe(log, { childList: true, subtree: true, characterData: true });
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onResize);
    sizes?.observe(log);
    return () => {
      log.removeEventListener("wheel", byHand);
      log.removeEventListener("touchstart", byHand);
      pane.removeEventListener("keydown", byHand);
      pane.removeEventListener("pointerdown", byHand);
      log.removeEventListener("scroll", onScroll);
      mutations.disconnect();
      sizes?.disconnect();
    };
  }, [ref, key, drawn]);
}
