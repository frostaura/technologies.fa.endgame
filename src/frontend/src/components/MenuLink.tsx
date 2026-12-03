import type { ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { sameRoute, useLocation } from "@/lib/router";
import { cn } from "@/lib/utils";
import { Link } from "./Link";

/**
 * One row of a menu or a sheet of pages (More, a tablet's Menu, the account menu): a link to its page — or, on that very
 * page, where you are. The ONE rule for every menu (final review T4: on Hiring, More offered Hiring with no mark, and
 * pressing it only closed the menu): the current page is marked `aria-current="page"` with a check, and is not a link,
 * so it is never a tap that does nothing. `defaultScope` is the scope a page without one shows (the organisation's).
 */
export function MenuLink({ href, defaultScope, onClick, className, children }: { href: string; defaultScope?: string | null; onClick?: () => void; className: string; children: ReactNode }) {
  const here = sameRoute(href, useLocation(), defaultScope);
  if (here)
    return (
      <span aria-current="page" data-here="" className={cn(className, "cursor-default hover:bg-transparent")}>
        {children}
        <Check aria-hidden className="size-4 shrink-0 text-primary" />
      </span>
    );
  return (
    <Link href={href} onClick={onClick} className={className}>
      {children}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
    </Link>
  );
}
