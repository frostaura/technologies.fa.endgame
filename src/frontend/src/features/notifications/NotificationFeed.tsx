import { useMemo, useState, type ReactNode } from "react";
import { TAP } from "@/lib/touch";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/Link";
import { Empty, Failed, Loading, Skeleton, Stale } from "@/components/states";
import { Button } from "@/components/ui/button";
import { formatNumber, plural, timeAgo } from "@/lib/format";
import { describeError, viewOf } from "@/lib/queryState";
import { cn } from "@/lib/utils";
import { paths } from "@/lib/router";
import { LINK_ALONE } from "@/components/ui/layout";
import { useAppSelector } from "@/store";
import { useGetIdeaQuery, useGetNotificationsQuery, useMarkAllReadMutation, useMarkReadMutation } from "@/store/api";
import type { NotificationItem } from "@/store/types";
import { byDay, isRecovered, isRefusal, needsYouNow, notificationHref, notificationLines, noticeOrder, noticeTime, PHONE_PAGE, phoneShown, recoveredLine, refusalTitle, settledLabel } from "./notificationModel";
import { NOTIFICATIONS_POLL_MS } from "./useUnread";
import { noticeKind, noticeStatus, StatusTag } from "@/components/ui/status";

/** The feed of what needs the person, newest first: each links to what it is about, and can be marked read. */
export function NotificationFeed({
  organisation,
  limit,
  onNavigate,
  compact = false,
  head,
}: {
  organisation: string;
  limit?: number;
  onNavigate?: () => void;
  compact?: boolean;
  /**
   * The bell's popover draws ONE header (desktop 7 #9): given, the feed hands it its count and "Mark all read" to place there,
   * and draws its list in a body that scrolls under it, rather than a second header row inside.
   */
  head?: (status: ReactNode) => ReactNode;
}) {
  const query = useGetNotificationsQuery(organisation, { pollingInterval: NOTIFICATIONS_POLL_MS, skipPollingIfUnfocused: true });
  const view = viewOf(query);
  const [markAll, all] = useMarkAllReadMutation();
  const [problem, setProblem] = useState<string | null>(null);
  // The feed opens on what is unread and the newest few, and shows older ones a page at a time.
  const [older, setOlder] = useState(0);
  const ordered = useMemo(() => (view.kind === "loaded" ? noticeOrder(view.data.notifications) : []), [view]);

  const readAll = async () => {
    setProblem(null);
    try {
      await markAll(organisation).unwrap();
    } catch (e) {
      setProblem(`They were not marked read: ${describeError(e as never)}`);
    }
  };

  const status =
    view.kind === "loaded" ? (
      <span className="flex min-w-0 items-center gap-x-2 whitespace-nowrap text-sm text-ink-body">
        {view.data.unread === 0 ? "Nothing unread." : `${view.data.unread} unread`}
        {view.data.unread > 0 && (
          <Button size="sm" variant="quiet" onClick={() => void readAll()} disabled={all.isLoading}>
            Mark all read
          </Button>
        )}
      </span>
    ) : null;

  return (
    <>
    {head?.(status)}
    <div className={cn("flex min-w-0 flex-col gap-3", head && "min-h-0 flex-1 overflow-y-auto overscroll-contain p-4")}>
      {view.kind === "loading" && (
        <Loading label="Loading your notifications" className="flex flex-col gap-2">
          <Skeleton className="h-16 rounded-sm" />
          <Skeleton className="h-16 rounded-sm" />
        </Loading>
      )}
      {view.kind === "failed" && <Failed title="Your notifications could not be loaded" reason={view.reason} status={view.status} onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && (
        <>
          {view.stale && <Stale reason={view.stale.reason} />}
          {!head && (
            // Inset as a row is, its button pulled out as each row's "Mark read" is, so the two end on one edge (desktop 23).
            // On the widest page column it ends where the rows' "Mark read" ends (desktop 22).
            <div data-feed-head="" className="flex flex-wrap items-center justify-between gap-2 pr-4 sm:pr-5 page-split:max-w-notice-head">
              <span className="text-ink-body">{view.data.unread === 0 ? "Nothing unread." : `${view.data.unread} unread`}</span>
              {view.data.unread > 0 && (
                <Button size="sm" variant="quiet" className="-mr-2" onClick={() => void readAll()} disabled={all.isLoading}>
                  Mark all read
                </Button>
              )}
            </div>
          )}
          {problem && (
            <p role="alert" className="text-sm text-attention-text">
              {problem}
            </p>
          )}
          {view.data.notifications.length === 0 ? (
            <Empty icon="notifications" title="Nothing needs you" className={compact ? "p-4" : undefined}>
              Verdicts waiting, approvals, hires, budgets running low and anything that breaks appear here.
            </Empty>
          ) : limit !== undefined ? (
            // The bell's popover: the few that matter most, in the page's own order — what needs you first, then newest (desktop 8,
            // small 3) — as flat rows under its header, never cards inside it (desktop 9).
            <ul aria-label="Notifications" className="-mx-1 flex flex-col divide-y border-y">
              {ordered.slice(0, limit).map((n) => (
                <Row key={n.id} organisation={organisation} item={n} onNavigate={onNavigate} compact />
              ))}
            </ul>
          ) : null}
          {limit !== undefined && view.data.notifications.length > 0 && (
            // The list ends on a way to the rest, never mid-item at the popover's foot (desktop 24).
            <Link href={paths.notifications()} onClick={() => onNavigate?.()} className={cn(LINK_ALONE, "flex min-h-touch items-center self-start")}>
              {view.data.notifications.length > limit ? `See all ${formatNumber(view.data.notifications.length)} notifications` : "See them all on their page"}
            </Link>
          )}
          {view.data.notifications.length === 0 || limit !== undefined ? null : (
            <Feed items={ordered} older={older} onOlder={() => setOlder((n) => n + PHONE_PAGE)}>
              {(n) => <Row key={n.id} organisation={organisation} item={n} onNavigate={onNavigate} />}
            </Feed>
          )}
        </>
      )}
    </div>
    </>
  );
}

/**
 * The whole feed, by day: every unread notice and the newest ten, at every size, then older ones ten
 * at a time — so thirty notices are never one 6,000-pixel column (real-stack 21).
 */
function Feed({ items, older, onOlder, children }: { items: NotificationItem[]; older: number; onOlder: () => void; children: (n: NotificationItem) => ReactNode }) {
  // What needs you now leads, as in the bell (desktop 8, small 3); the rest by day, newest first.
  const now = items.filter((n) => needsYouNow(n));
  const rest = items.filter((n) => !needsYouNow(n));
  const shown = phoneShown(rest, older);
  const hidden = rest.length - shown.length;
  const groups = [...(now.length > 0 ? [{ day: "Needs you", items: now }] : []), ...byDay(shown)];
  return (
    <>
      <ul aria-label="Notifications" className="flex flex-col gap-5">
        {groups.map((group) => (
          <li key={group.day} className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-ink-muted">{group.day}</h2>
            <ul className="flex flex-col divide-y overflow-hidden rounded-md border bg-surface shadow-card">{group.items.map(children)}</ul>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        // Under the list's left edge, where the list reads from — never centred under a left-aligned list (desktop 44).
        <Button variant="secondary" className="self-start" onClick={onOlder}>
          {hidden <= PHONE_PAGE ? `Show ${plural(hidden, "older notice")}` : `Show ${formatNumber(PHONE_PAGE)} older of ${formatNumber(hidden)}`}
        </Button>
      )}
    </>
  );
}

/**
 * One notice. Unread is said one way only: a dot before it (and its title in bold); a read notice has
 * neither. Its kind is one tag, the time sits in one place, and "Mark read" is a quiet action at the end
 * of the tag's line.
 */
function Row({ organisation, item, onNavigate, compact = false }: { organisation: string; item: NotificationItem; onNavigate?: () => void; compact?: boolean }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const [markRead] = useMarkReadMutation();
  const [problem, setProblem] = useState<string | null>(null);
  // A verdict research refused over a red line has nothing to decide: it is worded and tagged as the refusal (desktop 8).
  // The control plane words it as a refusal at its source; only a notice from before that asks the idea.
  const atSource = isRefusal(item);
  const idea = useGetIdeaQuery(item.subject?.id ?? "", { skip: atSource || item.kind !== "verdict" || item.subject?.kind !== "idea" || item.resolved }).data;
  const refused = atSource || !!idea?.redLine;
  const said = notificationLines(item);
  const lines = refused ? { ...said, kind: "Refused", title: refusalTitle(said.title) } : said;
  // An answered notice is settled: its title already says what happened, so it is never new and has nothing to mark (D40).
  const unread = !item.read && !item.resolved;
  const settled = settledLabel(item);
  // An app that stopped and has recovered: the control plane settled it and says when (real-stack 7).
  const recovered = isRecovered(item);
  // An app working again is live; one still waiting on the reader says so; an answered notice is done, a closed one expired.
  const noticeState = noticeStatus({ recovered, waiting: needsYouNow(item), resolved: item.resolved, closed: settled === "Closed" });
  const back = recoveredLine(item);
  // The bell's list opens the whole feed for a notice with nothing of its own to open; the feed itself has nowhere to send it.
  const target = notificationHref(item);
  const href = !compact && target === paths.notifications() ? null : target;
  const read = async () => {
    setProblem(null);
    try {
      await markRead({ organisation, id: item.id }).unwrap();
    } catch (e) {
      setProblem(`Not marked read: ${describeError(e as never)}`);
    }
  };
  // Every row has one shape (real-stack 16), each part drawn once and placed by the row's grid: narrow, the title with
  // the time at the end of its first line, its line under it, then the tags with "Mark read" at the end of their line;
  // where the page is wide, the tags, the time and "Mark read" sit on the title's line right after its words, which are held
  // at a reading measure (`measure-end`); where the page column is wider still (`page-split`) the title takes the row's width
  // and the tags, the time and "Mark read" are the line under it, as on a phone — at the row's right edge they stood 1,300 px
  // from the words they belong to (desktop 22), and a measured title left the row 780 px short of its card (desktop 7). The tag group spans the
  // title's and the line's rows, so a one-line title gets the same gap before its line as a two-line one (desktop 10). Narrow, a wide row never strands its time a screen from its words, however wide the
  // page column runs, or puts "Mark read" on a line by itself (real-stack 21). The bell's
  // narrow popover puts the time on the tag line.
  const time = compact ? timeAgo(item.createdAt) : noticeTime(item.createdAt);
  return (
    <li
      data-notification={item.id}
      data-read={item.read || item.resolved}
      data-resolved={item.resolved}
      // The whole row is the title's link (its press area stretched over the row), so a notice is opened by tapping anywhere on
      // it, not only on its words (console-small 20); "Mark read" sits above that area.
      className={cn("relative grid min-w-0 grid-cols-dot-grow gap-x-3 py-3 hover:bg-ground touch:py-2", compact ? "px-3" : "px-4 sm:px-5")}
    >
      {/* The dot sits on the title's first line: a line box of the title's height, the dot centred in it (real-stack 18). */}
      <span className="flex h-6 items-center touch:mt-2.5">
        <span className={cn("size-2 rounded-full", unread ? "bg-primary" : "bg-transparent")}>{unread && <span className="sr-only">Unread</span>}</span>
      </span>
      {/* One grid of two columns, every part placed: the title and its time on the first row; the line and the technical
          line under it; the tags and "Mark read" last. Where the page is wide, the tags, the time and "Mark read" are one
          group at the end of the title's row. */}
      <div className="grid min-w-0 grid-cols-grow-end items-start gap-x-3 page-wide:grid-cols-measure-end page-split:max-w-notice page-split:grid-cols-grow-end">
        {href === null ? (
          // A notice about nothing it could open (no subject the console has a page for): on the feed itself its title is
          // words, not a link back to the page it is on, which did nothing when pressed (the controls sweep).
          <span className={cn("col-start-1 row-start-1 min-w-0 break-words", compact ? "col-span-2" : "col-span-2 page-wide:col-span-1 page-split:col-span-2", TAP, "touch:items-start touch:py-2.5", unread ? "font-semibold text-ink" : "font-medium text-ink-body")}>{lines.title}</span>
        ) : (
          <Link
            href={href}
            onClick={() => {
              if (unread) void read();
              onNavigate?.();
            }}
            // Worked by touch the title is a thumb's height: its words at the top with even room above and below one line.
            className={cn("col-start-1 row-start-1 min-w-0 break-words after:absolute after:inset-0 after:content-[''] hover:text-primary-hover", compact ? "col-span-2" : "col-span-2 page-wide:col-span-1 page-split:col-span-2", TAP, "touch:items-start touch:py-2.5", unread ? "font-semibold text-ink" : "font-medium text-ink-body")}
          >
            {lines.title}
          </Link>
        )}
        {(lines.line || back) && (
          // Under a title padded to a thumb's height, pulled up so its gap is the gap below it, not twice that (small 31).
          <p className="col-span-2 row-start-2 mt-1 max-w-prose touch:-mt-1.5 break-words text-sm text-ink-body page-wide:col-span-1 page-split:col-span-2">
            {back ? (lines.line ? `${back}. ${lines.line}` : `${back}.`) : lines.line}
          </p>
        )}
        {technical && (
          <span className="col-span-2 row-start-3 mt-1 flex min-w-0 flex-col gap-0.5 page-wide:col-span-1 page-split:col-span-2">
            <code className="font-mono text-xs text-ink-muted">{item.kind}</code>
            {lines.technical && <code className="break-all font-mono text-xs text-ink-muted">{lines.technical}</code>}
          </span>
        )}
        {/* In the bell's popover the tags keep their words whole (final review D5: "Needs you" was cut to "Need…" beside a long
            time): they wrap among themselves, and the time with "Mark read" moves under them, to the right, when the line is full. */}
        <div className={compact ? "col-span-2 row-start-4 mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5" : "contents page-wide:col-start-2 page-wide:row-span-2 page-wide:row-start-1 page-wide:flex page-wide:items-start page-wide:gap-x-3 page-split:contents"}>
          <span className={cn("col-start-1 row-start-4 mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 self-center", compact ? "mr-auto mt-0 max-w-full [&>*]:shrink-0" : "page-wide:mt-0.5 page-wide:w-64 page-wide:shrink-0 page-wide:flex-nowrap page-wide:self-start page-split:mt-1.5 page-split:w-auto page-split:flex-wrap page-split:self-center")}>
            {/* What kind of notice it is, in one tone on every row (desktop 45); an urgent one still open says so in a tag of its own. */}
            <StatusTag tag={noticeKind(lines.kind, refused)} />
            {noticeState && <StatusTag tag={noticeState} />}
            {/* Narrower than a wide row, the time is on this line, after the tags: a column of its own beside the title squeezed
                the title to five lines at 320 (console-small 36). */}
            {!compact && (
              <time dateTime={item.createdAt} title={item.createdAt} className="whitespace-nowrap text-xs tabular-nums text-ink-muted page-wide:hidden page-split:inline">
                {time}
                {/* One meta piece: whether it was e-mailed joins its time, so no row splits them over two lines (small 31). */}
                {item.emailedAt ? " · Also e-mailed" : ""}
              </time>
            )}

          </span>
          <span className={compact ? "ml-auto flex shrink-0 items-center gap-2" : "contents"}>
          <time
            dateTime={item.createdAt}
            title={item.createdAt}
            className={cn("col-start-2 row-start-1 whitespace-nowrap text-right text-xs tabular-nums text-ink-muted", compact ? "" : "hidden page-wide:block page-wide:w-20 page-wide:shrink-0 page-wide:pt-1.5 page-wide:touch:pt-3 page-split:hidden")}
          >
            {time}
            {/* In the bell's narrow popover, one meta line: "e-mailed" joins the time, never a line of its own (desktop 24). */}
            {item.emailedAt ? " · Also e-mailed" : ""}
          </time>
          {/* The action's slot is kept on a read row too, so every row's time stands in one column (real-stack 24). */}
          {(unread || !compact) && (
            <span className={cn("col-start-2 row-start-4 flex justify-end self-center", compact ? "" : "mt-1.5 page-wide:mt-0 page-wide:w-24 page-wide:shrink-0 page-wide:self-start page-split:mt-1.5 page-split:w-auto page-split:self-center")}>
              {unread && <MarkRead onClick={() => void read()} />}
            </span>
          )}
          </span>
        </div>
        {problem && (
          <p role="alert" className="col-span-2 row-start-5 mt-1 text-sm text-attention-text">
            {problem}
          </p>
        )}
      </div>
    </li>
  );
}

function MarkRead({ onClick }: { onClick: () => void }) {
  return (
    // Its words end on the row's edge: the quiet button's own padding is pulled outside it.
    <Button size="sm" variant="quiet" className="relative z-10 -mr-2" onClick={onClick}>
      Mark read
    </Button>
  );
}

export function BellIcon({ unread }: { unread: number | null }) {
  return (
    <span className="relative flex">
      <Icon name="notifications" className="size-5" />
      {unread !== null && unread > 0 && (
        // A small count off the bell's top-right corner — its left edge where the glyph's right edge is, growing rightward with
        // more digits — ringed in the bar's own white: it marks the bell without covering any of the glyph or floating above it
        // (real-stack r4 2, console-small 6, real 12).
        <span aria-hidden data-bell-count="" className="absolute left-4 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-attention-text px-1 text-xs font-semibold leading-none text-primary-ink ring-2 ring-surface">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </span>
  );
}
