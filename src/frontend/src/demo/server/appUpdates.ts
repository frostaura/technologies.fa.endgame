import type { AppUpdate } from "@/store/types";
import { problem, Refusal } from "./http";
import { startChange } from "./tryAgain";
import type { DemoApp, DemoRun, World } from "./world";

/**
 * The demo's `SharedServiceCatalog`: every shared service's releases, oldest first, each with what changed. The demo's Sign-in
 * has moved on once, so an app built on its first version (`DemoApp.builtWith`) reads "Update available" (v17).
 */
export const RELEASES: readonly { service: string; version: string; changed: string }[] = [
  { service: "identity", version: "1.0", changed: "Sign-in with passkeys, invitations and the organisation subdomain hand-off." },
  { service: "identity", version: "1.1", changed: "A person can add a passkey from a second device by scanning a code, without signing in again." },
  { service: "data", version: "1.0", changed: "A database of its own on the shared server." },
  { service: "models", version: "1.0", changed: "Model calls within the app's AI allowance." },
  { service: "email", version: "1.0", changed: "E-mail sent from the organisation's address." },
  { service: "webhooks", version: "1.0", changed: "Signed incoming calls from outside devices." },
  { service: "schedules", version: "1.0", changed: "Recurring jobs on a schedule, in a time zone." },
  { service: "telemetry", version: "1.0", changed: "Visits, response times and custom events, kept for the organisation." },
];

const ORDER = ["identity", "data", "models", "email", "webhooks", "schedules", "telemetry"];

/** The names the console uses ("How data flows"), for the rebuild's own request — as `AppUpdateService.NameOf`. */
const NAMES: Record<string, string> = {
  identity: "Sign-in", data: "Stored data", models: "AI inside apps", email: "Email", webhooks: "Incoming data", schedules: "Scheduled jobs", telemetry: "Health and traffic",
};

/** Each service's version now. */
export function currentVersions(): Record<string, string> {
  const now: Record<string, string> = {};
  for (const r of RELEASES) now[r.service] = r.version;
  return now;
}

/**
 * The shared services an app uses, as the organisation graph's `depends-on` edges say it (`OntologyService`), one rule for
 * the graph and for "Update available".
 */
export function servicesUsed(world: World, a: DemoApp): string[] {
  const used: string[] = [];
  if (world.spend.some((s) => s.path === a.path && s.ai > 0)) used.push("models");
  // A published app that is not public signs in everyone who opens it at the door (real-stack 7 #6).
  if (a.endUsers > 0 || world.shares.some((s) => s.appId === a.id) || (a.telemetry?.visitsToday ?? 0) > 0 || (!!a.publishedAt && a.access !== "public")) used.push("identity");
  if (a.telemetry) used.push("telemetry");
  // An app that has run or stores data depends on its database.
  if (a.telemetry || a.publishedAt || a.endUsers > 0) used.push("data");
  return used;
}

/** `AppUpdateService.ForAsync`: what moved on since the app's running version was built; null when nothing did. */
export function updateOf(world: World, a: DemoApp): AppUpdate | null {
  if (!a.publishedAt || !a.builtWith) return null;
  const now = currentVersions();
  const services = servicesUsed(world, a)
    .filter((s) => a.builtWith?.[s] && now[s] && a.builtWith[s] !== now[s])
    .sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y))
    .map((s) => {
      const mine = RELEASES.filter((r) => r.service === s);
      const at = mine.findIndex((r) => r.version === a.builtWith?.[s]);
      return { service: s, builtWith: a.builtWith?.[s] ?? "", current: now[s] ?? "", changes: (at < 0 ? [] : mine.slice(at + 1)).map((r) => r.changed) };
    })
    .filter((x) => x.changes.length > 0);
  return services.length === 0 ? null : { services };
}

function noUpdate(): Refusal {
  return new Refusal(problem(409, "no_update", "There is no update to rebuild for", "Every shared service this app uses is on the version it was built with, so there is nothing to rebuild it for."));
}

function names(update: AppUpdate): string {
  const all = update.services.map((s) => NAMES[s.service] ?? s.service);
  return all.length <= 1 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
}

/** `AppUpdateService.RebuildRequest`: the change the rebuild asks the factory for. */
function rebuildRequest(update: AppUpdate): string {
  return [
    `Rebuild on the newest ${names(update)}.`,
    "Build it again against these shared services' new versions, keep everything it does working exactly as it does now, and change nothing else:",
    ...update.services.map((s) => `- ${NAMES[s.service] ?? s.service} ${s.builtWith} → ${s.current}: ${s.changes.join(" ")}`),
  ].join("\n");
}

/** The update the rebuild is for, or the 409 the control plane gives when there is none. */
export function requireUpdate(world: World, a: DemoApp): AppUpdate {
  return updateOf(world, a) ?? (() => { throw noUpdate(); })();
}

/** `POST /api/apps/{id}/rebuild`: the normal change pipeline, titled as a rebuild; once published it runs on today's versions. */
export function startRebuild(world: World, a: DemoApp, by: { id: string } | null): DemoRun {
  const update = requireUpdate(world, a);
  return startChange(world, a, rebuildRequest(update), by, "console", { rebuild: true }, `Rebuild: on the newest ${names(update)}`);
}
