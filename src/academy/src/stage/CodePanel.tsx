import type { CodeStep } from "../content/scripts.ts";
import { LANGUAGE } from "./media.ts";
import { ScrollPane } from "./ScrollPane.tsx";
import { FitZoom } from "./FitZoom.tsx";
import { zoomMost } from "./geometry.ts";
import { SideScroll } from "./SideScroll.tsx";

/** Code the step is about, set like the terminal, with what it prints or returns beneath it. */
export function CodePanel({ step, scale = 1 }: { step: CodeStep; /** The console's scale in the frame. */ scale?: number }) {
  return (
    <ScrollPane className="bg-surface" testId="code">
      {/* Drawn as large as the frame has room for: a few lines of code fill it, never sit small at its top (academy #17). */}
      <div className="px-5 py-4">
        <FitZoom watch={step} most={zoomMost(scale, 1.4)}>
        <SideScroll><pre className="font-mono text-xs leading-relaxed text-ink sm:text-sm" aria-label={`Code, ${LANGUAGE[step.language]}`}>{step.code}</pre></SideScroll>
        {step.output && step.output.length > 0 && (
          <div className="mt-4 animate-rise animate-delay-2 border-t pt-3">
            <p className="text-eyebrow font-semibold uppercase text-ink-muted">It returns</p>
            <SideScroll className="mt-2"><pre className="font-mono text-xs leading-relaxed text-ink-body sm:text-sm">{step.output.join("\n")}</pre></SideScroll>
          </div>
        )}
        </FitZoom>
      </div>
    </ScrollPane>
  );
}
