import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A step's caption is a whole sentence the learner reads under the console: never a stub that runs on
 * into the next step ("A paused run…", then "…resumes from its log") — the next step's caption is not
 * on screen with it, so the first reads as cut off (visual review 7, academy #4). A passing state the
 * console shows ("Waiting for your device…") is quoted inside a sentence, never left as its end.
 */
const dir = path.resolve(import.meta.dirname, "../../scripts");

interface Step {
  step: number;
  note?: string;
  highlight?: { note?: string };
}
interface Script {
  flow: string;
  steps: Step[];
  variations?: { title: string; steps: Step[] }[];
}

function captions(): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const s = JSON.parse(readFileSync(path.join(dir, file), "utf8")) as Script;
    const add = (steps: Step[], branch: string) => {
      for (const st of steps) for (const text of [st.note, st.highlight?.note]) if (text) out.push({ where: `${s.flow}${branch} step ${st.step}`, text });
    };
    add(s.steps, "");
    s.variations?.forEach((v, i) => add(v.steps, ` (branch ${i + 1}, “${v.title}”)`));
  }
  return out;
}

describe("step captions", () => {
  it("are read: there are captions to hold", () => {
    expect(captions().length).toBeGreaterThan(500);
  });

  it("never end or begin with an ellipsis: each is a whole sentence", () => {
    const stubs = captions().filter((c) => /(…|\.\.\.)\s*$/.test(c.text) || /^\s*(…|\.\.\.)/.test(c.text));
    expect(stubs.map((c) => `${c.where}: ${c.text}`)).toEqual([]);
  });
});
