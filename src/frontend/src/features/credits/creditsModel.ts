import { formatCredits, plural, roundShown, sumShown } from "@/lib/format";
import { shownSpend } from "@/lib/spend";
import type { BudgetLine, Credits } from "@/store/types";

/**
 * How long the balance lasts, said honestly and with its window named (real-stack review 5, #2): the balance ÷ the
 * average daily spend over the last 30 days (the server's `CreditWindows`), never a few hours of a new month stretched
 * to a whole one. A zero or negative balance has no months left to count, and less than one month is said as such.
 */
export function paceLine(credits: Pick<Credits, "balance" | "monthsLeftAtPace" | "overdraft" | "paceDays" | "dailyAtPace">): string {
  if (credits.balance < 0) {
    const limit = overdraftLimit(credits);
    const left = limit + credits.balance;
    return limit > 0 && left > 0
      ? `You are below zero. ${formatCredits(left)} more can be spent before work stops; the next top-up settles the debt first.`
      : "You are below zero, at your limit. Work is paused until a top-up settles the debt.";
  }
  if (credits.balance === 0) {
    const limit = overdraftLimit(credits);
    return limit > 0
      ? `Nothing is left above zero. Work carries on into the overdraft, down to ${formatCredits(limit)} below zero; the next top-up settles it.`
      : "Nothing is left to spend, and there is no overdraft, so work waits for a top-up.";
  }
  const months = credits.monthsLeftAtPace;
  if (months === null) return "Not enough spending yet to say how long it lasts.";
  const days = credits.paceDays ?? 30;
  const window = `At the last ${plural(days, "day")}’ pace${credits.dailyAtPace != null ? ` (${formatCredits(credits.dailyAtPace)} a day)` : ""}`;
  if (months < 1) return `${window}, it runs out within the month.`;
  return `${window}, about ${plural(Math.round(months), "month")}.`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The days "this month" covers so far, named: "1 Dec so far" on the 1st, "1–15 Dec" on the 15th. */
export function monthSoFar(monthFrom: string | null | undefined, now: Date = new Date()): string | null {
  if (!monthFrom) return null;
  const from = new Date(monthFrom);
  if (Number.isNaN(from.getTime())) return null;
  const month = MONTHS[from.getUTCMonth()];
  const today = now.getUTCFullYear() === from.getUTCFullYear() && now.getUTCMonth() === from.getUTCMonth() ? now.getUTCDate() : null;
  return today === null || today === 1 ? `1 ${month} so far` : `1–${today} ${month}`;
}

/** A whole number of credits typed by a person, or null when it is not one. */
export function parseCredits(text: string): number | null {
  const clean = text.replace(/[\s,]/g, "");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

/** How far below zero the organisation may go: the tighter of FrostAura's limit and its own. */
export function overdraftLimit(credits: Pick<Credits, "overdraft">): number {
  return credits.overdraft ? Math.min(credits.overdraft.frostauraLimit, credits.overdraft.ownLimit ?? Number.POSITIVE_INFINITY) : 0;
}

/**
 * The cap that holds a row when it has none of its own: the nearest level above it with one, read from
 * the rows themselves (they run from the scope down, in tree order). An employee's row is held by its
 * own node first. Null when nothing above has a cap.
 */
export function capAbove(lines: BudgetLine[], line: BudgetLine): BudgetLine | null {
  // The control plane's own answer, where it gives one: the path whose cap holds the row (`effectiveCapFrom`), the smallest on
  // its chain — not merely the nearest (round nine).
  if (line.effectiveCapFrom !== undefined) return line.effectiveCapFrom === null ? null : (lines.find((l) => l.scope === line.effectiveCapFrom && l.level !== "employee") ?? null);
  const chain = line.level === "employee" ? [line.scope, ...ancestors(line.scope)] : ancestors(line.scope);
  for (const scope of chain) {
    const holder = lines.find((l) => l.scope === scope && l.level !== "employee" && l.capCredits !== null);
    if (holder) return holder;
  }
  return null;
}

/**
 * The cap above a row that is LOWER than its own, so its own can never be reached (real-stack 8 #28: Theo's 1,500 under a
 * project held to 300): the tightest cap on the way up, or null when its own cap is the one that binds.
 */
export function tighterAbove(lines: BudgetLine[], line: BudgetLine): BudgetLine | null {
  if (line.capCredits === null) return null;
  // The control plane says it once (`capUnreachable`, with `effectiveCapFrom` naming the cap that holds it).
  if (line.capUnreachable !== undefined) return line.capUnreachable ? (lines.find((l) => l.scope === line.effectiveCapFrom && l.level !== "employee") ?? null) : null;
  const chain = (line.level === "employee" ? [line.scope, ...ancestors(line.scope)] : ancestors(line.scope))
    .map((scope) => lines.find((l) => l.scope === scope && l.level !== "employee" && l.capCredits !== null))
    .filter((l): l is BudgetLine => !!l);
  const tightest = chain.reduce<BudgetLine | null>((min, l) => (min === null || (l.capCredits ?? Infinity) < (min.capCredits ?? Infinity) ? l : min), null);
  return tightest && (tightest.capCredits ?? Infinity) < line.capCredits ? tightest : null;
}

function ancestors(scope: string): string[] {
  const parts = scope.split("/");
  return parts.slice(0, -1).map((_, i) => parts.slice(0, parts.length - 1 - i).join("/"));
}

/** What holds a row with no cap of its own, in words. */
export function noCapLine(lines: BudgetLine[], line: BudgetLine): string {
  const above = capAbove(lines, line);
  return above ? `No cap here; the cap on ${above.name}, ${formatCredits(above.capCredits ?? 0)}, holds` : "No cap here or above it";
}

/** A budget row as the tree draws it: a project that is its one app is one row (`asApp`). */
export type BudgetRowLine = BudgetLine & { asApp?: boolean };

/**
 * A project whose one app has its name, no cap of its own and the same spending is the same thing said twice
 * ("Course Notes", then "Course Notes app", the same figures; console-desktop 24, real-stack 35): it is one row — the
 * project's, which holds the cap — named and linked as the app. An app with a cap of its own, a second app, or a name
 * of its own keeps its row.
 */
/**
 * Every level's spending as shown, adding up (real-stack review 6, #4 — Community read 0.53 beside apps summing to
 * 0.54): a level's figure is its own direct spending, rounded by the one rule, plus its child levels' figures as shown,
 * so the parts on screen always sum to the line above them. Employees are a view across the levels, not a part of them.
 */
export function reconcileSpent(lines: BudgetLine[]): BudgetLine[] {
  const levels = lines.filter((l) => l.level !== "employee");
  const parentOf = (scope: string) => scope.split("/").slice(0, -1).join("/");
  const children = (line: BudgetLine) => levels.filter((l) => l !== line && parentOf(l.scope) === line.scope);
  // The one rule home's figures use too (`lib/spend.ts`), so a level reads one figure on every screen.
  const memo = new Map<BudgetLine, number>();
  return lines.map((l) => (l.level === "employee" ? l : { ...l, spentCredits: shownSpend(l, children, (x) => x.spentCredits, memo) }));
}

export function foldLoneApps(lines: BudgetLine[]): BudgetRowLine[] {
  const dropped = new Set<BudgetLine>();
  const out: BudgetRowLine[] = [];
  for (const line of lines) {
    if (dropped.has(line)) continue;
    if (line.level === "project") {
      const apps = lines.filter((l) => l.level === "app" && l.scope.startsWith(`${line.scope}/`));
      const app = apps.length === 1 ? apps[0] : undefined;
      if (app && app.name === line.name && app.capCredits === null && app.spentCredits === line.spentCredits) {
        dropped.add(app);
        out.push({ ...line, appId: app.appId, asApp: true });
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * The month's three figures as the hero shows them, adding up and agreeing with the tree (real-stack review 6, #4): the
 * total is the top level's figure as the tree shows it (or AI + hosting as shown, with no tree), AI work is rounded by the
 * one rule, and hosting is what is left — so "Spent" is always the sum of the two parts beside it, and the tree's top row.
 */
export function monthShown(month: { spent: number; ai: number; hosting: number }, top: number | null): { spent: number; ai: number; hosting: number } {
  const ai = roundShown(month.ai);
  const spent = top ?? sumShown(month.ai, month.hosting);
  const hosting = Math.round((spent - ai) * 100) / 100;
  return hosting >= 0 ? { spent, ai, hosting } : { spent: sumShown(month.ai, month.hosting), ai, hosting: roundShown(month.hosting) };
}
