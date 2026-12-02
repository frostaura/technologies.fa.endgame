import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * The one button (ARCH-011). A label never runs out of its column: a button is at most as wide as its
 * column (`max-w-column`, measured with the button's own margins, so a quiet button pulled to its column's edge by a
 * negative margin keeps every word), and only a label really too long for that column (an app's 200-character
 * name) is cut with an ellipsis, the whole of it in the tooltip. TWO heights, each with its role, each at least 44
 * wherever the screen is worked by touch:
 *
 * - `md` 40 (the default): every action on a page, in a card, a form, a decision or a confirmation — and the height of
 *   every text box and select (`inputClass`), so a field and the button beside it are always the same height.
 * - `sm` 32: only inside a dense row of other things — a table row, a toolbar, a row of chips or links.
 *
 * (`lg` is the retired third height: it draws as `md`.) One corner radius (`rounded-xs`); one label size (`text-sm`);
 * five variants; one disabled look for every variant: no fill, a faint outline (`border-strong`, lighter than a secondary's
 * field edge) and faint words (`ink-disabled`, lighter than `muted`) — clearly lighter than
 * any enabled button, and never a grey fill (a filled grey box reads as a tag: console-desktop 5 #3, 6 #39, console-small
 * 6 #23), never a faded colour. A pill is a chip, never a button.
 *
 * - `primary`: the one thing to do here.
 * - `secondary`: an outlined choice beside it, or a safe way back.
 * - `quiet`: words in the link colour, for a minor action in a row or under a card.
 * - `danger`: the confirm of a confirmation that removes, cancels, declines or lets go.
 * - `danger-outline`: the control that asks to remove, before its confirmation — THE one look of every "Remove",
 *   "Delete", "Let go", "Revoke" or "Stop sharing" a page offers (never a plain link, never red words); `size="sm"` in a
 *   table row. Quiet — an outline and body-coloured words, red only under the pointer or the focus — so rows of them never
 *   stack into a column of red; red belongs to the confirmation it opens.
 *
 * `icon`: a square button holding only an icon (it carries an `aria-label`).
 */
const buttonVariants = cva(
  "inline-flex max-w-column shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xs font-semibold transition-colors duration-150 motion-reduce:transition-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:border disabled:border-border-strong disabled:bg-transparent disabled:text-ink-disabled disabled:shadow-none aria-disabled:pointer-events-none aria-disabled:border aria-disabled:border-border-strong aria-disabled:bg-transparent aria-disabled:text-ink-disabled",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-ink hover:bg-primary-hover",
        secondary: "border border-border-field bg-surface text-ink hover:bg-ground",
        quiet: "bg-transparent text-primary-link hover:bg-primary-tint hover:text-primary-hover",
        danger: "bg-attention-text text-primary-ink hover:bg-attention-strong",
        // Quiet until it is pointed at: a page of rows never reads as a column of red buttons (console-desktop 8 #19, small
        // 8 #17 #28). The red is the confirmation's, which this opens; here it shows only under the pointer or the focus.
        "danger-outline": "border border-border-field bg-surface text-ink-body hover:border-attention-text hover:bg-attention-tint hover:text-attention-text focus-visible:border-attention-text focus-visible:text-attention-text",
        /** @deprecated Retired names, kept only for the conversation lane's files until they adopt the five (design.test.ts holds them there). */
        outline: "border border-border-field bg-surface text-ink hover:bg-ground",
        /** @deprecated See `outline`. */
        soft: "border border-border-field bg-surface text-ink hover:bg-ground",
        /** @deprecated See `outline`. */
        ghost: "bg-transparent text-primary-link hover:bg-primary-tint hover:text-primary-hover",
      },
      size: {
        sm: "h-8 px-3 text-sm touch:h-auto touch:min-h-touch",
        md: "h-10 px-4 text-sm touch:h-auto touch:min-h-touch",
        /** @deprecated The retired third height: drawn as `md` (two heights, ARCH-011). */
        lg: "h-10 px-4 text-sm touch:h-auto touch:min-h-touch",
        icon: "size-10 shrink-0 p-0 touch:size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, type, children, title, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  // A label of plain words (`Archive {name}` is several strings): cut with an ellipsis when it outgrows its column.
  const parts = Array.isArray(children) ? children : [children];
  const words = !asChild && parts.length > 0 && parts.every((c) => typeof c === "string" || typeof c === "number");
  const text = words ? parts.join("") : "";
  return (
    <Comp ref={ref} type={asChild ? undefined : (type ?? "button")} title={title ?? (words && text.length > 40 ? text : undefined)} className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {words ? <span className="min-w-0 truncate">{children}</span> : children}
    </Comp>
  );
});
Button.displayName = "Button";

export { buttonVariants };
