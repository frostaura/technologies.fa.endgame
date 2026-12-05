import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * The tag's look: five tones, one line. Pages never draw it — a status tag is `StatusTag` from `status.tsx`, the one status
 * vocabulary (ARCH-011), which maps every status the console shows to one of eight states and its tone.
 *
 * A tag is one line: it never wraps, and a label too long for its room is cut with the whole of it in the tooltip.
 */
const badgeVariants = cva("inline-flex h-6 max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold normal-case tracking-normal", {
  variants: {
    tone: {
      neutral: "bg-quiet text-quiet-text",
      info: "bg-primary-tint text-primary-hover",
      good: "bg-success-tint text-success-text",
      warn: "bg-warn-tint text-warn-text",
      bad: "bg-attention-tint text-attention-text",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, title, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} title={title ?? (typeof children === "string" ? children : undefined)} {...props}>
      {typeof children === "string" ? <span className="truncate">{children}</span> : children}
    </span>
  );
}

export { badgeVariants };
