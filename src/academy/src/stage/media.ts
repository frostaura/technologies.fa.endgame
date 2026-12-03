import type { Flow } from "../content/types.ts";
import type { CodeStep, StepScript } from "../content/scripts.ts";
import { stepOf } from "../bridge/player.ts";

/** What shows beside a step: its scripted media, the live console, or the flow's facts. */
export type Media = "demo" | "terminal" | "request" | "email" | "image" | "code" | "facts";

/**
 * Why a stage action is off on a step, in a sentence: a disabled control always says why (final review A7: "Show me
 * again" greyed on KIT-12's request and e-mail steps with no reason). `null` where it is on.
 */
export function whyOff(action: "try" | "replay", media: Media, live: boolean): string | null {
  const shown: Partial<Record<Media, string>> = {
    request: "this step is a request and its answer, shown whole",
    email: "this step is the e-mail as it arrives, shown whole",
    image: "this step is a picture",
    facts: "this step has no console, terminal or code to play",
    terminal: "this step is a terminal, not the console",
    code: "this step is code, not the console",
  };
  if (action === "replay") return media === "demo" || media === "terminal" || media === "code" ? null : `Nothing to play again: ${shown[media] ?? "nothing on this step moves"}.`;
  if (media !== "demo") return `Nothing to try here: ${shown[media] ?? "this step has no console"}.`;
  return live ? null : "Nothing to try yet: the live console is still loading, or could not be loaded.";
}

export function mediaOf(flow: Flow, script: StepScript | undefined, n: number): Media {
  const s = stepOf(script, n);
  if (s) return s.kind;
  if (script?.steps.some((x) => x.kind === "demo")) return "demo";
  if (!script && flow.reach === "screen" && flow.startRoute) return "demo";
  return "facts";
}

/** The name of each language a code step can be in. */
export const LANGUAGE: Record<CodeStep["language"], string> = {
  csharp: "C#",
  typescript: "TypeScript",
  tsx: "TypeScript (React)",
  javascript: "JavaScript",
  json: "JSON",
  http: "HTTP",
  bash: "Shell",
  sql: "SQL",
  yaml: "YAML",
  text: "Text",
};

/** The frame bar's words for a code step. */
export const codeAddress = (step: CodeStep) => `code · ${LANGUAGE[step.language]}`;
