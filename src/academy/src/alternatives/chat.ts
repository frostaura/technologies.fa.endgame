/**
 * What a sentence typed into "Just ask" means. Plain and deterministic on purpose: the concept is
 * judged on how the conversation feels, so the same words always get the same answer. A product
 * built on this concept would interpret with a model; this is the concept's stand-in for that and
 * says so in its copy.
 */

export type Intent =
  | { kind: "status" }
  | { kind: "idea"; idea: string }
  | { kind: "money" }
  | { kind: "apps" }
  | { kind: "app"; app: string }
  | { kind: "people" }
  | { kind: "key" }
  | { kind: "public" }
  | { kind: "help" };

const IDEA = /^(?:i (?:want|need|would like)(?: to)?|(?:can you |please )?(?:build|make|create)(?: me| us)?|idea:?|what about|how about)\s+(.+)$/i;

/** The app names the concept knows, lower-cased, to the app's id. */
export type AppIndex = Record<string, string>;

export function interpret(text: string, apps: AppIndex = {}): Intent {
  const t = text.trim().replace(/[?.!]+$/, "");
  const lower = t.toLowerCase();
  if (!lower || /^(help|what can (?:you|i) do|hi|hello|hey)\b/.test(lower)) return { kind: "help" };

  // Opening an app to everyone, or asking about one by name, is never a new idea, however it is worded.
  if (/\b(public|everyone|anyone|open it up)\b/.test(lower)) return { kind: "public" };
  for (const [name, id] of Object.entries(apps)) if (lower.includes(name)) return { kind: "app", app: id };

  const idea = IDEA.exec(t);
  if (idea?.[1] && !/\b(spend|spent|credits?|money)\b/i.test(idea[1])) return { kind: "idea", idea: idea[1].trim() };

  if (/\b(key|password|secret|payments?)\b/.test(lower)) return { kind: "key" };
  if (/\b(spend|spent|spending|credits?|money|budget|cost|bill|limit)\b/.test(lower)) return { kind: "money" };
  if (/\b(who|team|people|working|staff|hire)\b/.test(lower)) return { kind: "people" };
  if (/\b(apps?|show me|list)\b/.test(lower)) return { kind: "apps" };
  if (/\b(how (?:are|is)|status|going|news|update|anything|today|changed)\b/.test(lower)) return { kind: "status" };
  return { kind: "idea", idea: t };
}

/** The research estimate for an idea, in credits: longer descriptions are read more widely. Always 8–16. */
export function researchEstimate(idea: string): number {
  const words = idea.split(/\s+/).filter(Boolean).length;
  return Math.max(8, Math.min(16, 8 + Math.floor(words / 3)));
}
