import { useSyncExternalStore } from "react";
import { content, flow } from "./data.ts";
import { createProgressStore, type Snapshot } from "../progress/store.ts";
import { streak, type Progress } from "../progress/model.ts";
import { nextOwn, nextUp, type Catalogue } from "../progress/derive.ts";
import type { Flow, Track } from "../content/types.ts";

/**
 * The academy's one progress store, on this device's localStorage, read synchronously before the
 * first paint so nothing that shows progress shifts the page when it appears. Nothing leaves the
 * device.
 */

export const catalogue: Catalogue = { tracks: content.tracks, flow };

const resolve = (id: string) => {
  const f = flow(id);
  return f ? { id: f.id, steps: f.steps.length } : undefined;
};

export const progressStore = createProgressStore({ storage: () => window.localStorage, resolve });

// Another tab of the academy moved on: follow it.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key.startsWith("endgame-academy:progress")) progressStore.reload();
  });
}

export function useProgressSnapshot(): Snapshot {
  return useSyncExternalStore(progressStore.subscribe, progressStore.get, progressStore.get);
}

export function useProgress(): Progress {
  return useProgressSnapshot().progress;
}

/** Not started, seen or done: what a flow's row shows. */
export type State = "seen" | "done";

export function stateOf(p: Progress, id: string): State | undefined {
  const f = p.flows[id];
  return f ? (f.done ? "done" : "seen") : undefined;
}

/** Days in a row up to today, from the stored days. */
export function streakNow(days: string[]): number {
  return streak(days, Date.now());
}

/** Whether "Pick up where you left off" has a flow to show: a page that carries that card gives it the one primary action. */
export function useResumeShown(): boolean {
  const { last } = useProgress();
  return !!(last && flow(last.flow));
}

/**
 * Where a path starts the learner now (round seven, academy 18): the path's next flow — or, while a
 * "Learn first" of it is not done, that prerequisite, so no way in starts past what it needs. Every
 * place that names a path's next flow (the path page and its button, the Learn and progress cards)
 * reads it here, so they always agree. `then` is the path's own flow the prerequisite opens.
 */
export function pathStart(p: Progress, track: Track | undefined): { flow: Flow; then?: Flow } | undefined {
  const own = nextOwn(p, track, catalogue);
  if (!own) return undefined;
  const up = nextUp(p, track, catalogue);
  return up?.before?.id === own.id && up.flow.id !== own.id ? { flow: up.flow, then: own } : { flow: own };
}
