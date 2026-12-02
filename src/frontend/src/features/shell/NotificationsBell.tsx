import { useCallback, useId, useRef, useState } from "react";
import { SIDE_TITLE } from "@/components/ui/page";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Link } from "@/components/Link";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { ACTION_LINK } from "@/components/ui/layout";
import { Popover } from "@/components/ui/popover";
import { BellIcon, NotificationFeed } from "../notifications/NotificationFeed";
import { useUnread } from "../notifications/useUnread";
import { useOrganisationUnknown } from "@/lib/useActiveOrganisation";

const base = "flex min-h-touch min-w-touch items-center justify-center rounded-xs text-ink-muted hover:bg-ground hover:text-ink";

/**
 * The bell in the header: the unread count, and the feed beneath it. On a phone it is a link to the
 * full feed, which uses the whole screen; on anything wider it opens the feed in place.
 */
export function NotificationsBell({ organisation }: { organisation: string }) {
  // While the organisation cannot be read, no unread count beside a page that says nothing is known (console-small 8 #8).
  const unknown = useOrganisationUnknown();
  const counted = useUnread(organisation);
  const unread = unknown ? null : counted;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const label = unread === null ? "Notifications" : unread === 0 ? "Notifications, none unread" : `Notifications, ${unread} unread`;

  return (
    <div className="relative">
      <Link href={paths.notifications()} aria-label={label} className={cn(base, "sm:hidden")}>
        <BellIcon unread={unread} />
      </Link>
      <button ref={trigger} type="button" aria-label={label} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((x) => !x)} className={cn(base, "hidden sm:flex", open && "bg-ground text-ink")}>
        <BellIcon unread={unread} />
      </button>
      {/* The one popover (MENU, through Popover): 8px off the bell, a header that stays, and a list that scrolls inside it
          — so it always ends on a whole item, with "See all" in reach. */}
      <Popover id={panelId} anchor={trigger} open={open} onClose={close} role="dialog" aria-label="Notifications" className="w-dock overflow-hidden p-0">
        {open && (
          // ONE header (desktop 7 #9): the title, the count with "Mark all read", and "See all" — the list scrolls under it.
          <ErrorBoundary name="Your notifications">
            <NotificationFeed
              organisation={organisation}
              limit={8}
              compact
              onNavigate={close}
              head={(status) => (
                <div data-bell-head="" className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5">
                  <h2 className={SIDE_TITLE}>Notifications</h2>
                  <span className="flex min-w-0 items-center gap-x-3">
                    {status}
                    <Link href={paths.notifications()} onClick={close} className={cn(ACTION_LINK, "whitespace-nowrap")}>
                      See all
                    </Link>
                  </span>
                </div>
              )}
            />
          </ErrorBoundary>
        )}
      </Popover>
    </div>
  );
}
