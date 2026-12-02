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

/** Where a part sits: four to a row where the page is wide (a span of 3 of 12), the last row's parts sharing its width evenly; two to a row below that, an odd last one across both. */
export function partSpan(index: number, count: number): string {
  const left = count % 4 || 4;
  const wide = index < count - left ? "page-wide:col-span-3" : ({ 1: "page-wide:col-span-12", 2: "page-wide:col-span-6", 3: "page-wide:col-span-4", 4: "page-wide:col-span-3" } as const)[left as 1 | 2 | 3 | 4];
  const medium = count % 2 === 1 && index === count - 1 ? "page-medium:col-span-2" : "";
  return cn(wide, medium);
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
