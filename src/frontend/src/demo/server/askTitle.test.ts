import { describe, expect, it } from "vitest";
import { askTitle } from "./scripts";

/** The demo's approval titles say what `AgentLoop.ApprovalTitleAsync` says (`WebSearch.QueryTitle`). */
describe("an approval's title in the demo", () => {
  it("names the search a web search asks about, in quotes and on one line", () => {
    expect(askTitle("web_search", { query: "  court booking\napps " })).toBe("Let the agent search the web for “court booking apps”");
    expect(askTitle("web_search", {})).toBe("Let the agent search the web?");
    const long = askTitle("web_search", { query: Array.from({ length: 40 }, () => "words").join(" ") });
    expect(long.endsWith("…”")).toBe(true);
    expect(long.length).toBeLessThan(160);
  });

  it("keeps the other tools' titles", () => {
    expect(askTitle("edit_file")).toBe("Let the agent change part of the app?");
  });
});
