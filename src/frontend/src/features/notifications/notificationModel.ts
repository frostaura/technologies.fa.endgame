import { paths } from "@/lib/router";
import { plainDetail } from "@/lib/plain";
import type { NotificationItem } from "@/store/types";
import { apostrophes, meaningfulLine } from "../home/needsYouModel";

/** Where a notification takes the person: to what needs them. */
export function notificationHref(n: NotificationItem): string {
  const s = n.subject;
  if (s) {
    switch (s.kind) {
      case "idea":
        return paths.idea(s.id);
      case "run":
        return paths.run(s.id);
      case "hire":
        return paths.hire(s.id);
      case "app":
        return paths.app(s.id);
      case "employee":
        return paths.employee(s.id);
      case "topup_request":
        return paths.operator();
      default:
        break;
    }
  }
  if (n.kind.startsWith("budget") || n.kind.startsWith("credits") || n.kind.startsWith("overdraft")) return paths.credits();
  if (n.kind === "hire") return paths.hires(n.scope);
  return paths.notifications();
}

const KIND: Record<string, string> = {
  verdict: "Verdict",
  approval: "Approval",
  hire: "Hire",
  "budget.80": "Budget",
  "budget.cap": "Budget",
  "credits.zero": "Credits",
  "overdraft.half": "Overdraft",
  "overdraft.limit": "Overdraft",
  "app.crashed": "App",
  "security.finding": "Security",
  "topup.requested": "Top-up request",
};

/** A notification as the owner reads it: a short title, one line, what kind of thing it is, and its technical line. */
export function notificationLines(n: NotificationItem): { kind: string; title: string; line: string | null; technical: string | null } {
  const { detail, technical } = plainDetail(n.detail, n.technical);
  const line = meaningfulLine(detail, 2000);
  // The line quotes a run's name as the title does: curly marks, no run kind, and every quotation it opens closed (real-stack 19).
  return { kind: KIND[n.kind] ?? "Update", title: noticeTitle(n.title), line: line ? closeQuotes(excerpt(withoutRunKind(curlyQuotes(plainFigures(withoutScope(line, n.scope)))), 150)) : null, technical };
}

/** "… spent this month at northwind/technologies." — the title already names the place, so its path is dropped (rule 12). */
function withoutScope(line: string, scope: string | undefined): string {
  if (!scope) return line;
  return line.split(` at ${scope}`).join("").replace(/\s+([.,;])/g, "$1");
}

/** The server's figures as the console writes them (ARCH-011): "361.0" is "361", "-402" is "−402" with a true minus. */
export function plainFigures(text: string): string {
  return text.replace(/(\d)\.0\b(?!\.\d)/g, "$1").replace(/(^|[\s(])-(?=\d)/g, "$1−");
}

/** An expired approval's title (R3-2): the question is what is cut when it is long, never why it stopped waiting. */
const EXPIRED_TITLE = /^(No longer waiting: “)(.*)(” — the work ended before it was answered)$/;

/** The most of a notice's title shown: a wide row holds this on one line; the server's own long titles are cut at a word. */
export const TITLE_MAX = 160;

export function noticeTitle(raw: string): string {
  const title = curlyQuotes(raw);
  const expired = EXPIRED_TITLE.exec(title);
  if (expired) return `${expired[1]}${excerpt(withoutRunKind(expired[2] ?? ""), 60, false)}${expired[3]}`;
  // Long enough to fill a wide row's title (desktop 22); a narrow one wraps it to two lines rather than cutting it sooner.
  return closeQuotes(excerpt(withoutRunKind(title), TITLE_MAX));
}

/**
 * A run's own name quoted in a title, "Change Web: Each service record…" or "Build: A packing checklist…": the
 * kind and the part are the server's labels, not words (real-stack 19), so the quotation starts at what was asked.
 */
function withoutRunKind(text: string): string {
  return text.replace(/(^|[“‘])(?:Change|Build|Research)(?: [A-Z][\w-]*)?: (?=\S)/g, "$1");
}

/**
 * Straight quotation marks as the house writes them: an outer pair curly double, a pair inside it curly single,
 * so a title never mixes "straight" and “curly” marks.
 */
export function curlyQuotes(text: string): string {
  return apostrophes(curlyPairs(text));
}

function curlyPairs(text: string): string {
  let out = "";
  // How many double quotations are open; a straight mark inside one is a single quotation.
  let depth = 0;
  let single = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (c === "“") depth++;
    if (c === "”") depth = Math.max(0, depth - 1);
    if (c !== '"') {
      out += c;
      continue;
    }
    const opening = i === 0 || /[\s(“‘[]/.test(text[i - 1] ?? "");
    if (depth > 0 && opening) {
      out += "‘";
      single++;
    } else if (single > 0 && !opening) {
      out += "’";
      single--;
    } else if (opening) {
      out += "“";
      depth++;
    } else {
      out += "”";
      depth = Math.max(0, depth - 1);
    }
  }
  return out;
}

/** Every quotation a cut title left open is closed after its "…", innermost first. */
function closeQuotes(text: string): string {
  const stack: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    if (c === "“" || c === "‘") stack.push(c === "“" ? "”" : "’");
    else if ((c === "”" || (c === "’" && !/\w/.test(text[i + 1] ?? ""))) && stack.length > 0) stack.pop();
  }
  return text + stack.reverse().join("");
}

/** The server's title for an approval its run closed before anyone answered it (`NotificationService`, R3-2). */
const NO_LONGER_WAITING = /^No longer waiting: /;

/**
 * What a settled notice is marked: "Answered", or "Closed" for an approval nobody answered because the work ended first —
 * it reads as settled, quietly, without claiming that anyone answered it.
 */
export function settledLabel(n: NotificationItem): string {
  return n.kind === "approval" && NO_LONGER_WAITING.test(n.title) ? "Closed" : "Answered";
}

/** How many notifications the feed shows at first beside every unread one, at every size, and how many more each "Show older" adds. */
export const PHONE_PAGE = 10;

/** What the feed shows, newest first: every unread notice, and the newest {@link PHONE_PAGE} plus `older` more. */
export function phoneShown<T extends { read: boolean; resolved: boolean; createdAt?: string }>(items: T[], older: number): T[] {
  const newest = PHONE_PAGE + older;
  const order = items.some((n) => n.createdAt) ? [...items].sort((a, b) => Date.parse(b.createdAt ?? "") - Date.parse(a.createdAt ?? "")) : items;
  return order.filter((n, i) => i < newest || (!n.read && !n.resolved));
}

const OPENERS = new Set(["“", '"', "‘", "(", "«"]);
const CLOSES: Record<string, string> = { "“": "”", "‘": "’", "(": ")", "«": "»", '"': '"' };

/**
 * A run of text cut to at most `max` characters for a notice: at a word boundary, never inside a quotation
 * mark or a bracket it opened, and with "…" where it was cut (real-stack 23). Text the server already cut
 * ("…definition of sur...") loses its broken last word too. `closeQuote`: false when the text sits inside
 * quotation marks of its own, so an open quote is the caller's to close.
 */
export function excerpt(text: string, max: number, closeQuote = true): string {
  let clean = text.replace(/\s+/g, " ").trim();
  let cut = false;
  // The server's own cut: whatever was cut mid-word is dropped with it.
  if (/(\.{3}|…)$/.test(clean)) {
    clean = clean.replace(/(\.{3}|…)$/, "").replace(/\s*\S*$/, "").trim();
    cut = true;
  }
  if (clean.length > max) {
    const room = clean.slice(0, max);
    const space = room.lastIndexOf(" ");
    clean = space > max * 0.5 ? room.slice(0, space) : room;
    cut = true;
  }
  if (!cut) return clean;
  // Never end inside a quotation or bracket: go back to before the one left open.
  const open = unclosed(clean);
  if (open !== null && closeQuote) {
    const before = clean.slice(0, open).trimEnd();
    clean = before.length >= Math.min(24, max / 3) ? before : clean;
  }
  clean = clean.replace(/[\s,;:—–-]+$/, "").replace(/[.]+$/, "");
  return `${clean}…`;
}

/** Where the last quotation mark or bracket that is never closed opens, or null. */
function unclosed(text: string): number | null {
  const stack: { at: number; close: string }[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? "";
    const top = stack[stack.length - 1];
    if (top && c === top.close) stack.pop();
    else if (OPENERS.has(c)) stack.push({ at: i, close: CLOSES[c] ?? c });
  }
  return stack.length > 0 ? (stack[0]?.at ?? null) : null;
}

/** The notices grouped by the day they came, newest day first, each newest first: "Today", "Yesterday", then the date. */
export function byDay<T extends { createdAt: string }>(items: readonly T[], now: Date = new Date()): { day: string; items: T[] }[] {
  const sorted = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const today = key(now);
  const yesterday = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: { day: string; items: T[] }[] = [];
  for (const item of sorted) {
    const at = new Date(item.createdAt);
    const k = key(at);
    const day = k === today ? "Today" : k === yesterday ? "Yesterday" : at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

/**
 * When a notice came, said the way its day group can agree with (real-stack 20): the time of day under every heading,
 * never "2 days ago" under "Yesterday".
 */
export function noticeTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  // One way on every row: the clock, under its day's heading — "12 minutes ago" beside "08:36" read as two kinds of time
  // (desktop 35). The bell's popover, which has no day headings, says how long ago.
  void now;
  return at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Whether a notice still needs the person now: urgent, unread and unanswered. An app that stopped and has recovered is
 * settled by the control plane (`NotificationService.RecoveredAsync`: resolved, with `resolvedAt`), so it never needs
 * anyone beside a healthy app (real-stack 7). The one test the "Needs you" tag, the bell's popover and the page all go by.
 */
export function needsYouNow(n: Pick<NotificationItem, "severity" | "resolved" | "read">): boolean {
  return !n.resolved && !n.read && n.severity === "urgent";
}

/** An app that stopped and works again: the control plane settled its notice (real-stack 7). */
export function isRecovered(n: Pick<NotificationItem, "kind" | "resolved">): boolean {
  return n.resolved && n.kind === "app.crashed";
}

/**
 * When a recovered app came back, as the row says it: "Recovered at 14:05", the date too when it was not today; null when
 * the control plane does not know (a notice from before recoveries were recorded, whose app is running now).
 */
export function recoveredLine(n: Pick<NotificationItem, "kind" | "resolved" | "resolvedAt">, now: Date = new Date()): string | null {
  if (!isRecovered(n) || !n.resolvedAt) return null;
  const at = new Date(n.resolvedAt);
  if (Number.isNaN(at.getTime())) return null;
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return at.toDateString() === now.toDateString() ? `Recovered at ${time}` : `Recovered on ${at.toLocaleDateString("en-GB", { day: "numeric", month: "long" })} at ${time}`;
}

/**
 * The one order of notices, in the bell's popover and on the page alike (desktop 8, small 3): what needs you now first, then
 * the rest, each newest first.
 */
export function noticeOrder<T extends Pick<NotificationItem, "severity" | "resolved" | "read" | "createdAt">>(items: readonly T[]): T[] {
  const newest = (a: T, b: T) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
  const now = items.filter((n) => needsYouNow(n)).sort(newest);
  return [...now, ...items.filter((n) => !needsYouNow(n)).sort(newest)];
}

/** The control plane's title for a verdict research refused over a red line (`NotificationService.RefusedPrefix`). */
export const REFUSED_PREFIX = "Refused over a red line: ";

/** Whether the control plane worded a notice as a red-line refusal at its source. */
export function isRefusal(n: Pick<NotificationItem, "kind" | "title">): boolean {
  return n.kind === "verdict" && n.title.startsWith(REFUSED_PREFIX);
}

/**
 * A verdict research refused over a red line: worded and tagged as the refusal it is, never "A verdict is waiting" (desktop 8).
 * The control plane words it so; a notice raised before it did is worded here.
 */
export function refusalTitle(title: string): string {
  return title.startsWith(REFUSED_PREFIX) ? title : `${REFUSED_PREFIX}${title.replace(/^A verdict is waiting: /, "")}`;
}
