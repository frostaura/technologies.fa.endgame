// @vitest-environment node
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseFlows } from "../../tools/parse-flows.ts";
import { snippet } from "../lib/snippet.ts";
import { buildIndex, documentOf, forms, loadIndex, queryUnits, required, search, tokenize, wholeWord } from "./search.ts";

const content = parseFlows(path.resolve(import.meta.dirname, "../../../../docs/flows"));
// The index the site loads: serialised at build, read back with the same options.
const index = loadIndex(JSON.parse(JSON.stringify(buildIndex(content.flows))));
const all = () => true;
const byId = new Map(content.flows.map((f) => [f.id, f]));
/** Each flow's whole searchable text, as the site gives it to the phrase ranking. */
const text = (id: string) => {
  const f = byId.get(id);
  if (!f) return undefined;
  const d = documentOf(f);
  const section = content.areas.find((a) => a.id === f.area)?.sections.find((x) => x.id === f.section)?.title;
  return { title: d.title, body: [d.code, d.labels, d.steps, d.refusals, d.about].join(" "), section, order: f.order };
};
const words = (id: string) => new Set(tokenize(`${text(id)?.title} ${text(id)?.body}`).map((w) => w.toLowerCase()));

describe("search", () => {
  it("keeps flow ids and hyphenated words whole as well as split", () => {
    expect(tokenize("ID-07 is invite-only.")).toEqual(["ID-07", "ID", "07", "is", "invite-only", "invite", "only"]);
  });

  it("matches an id-shaped query as that id, never as its words (round eight, academy 10)", () => {
    expect(queryUnits("KIT-12")).toEqual([{ whole: "kit-12", parts: [] }]);
    const hits = search(index, "KIT-12", all, 50, text);
    expect(hits[0]?.id).toBe("KIT-12");
    // Every other flow listed names KIT-12 itself; a flow that only says "kit" is not one of them.
    for (const h of hits.slice(1)) expect(`${text(h.id)?.title} ${text(h.id)?.body}`).toMatch(/\bKIT-12\b/i);
    expect(hits.flatMap((h) => h.terms).filter((t) => t === "kit" || t === "12")).toEqual([]);
    // Each result's line shows where it names the id, never a sentence about a "kit".
    for (const h of hits.slice(1)) {
      const f = byId.get(h.id);
      if (f) expect(snippet(f, h.terms)).toMatch(/KIT-12/);
    }
    // A hyphenated word that is not an id still finds its parts.
    expect(queryUnits("invite-only")).toEqual([{ whole: "invite-only", parts: ["invite", "only"] }]);
  });

  it("finds a flow by its id first", () => {
    expect(search(index, "ID-07", all)[0]?.id).toBe("ID-07");
    expect(search(index, "ops-12", all)[0]?.id).toBe("OPS-12");
  });

  it("finds the flow that explains a refusal message someone saw on screen", () => {
    const hits = search(index, "Endgame is invite-only. Sign in, or register with the invitation code you were sent.", all).map((h) => h.id);
    expect(hits.slice(0, 3)).toContain("ID-07");
    expect(search(index, "That passkey could not be verified", all).map((h) => h.id)).toContain("ID-02");
  });

  it("finds flows by on-screen labels and titles", () => {
    expect(search(index, "Research this idea", all).map((h) => h.id)).toContain("IDEA-02");
    expect(search(index, "backup", all).map((h) => h.id)).toContain("OPS-12");
  });

  it("filters by scope, so client search never returns an operator flow", () => {
    const operator = new Set(content.flows.filter((f) => f.level === "Operator").map((f) => f.id));
    const hits = search(index, "backup", (id) => !operator.has(id), 50);
    expect(hits.every((h) => !operator.has(h.id))).toBe(true);
  });

  it("requires every meaningful word, so a phrase with one unknown word finds nothing", () => {
    // Round four: this query offered "See all 289 results", matched on "will" and "long" alone.
    expect(search(index, "a very long query that will find nothing xyzzy", all, 400)).toEqual([]);
    expect(search(index, "passkey zzzqqq", all)).toEqual([]);
    expect(search(index, "   ", all)).toEqual([]);
  });

  it("ignores stopwords, and every result carries every word asked for", () => {
    const withStops = search(index, "how do I invite someone to the organisation", all, 400).map((h) => h.id);
    const bare = search(index, "invite someone organisation", all, 400).map((h) => h.id);
    expect(withStops).toEqual(bare);
    expect(bare.length).toBeGreaterThan(0);
    const one = search(index, "invite", all, 400).length;
    expect(bare.length).toBeLessThan(one);
  });

  it("narrows as words are added, never widens", () => {
    const a = search(index, "backup", all, 400).length;
    const ab = search(index, "backup restore", all, 400).length;
    expect(ab).toBeGreaterThan(0);
    expect(ab).toBeLessThanOrEqual(a);
  });

  it("lets a long pasted message miss one word, and ranks the flows that match every word first", () => {
    expect(required(3)).toBe(3);
    expect(required(5)).toBe(5);
    expect(required(6)).toBe(5);
    const hits = search(index, "Endgame is invite-only. Sign in, or register with the invitation code you were sent somewhere", all).map((h) => h.id);
    expect(hits.slice(0, 3)).toContain("ID-07");
  });

  it("searches a query of stopwords alone as typed rather than returning nothing for a real word", () => {
    expect(queryUnits("the and of")).toEqual([]);
    expect(search(index, "it", all, 5).length).toBeGreaterThan(0);
  });

  // Round five: "god mode" returned flows that only said "model", and "approve build" every flow for a Builder.
  it("matches a word whole or in its own forms, never as the start of another word", () => {
    expect(forms("approve")).toEqual(expect.arrayContaining(["approve", "approves", "approved", "approving"]));
    expect(forms("mode")).not.toContain("model");
    for (const h of search(index, "god mode", all, 400)) expect([...words(h.id)].some((w) => w === "mode" || w === "modes")).toBe(true);
    const builds = new Set(forms("build"));
    for (const h of search(index, "approve build", all, 400)) expect([...words(h.id)].some((w) => builds.has(w))).toBe(true);
  });

  it("puts the flows that have the words as one phrase first", () => {
    const hits = search(index, "god mode", all, 400, text);
    const phrase = (id: string) => /god[\s-]+mode/i.test(`${text(id)?.title} ${text(id)?.body}`);
    const flags = hits.map((h) => phrase(h.id));
    expect(flags[0]).toBe(true);
    // Once a result without the phrase appears, none with it follows.
    expect(flags.slice(flags.indexOf(false) < 0 ? flags.length : flags.indexOf(false))).not.toContain(true);
  });

  it("answers an id with that flow and the flows that name it, never every flow with the same number", () => {
    const hits = search(index, "ID-02", all, 400);
    expect(hits[0]?.id).toBe("ID-02");
    for (const h of hits.slice(1)) expect(words(h.id).has("id-02")).toBe(true);
    expect(hits.length).toBeLessThan(10);
  });

  it("still finds a word being typed, by its start, when nothing matches it whole", () => {
    expect(search(index, "passke", all).map((h) => h.id)).toContain("ID-02");
  });

  it("marks the same words in every result, so two identical lines are highlighted alike", () => {
    const hits = search(index, "approve build", all, 400);
    expect(new Set(hits.map((h) => h.terms.join(" "))).size).toBe(1);
  });

  // Academy round six (21): "run 13" returned AST-07, OPS-09 and ID-03 — "13" found only inside other
  // flows' ids (AST-13), "run" inside "first-run" — and "god mode" the flows that said "Technical mode".
  it("finds a word only where it stands whole: never inside a hyphenated word or another flow's id", () => {
    const hits = search(index, "run 13", all, 400, text);
    expect(hits[0]?.id).toBe("RUN-13");
    const body = (id: string) => `${text(id)?.title} ${text(id)?.body}`;
    for (const h of hits.slice(1)) {
      expect(wholeWord("run").test(body(h.id)), h.id).toBe(true);
      expect(wholeWord("13").test(body(h.id)), h.id).toBe(true);
    }
    expect(hits.map((h) => h.id)).not.toContain("AST-07");
    expect(hits.map((h) => h.id)).not.toContain("ID-03");
    for (const h of search(index, "god mode", all, 400, text)) {
      const b = body(h.id);
      expect(/(?<![\p{L}\p{N}-])god[\s-]+mode(?![\p{L}\p{N}-])/iu.test(b) || (wholeWord("god").test(b) && wholeWord("mode").test(b)), h.id).toBe(true);
    }
    expect(wholeWord("run").test("the first-run screen")).toBe(false);
    expect(wholeWord("13").test("see AST-13")).toBe(false);
    expect(wholeWord("approve").test("Approved.")).toBe(true);
  });

  it("names a flow whose id is the query's words joined, as well as typed whole", () => {
    expect(search(index, "ops 12", all, 5, text)[0]?.id).toBe("OPS-12");
    expect(search(index, "OPS-12", all, 5, text)[0]?.id).toBe("OPS-12");
  });

  it("puts a section or a title that names the words above flows that only mention them (round seven, academy 29)", () => {
    const top = (q: string, n: number) => search(index, q, all, n, text).map((h) => h.id);
    // The credits section's overview first, not a conversation that mentions credits.
    expect(top("credits", 1)).toEqual(["CRED-01"]);
    expect(top("credits", 9).every((id) => id.startsWith("CRED-"))).toBe(true);
    // Creating the first passkey is near the top of a sign-in search, under the flows titled with every word.
    expect(top("sign in passkey", 3)).toContain("ID-01");
    expect(top("god mode", 5).every((id) => /god mode/i.test(text(id)?.title ?? ""))).toBe(true);
  });
});
