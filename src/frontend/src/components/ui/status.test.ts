import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { FACT_WORDS, STATE_TONE, WORDS, appStatus, employeeStatus, hireStatus, partStatus, runStatus, status, type StatusState } from "./status";

/**
 * The one status vocabulary's guard (ARCH-011): a status tag is drawn only by `StatusTag`, only from a `Tag` this module
 * made. A page that renders the raw `Badge`, gives `StatusTag` words of its own, or hand-builds a `{ label, tone }` pair has
 * spelled a status itself — the drift ("Finished" here, "Done" there, a red "Stopped" beside a grey one) this module ends.
 */

const root = join(import.meta.dirname, "../../..");

/** The vocabulary itself, the tag it draws, and the panel states built on its tones. */
const OWNERS = new Set(["src/components/ui/status.tsx", "src/components/ui/badge.tsx", "src/components/ui/alert.tsx"]);
/** The hosted demo apps are apps a person built on the app kit: their tags are that app's own content, not the console's statuses. */
const APP_CONTENT = "src/demo/hosted/";

function sources(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push({ file: relative(root, full), text: readFileSync(full, "utf8") });
    }
  };
  walk(join(root, "src"));
  return out.filter((s) => !OWNERS.has(s.file) && !s.file.startsWith(APP_CONTENT));
}

const TONES = new Set(["neutral", "info", "good", "warn", "bad"]);
const WORD_KEYS = new Set(["label", "word", "badge"]);

/** Every place a page spells a status itself, as `file:line what`. */
function offenders(files = sources()): string[] {
  const out: string[] = [];
  for (const { file, text } of files) {
    // Only a file that names the tag, StatusTag or a tone can spell a status: the rest are never parsed. Parsing all of
    // src was ~400 ms alone and ran past the five-second limit under two full suites at once.
    if (!/Badge|StatusTag|\btone\b/.test(text)) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const at = (n: ts.Node) => `${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
    const visit = (n: ts.Node) => {
      // The raw tag, imported or drawn.
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && /components\/ui\/badge$/.test(n.moduleSpecifier.text)) {
        const named = n.importClause?.namedBindings;
        if (named && ts.isNamedImports(named) && named.elements.some((e) => !e.isTypeOnly && !n.importClause?.isTypeOnly && e.name.text === "Badge")) out.push(`${at(n)} imports Badge`);
      }
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText(sf) === "Badge") out.push(`${at(n)} draws <Badge>`);
      // StatusTag with words of its own, or a tag built by hand.
      if (ts.isJsxElement(n) && n.openingElement.tagName.getText(sf) === "StatusTag") out.push(`${at(n)} gives <StatusTag> children`);
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText(sf) === "StatusTag") {
        for (const a of n.attributes.properties) {
          if (ts.isJsxAttribute(a) && a.name.getText(sf) === "tag" && a.initializer && ts.isJsxExpression(a.initializer) && a.initializer.expression && ts.isObjectLiteralExpression(a.initializer.expression)) out.push(`${at(n)} builds a tag by hand`);
        }
      }
      // A `{ label: "…", tone: "good" }` pair: a status spelled outside the vocabulary.
      if (ts.isObjectLiteralExpression(n)) {
        const props = n.properties.filter(ts.isPropertyAssignment);
        const tone = props.find((p) => p.name.getText(sf) === "tone");
        const word = props.find((p) => WORD_KEYS.has(p.name.getText(sf)));
        const literal = (e: ts.Expression) => ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isTemplateExpression(e);
        const toneLiteral = tone && ts.isStringLiteral(tone.initializer) && TONES.has(tone.initializer.text);
        const toneCast = tone && ts.isAsExpression(tone.initializer) && ts.isStringLiteral(tone.initializer.expression) && TONES.has(tone.initializer.expression.text);
        if ((toneLiteral || toneCast) && word && literal(word.initializer)) out.push(`${at(n)} spells a status: ${word.initializer.getText(sf)}`);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

describe("the one status vocabulary (ARCH-011)", () => {
  it("is drawn only through StatusTag, from a Tag the vocabulary made — no page spells a status word or picks its colour", () => {
    expect(offenders()).toEqual([]);
  });

  it("finds a status spelled by hand (the guard itself works)", () => {
    const probe = [
      'import { Badge } from "@/components/ui/badge";',
      'const done = { label: "Finished", tone: "good" };',
      'export const A = () => <Badge tone="bad">Did not succeed</Badge>;',
      'export const B = () => <StatusTag tag={done}>Done</StatusTag>;',
      'export const C = () => <StatusTag tag={{ kind: "status", state: null, label: "Done", tone: "good" }} />;',
    ].join("\n");
    expect(offenders([{ file: "probe.tsx", text: probe }]).map((o) => o.replace(/^probe\.tsx:\d+ /, ""))).toEqual([
      "imports Badge",
      'spells a status: "Finished"',
      "draws <Badge>",
      "gives <StatusTag> children",
      "builds a tag by hand",
      'spells a status: "Done"',
    ]);
  });

  it("is a small closed set: eight states, each word in exactly one, five tones", () => {
    expect(Object.keys(WORDS)).toHaveLength(8);
    const all = Object.values(WORDS).flat();
    expect(new Set(all).size).toBe(all.length);
    for (const w of FACT_WORDS) expect(all as readonly string[]).not.toContain(w);
    expect(new Set(Object.values(STATE_TONE))).toEqual(new Set(["neutral", "info", "good", "warn", "bad"]));
  });

  it("never draws a person's own decision, a stop or 'Not published' red or green", () => {
    for (const s of ["stopped", "idle"] as StatusState[]) expect(STATE_TONE[s]).toBe("neutral");
    expect(status("stopped", "Declined by you").tone).toBe("neutral");
    expect(status("idle", "Not published").tone).toBe("neutral");
    expect(runStatus("cancelled").tone).toBe("neutral");
    expect(runStatus("failed", { declined: true }).tone).toBe("neutral");
    expect(runStatus("failed", { budgetStopped: true }).tone).toBe("warn");
    expect(hireStatus({ status: "declined" }).tone).toBe("neutral");
  });

  it("says one state one way across runs, parts, apps, hires and employees", () => {
    expect(runStatus("finished").label).toBe(partStatus("passed").label);
    expect(runStatus("finished").label).toBe(employeeStatus("released", true).label);
    expect(runStatus("failed").label).toBe(partStatus("failed").label);
    expect(runStatus("waiting")).toEqual(hireStatus({ status: "proposed" }));
    expect(runStatus("running")).toEqual(employeeStatus("working"));
    expect(runStatus("paused")).toEqual(appStatus({ health: "healthy", running: "paused", paused: true }));
  });
});
