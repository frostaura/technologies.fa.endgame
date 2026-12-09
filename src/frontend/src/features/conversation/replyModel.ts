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


/** An app named only for what it is, the way a repository names its folder: "web", "api", "app". */
export const GENERIC_APP = /^(web|api|app|site|frontend|backend|server|client)$/i;

/** A place's path in the tree ("northwind/technologies/court/booking") and the name people know it by. */
export type PlaceNames = ReadonlyMap<string, string>;

/** Every place of the organisation by its path: the organisation, its divisions, projects and apps. */
export function placeNames(tree: { organisation: { slug: string; name: string } | null; divisions: { slug: string; name: string; projects: { slug: string; name: string; apps: { slug: string; name: string }[] }[] }[] } | null | undefined): PlaceNames {
  const out = new Map<string, string>();
  const org = tree?.organisation;
  if (!org || !tree) return out;
  out.set(org.slug, org.name);
  for (const d of tree.divisions) {
    const dp = `${org.slug}/${d.slug}`;
    out.set(dp, d.name);
    for (const p of d.projects) {
      const pp = `${dp}/${p.slug}`;
      out.set(pp, p.name);
      // An app named only "Web" is said by its project's name: the path names no more than that (real-stack 18, 20).
      for (const a of p.apps) out.set(`${pp}/${a.slug}`, GENERIC_APP.test(a.name.trim()) ? p.name : a.name);
    }
  }
  return out;
}

const CODE_SPAN = /`([^`\n]+)`/g;

/**
 * A reply's words as a person reads them (real-stack 13, conversation 18): a place's internal path — in a code span or
 * bare in a sentence — is said by its display name ("Court booking", never "`northwind/technologies/court/booking`"),
 * which also covers replies written before the assistant learnt to; and a code span may break only after "/", "." or "_"
 * (a zero-width break after each), never mid-name ("Designer.c / s"). Fenced code is left as it is.
 */
export function readableReply(text: string, names: PlaceNames): string {
  const multi = [...names.keys()].filter((k) => k.includes("/")).sort((a, b) => b.length - a.length);
  const bare = multi.length > 0 ? new RegExp(`(^|[^\\w/.-])(${multi.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\w/-])`, "g") : null;
  let fenced = false;
  return text
    .split("\n")
    .map((line) => {
      if (FENCE.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      const spans: string[] = [];
      // Code spans first: a path in one becomes its name; any other keeps its words, with breaks after / . _
      let out = line.replace(CODE_SPAN, (_, inner: string) => {
        const name = names.get(inner.trim().replace(/^\/+|\/+$/g, ""));
        spans.push(name ?? `\`${inner.replace(/([/._])(?=\S)/g, "$1​")}\``);
        return `\uE000${spans.length - 1}\uE000`;
      });
      if (bare) out = out.replace(bare, (_, lead: string, path: string) => `${lead}${names.get(path) ?? path}`);
      return out.replace(/\uE000(\d+)\uE000/g, (_, i: string) => spans[Number(i)] ?? "");
    })
    .join("\n");
}

/**
 * Words written for a person, said in the console's own words (real-stack 18): a place's internal path is its display
 * name, an app named only "Web" is said by its project's name ("Change Web: …" reads "Change Club reading list: …"),
 * and the pipeline's internal name, "the factory", is never shown — it is the builders. Text written before the backend
 * learnt to say these is read the same way.
 */
export function plainWords(text: string, tree: Parameters<typeof placeNames>[0]): string {
  let out = readableReply(text, placeNames(tree));
  for (const d of tree?.divisions ?? [])
    for (const p of d.projects)
      for (const a of p.apps) {
        if (!GENERIC_APP.test(a.name.trim())) continue;
        const name = a.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        out = out.replace(new RegExp(`\\b(Change|Build|Open|Rebuild) ${name}(?=[:\\s.,])`, "g"), `$1 ${p.name}`);
      }
  return out.replace(/\bThe factory\b/g, "Endgame's builders").replace(/\bthe factory\b/g, "Endgame's builders");
}
