// @vitest-environment node
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseFlows } from "../../tools/parse-flows.ts";
import { buildIndex, loadIndex, queryUnits, required, search, tokenize } from "./search.ts";

const content = parseFlows(path.resolve(import.meta.dirname, "../../../../docs/flows"));
// The index the site loads: serialised at build, read back with the same options.
const index = loadIndex(JSON.parse(JSON.stringify(buildIndex(content.flows))));
const all = () => true;

describe("search", () => {
  it("keeps flow ids and hyphenated words whole as well as split", () => {
    expect(tokenize("ID-07 is invite-only.")).toEqual(["ID-07", "ID", "07", "is", "invite-only", "invite", "only"]);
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
});
