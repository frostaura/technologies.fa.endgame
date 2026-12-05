import { cn } from "@/lib/utils";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { SerializedError } from "@reduxjs/toolkit";
import { formatDuration } from "@/lib/format";
import { errorStatus } from "@/lib/queryState";
import type { SystemStatus } from "@/store/api";

/** How often the view asks again. Health is live, not a snapshot from page load. */
export const POLL_INTERVAL_MS = 10_000;

/**
 * Four states that must never be confused for one another. A failed read is not an empty list,
 * and a failed refresh is not a failed first load: the last good answer stays, marked stale.
 */
export type StatusViewState =
  | { kind: "loading" }
  | { kind: "failed"; reason: string; status: number | null }
  | { kind: "loaded"; status: SystemStatus; stale: { reason: string } | null };

export function describeError(error: FetchBaseQueryError | SerializedError | undefined): string {
  if (!error) return "The request failed.";
  if ("status" in error) {
    if (typeof error.status === "number") return `The control plane answered ${error.status}.`;
    if (error.status === "FETCH_ERROR") return "The control plane could not be reached.";
    if (error.status === "PARSING_ERROR") return "The control plane sent an answer that could not be read.";
    if (error.status === "TIMEOUT_ERROR") return "The control plane did not answer in time.";
    return error.error;
  }
  return error.message ?? "The request failed.";
}

export function toViewState(query: {
  data?: SystemStatus | undefined;
  isLoading: boolean;
  isError: boolean;
  error?: FetchBaseQueryError | SerializedError | undefined;
}): StatusViewState {
  if (query.data) {
    return { kind: "loaded", status: query.data, stale: query.isError ? { reason: describeError(query.error) } : null };
  }
  if (query.isError) return { kind: "failed", reason: describeError(query.error), status: errorStatus(query.error) };
  return { kind: "loading" };
}

/** How long a service took to answer, as every duration in the console is written. */
export function formatLatency(ms: number): string {
  return formatDuration(ms);
}

/** The services with every one not answering first, each group in the order the server lists them. */
export function unhealthyFirst<T extends { state: string }>(services: readonly T[]): T[] {
  return [...services.filter((s) => s.state !== "healthy"), ...services.filter((s) => s.state === "healthy")];
}

/**
 * What each part Endgame runs on does for a person, in plain words: normal mode never names infrastructure (CLAUDE.md
 * rule 12), so a part is told by what stops when it stops. A part the console does not know is "Another part".
 */
const PLAIN_PART: Record<string, string> = {
  "control-plane": "Your organisation, people and credits",
  edge: "Opening your apps",
  runner: "Research, building and changes",
  dock: "Starting and stopping apps",
  database: "Everything that is stored",
  console: "This console",
  ops: "Public addresses and backups",
  collector: "Visits and health figures",
};

export function plainPart(key: string): string {
  return PLAIN_PART[key] ?? "Another part";
}

/**
 * Where a part sits, as literal classes (Tailwind reads them from this file): one column on a narrow page, two from
 * `page-medium`, three from `page-split` — and at every width the same row shape, its words then its tag on one line. The
 * parts run DOWN the columns, which share them as evenly as they can (seven on two columns are 4 + 3, on three 3 + 2 + 2),
 * so a short last column is the only unevenness: never an orphan row across the card, never a 4 + 3 grid whose tags stack
 * under their words on one width and not the next (real-stack 40).
 */
const COL: Record<2 | 3, readonly string[]> = {
  2: ["page-medium:col-start-1", "page-medium:col-start-2"],
  3: ["page-split:col-start-1", "page-split:col-start-2", "page-split:col-start-3"],
};
const ROW: Record<2 | 3, readonly string[]> = {
  2: ["page-medium:row-start-1", "page-medium:row-start-2", "page-medium:row-start-3", "page-medium:row-start-4", "page-medium:row-start-5", "page-medium:row-start-6"],
  3: ["page-split:row-start-1", "page-split:row-start-2", "page-split:row-start-3", "page-split:row-start-4", "page-split:row-start-5", "page-split:row-start-6"],
};

/** The column and row (from 0) of part `index` of `count`, the parts running down `columns` balanced columns. */
export function partCell(index: number, count: number, columns: number): { column: number; row: number } {
  const base = Math.floor(count / columns);
  const extra = count % columns;
  let start = 0;
  for (let column = 0; column < columns; column++) {
    const size = base + (column < extra ? 1 : 0);
    if (index < start + size) return { column, row: index - start };
    start += size;
  }
  return { column: columns - 1, row: index - start };
}

export function partPlace(index: number, count: number): string {
  // More parts than the named rows hold: they flow in the grid's own order, still one shape each.
  if (count > ROW[2].length * 2) return "";
  return cn(
    ...([2, 3] as const).map((columns) => {
      const { column, row } = partCell(index, count, columns);
      return cn(COL[columns][column], ROW[columns][row]);
    }),
  );
}

/**
 * The parts that answered this very check: the console drew the page and the control plane sent the answer. A probe that calls
 * either "not answering" from a page they just served contradicts itself (real 39), so the plain page counts them as answering;
 * technical mode still shows what the probe said.
 */
const SERVED_THIS_PAGE = new Set(["console", "control-plane"]);

export function answering(service: { key: string; state: string }): boolean {
  return service.state === "healthy" || SERVED_THIS_PAGE.has(service.key);
}

/** The services as the plain page reads them: a part that served the page is answering. */
export function asAnswered<T extends { key: string; state: string }>(services: readonly T[]): T[] {
  return services.map((s) => (answering(s) && s.state !== "healthy" ? { ...s, state: "healthy" } : s));
}
