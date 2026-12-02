/**
 * What an employee remembers is written by the Runner, and some of it is machine text: a "Sent back" lesson
 * quotes the evaluator's fault whole — the calls the app made, with their paths and ids — cut in the middle with
 * the harness's own marker, "... [862 characters cut] ...", which can land in the title too (real-stack 50).
 * A person reads a memory as a sentence. These split one into the words a person reads and the evidence behind
 * them, which is kept whole (never thrown away) for whoever wants to check it.
 */

/** The harness's marker where it dropped the middle of a long text (`OutputText.Truncate`). */
const CUT = /\s*\.{3}\s*\[(\d[\d,]*|N) characters cut\]\s*\.{3}\s*/g;
/** An id the way the platform writes one. */
const GUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
/** A path or address: words joined by slashes, with no space in it ("api/trips/…", "src/app.tsx"). */
const PATH = /(?:^|[\s("'])(?:[A-Z]+ )?[\w.-]+\/[\w./{}-]+/g;

/** Whether a memory's words are machine text a person should not have to read as prose. */
export function isMachineText(text: string): boolean {
  CUT.lastIndex = 0;
  if (CUT.test(text) || GUID.test(text)) return true;
  return (text.match(PATH)?.length ?? 0) >= 3;
}

/**
 * A title or a sentence with the harness's cut joined as a person would write it: the word broken by the cut on
 * either side dropped, and one ellipsis where the middle was. "Sent back: The trip leader sees a readin ... [862
 * characters cut] ... rst responsive layout" → "Sent back: The trip leader sees a … responsive layout".
 */
export function joinCut(text: string): string {
  return text
    .replace(/\S*\s*\.{3}\s*\[(?:\d[\d,]*|N) characters cut\]\s*\.{3}\s*\S*/g, " … ")
    // A marker quoted without its dots (an employee writing about the marker itself).
    .replace(/\[(?:\d[\d,]*|N) characters cut\]/g, "…")
    .replace(/\s+…\s+/g, " … ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * A memory's title or words as a person reads them (real-stack 63): the cut joined (`joinCut`), Markdown's code ticks
 * and heading hashes dropped (the names they marked kept), and three dots written as the one ellipsis. The control
 * plane serves memories this way too (`MemoryText.Readable`); this keeps an entry read before that rule, or the demo's,
 * the same.
 */
export function readable(text: string): string {
  return joinCut(text)
    .replace(/`/g, "")
    .replace(/(^|[\s"“'(])#{1,6}\s+/g, "$1")
    .replace(/\.{3,}/g, "…")
    .replace(/…(?:\s*…)+/g, "…")
    .replace(/^[\s…]+/, "");
}

/** The evidence as kept, the marker said in words: "… 1,487 characters not kept …". */
export function evidenceText(text: string): string {
  return text.replace(CUT, (_, n: string) => `\n… ${n} characters not kept …\n`).trim();
}

/**
 * A memory's body as two parts: what a person reads (the prose before the first path, id or cut, ended as a
 * sentence) and the evidence (the whole body, for a monospace block a person opens). A body that is prose already
 * is all words and no evidence.
 */
export function splitMemory(body: string): { words: string; evidence: string | null } {
  if (!isMachineText(body)) return { words: readable(body), evidence: null };
  const stops = [body.search(GUID), firstPath(body), body.search(/\.{3}\s*\[\d/)].filter((i) => i >= 0);
  const at = stops.length ? Math.min(...stops) : body.length;
  let head = body.slice(0, at);
  // Back to the clause that introduced the machine text: an open bracket, a colon, or the last sentence's end.
  const open = unclosedBracket(head);
  const colon = head.lastIndexOf(":");
  if (open > 20) head = head.slice(0, open);
  else if (colon > 20) head = head.slice(0, colon);
  else {
    const end = head.search(/[.!?](?=\s)[^.!?]*$/);
    if (end > 20) head = head.slice(0, end + 1);
  }
  // Never a sentence that stops inside a quotation it opened ('Requirement k1 ("Delete.'): back to before the quote.
  const quotes = head.match(/["“”]/g)?.length ?? 0;
  if (quotes % 2 === 1) head = head.slice(0, Math.max(head.lastIndexOf('"'), head.lastIndexOf("“")));
  const lastOpen = unclosedBracket(head);
  if (lastOpen >= 0) head = head.slice(0, lastOpen);
  const words = readable(head).replace(/[\s,;:(–—-]+$/, "");
  return { words: words.length >= 12 ? (/[.!?…]$/.test(words) ? words : `${words}.`) : "", evidence: evidenceText(body) };
}

function firstPath(text: string): number {
  PATH.lastIndex = 0;
  const m = PATH.exec(text);
  if (!m) return -1;
  return m.index + (/^[\s("']/.test(m[0]) ? 1 : 0);
}

/** Where the last bracket still open at the end of `text` was opened; -1 when every one is closed. */
function unclosedBracket(text: string): number {
  const open: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "(") open.push(i);
    else if (text[i] === ")") open.pop();
  }
  return open.length ? (open[open.length - 1] ?? -1) : -1;
}

/** The most characters a title keeps, and a body: a few words naming it, and one or two sentences (as `MemoryText.Distil`). */
const TITLE_ROOM = 90;
const BODY_ROOM = 320;

/**
 * The words of a memory with its machine text taken out, as the control plane now writes them (`MemoryText.Distil`,
 * real-stack review 5, #1): only the whole words before a harness cut (the word the cut broke goes too, so never "a
 * line ab … e loaded"); an aside in brackets that holds code dropped; a span in code ticks kept only when it is words;
 * placeholders, ids, the calls an app made and paths taken out; a file named in words ("PROGRESS.md" → "the progress
 * notes"); an identifier's underscores as spaces. An entry kept from before that rule reads the same.
 */
export function plainWords(text: string): string {
  let s = text.replace(/```[\s\S]*?(?:```|$)/g, " ");
  // The cut as the platform marked it, or as an older read joined it (" … " between two broken words).
  const cut = s.search(/\s*(?:\.{3}|…)?\s*\[\s*(?:\d[\d,]*|N)\s+characters?\s+cut\s*\]/i);
  const joined = s.search(/\S … \S/);
  const at = cut >= 0 ? cut : joined >= 0 ? joined + 1 : -1;
  if (at >= 0) {
    const head = s.slice(0, at).trimEnd();
    const space = head.lastIndexOf(" ");
    s = `${(space > 0 ? head.slice(0, space) : "").replace(/[,;:\s]+$/, "")}…`;
  }
  s = s
    .replace(/\s*\([^()]*?(?:[/_<>=`{}$\\]|\s-{1,2}[a-z]|\b(?:GET|POST|PUT|PATCH|DELETE)\b)[^()]*\)/g, "")
    .replace(/`([^`]*)`/g, (_, inner: string) => (/[/_<>=(){}$\\]|^\s*[a-z]+\s+-{1,2}[a-z]|\b(?:GET|POST|PUT|PATCH|DELETE)\s/.test(inner) ? "" : inner))
    .replace(/<[^<>\s][^<>]{0,40}>/g, "")
    .replace(new RegExp(GUID.source, "gi"), "")
    .replace(/\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/?[\w.{}-]+(?:\/[\w.{}-]*)*/g, "a call")
    .replace(/(?<![\w/])(?:[\w.-]+\/)*([A-Za-z][\w-]*)\.(md|txt|cs|csproj|ts|tsx|js|jsx|mjs|json|ya?ml|py|sh|html|css|sql|toml|env|lock)\b/g, (_, stem: string, ext: string) => {
      const words = stem.replace(/[_-]/g, " ").toLowerCase();
      return /^(md|txt)$/i.test(ext) ? `the ${words} notes` : `the ${words} file`;
    })
    .replace(/(?<![\w/])\/?[\w.-]+(?:\/[\w.{}-]+){2,}\/?|(?<![\w/<])\/[\w.-]+\/[\w.{}-]+/g, "")
    .replace(/\b[a-z]+(?:_[a-z0-9]+)+\b/g, (m) => m.replace(/_/g, " "));
  s = readable(s)
    .replace(/\s+([,.;:!?)])/g, "$1")
    .replace(/\(\s*[,;:]?\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,;:\s]+/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** At most `sentences` whole sentences in `room` characters; past that, cut between words with "…". */
function sentences(text: string, room: number, count: number): string {
  if (!text) return "";
  const ends = [...text.matchAll(/[.!?](?=\s|$)/g)].map((m) => (m.index ?? 0) + 1).filter((i) => i <= room);
  if (ends.length >= count) return text.slice(0, ends[count - 1]).trim();
  if (text.length <= room) return text;
  const last = ends[ends.length - 1];
  if (last !== undefined && last > room / 2) return text.slice(0, last).trim();
  const space = text.lastIndexOf(" ", room - 1);
  return `${(space > room / 3 ? text.slice(0, space) : text.slice(0, room - 1)).replace(/[,;:\s.…–—-]+$/, "")}…`;
}

/** A memory's title as a person reads it: one short sentence, no machine text, cut only between words. */
export function memoryTitle(title: string): string {
  return sentences(plainWords(title), TITLE_ROOM, 1);
}

/** A memory's words as a person reads them: at most two sentences, no machine text, cut only between words. */
export function memoryBody(body: string): string {
  return sentences(plainWords(body), BODY_ROOM, 2);
}

/** Whether two memories say the same thing: their words overlap by at least 80% of their union (as `MemoryText.Same`). */
export function sameMemory(a: string, b: string): boolean {
  const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return shared / (x.size + y.size - shared) >= 0.8;
}

/**
 * Entries that repeat one another shown once, counted (real-stack review 5, #1: four "Sent back" lessons in a row).
 * The control plane counts a lesson learned again on the entry it repeats (`times`); entries written before that rule
 * are folded here: of one kind, about one place, saying the same thing. The newest stands for them all.
 */
export function foldRepeats<T extends { kind: string; scope: string; title: string; body: string; times?: number }>(entries: T[]): (T & { times: number })[] {
  const out: (T & { times: number })[] = [];
  for (const entry of entries) {
    const text = `${memoryTitle(entry.title)} ${memoryBody(entry.body)}`;
    const same = out.find((o) => o.kind === entry.kind && o.scope === entry.scope && sameMemory(`${memoryTitle(o.title)} ${memoryBody(o.body)}`, text));
    // A heading with no words under it repeats any entry of the same heading about the same place, whatever its kind: it is
    // counted on that entry, and an entry with words stands for a bodyless one written before it (real-stack 7 #22: one
    // title three times, half of them empty).
    const heading = same ?? out.find((o) => o.scope === entry.scope && (!memoryBody(o.body) || !memoryBody(entry.body)) && sameMemory(memoryTitle(o.title), memoryTitle(entry.title)));
    if (heading) {
      const times = heading.times + Math.max(1, entry.times ?? 1);
      if (!memoryBody(heading.body) && memoryBody(entry.body)) out[out.indexOf(heading)] = { ...entry, times };
      else heading.times = times;
    } else out.push({ ...entry, times: Math.max(1, entry.times ?? 1) });
  }
  return out;
}

/** The most characters a gist keeps: one line on the employee page (as `MemoryText.GistRoom`). */
const GIST_ROOM = 120;

/** Words a person outside the work would not follow: tools, commands, code names, paths (as `MemoryText.Engineering`). */
const JARGON =
  /\b(?:git|commits?|rebase|repo(?:sitory)?|branch(?:es)?|x?unit|vitest|jest|playwright|npm|npx|dotnet|csproj|stdout|stderr|tmp|api|apis|endpoints?|json|sql|http|https|localhost|docker|containers?|workspaces?|front-end|back-end|frontend|backend|ui|css|regex|null|async|r\d+|call app|stack trace|env)\b/i;
const CODE_NAME = /\b[A-Z][a-z]+[A-Z]\w*|\b[a-z]+[A-Z]\w*|\w\(|[\w.-]+@[\w-]+\.\w+|(?:^|\s)--?[a-z]|\+/;
const PATHISH = /(?<![\w/])\/?[\w.-]+(?:\/[\w.{}-]+){2,}\/?|(?<![\w/<])\/[\w.-]+\/[\w.{}-]+|\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/?[\w.{}-]+/;

/** Whether words carry engineering a person outside the work would not follow. */
export function isEngineering(text: string): boolean {
  return JARGON.test(text) || /\bHEAD\b/.test(text) || CODE_NAME.test(text) || PATHISH.test(text);
}

/** What a note is about, by the words it uses, said as a person would; the most mentioned wins, ties in this order. */
const TOPICS: [RegExp[], string][] = [
  [[/\b(?:x?unit tests?|tests?|vitest|playwright|jest|assert\w*|drivers?|fixtures?|proofs?|prove[sd]?|checker)\b/gi], "Prove a change works in the running app before calling it done"],
  [[/\b(?:requirements?|evidence|r\d+|marked met)\b/gi], "Show proof that each requirement is met before marking it done"],
  [[/\b(?:git|commits?|branch(?:es)?|merge[sd]?|rebase[sd]?|repo(?:sitory)?|send-back|sent back)\b/gi, /\bHEAD\b/g], "Check what is already done before redoing work that was sent back"],
  [[/\b(?:progress notes|notes|bullets|PROGRESS)\b/gi], "Keep the working notes short and tidy"],
  [[/\b(?:npm|dotnet|builds?|compiles?|packages?|dependency|dependencies|lint)\b/gi], "Make sure the app builds cleanly before handing it over"],
  [[/\b(?:api|endpoints?|database|sql|migrations?|seed|seeded|schema)\b/gi], "Check how the app keeps and serves its data"],
];

const firstSentence = (text: string) => {
  const m = /[.!?](?=\s|$)/.exec(text);
  return m ? text.slice(0, m.index + 1) : text;
};

/**
 * What a memory says in one plain line a person who is not an engineer understands (real-stack review 6, #10): Normal
 * mode shows this, Technical mode the note as written. The server stores it (`MemoryText.Gist`); an entry stored before
 * that, or the demo's, has it worked out here the same way — its title when plain and whole, else its body's first
 * sentence when plain, else what the note is about, said in words.
 */
export function memoryGist(title: string, body: string, gist?: string | null): string {
  if (gist && gist.trim()) return gist.trim();
  const t = sentences(plainWords(title), GIST_ROOM, 1).replace(/\.$/, "");
  if (t && !t.endsWith("…") && !isEngineering(t) && !isEngineering(readable(title))) return t;
  const b = sentences(plainWords(body), GIST_ROOM, 1);
  if (b && !isEngineering(b) && !isEngineering(firstSentence(readable(body)))) return b.replace(/\.$/, "");
  const text = `${title} ${body}`;
  let best: { gist: string; hits: number } | null = null;
  for (const [words, said] of TOPICS) {
    const hits = words.reduce((n, w) => n + (text.match(w)?.length ?? 0), 0);
    if (hits > (best?.hits ?? 0)) best = { gist: said, hits };
  }
  return best?.gist ?? "A technical note on how the work is done here";
}
