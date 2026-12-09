import { useEffect, type RefObject } from "react";
import { OWN_SEND } from "./useFollowOwnSend";

/** The room kept above a card's head when the thread opens on it: clear of the thread's top fade. */
const HEAD_ROOM = 24;

/** How long after opening the thread keeps placing itself while what it holds fills in (cards read their logs). */
const SETTLE_MS = 4000;

/** What a thread opens on: the newest work card (its post's head, when the work was posted), or an approval standing alone in the thread. */
const CARD = "[data-work-card], [data-standalone-approval]";

/** The head of a turn: the message a person sent, which its reply answers. */
const TURN_HEAD = "[data-own-message]";

/**
 * Where the thread stands to show the head of the newest turn (conversation 12): a reply longer than the view opens on
 * the question and the reply's first lines, never on the reply's tail. Moves up only, and only when the head is above
 * the line under the header.
 */
export function turnHeadScroll(view: { top: number; scrollTop: number }, head: { top: number } | null, room = HEAD_ROOM): number {
  if (!head) return view.scrollTop;
  const line = view.top + room;
  if (head.top >= line) return view.scrollTop;
  return Math.max(0, view.scrollTop - (line - head.top));
}

/**
 * The room to leave above what the thread opens on: the gap to whatever is drawn just before it, at most
 * {@link HEAD_ROOM} — so no sliver of the bubble before a card shows above it (conversation 13).
 */
function roomAbove(el: Element): number {
  let prev: Element | null = null;
  for (let at: Element | null = el; at && !prev; at = at.parentElement) {
    if (at.matches("[data-thread]")) break;
    let sib = at.previousElementSibling;
    while (sib && sib.getBoundingClientRect().height === 0) sib = sib.previousElementSibling;
    prev = sib;
  }
  if (!prev) return HEAD_ROOM;
  const gap = el.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
  return Math.max(0, Math.min(HEAD_ROOM, Math.round(gap)));
}

/**
 * Where the thread should stand when it opens (real-stack 12, conversation 4): at its foot — unless the newest card is
 * cut by the top of the view, when it moves up just far enough that the card's head (what the work is, its status, its
 * meter) sits under the header, clear of the fade. A card wholly above the view is history and leaves the foot alone.
 * Returns the scroll position to take; it never moves down from the foot.
 */
export function openingScroll(view: { top: number; scrollTop: number }, card: { top: number; bottom: number } | null, room = HEAD_ROOM, newest = false): number {
  if (!card) return view.scrollTop;
  const line = view.top + room;
  // Wholly above, it is history — unless nothing but quiet lines follow it (ended work folded, how the level stands).
  if ((card.bottom <= view.top && !newest) || card.top >= line) return view.scrollTop;
  return Math.max(0, view.scrollTop - (line - card.top));
}

/**
 * What may follow the newest card without making it history: ended work folded to a line, a fold of such work, how the
 * level stands, what waits for you (ARCH-012, agents in the conversation). The thread still opens on the card's head.
 */
const QUIET = "[data-agent-post=ended], [data-ended-burst], [data-glance], [data-waiting-for-you]";

function onlyQuietAfter(log: HTMLElement, card: Element): boolean {
  const column = log.firstElementChild;
  let top: Element | null = card;
  while (top && top.parentElement !== column) top = top.parentElement;
  if (!top) return false;
  for (let sib = top.nextElementSibling; sib; sib = sib.nextElementSibling) {
    if (sib.getBoundingClientRect().height === 0) continue;
    if (!sib.matches(QUIET)) return false;
  }
  return true;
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
      // An empty thread opens on its heading: in a short pane its suggestions never push "Ask about …" up under the
      // header (console-desktop 21). Where it fits it sits at the foot by the composer anyway (`mt-auto`).
      if (log.querySelector("[data-state=empty]") && !log.querySelector(`${CARD}, ${TURN_HEAD}`)) {
        log.scrollTop = 0;
        placed = 0;
        return;
      }
      log.scrollTop = log.scrollHeight;
      const cards = log.querySelectorAll(CARD);
      // A card inside a post by whoever does the work opens on the post's head: who, and what they are doing now (ARCH-012).
      const last = cards[cards.length - 1] ?? null;
      const card = last?.closest("[data-agent-post]") ?? last;
      const heads = log.querySelectorAll(TURN_HEAD);
      const head = heads[heads.length - 1] ?? null;
      const view = { top: log.getBoundingClientRect().top, scrollTop: log.scrollTop };
      // The newest card when it belongs to the newest turn (or there is no turn head); otherwise that turn's head.
      const cardIsNewest = !!card && (!head || !!(head.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING));
      if (cardIsNewest && card) log.scrollTop = openingScroll(view, card.getBoundingClientRect(), roomAbove(card), onlyQuietAfter(log, card));
      else if (head) log.scrollTop = turnHeadScroll(view, head.getBoundingClientRect(), roomAbove(head));
      placed = log.scrollTop;
    };
    const byHand = () => {
      touched = true;
    };
    const onScroll = () => {
      const atFoot = log.scrollHeight - log.scrollTop - log.clientHeight <= 2;
      if (!touched && log.clientHeight > 0 && Math.abs(log.scrollTop - placed) > 2 && !atFoot) touched = true;
      if (log.clientHeight > 0) anchor = anchorOf(log);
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
        // A change of mode (wider, full width, back) the person has not scrolled since: placed afresh, so it never lands
        // mid-card with the card's head under the header (conversation 2).
        if (!touched) {
          until = Math.max(until, Date.now() + 1000);
          requestAnimationFrame(place);
        } else if (anchor?.el.isConnected) {
          const a = anchor;
          const drift = a.el.getBoundingClientRect().top - log.getBoundingClientRect().top - a.offset;
          log.scrollTop += drift;
        }
      }
      shown = nowShown;
      width = log.clientWidth;
    };

    requestAnimationFrame(place);
    // Anything the person does IN the thread — scrolling it, a key, a press — hands it to them. A press on the pane's own
    // controls (wider, full width) is not reading: the thread is placed again for the new width (conversation 2).
    const pane = log;
    log.addEventListener("wheel", byHand, { passive: true });
    log.addEventListener("touchstart", byHand, { passive: true });
    pane.addEventListener("keydown", byHand);
    pane.addEventListener("pointerdown", byHand);
    log.addEventListener("scroll", onScroll, { passive: true });
    // The person's own send: from then the thread follows what they sent, never placed back up to an older card.
    log.addEventListener(OWN_SEND, byHand);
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
      log.removeEventListener(OWN_SEND, byHand);
      mutations.disconnect();
      sizes?.disconnect();
    };
  }, [ref, key, drawn]);
}
