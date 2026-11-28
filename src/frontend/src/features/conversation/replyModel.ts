import { tableCells } from "@/lib/markdown";

/** A reply cut into its prose and its tables (ARCH-012): each table as its cells' own words, by the markdown reader's rule. */
export type Chunk = { kind: "text"; text: string } | { kind: "table"; head: string[]; rows: string[][]; figures: boolean[] };

const RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const FENCE = /^\s{0,3}(```|~~~)/;

export function splitTables(source: string): Chunk[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: Chunk[] = [];
  let prose: string[] = [];
  let fenced: string | null = null;
  const flush = () => {
    if (prose.join("").trim()) out.push({ kind: "text", text: prose.join("\n") });
    prose = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = line.match(FENCE)?.[1] ?? null;
    if (fence) fenced = fenced === null ? fence : line.trimStart().startsWith(fenced) ? null : fenced;
    const next = lines[i + 1] ?? "";
    if (fenced === null && !fence && line.includes("|") && RULE.test(next) && next.includes("-")) {
      const head = tableCells(line);
      const rule = tableCells(next);
      if (head.length >= 1 && rule.length === head.length) {
        flush();
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim() !== "") {
          const cells = tableCells(lines[i] ?? "");
          rows.push(head.map((_, c) => cells[c] ?? ""));
          i++;
        }
        i--;
        out.push({ kind: "table", head, rows, figures: rule.map((r) => r.trim().endsWith(":") && !r.trim().startsWith(":")) });
        continue;
      }
    }
    prose.push(line);
  }
  flush();
  return out;
}

