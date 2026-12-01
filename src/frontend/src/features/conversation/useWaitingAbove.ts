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

/** The room kept above the question's card when the thread is taken to it: clear of the thread's top fade. */
const HEAD_ROOM = 24;

/** How long the thread keeps the question in place while the turns around it fill in as they come into view. */
const HOLD_MS = 2000;

/**
 * What the highlight marks, for a moment, once the thread has been taken to the question: the card's OWN edge tinted in
 * the accent (a ring hugging it, no offset), never a second outline drawn apart from it at another radius (conversation 5).
 */
export const SOUGHT_CLASS = "border-primary ring-1 ring-primary";

/** The card the open question sits in: an approval standing alone, or the work card it belongs to. */
export function cardOf(question: Element): HTMLElement {
  return question.closest<HTMLElement>("[data-standalone-approval], [data-work-card]") ?? (question as HTMLElement);
}

/** What the focus lands on when the thread is taken to a question: the card's own heading, made focusable for it. */
export function headingOf(card: Element, question: Element): HTMLElement | null {
  const heading = card.querySelector<HTMLElement>("[data-card-heading]") ?? card.querySelector<HTMLElement>("[data-approval-question]") ?? question.closest("section")?.querySelector<HTMLElement>("h4") ?? null;
  if (heading && !heading.hasAttribute("tabindex")) heading.tabIndex = -1;
  return heading;
}

/** The scroll position of `log` that puts `el`'s top {@link HEAD_ROOM} under the log's own top edge. */
export function scrollFor(log: { top: number; scrollTop: number }, elTop: number): number {
  return Math.max(0, log.scrollTop + (elTop - log.top) - HEAD_ROOM);
}

/**
 * Takes the thread to a question waiting above what can be seen (conversation 11): the THREAD's own scroll box moves —
 * never the window, as `scrollIntoView` did — so the question's card sits just under the thread's top. While the turns
 * around it fill in (an earlier turn is read from its log as it comes into view and grows), the card is held there, until
 * the person scrolls or types themselves. The card is marked for a moment so the eye finds it. Returns a stop.
 */
export function scrollToWaiting(log: HTMLElement | null, question: Element | null, hold = HOLD_MS): () => void {
  if (!log || !question?.isConnected) return () => undefined;
  const card = cardOf(question);
  const place = () => {
    if (!card.isConnected) return;
    const to = scrollFor({ top: log.getBoundingClientRect().top, scrollTop: log.scrollTop }, card.getBoundingClientRect().top);
    if (Math.abs(log.scrollTop - to) > 1) log.scrollTop = to;
  };
  place();
  let frame = 0;
  const until = Date.now() + hold;
  const stop = () => {
    cancelAnimationFrame(frame);
    log.removeEventListener("wheel", stop);
    log.removeEventListener("touchstart", stop);
    log.removeEventListener("keydown", stop);
  };
  const tick = () => {
    place();
    if (Date.now() < until) frame = requestAnimationFrame(tick);
    else stop();
  };
  frame = requestAnimationFrame(tick);
  log.addEventListener("wheel", stop, { passive: true });
  log.addEventListener("touchstart", stop, { passive: true });
  log.addEventListener("keydown", stop);
  const marks = SOUGHT_CLASS.split(" ");
  card.classList.add(...marks);
  card.dataset.sought = "";
  setTimeout(() => {
    card.classList.remove(...marks);
    delete card.dataset.sought;
  }, hold);
  // The card's heading takes the focus, so a keyboard is where the eye is — never Approve, where one stray Enter would
  // answer a question days old (conversation 4). Tab from there reaches the answer.
  headingOf(card, question)?.focus({ preventScroll: true });
  return stop;
}

/**
 * Whether any run of this conversation — a turn, or the work a turn started — has a question waiting for an answer, read
 * from the run logs already held: the collapsed rail says so, since nothing else would (conversation 5).
 */
export function answerWaiting(logs: Record<string, { events: readonly { type: string; payload?: Record<string, unknown> | null }[] } | undefined>, runIds: readonly string[]): boolean {
  for (const id of runIds) {
    const events = logs[id]?.events ?? [];
    if (events.some((e) => e.type === "run.finished")) continue;
    const asked = new Set<string>();
    for (const e of events) {
      const approval = typeof e.payload?.approvalId === "string" ? e.payload.approvalId : null;
      if (!approval) continue;
      if (e.type === "approval.requested") asked.add(approval);
      else if (e.type === "approval.answered") asked.delete(approval);
    }
    if (asked.size > 0) return true;
  }
  return false;
}
