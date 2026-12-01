import type { RequestStep } from "../content/scripts.ts";
import { ScrollPane } from "./ScrollPane.tsx";
import { SideScroll } from "./SideScroll.tsx";

function json(v: unknown): string {
  return typeof v === "string" ? v : JSON.stringify(v, null, 2);
}

/** A request and its response, as an AI assistant or a script sends and receives it. */
export function RequestPanel({ step, wide = false }: { step: RequestStep; wide?: boolean }) {
  const ok = step.response.status < 400;
  return (
    // The request and its answer as two panes filling the frame, side by side where it is wide and the answer
    // under the request where it is not, each body taking the height it has: a short exchange never floats at
    // the top of an empty frame (visual review 6, frame #17, academy #8).
    <ScrollPane className="bg-ground" testId="request">
    <div className={`min-h-full gap-4 p-4 sm:p-6 ${wide ? "grid grid-cols-2" : "flex flex-col"}`}>
      <div className={`flex min-w-0 flex-col rounded-md border bg-surface p-5 shadow-card ${wide ? "" : "shrink-0"}`}>
        <p className="text-eyebrow font-semibold uppercase text-ink-muted">Request</p>
        <p className="mt-2 flex flex-wrap items-center gap-2 font-mono text-sm">
          <span className="rounded-xxs bg-violet-tint px-2 py-0.5 font-semibold text-violet-text">{step.method}</span>
          <span className="min-w-0 max-w-full overflow-x-auto whitespace-nowrap text-ink">{step.path}</span>
        </p>
        {step.headers && (
          <dl className="mt-2 space-y-0.5 font-mono text-xs text-ink-muted">
            {Object.entries(step.headers).map(([k, v]) => (
              <div key={k}><dt className="inline">{k}: </dt><dd className="inline">{v}</dd></div>
            ))}
          </dl>
        )}
        {step.body !== undefined && <SideScroll className={`mt-3 rounded-xs bg-ground ${wide ? "flex-1" : ""}`}><pre className="whitespace-pre p-3 font-mono text-xs text-ink">{json(step.body)}</pre></SideScroll>}
      </div>
      <div className="flex min-w-0 flex-1 animate-rise flex-col rounded-md border bg-surface p-5 shadow-card animate-delay-2">
        <p className="text-eyebrow font-semibold uppercase text-ink-muted">Response</p>
        <p className="mt-2 font-mono text-sm">
          <span className={`rounded-xxs px-2 py-0.5 font-semibold ${ok ? "bg-success-tint text-success-text" : "bg-attention-tint text-attention-text"}`}>{step.response.status}</span>
        </p>
        {step.response.body !== undefined && <SideScroll className="mt-3 flex-1 rounded-xs bg-ground"><pre className="whitespace-pre p-3 font-mono text-xs text-ink">{json(step.response.body)}</pre></SideScroll>}
      </div>
    </div>
    </ScrollPane>
  );
}
