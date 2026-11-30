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
