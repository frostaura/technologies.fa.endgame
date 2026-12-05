import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { Failed } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { cn } from "@/lib/utils";
import { useGetSystemStatusQuery, type ServiceHealth, type SystemStatus } from "@/store/api";
import { formatTime } from "@/lib/format";
import { POLL_INTERVAL_MS, formatLatency, toViewState, unhealthyFirst } from "./statusModel";

export function SystemStatusView() {
  const query = useGetSystemStatusQuery(undefined, { pollingInterval: POLL_INTERVAL_MS, skipPollingIfUnfocused: true });
  const view = toViewState(query);

  return (
    <section aria-labelledby="system-status-title" className="flex flex-col gap-6">
      {/* "Check again" stands on the title's line, not the subtitle's (console-desktop 41). */}
      <PageHeader
        className="items-start"
        titleId="system-status-title"
        title="System status"
        lead="Every service, asked directly whether it is healthy."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
            <RefreshCw aria-hidden className={cn("size-4", query.isFetching && "animate-spin motion-reduce:animate-none")} />
            Check again
          </Button>
        }
      />

      {view.kind === "loading" && <LoadingState />}
      {view.kind === "failed" && <Failed title="System status could not be loaded" reason={view.reason} status={view.status} unknown="Nothing below is known until a check succeeds." onRetry={() => void query.refetch()} />}
      {view.kind === "loaded" && <LoadedState status={view.status} stale={view.stale} />}
    </section>
  );
}

function LoadingState() {
  return (
    <Card role="status" aria-busy="true" aria-live="polite" data-state="loading">
      <CardContent className="flex items-center gap-3 pt-5 text-sm text-ink-muted">
        <Loader2 aria-hidden className="size-5 animate-spin text-primary motion-reduce:animate-none" />
        Checking every service…
      </CardContent>
    </Card>
  );
}

function LoadedState({ status, stale }: { status: SystemStatus; stale: { reason: string } | null }) {
  const unhealthy = status.services.filter((s) => s.state !== "healthy");
  const allHealthy = status.overall === "healthy" && status.services.length > 0;

  return (
    <div className="flex flex-col gap-4">
      {/* The verdict on the whole system: white, its state said by the icon and one tag, never by the card's fill. */}
      <Card data-state={allHealthy ? "healthy" : "unhealthy"}>
        {/* On a phone the tag stands above the headline, beside the icon, and the headline has the card's width — never squeezed
            beside a tag into a word a line (real 38), as the plain page does. */}
        <CardHeader data-verdict-head="" className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          {allHealthy ? <CheckCircle2 aria-hidden className="size-6 text-success" /> : <AlertTriangle aria-hidden className="size-6 text-attention-text" />}
          <CardTitle className="text-lg max-sm:order-last max-sm:basis-full">{allHealthy ? "All services healthy" : summariseUnhealthy(unhealthy.length, status.services.length)}</CardTitle>
          <Badge tone={allHealthy ? "good" : "bad"}>{allHealthy ? "Healthy" : "Needs attention"}</Badge>
          <p className="text-sm text-ink-muted max-sm:order-last max-sm:basis-full sm:ml-auto">Checked at {formatTime(status.checkedAt)}</p>
        </CardHeader>
        {stale && (
          <CardContent>
            <p role="alert" data-state="stale" className="rounded-sm border border-attention-line bg-attention-tint p-3 text-sm text-attention-text">
              The latest check failed: {stale.reason} These results are from the last one that succeeded.
            </p>
          </CardContent>
        )}
      </Card>

      {status.services.length === 0 ? (
        <Card role="alert">
          <CardContent className="pt-5 text-sm text-attention-text">
            The control plane answered, but reported no services. That is a fault, not a quiet system.
          </CardContent>
        </Card>
      ) : (
        // What is not answering comes first; four across where there is room, so eight services are two full rows
        // (console-desktop 41); the cards of a row are one height, so a longer answer never leaves its row ragged (real-stack 26).
        <ul aria-label="Services" className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {unhealthyFirst(status.services).map((service) => (
            <li key={service.key} className="flex min-w-0 flex-col [&>*]:flex-1">
              <ServiceCard service={service} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function summariseUnhealthy(count: number, total: number): string {
  if (total === 0) return "No services reported";
  return count === 1 ? `1 of ${total} services unhealthy` : `${count} of ${total} services unhealthy`;
}

function ServiceCard({ service }: { service: ServiceHealth }) {
  const healthy = service.state === "healthy";
  return (
    <Card data-service={service.key} data-state={service.state}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>{service.name}</CardTitle>
          {/* A part not asked over the network — it answered this very request ("It answered this request.") — has no time of its
              own to show: its line says why, never "0 ms". */}
          {!(service.latencyMs === 0 && service.detail) && <p className="font-mono text-xs text-ink-muted">{formatLatency(service.latencyMs)}</p>}
        </div>
        {/* The one tag, as the verdict above draws it (real-stack 40): no dot of its own. */}
        <Badge tone={healthy ? "good" : "bad"}>{healthy ? "Healthy" : "Unhealthy"}</Badge>
      </CardHeader>
      {service.detail && (
        <CardContent>
          <p className={cn("break-words text-sm", healthy ? "text-ink-muted" : "text-attention-text")}>{service.detail}</p>
        </CardContent>
      )}
    </Card>
  );
}
