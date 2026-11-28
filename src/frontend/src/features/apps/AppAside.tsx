import { useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/iconNames";
import { Link } from "@/components/Link";
import { Failed, Loading, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { LINK_ALONE } from "@/components/ui/layout";
import { formatDate, formatTime, plural } from "@/lib/format";
import { viewOf } from "@/lib/queryState";
import { paths } from "@/lib/router";
import { cn } from "@/lib/utils";
import { SECTION } from "@/components/ui/page";
import { useAppSelector } from "@/store";
import { platformOrigin, useGetOntologyQuery, useGetSecretsQuery } from "@/store/api";
import { downloadExport } from "@/store/sensitive";
import type { AppDetail } from "@/store/types";
import { SERVICE, serviceName, servicesOf } from "./appModel";
import { useCardNote } from "@/components/cardNote";

/** One thing the app uses: an icon and its name, in a list of as many columns as fit. */
function Use({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <li className="flex min-w-0 grow basis-48 items-start gap-2 text-sm text-ink">
      <Icon name={icon} tinted className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 text-pretty">{children}</span>
    </li>
  );
}

/**
 * What the app uses: the platform services it depends on (from the organisation graph), how many people
 * have signed up to it, the secrets it can read by name, who it is shared with, and that AI assistants can
 * work with it.
 */
export function WhatItUses({ app, canSeeSecrets }: { app: AppDetail; canSeeSecrets: boolean }) {
  const technical = useAppSelector((s) => s.ui.mode) === "technical";
  const graph = useGetOntologyQuery({ scope: app.scope, view: "all" });
  // Which secrets it is given is an Admin's to see; anyone else is told so rather than shown a refusal.
  const secrets = useGetSecretsQuery(app.scope, { skip: !canSeeSecrets });
  const graphView = viewOf(graph);
  const secretsView = viewOf(secrets);
  const services = graphView.kind === "loaded" ? servicesOf(app, graphView.data) : [];
  const mcp = `${platformOrigin()}/mcp/apps/${app.id}`;
  return (
    <section aria-labelledby="uses-title" className="flex flex-col gap-3">
      <h2 id="uses-title" className={cn(SECTION, "flex items-center gap-2")}>
        <Icon name="build" tinted />
        What it uses
      </h2>
      {graphView.kind === "loading" && (
        <Loading label="Loading what it uses" className="grid grid-cols-2 gap-3">
          <Skeleton className="h-5 rounded-xs" />
          <Skeleton className="h-5 rounded-xs" />
        </Loading>
      )}
      {graphView.kind === "failed" && <Failed back={false} title="What it uses could not be loaded" reason={graphView.reason} status={graphView.status} onRetry={() => void graph.refetch()} />}
      {graphView.kind === "loaded" && (
        // As many 12rem columns as the card has room for: one in a side card, so no name wraps.
        <ul aria-label="What it uses" className="flex flex-wrap gap-x-4 gap-y-2.5">
          {services.map((s) => (
            <Use key={s} icon={SERVICE[s]?.icon ?? "app"}>
              {serviceName(s, technical ? "technical" : "normal")}
            </Use>
          ))}
          <Use icon="employee">{app.endUsers === 0 ? "No one has signed up yet" : `${plural(app.endUsers, "person", "people")} signed up`}</Use>
          {app.settings.access === "shared" && <Use icon="employee">{`Shared with ${plural(app.sharedWith, "person", "people")}`}</Use>}
          {secretsView.kind === "loaded" && secretsView.data.effective.length > 0 && <Use icon="secrets">{plural(secretsView.data.effective.length, "secret")}</Use>}
          <Use icon="assistants">Open to AI assistants</Use>
        </ul>
      )}
      {secretsView.kind === "loaded" && secretsView.data.effective.length > 0 && (
        <p className="text-sm text-ink-body">
          Secrets it can read:{" "}
          {/* A secret's name is one long word: it may break anywhere, so the card never grows past the panel. */}
          {secretsView.data.effective.map((x, i, all) => (
            <span key={x.name}>
              <span className="[overflow-wrap:anywhere]">{x.name}</span>
              {i < all.length - 1 ? ", " : "."}
            </span>
          ))}{" "}
          <Link href={paths.secrets(app.scope)} className={LINK_ALONE}>
            Manage them
          </Link>
        </p>
      )}
      {canSeeSecrets && secretsView.kind === "failed" && <p className="text-sm text-attention-text">Its secrets could not be read: {secretsView.reason}</p>}
      <p className="text-sm text-ink-body">
        An AI assistant you let in can use this app the way a person does.{" "}
        <Link href={paths.assistants()} className={LINK_ALONE}>
          Let an assistant in
        </Link>
      </p>
      {technical && <code className="break-all font-mono text-xs text-ink-body">MCP: {mcp}</code>}
    </section>
  );
}

/** "It is yours": the Owner downloads the code, its whole history and the app's data, at no cost. */
export function ItIsYours({ app, isOwner }: { app: AppDetail; isOwner: boolean }) {
  const [working, setWorking] = useState(false);
  // What the download did is this card's one note in the side panel (D37).
  const [said, setSaid] = useCardNote<{ kind: "done"; name: string } | { kind: "failed"; reason: string }>("download");
  const state = working ? { kind: "working" as const } : (said ?? { kind: "idle" as const });
  const slug = app.scope.split("/").pop() ?? "app";
  const download = async () => {
    setSaid(null);
    setWorking(true);
    const outcome = await downloadExport(app.id, `${slug}-export.tar.gz`);
    setWorking(false);
    setSaid(outcome.ok ? { kind: "done", name: outcome.data.fileName } : { kind: "failed", reason: outcome.reason });
  };
  return (
    <section aria-labelledby="yours-title" className="flex flex-col gap-2.5">
      <h3 id="yours-title" className="font-semibold text-ink">
        It is yours
      </h3>
      <p className="text-ink-body">Download the code, its full history and all its data whenever you like, at no cost. Secrets are never included.</p>
      {isOwner ? (
        <>
          <Button variant="secondary" className="self-start" disabled={state.kind === "working"} onClick={() => void download()}>
            {state.kind === "working" ? "Preparing the download…" : "Download everything"}
          </Button>
          {state.kind === "done" && (
            <p role="status" className="text-success-text">
              Saved as {state.name}.
            </p>
          )}
          {state.kind === "failed" && (
            <p role="alert" data-state="failed" className="rounded-xs border border-attention-line bg-attention-tint px-4 py-3 text-attention-text">
              The download could not be made: {state.reason}
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-muted">Only the Owner can download it.</p>
      )}
    </section>
  );
}

/** Technical mode: what the app is underneath — its lifecycle state, version, addresses and ids. */
export function TechnicalDetails({ app }: { app: AppDetail }) {
  const rows: [string, string][] = [
    ["App id", app.id],
    ["Scope", app.scope],
    ["Lifecycle", app.status || "unknown"],
    ["Container", app.running],
    ["Version", app.version ?? "none published"],
    ["Published", app.publishedAt ? `${formatDate(app.publishedAt)} ${formatTime(app.publishedAt)}` : "never"],
    ["Sleeps after", plural(app.idleMinutes, "idle minute")],
    ["Path address", app.addresses.path],
    ["Subdomain address", app.addresses.subdomain ?? "none"],
  ];
  return (
    <section aria-labelledby="tech-title" className="flex flex-col gap-2.5">
      <h2 id="tech-title" className={cn(SECTION, "flex items-center gap-2")}>
        <Icon name="build" tinted />
        Underneath
      </h2>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className={cn("m-0 break-all font-mono text-xs sm:col-span-2")}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
