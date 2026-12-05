import type { RequestStep } from "../content/scripts.ts";
import { ScrollPane } from "./ScrollPane.tsx";
import { FitZoom } from "./FitZoom.tsx";
import { zoomMost } from "./geometry.ts";

function json(v: unknown): string {
  return typeof v === "string" ? v : JSON.stringify(v, null, 2);
}

/** A request and its response, as an AI assistant or a script sends and receives it. */
export function RequestPanel({ step, wide = false, scale = 1 }: { step: RequestStep; wide?: boolean; /** The console's scale in the frame. */ scale?: number }) {
  const ok = step.response.status < 400;
  return (
    // The request and its answer as two panes filling the frame, side by side where it is wide and the answer
    // under the request where it is not, each body taking the height it has: a short exchange never floats at
    // the top of an empty frame (visual review 6, frame #17, academy #8).
    // Each pane sized to what it holds, the pair set in the middle of the frame: never two tall grey wells
    // round a few lines (visual review 8, frame #19, academy #17). Bodies wrap rather than run under a fade.
    // Drawn as large as the frame has room for, so a short exchange fills it rather than float in it (academy #17).
    <ScrollPane className="bg-ground" testId="request">
    <div className="flex min-h-full flex-col justify-center p-4 sm:p-6">
    <FitZoom watch={step} most={zoomMost(scale, wide ? 1.25 : 1.2)}>
    <div className={`gap-4 ${wide ? "grid grid-cols-2 items-start" : "flex flex-col"}`}>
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
        {step.body !== undefined && <pre className={`mt-3 whitespace-pre-wrap break-words rounded-xs bg-ground p-3 font-mono text-ink ${wide ? "text-sm leading-relaxed" : "text-xs"}`}>{json(step.body)}</pre>}
      </div>
      <div className={`flex min-w-0 animate-rise flex-col rounded-md border bg-surface p-5 shadow-card animate-delay-2`}>
        <p className="text-eyebrow font-semibold uppercase text-ink-muted">Response</p>
        <p className="mt-2 font-mono text-sm">
          <span className={`rounded-xxs px-2 py-0.5 font-semibold ${ok ? "bg-success-tint text-success-text" : "bg-attention-tint text-attention-text"}`}>{step.response.status}</span>
        </p>
        {step.response.body !== undefined && <pre className={`mt-3 whitespace-pre-wrap break-words rounded-xs bg-ground p-3 font-mono text-ink ${wide ? "text-sm leading-relaxed" : "text-xs"}`}>{json(step.response.body)}</pre>}
      </div>
    </div>
    </FitZoom>
    </div>
    </ScrollPane>
  );
}
