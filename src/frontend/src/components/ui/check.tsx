import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The one check box and the one radio (ARCH-011): the house's own, never the browser's. A 20 px box (a circle for a
 * radio) with the field's edge (3:1), filled with the accent when chosen — a white tick, a white dot — and the house focus
 * ring. They sit in a `CheckRow`: the whole row, words included, is what a finger presses, a thumb's height on touch.
 *
 * A setting that takes effect at once is a switch (`role="switch"`); a choice made in a form and saved with it is
 * one of these.
 */
const BOX =
  "peer size-5 shrink-0 cursor-pointer appearance-none border border-border-field bg-surface transition-colors checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:border-border disabled:bg-quiet motion-reduce:transition-none";

type BoxProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

export const Checkbox = React.forwardRef<HTMLInputElement, BoxProps>(({ className, ...props }, ref) => (
  <span className={cn("relative mt-0.5 inline-flex size-5 shrink-0", className)}>
    <input ref={ref} type="checkbox" className={cn(BOX, "rounded-xxs")} {...props} />
    <Check aria-hidden strokeWidth={3} className="pointer-events-none absolute inset-0.5 hidden size-4 text-primary-ink peer-checked:block" />
  </span>
));
Checkbox.displayName = "Checkbox";

export const Radio = React.forwardRef<HTMLInputElement, BoxProps>(({ className, ...props }, ref) => (
  <span className={cn("relative mt-0.5 inline-flex size-5 shrink-0", className)}>
    <input ref={ref} type="radio" className={cn(BOX, "rounded-full")} {...props} />
    <span aria-hidden className="pointer-events-none absolute inset-1.5 hidden rounded-full bg-surface peer-checked:block" />
  </span>
));
Radio.displayName = "Radio";

/**
 * A check box or radio and its words, as one pressable row: the box at the top of the first line, the words beside it
 * (a title, and a line about it), at least a thumb's height where it is worked by touch.
 */
export function CheckRow({ control, children, className, ...rest }: { control: React.ReactNode; children: React.ReactNode } & Omit<React.LabelHTMLAttributes<HTMLLabelElement>, "children">) {
  return (
    <label className={cn("flex min-h-10 cursor-pointer items-start gap-3 py-2 touch:min-h-touch", className)} {...rest}>
      {control}
      <span className="flex min-w-0 flex-col gap-0.5 text-pretty">{children}</span>
    </label>
  );
}
