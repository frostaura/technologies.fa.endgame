import { describe, expect, it } from "vitest";
import { splitTables } from "./replyModel";

describe("a reply's tables (conversation 22)", () => {
  it("cuts a reply into its prose and its tables, each cell its own words, right-aligned columns as figures", () => {
    const text = "Here is the cost:\n\n| App | Work | This month |\n| --- | ---: | ---: |\n| [Court booking](/apps/a1) | 310.6 | **324.9** |\n| Tutor Match | 88.2 |\n\nCourt booking cost the most.";
    const chunks = splitTables(text);
    expect(chunks.map((c) => c.kind)).toEqual(["text", "table", "text"]);
    const table = chunks[1];
    if (table?.kind !== "table") throw new Error("no table");
    expect(table.head).toEqual(["App", "Work", "This month"]);
    expect(table.rows).toEqual([
      ["[Court booking](/apps/a1)", "310.6", "**324.9**"],
      ["Tutor Match", "88.2", ""],
    ]);
    expect(table.figures).toEqual([false, true, true]);
  });

  it("leaves a reply with no table, and a table inside a code block, as words", () => {
    expect(splitTables("Just words.")).toEqual([{ kind: "text", text: "Just words." }]);
    const fenced = "```\n| a | b |\n| --- | --- |\n| 1 | 2 |\n```";
    expect(splitTables(fenced)).toEqual([{ kind: "text", text: fenced }]);
  });
});
