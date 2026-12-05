import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import ts from "typescript";
import { breakpoints, contrastRatio, flatRoles, layout, motion, pageAt, railQuery, roles, tableAt, viewportQueries } from "./lib/tokens";
import { METER_FILL, STAT_CAPTION } from "./components/ui/stat";
import { STATES } from "./components/ui/alert";

/**
 * The design system's guards (ARCH-011): cheap checks over the source that stop the regressions three
 * visual reviews found, so a feature lane cannot bring them back without this file saying so.
 */

const root = join(import.meta.dirname, "..");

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
  return out;
}

/** An element other than a heading whose class names set a figure size: a big number drawn by hand. */
const HAND_DRAWN_FIGURE = /<(span|p|div|strong|dd|td)[^>]*className=(?:"|\{cn\(")[^"]*\btext-(2xl|3xl|4xl|5xl|hero|balance)\b/g;

/** Where a dashed outline is allowed: a genuine drop zone. The hosted copy of the app kit's pages is the apps lane's (ARCH-011). */
const DASHED_ALLOWED = new Set(["src/demo/hosted/kit.tsx", "src/features/home/ConversationDock.tsx"]);

/**
 * The two retired hues, counted per file. The org chart and the organisation graph no longer use them; they stay only for
 * the chart series; the counts may fall, never rise, and a new file may not use them at all.
 */
const RETIRED_HUES = /\b(?:bg|text|border|ring|fill|stroke)-(?:violet|teal)\b[\w/-]*/g;
const RETIRED_HUE_ALLOWANCE: Record<string, number> = {
  "src/features/apps/AskChart.tsx": 4,
  "src/features/autonomy/AutonomyView.tsx": 1,
};

describe("the figure tile is the only big number", () => {
  it("draws no figure-sized text outside Stat", () => {
    const offenders = sources()
      .filter((s) => s.file !== "src/components/ui/stat.tsx")
      .flatMap((s) => [...s.text.matchAll(HAND_DRAWN_FIGURE)].map((m) => `${s.file}: ${m[0].slice(0, 80)}`))
      // The wordmark beside the mark is a name, not a figure.
      .filter((o) => !o.startsWith("src/features/auth/SignInView.tsx: <span className=\"font-display text-2xl"));
    expect(offenders).toEqual([]);
  });

  it("would catch one", () => {
    expect('<span className="font-display text-3xl font-semibold">{n}</span>'.match(HAND_DRAWN_FIGURE)).not.toBeNull();
    expect('<h1 className="text-3xl font-semibold">Title</h1>'.match(HAND_DRAWN_FIGURE)).toBeNull();
  });
});

describe("dashed outlines are for drop zones only", () => {
  it("uses none on real content or an empty state", () => {
    const offenders = sources()
      .filter((s) => !DASHED_ALLOWED.has(s.file) && /\bborder-dashed\b|\bborder-[\w-]+-dash\b/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

describe("chips and tags are one line", () => {
  it("never let a chip or a tag wrap", () => {
    const chip = readFileSync(join(root, "src/components/ui/chip.tsx"), "utf8");
    const badge = readFileSync(join(root, "src/components/ui/badge.tsx"), "utf8");
    for (const text of [chip, badge]) {
      expect(text).toContain("whitespace-nowrap");
      expect(text).toContain("truncate");
      expect(text).not.toMatch(/whitespace-normal|break-words/);
    }
  });

  it("offers the closed status set and nothing else", () => {
    const badge = readFileSync(join(root, "src/components/ui/badge.tsx"), "utf8");
    const tones = [...(badge.match(/tone: \{([\s\S]*?)\n {4}\}/)?.[1] ?? "").matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
    expect(tones).toEqual(["neutral", "info", "good", "warn", "bad"]);
  });
});

describe("one accent", () => {
  it("lets the retired hues fall, never rise", () => {
    const over = sources().flatMap((s) => {
      const n = s.text.match(RETIRED_HUES)?.length ?? 0;
      const allowed = RETIRED_HUE_ALLOWANCE[s.file] ?? 0;
      return n > allowed ? [`${s.file}: ${n} uses of violet/teal, ${allowed} allowed`] : [];
    });
    expect(over).toEqual([]);
  });

  it("draws no gradient band or drifting aura", () => {
    const offenders = sources().filter((s) => /\bblur-aura\b|\bbg-night\b|bg-gradient-|\bfrom-\w/.test(s.text)).map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

describe("contrast", () => {
  it("gives a field's edge 3:1 against both surfaces (WCAG 1.4.11)", () => {
    expect(contrastRatio(roles.border.field, roles.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(roles.border.field, roles.ground)).toBeGreaterThanOrEqual(3);
  });

  it("keeps every status tag legible (4.5:1)", () => {
    const pairs: [string, string][] = [
      [roles.quiet.text, roles.quiet.DEFAULT],
      [roles.primary.hover, roles.primary.tint],
      [roles.success.text, roles.success.tint],
      [roles.warn.text, roles.warn.tint],
      [roles.attention.text, roles.attention.tint],
      [roles.primary.ink, roles.attention.text],
    ];
    for (const [text, bg] of pairs) expect(contrastRatio(text, bg), `${text} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
});

/** The browser's own disclosure triangle: the shared fold (`Disclosure`) replaces it. These files may only lose theirs. */
const NATIVE_DISCLOSURE_ALLOWED = new Set(["src/features/apps/AskPanel.tsx", "src/components/ErrorBoundary.tsx", "src/features/runs/RunView.tsx", "src/features/operator/OperatorView.tsx"]);

describe("one disclosure", () => {
  it("adds no native <details> fold: a long list folds under the shared Disclosure", () => {
    const offenders = sources()
      .filter((s) => !NATIVE_DISCLOSURE_ALLOWED.has(s.file) && /<details\b/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// Round two (ARCH-011): one button, one confirmation, one figure, one table, one select, the shell.
// ---------------------------------------------------------------------------------------------

/** Every JSX element named `tag` in the console's own source (not the demo), with its className's source text. */
function elements(tag: string): { file: string; line: number; className: string }[] {
  const out: { file: string; line: number; className: string }[] = [];
  for (const s of sources()) {
    if (!s.file.endsWith(".tsx") || s.file.startsWith("src/demo/")) continue;
    const sf = ts.createSourceFile(s.file, s.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node) => {
      if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText(sf) === tag) {
        const attr = n.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === "className");
        const className = attr && ts.isJsxAttribute(attr) ? (attr.initializer?.getText(sf) ?? "") : "";
        out.push({ file: s.file, line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, className });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

/** State classes are not shape: what a control does on hover, focus or when disabled. */
const withoutStates = (c: string) => c.replace(/\b(?:hover|focus|focus-visible|aria-[\w-]+|disabled|group-hover|after|before|data-\[[^\]]*\]):[\w-/[\]]+/g, "");

/**
 * Raw `<button>`s that draw a button's shape of their own (a radius AND a fill, edge or shadow), per file. Each is
 * a thing that is not a button visually — a pressable card or row, a segmented control's tab, a switch, a sheet's
 * close — or the conversation lane's, still to adopt. The counts may fall, never rise; a new file may have none.
 */
const BUTTON_SHAPED_ALLOWED: Record<string, number> = {
  "src/components/Sheet.tsx": 1,
  "src/features/autonomy/AutonomyView.tsx": 2,
  "src/features/conversation/AttachmentChips.tsx": 1,
  "src/features/conversation/Composer.tsx": 3,
  "src/features/home/ConversationDock.tsx": 1,
  "src/features/home/HomeView.tsx": 2,
  "src/features/shell/shellControls.tsx": 2,
  "src/features/start/StartView.tsx": 1,
};

describe("one button (ARCH-011)", () => {
  it("draws no button by hand: a raw <button> with a radius and a fill or edge is the Button component", () => {
    const counts: Record<string, number> = {};
    for (const b of elements("button")) {
      const c = withoutStates(b.className);
      if (/\brounded-(?!none)[\w-]+/.test(c) && /\b(?:bg-(?!transparent)[\w-]+|border(?:-[\w-]+)?|shadow-[\w-]+)\b/.test(c)) counts[b.file] = (counts[b.file] ?? 0) + 1;
    }
    const over = Object.entries(counts).filter(([f, n]) => n > (BUTTON_SHAPED_ALLOWED[f] ?? 0)).map(([f, n]) => `${f}: ${n} hand-drawn, ${BUTTON_SHAPED_ALLOWED[f] ?? 0} allowed`);
    expect(over).toEqual([]);
  });

  it("never reshapes a Button: only layout classes are passed to it", () => {
    const SHAPE = /(?:^|[\s"'`])(?:rounded-[\w-]+|h-\d+|min-h-[\w-]+|py-[\w.]+|text-(?:xs|sm|base|lg|xl)|font-(?:bold|semibold|medium|normal)|bg-[\w-]+|border(?:-[\w-]+)?)(?=$|[\s"'`])/;
    const offenders = elements("Button")
      // The conversation lane's files adopt the scale in their own round.
      .filter((b) => !b.file.startsWith("src/features/conversation/") && !b.file.startsWith("src/features/home/ConversationDock"))
      .filter((b) => SHAPE.test(withoutStates(b.className).replace(/\b(?:max-|min-)?(?:sm|md|lg|xl|phone|touch|rail):[\w-/[\]]+/g, "")))
      .map((b) => `${b.file}:${b.line} ${b.className.slice(0, 90)}`);
    expect(offenders).toEqual([]);
  });

  it("offers the five variants and TWO heights (round four: the retired `lg` draws as `md`), with one radius and one disabled look", () => {
    const button = readFileSync(join(root, "src/components/ui/button.tsx"), "utf8");
    for (const v of ["primary:", "secondary:", "quiet:", "danger:", '"danger-outline":']) expect(button).toContain(v);
    expect(button).toContain('sm: "h-8');
    expect(button).toContain('md: "h-10');
    expect(button).toContain('lg: "h-10');
    expect(button).not.toMatch(/\bh-12\b|\btext-base\b/);
    expect(new Set(button.match(/\brounded-(?:xs|sm|md|lg|full)\b/g))).toEqual(new Set(["rounded-xs"]));
    // A main action not ready yet reads as a button, never as a grey tag (console-desktop 5 #3, 6 #39; console-small 6 #23):
    // no fill, a faint outline and muted words, for every variant alike — never a fill, never a faded colour.
    expect(button).toContain("disabled:bg-transparent");
    expect(button).toContain("disabled:border-border-strong");
    expect(button).toContain("disabled:text-ink-disabled");
    expect(button).toContain("aria-disabled:text-ink-disabled");
    expect(button).not.toMatch(/disabled:text-ink(?:-muted|-body)?\b(?!-)/);
    expect(button).not.toMatch(/disabled:bg-(?!transparent)/);
    expect(button).not.toContain("disabled:border-transparent");
    expect(button).not.toMatch(/disabled:opacity/);
  });

  it("asks for no retired height: no Button or buttonVariants passes size lg (it draws as md)", () => {
    const offenders = sources()
      .filter((s) => s.file !== "src/components/ui/button.tsx")
      .filter((s) => /<Button\b(?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*\bsize="lg"/.test(s.text) || /buttonVariants\(\{[^)]*size: "lg"/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });

  it("keeps the retired variant names to the conversation lane's files", () => {
    const offenders = sources()
      .filter((s) => !s.file.startsWith("src/features/conversation/") && !s.file.startsWith("src/features/home/ConversationDock") && !s.file.startsWith("src/demo/hosted/"))
      .filter((s) => /variant(?:=|: )"(?:outline|soft|ghost|white)"/.test(s.text) && /components\/ui\/button/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

describe("one confirmation (ARCH-011)", () => {
  it("draws a destructive confirm only inside ConfirmCard", () => {
    const offenders = sources()
      .filter((s) => s.file !== "src/components/ui/confirm.tsx" && /variant(?:=|: )"danger"/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });

  it("draws every control that asks to remove, delete, let go, revoke or stop sharing as danger-outline, never a plain link", () => {
    const ASKS = /^(?:Remove|Delete|Let go|Revoke|Stop sharing)\b/;
    const offenders: string[] = [];
    for (const s of sources().filter((x) => !x.file.startsWith("src/demo/"))) {
      for (const m of s.text.matchAll(/<(Button|button|Link|a)\b((?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*)>([\s\S]*?)<\/\1>/g)) {
        // What it says on its face: words read out only (`sr-only`) do not count — a chip's × is the chip's own.
        const face = (m[3] ?? "").replace(/<span className="sr-only">[\s\S]*?<\/span>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
        if (!ASKS.test(face)) continue;
        if (m[1] === "Button" && /variant="danger-outline"/.test(m[2] ?? "")) continue;
        offenders.push(`${s.file}:${s.text.slice(0, m.index).split("\n").length} ${face.slice(0, 40)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("anchors the card to its trigger and lays its two choices out as equals", () => {
    const confirm = readFileSync(join(root, "src/components/ui/confirm.tsx"), "utf8");
    expect(confirm).toContain("anchorToTrigger");
    expect(confirm).toContain('variant="secondary"');
    expect(confirm).toContain("data-confirm");
  });
});

describe("one figure and one number format (ARCH-011)", () => {
  it("never ellipsises a figure's value", () => {
    const stat = readFileSync(join(root, "src/components/ui/stat.tsx"), "utf8");
    const value = stat.slice(stat.indexOf("<Value"), stat.indexOf("</Value>"));
    expect(value).not.toMatch(/\btruncate\b|text-ellipsis/);
    expect(stat).toContain("useFitValue");
  });

  it("formats numbers only through lib/format: no toFixed or toLocaleString on a figure elsewhere", () => {
    const offenders = sources()
      .filter((s) => !["src/lib/format.ts", "src/features/conversation/attachments.ts"].includes(s.file) && !s.file.startsWith("src/demo/"))
      .flatMap((s) => [...s.text.matchAll(/\.(toFixed)\(|\b(\w+)\.toLocaleString\((?!"en-GB", \{ day)/g)].map(() => s.file));
    expect(offenders).toEqual([]);
  });
});

describe("one table, one select, one tag case (ARCH-011)", () => {
  it("builds no table by hand: a list of three or more columns is the Table", () => {
    const offenders = sources()
      .filter((s) => !s.file.startsWith("src/demo/") && /\b(?:sm|md|lg|xl|3xl):grid-cols-\[[^\]\s]*_[^\]\s]*_[^\]\s]*\]/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });

  it("switches a table to cards on its own width, never the window's", () => {
    const config = readFileSync(join(root, "tailwind.config.ts"), "utf8");
    expect(config).toContain("@container table");
    expect(config).toContain("containerType");
  });

  it("uses the house select: no raw <select> outside it", () => {
    expect(elements("select").map((e) => e.file).filter((f) => f !== "src/components/ui/field.tsx")).toEqual([]);
  });

  it("sets every tag in sentence case", () => {
    const offenders = elements("Badge").filter((b) => /\buppercase\b|\btracking-wide/.test(b.className)).map((b) => `${b.file}:${b.line}`);
    expect(offenders).toEqual([]);
  });
});

describe("the shell at every size (ARCH-011)", () => {
  it("takes the rail only for a window wider than it is tall and at least railMin wide", () => {
    expect(railQuery).toContain("orientation: landscape");
    expect(railQuery).toContain(`min-width: ${breakpoints.railMin}px`);
    expect(viewportQueries.phone).toContain(railQuery);
  });

  it("keeps the mode switch the same width in both modes: System is never inside it", () => {
    const controls = readFileSync(join(root, "src/features/shell/shellControls.tsx"), "utf8");
    const toggle = controls.slice(controls.indexOf("export function ModeToggle"), controls.indexOf("export function SystemLink"));
    expect(toggle).not.toContain("paths.system");
  });

  it("draws the balance as a neutral chip, never a coloured pill", () => {
    const controls = readFileSync(join(root, "src/features/shell/shellControls.tsx"), "utf8");
    const chip = controls.slice(controls.indexOf("export function CreditsPill"), controls.indexOf("/**\n * Signing out"));
    expect(chip).not.toMatch(/bg-(?:success|attention)-tint/);
  });

  it("caps a bottom sheet at 85% of what is visible", () => {
    expect(layout.height.sheet).toContain("0.85");
  });
});

describe("the states (ARCH-011)", () => {
  it("never shows a budget pause, an approval or a cancellation in the bad tone", () => {
    for (const s of ["paused-by-budget", "approval-asked", "approval-answered", "cancelled", "withdrawn", "declined"] as const) expect(STATES[s].tone).not.toBe("bad");
    expect(STATES["paused-by-budget"].tone).toBe("warn");
  });

  it("never draws a shield for a state", () => {
    const offenders = sources().filter((s) => !s.file.startsWith("src/demo/") && /\bShield\w*\b/.test(s.text)).map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// Round three (ARCH-011): captions on a phone, bars drawn from the first frame, a quiet live dot, a button that keeps
// its words beside a negative margin, words-only page titles, the page column's container, and no dead tokens.
// ---------------------------------------------------------------------------------------------

describe("a figure's caption and its meter (ARCH-011)", () => {
  it("cuts a caption only from sm up: on a phone it wraps", () => {
    const classes = STAT_CAPTION.split(/\s+/);
    expect(classes).toContain("sm:truncate");
    expect(classes).not.toContain("truncate");
    expect(classes).not.toContain("line-clamp-1");
    expect(classes).toContain("max-sm:break-words");
  });

  it("draws every meter and bar at its real width from the first frame: no grow-in from zero", () => {
    expect(METER_FILL).not.toMatch(/\banimate-/);
    expect(METER_FILL).toContain("transition-width");
    expect(METER_FILL).toContain("motion-reduce:transition-none");
    for (const [name, frames] of Object.entries(motion.keyframes)) expect(JSON.stringify(frames), name).not.toMatch(/scaleX\(0\)|"width":"0/);
    const offenders = sources().filter((s) => /\banimate-(?:grow|live)\b/.test(s.text)).map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

describe("the live dot (ARCH-011)", () => {
  it("breathes its own opacity, never a ring spreading out of it", () => {
    const frames = JSON.stringify(motion.keyframes.pulse);
    expect(frames).toContain("opacity");
    expect(frames).not.toMatch(/boxShadow|transform/);
  });

  it("is still under reduced motion wherever it is used", () => {
    const offenders = sources().flatMap((s) =>
      [...s.text.matchAll(/className=(?:"|\{cn\(")([^"]*\banimate-(?:pulse|sheen|halo|bob)\b[^"]*)"/g)].filter((m) => !/motion-reduce:animate-none/.test(m[1] ?? "")).map(() => s.file),
    );
    expect(offenders).toEqual([]);
  });
});

describe("a button keeps its words (ARCH-011)", () => {
  it("is capped at its column measured with its own margins, never at 100% of a box it was pulled out of", () => {
    const button = readFileSync(join(root, "src/components/ui/button.tsx"), "utf8");
    expect(button).toContain("max-w-column");
    expect(button).not.toMatch(/\bmax-w-full\b/);
    const config = readFileSync(join(root, "tailwind.config.ts"), "utf8");
    expect(config).toMatch(/"\.max-w-column": \{ maxWidth: \["100%", "-webkit-fill-available", "stretch"\] \}/);
  });
});

describe("a page's title is words only (ARCH-011)", () => {
  it("offers no icon on the page header", () => {
    const page = readFileSync(join(root, "src/components/ui/page.tsx"), "utf8");
    const header = page.slice(page.indexOf("export function PageHeader"), page.indexOf("export function ContentGrid"));
    expect(header).not.toMatch(/\bicon\b|<Icon\b/);
  });

  it("draws no icon inside any page's h1", () => {
    const offenders = sources()
      .filter((s) => s.file.endsWith(".tsx") && !s.file.startsWith("src/demo/"))
      .flatMap((s) => iconsInH1(s.file, s.text));
    expect(offenders).toEqual([]);
  });

  it("draws every page's h1 in the one title size: `TITLE` (or `PageHeader`), never a hand-written class", () => {
    const offenders = sources()
      .filter((s) => s.file.endsWith(".tsx") && !s.file.startsWith("src/demo/"))
      .flatMap((s) => [...s.text.matchAll(HAND_TITLE)].map((m) => `${s.file}: ${m[0].slice(0, 80)}`));
    expect(offenders).toEqual([]);
    expect('<h1 className="text-3xl font-semibold max-sm:text-2xl">'.match(HAND_TITLE)).not.toBeNull();
    expect('<h1 className={cn("text-2xl font-semibold", x)}>'.match(HAND_TITLE)).not.toBeNull();
    expect("<h1 className={cn(TITLE, \"break-words\")}>".match(HAND_TITLE)).toBeNull();
  });

  it("would catch one", () => {
    expect(iconsInH1("x.tsx", 'import { Bell } from "lucide-react";\nconst A = () => <h1 className="t"><Bell /> Notifications</h1>;')).toEqual(["x.tsx:2"]);
    expect(iconsInH1("x.tsx", 'const A = () => <h1><span><Icon name="health" /></span>System</h1>;')).toEqual(["x.tsx:1"]);
    expect(iconsInH1("x.tsx", 'const A = () => <><Icon name="health" /><h1>System</h1></>;')).toEqual([]);
  });
});

/** An h1 whose size is a class written by hand: a string literal, or a `cn(` that opens with one. */
const HAND_TITLE = /<h1\b[^>]*className=(?:"|\{cn\(")[^"]*\btext-(?:xl|2xl|3xl|4xl|5xl)\b/g;

/** Where an icon is drawn inside an h1: the house `Icon` or anything the file imports from lucide. */
function iconsInH1(file: string, text: string): string[] {
  const out: string[] = [];
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const icons = new Set(["Icon"]);
  for (const st of sf.statements)
    if (ts.isImportDeclaration(st) && (st.moduleSpecifier as ts.StringLiteral).text === "lucide-react" && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings))
      for (const el of st.importClause.namedBindings.elements) icons.add(el.name.text);
  const visit = (n: ts.Node, inH1: boolean) => {
    const tag = ts.isJsxElement(n) ? n.openingElement.tagName.getText(sf) : ts.isJsxSelfClosingElement(n) ? n.tagName.getText(sf) : null;
    if (inH1 && tag && icons.has(tag)) out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    ts.forEachChild(n, (c) => visit(c, inH1 || tag === "h1"));
  };
  visit(sf, false);
  return out;
}

describe("a card's title is in the display face (ARCH-011)", () => {
  it("never sets a card's or a side card's h2 in the body face by leaving the face out (SIDE_TITLE)", () => {
    const offenders = sources()
      .filter((s) => !s.file.startsWith("src/demo/"))
      .flatMap((s) =>
        [...s.text.matchAll(/<h2\b[^>]*className="([^"]*)"/g)]
          .filter((m) => /\btext-(?:base|lg)\b/.test(m[1] ?? "") && /\bfont-semibold\b/.test(m[1] ?? "") && !/\bfont-(?:display|sans)\b/.test(m[1] ?? ""))
          .map((m) => `${s.file}:${s.text.slice(0, m.index).split("\n").length}`),
      );
    expect(offenders).toEqual([]);
  });

  it("reads text-balance as how a heading wraps, never as a size that replaces its own (the orphaned \"idea.\")", async () => {
    const { cn } = await import("./lib/utils");
    expect(cn("text-3xl", "text-balance").split(" ")).toEqual(["text-3xl", "text-balance"]);
    const { typography } = await import("./lib/tokens");
    expect(Object.keys(typography.fontSize)).not.toContain("balance");
  });

  it("draws an avatar's initial in the body face", () => {
    const avatar = readFileSync(join(root, "src/components/Avatar.tsx"), "utf8");
    expect(avatar).toContain("font-sans");
    expect(avatar).not.toContain("font-display");
  });
});

describe("the page column is a container (ARCH-011)", () => {
  it("names the shell's page column `page`, with thresholds from the token layer only", () => {
    const shell = readFileSync(join(root, "src/features/shell/AppShell.tsx"), "utf8");
    expect(shell).toMatch(/<main\s+id="main"[^>]*?className=(?:"|\{cn\(\s*")page-column /);
    const config = readFileSync(join(root, "tailwind.config.ts"), "utf8");
    expect(config).toContain('containerName: "page"');
    expect(config).toContain("@container page (min-width: ${at})");
    expect(Object.keys(pageAt)).toEqual(["medium", "wide", "split"]);
    for (const at of [...Object.values(pageAt), ...Object.values(tableAt)]) expect(at).toMatch(/^\d+(?:\.\d+)?rem$/);
  });

  it("switches no page section's columns on the 2000 px window tier: that is the page column's to decide", () => {
    const offenders = sources()
      .filter((s) => s.file.startsWith("src/features/") && /\b4xl:(?:grid-cols|columns)-/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
  });

  it("uses no arbitrary container query", () => {
    const offenders = sources().filter((s) => /@container|@\[[\d.]+(?:px|rem)\]:/.test(s.text)).map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

/** Every file the token layer's classes can be written in: the console's source and the academy's, which uses it as a preset. */
function classSources(): string {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(tsx?|css|html)$/.test(entry) && !/\.test\.tsx?$/.test(entry) && full !== join(root, "src/lib/tokens.ts")) out.push(readFileSync(full, "utf8"));
    }
  };
  walk(join(root, "src"));
  walk(join(root, "../academy/src"));
  out.push(readFileSync(join(root, "index.html"), "utf8"), readFileSync(join(root, "../academy/index.html"), "utf8"));
  return out.join("\n");
}

describe("the token layer holds nothing dead (ARCH-011)", () => {
  const text = classSources();
  const used = (pattern: string) => new RegExp(`(?<![\\w-])${pattern}(?![\\w-])`).test(text);

  it("draws every grid track it names", () => {
    const dead = [...Object.keys(layout.columns).filter((k) => !used(`grid-cols-${k}`)), ...Object.keys(layout.rows).filter((k) => !used(`grid-rows-${k}`))];
    expect(dead).toEqual([]);
  });

  it("runs every animation it names, and every keyframe belongs to one", () => {
    expect(Object.keys(motion.animation).filter((k) => !used(`animate-${k}`))).toEqual([]);
    const animations = Object.values(motion.animation).join(", ");
    expect(Object.keys(motion.keyframes).filter((k) => !new RegExp(`(?:^|, )${k} `).test(animations))).toEqual([]);
  });

  it("paints with every colour role it names", () => {
    const paint = "(?:bg|text|border|border-[trblxy]|ring|ring-offset|fill|stroke|outline|divide|shadow|accent|caret|decoration|placeholder)";
    // Or read by name from the role object, where code paints with it (the mark's lit node, drawn as an SVG fill in an Edge page).
    const read = (name: string) => !name.includes("-") && new RegExp(`\\.${name}\\}`).test(text);
    expect(Object.keys(flatRoles()).filter((name) => !used(`${paint}-${name}`) && !read(name))).toEqual([]);
  });

  it("uses every named width and height", () => {
    expect(Object.keys(layout.width).filter((k) => !used(`(?:max-w|w|min-w)-${k}`))).toEqual([]);
    expect(Object.keys(layout.height).filter((k) => !used(`(?:max-h|h|min-h)-${k}`))).toEqual([]);
  });

  it("would catch one", () => {
    expect(used("grid-cols-step")).toBe(false);
    expect(used("grid-cols-step-wide")).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Round four (ARCH-011): a field the height of its button, one menu in the top layer, two link styles, a header that
// never moves between pages, a bar with no holes, and avatars whose initials can be read.
// ---------------------------------------------------------------------------------------------

describe("a field and its button (ARCH-011)", () => {
  it("draws every check box and radio as the house's own (Checkbox, Radio), never the browser's", () => {
    const offenders = sources()
      .filter((s) => s.file !== "src/components/ui/check.tsx" && !s.file.startsWith("src/demo/"))
      // A switch (role="switch") is its own control and draws its own track.
      .flatMap((s) => [...s.text.matchAll(/<input\b[^>]*\btype="(?:checkbox|radio)"[^>]*>/g)].filter((m) => !/role="switch"/.test(m[0])).map((m) => `${s.file}:${s.text.slice(0, m.index).split("\n").length}`));
    expect(offenders).toEqual([]);
  });

  it("gates a form's primary on filled(...), never on a hand-written emptiness check", () => {
    const offenders = sources()
      .filter((s) => !s.file.startsWith("src/demo/"))
      .flatMap((s) => [...s.text.matchAll(/\b(?:disabled|busy)=\{[^}]*\.trim\(\)/g)].map((m) => `${s.file}:${s.text.slice(0, m.index).split("\n").length}`));
    expect(offenders).toEqual([]);
  });


  it("draws a text box and a select at the default button's height, and both at a thumb's on touch", () => {
    const field = readFileSync(join(root, "src/components/ui/field.tsx"), "utf8");
    const input = field.match(/export const inputClass = "([^"]+)"/)?.[1] ?? "";
    expect(input.split(/\s+/)).toEqual(expect.arrayContaining(["h-10", "touch:h-11"]));
    expect(input).not.toMatch(/\bmin-h-touch\b/);
  });
});

describe("one menu, in the top layer (ARCH-011)", () => {
  it("draws every menu through Popover, which renders above the page and flips upward when there is no room below", () => {
    const offenders = sources()
      .filter((s) => !s.file.startsWith("src/demo/") && !["src/components/ui/layout.ts", "src/components/ui/popover.tsx"].includes(s.file))
      .filter((s) => /\bMENU\b(?!_ITEM)/.test(s.text) && !/<Popover\b/.test(s.text))
      .map((s) => s.file);
    expect(offenders).toEqual([]);
    // Nor a menu drawn by hand: the menu's lift is the menu's alone.
    expect(sources().filter((s) => s.file !== "src/components/ui/layout.ts" && /\bshadow-menu\b/.test(s.text)).map((s) => s.file)).toEqual([]);
    const popover = readFileSync(join(root, "src/components/ui/popover.tsx"), "utf8");
    expect(popover).toContain("createPortal");
    expect(popover).toMatch(/above > below/);
  });
});

describe("one link look (ARCH-011)", () => {
  it("keeps a link in a sentence the sentence's height, and gives a link standing alone a thumb's", async () => {
    const { LINK, ACTION_LINK, LINK_ALONE } = await import("./components/ui/layout");
    expect(LINK).not.toMatch(/min-h|inline-flex/);
    expect(LINK).toContain("underline");
    expect(ACTION_LINK).toContain("touch:min-h-touch");
    // One look (console-small 25): a link standing alone is underlined as a link in a sentence is; only its touch height differs.
    expect(ACTION_LINK.startsWith(LINK)).toBe(true);
    expect(ACTION_LINK).not.toContain("no-underline");
    expect(LINK_ALONE).toBe(ACTION_LINK);
    const config = readFileSync(join(root, "tailwind.config.ts"), "utf8");
    expect(config).toContain('"a[data-in-text]"');
  });

  it("draws no link by hand: the link colour on words is the token's alone (console-small 25)", () => {
    // The tokens, the quiet button, the trail's steps (navigation, their own look), and colour on what is not a link's words
    // (an icon, a row's hover, a graph's labels).
    const allowed = new Set(["src/components/ui/layout.ts", "src/components/ui/button.tsx", "src/features/shell/AppShell.tsx", "src/features/home/OntologyView.tsx", "src/features/verdict/VerdictView.tsx", "src/features/runs/RunView.tsx"]);
    const offenders = sources().filter((s) => !allowed.has(s.file) && /\btext-primary-link\b/.test(s.text)).map((s) => s.file);
    expect(offenders).toEqual([]);
  });
});

describe("the frame at every page (ARCH-011)", () => {
  it("runs the header the window's width on every page, so it never moves sideways between pages", () => {
    const shell = readFileSync(join(root, "src/features/shell/AppShell.tsx"), "utf8");
    const header = shell.slice(shell.indexOf('<header className="border-b bg-surface">'), shell.indexOf("</header>"));
    expect(header).not.toContain("max-w-frame");
  });

  it("gives the bottom bar one slot per item: no hole for a missing tab, no badge over an icon", () => {
    const nav = readFileSync(join(root, "src/components/BottomNav.tsx"), "utf8");
    expect(nav).not.toMatch(/col-start-5|grid-cols-5|badge/);
    expect(nav).toContain("repeat(${items.length}");
  });

  it("draws every avatar's white initial at 4.5:1 on its fill", () => {
    for (const [name, fill] of Object.entries(roles.avatar)) expect(contrastRatio(roles.primary.ink, fill), name).toBeGreaterThanOrEqual(4.5);
  });
});
