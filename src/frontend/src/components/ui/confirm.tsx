import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { StillNeeded } from "./field";

/**
 * The control a person last pressed, and where it was when they pressed it: the trigger a confirmation that
 * opens next is anchored to. Read at the press, because a page often hides the trigger while it asks.
 */
let lastPress: { rect: DOMRect; at: number } | null = null;
if (typeof document !== "undefined")
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target instanceof Element ? e.target.closest("button, a, [role='button']") : null;
      if (el) lastPress = { rect: el.getBoundingClientRect(), at: Date.now() };
    },
    true,
  );

/**
 * Anchor `card` to the control that opened it. The card is always its column's width — in the flow, directly after the
 * row or cell that holds its trigger — so it can never leave its card or column, never run under the docked pane or the
 * rail, and never open a band of white beside itself: the band it opens is the card. What ties it to the control is its
 * pointer, a notch in its top edge over the middle of that control (the distance from the card's left edge, which this
 * returns), wherever the control sits along the column.
 */
function anchorToTrigger(el: HTMLElement | null): number | null {
    const press = lastPress;
    if (!el || !press || Date.now() - press.at > 2000) return null;
    const card = el.getBoundingClientRect();
    const trigger = press.rect;
    if (trigger.right < card.left || trigger.left > card.right) return null;
    const middle = trigger.left + trigger.width / 2 - card.left;
    // Only where it really points at the control: a card that could not reach it shows no pointer.
    return middle >= 16 && middle <= card.width - 16 ? Math.round(middle) : null;
}

/**
 * The one confirmation (ARCH-011), and the one inline form: a card in the flow, directly under the control
 * that asked (anchored to it, see {@link anchorToTrigger}), with the question, what follows, an optional field, and
 * the two choices: a confirm and an outlined safe choice. Used wherever something is dropped,
 * cancelled, declined, deleted, removed, revoked or let go — and, with `destructive={false}`, for a short
 * form that changes a setting in place (a budget, a manager). Escape is the way back. It scrolls itself fully
 * into view, above a phone's bottom bar.
 *
 * `onSubmit` makes it a form, for a confirmation that takes a field (`children`), such as a reason. `needs` is what that
 * form still lacks (`stillNeeded` in `field.tsx`): while it is set the confirm is off and says why, in a quiet line under the choices.
 *
 * `flat`: inside a card already drawn (Manage's add forms), it is part of that card — the card's own padding, no edge,
 * lift or fill of its own — never a card in a card.
 */
export function ConfirmCard({
  label,
  question,
  detail,
  confirm,
  cancel,
  onConfirm,
  onCancel,
  onSubmit,
  busy = false,
  needs = null,
  destructive = true,
  role = "group",
  focus = false,
  flat = false,
  className,
  also,
  children,
}: {
  /** The accessible name of the card ("Confirm letting go"). */
  label: string;
  question: ReactNode;
  detail?: ReactNode;
  confirm: string;
  cancel: string;
  onConfirm?: () => void;
  onCancel: () => void;
  onSubmit?: (event: FormEvent) => void;
  busy?: boolean;
  /** What the form still lacks, from `stillNeeded`: the confirm is off and this says why (a disabled control always says why). */
  needs?: string | null;
  /** False for a confirmation that commits rather than removes (building against a verdict). */
  destructive?: boolean;
  role?: "group" | "alertdialog";
  /** Move the focus to the card when it opens. */
  focus?: boolean;
  /** Inside a card already drawn: part of that card, not a raised card of its own. */
  flat?: boolean;
  className?: string;
  /**
   * A further, rarer way out of the same form ("Remove the cap" beside "Save the cap"): a quiet control on a line of its
   * own UNDER the two choices, never between a field and its save.
   */
  also?: ReactNode;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const questionId = useId();
  const needsId = useId();
  const [pointer, setPointer] = useState<number | null>(null);
  useLayoutEffect(() => setPointer(flat ? null : anchorToTrigger(ref.current)), [flat]);
  // It opens where it was asked for, and all of it comes into view — above a phone's bottom bar (its scroll margin).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (focus) el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [focus]);
  const body = (
    <>
      {/* The pointer: a small notch in the card's own edge, over the middle of the control that asked. */}
      {pointer !== null && (
        <span aria-hidden data-confirm-pointer="" style={{ left: pointer }} className="absolute -top-1.5 size-3 -translate-x-1/2 rotate-45 border-l border-t border-border-strong bg-surface" />
      )}
      {/*
        One layout: the question (and what follows, and any field) first, then the two choices — what was asked, then the safe
        way back. In a column with the room (`confirm-row`) the question sits on the left and the choices on the right of one
        slim band; narrower, the choices come under it, side by side where two fit (`confirm-pair`, from sm), each hugging
        its words above one least width, and stacked, each the card's full width, on a phone or in a narrow side column.
      */}
      <div className={cn("flex flex-col gap-3 confirm-row:flex-row confirm-row:justify-between confirm-row:gap-8", children ? "confirm-row:items-end" : "confirm-row:items-center")}>
        <div className="flex min-w-0 max-w-prose flex-col gap-2 confirm-row:flex-1">
          <p id={questionId} className="font-semibold text-ink">
            {question}
          </p>
          {detail && <p className="text-sm text-ink-body">{detail}</p>}
          {children}
        </div>
        <div data-confirm-choices="" className="flex shrink-0 flex-col gap-2 sm:confirm-pair:flex-row sm:confirm-pair:items-center">
          <Button variant={destructive ? "danger" : "primary"} type={onSubmit ? "submit" : "button"} onClick={onSubmit ? undefined : onConfirm} disabled={busy || !!needs} aria-describedby={needs ? needsId : undefined} className="sm:confirm-pair:min-w-28">
            {confirm}
          </Button>
          <Button variant="secondary" onClick={onCancel} className="sm:confirm-pair:min-w-28">
            {cancel}
          </Button>
        </div>
      </div>
      {/* What the form still lacks, under the choices: on the right with them in one band, at the left when they stack. */}
      <StillNeeded id={needsId} why={needs} className="mt-2 confirm-row:text-right" />
      {also && (
        <div data-confirm-also="" className="mt-3 flex border-t pt-3">
          {also}
        </div>
      )}
    </>
  );
  const look = cn(
    // ONE width: its column's (in a row of controls it takes a line of its own). It never leaves the card or
    // column it belongs to, and its own box is the container its layout reads (`confirm-box`).
    "confirm-box w-full min-w-0 shrink-0 scroll-mb-nav-safe scroll-mt-4 text-left outline-none",
    flat
      ? "pt-2"
      : "relative mt-2 rounded-md border border-border-strong bg-surface p-4 shadow-raised",
    className,
  );
  const keys = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
  return onSubmit ? (
    <form ref={ref as RefObject<HTMLFormElement>} data-confirm="" data-pointer={pointer !== null ? "" : undefined} aria-label={label} tabIndex={-1} onKeyDown={keys} onSubmit={onSubmit} className={look}>
      {body}
    </form>
  ) : (
    <div ref={ref as RefObject<HTMLDivElement>} data-confirm="" data-pointer={pointer !== null ? "" : undefined} role={role} aria-label={label} aria-describedby={questionId} tabIndex={-1} onKeyDown={keys} className={look}>
      {body}
    </div>
  );
}
