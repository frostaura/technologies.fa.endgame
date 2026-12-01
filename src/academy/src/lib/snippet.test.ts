// @vitest-environment node
import { describe, expect, it } from "vitest";
import { snippet } from "./snippet.ts";

const base = { labels: [], whatYouLearn: "What it teaches.", variationsText: "", title: "A flow" };

// Academy round six (22): snippets started mid-sentence with a stray closing quote.
describe("a search result's line", () => {
  it("splits sentences at a closing quotation mark, so a line never starts with the end of the one before", () => {
    const f = { ...base, steps: [{ text: 'The console says "That e-mail is already registered. Sign in with it instead." Not https here, only the passkey.' }] };
    const line = snippet(f, ["passkey"]);
    expect(line).toBe("Not https here, only the passkey.");
  });

  it("never leaves a quotation half open where a long sentence is cut", () => {
    const long = `${"word ".repeat(40)}then the screen says “the address you asked for is already registered with this app, sign in instead” and the person signs in with their passkey ${"more ".repeat(30)}`;
    const line = snippet({ ...base, steps: [{ text: long }] }, ["registered"]);
    expect((line.match(/“/g) ?? []).length).toBe((line.match(/”/g) ?? []).length);
    expect(line.length).toBeLessThanOrEqual(185);
  });

  it("shows the match wherever in the flow it was found, who it is for included", () => {
    const line = snippet({ ...base, who: "Admin or higher; an operator in God mode counts as Admin." }, ["god", "mode"]);
    expect(line).toContain("God mode");
  });

  it("does not count a word inside a hyphenated one", () => {
    const line = snippet({ ...base, steps: [{ text: "The first-run screen appears." }, { text: "Then run the check." }] }, ["run"]);
    expect(line).toBe("Then run the check.");
  });
});
