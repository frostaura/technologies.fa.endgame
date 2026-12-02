import { describe, expect, it } from "vitest";
import { placeNames, plainWords, readableReply, splitTables } from "./replyModel";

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

describe("a reply as a person reads it (real-stack 13, conversation 18)", () => {
  const names = placeNames({ organisation: { slug: "frostaura", name: "FrostAura" }, divisions: [{ slug: "community", name: "Community", projects: [{ slug: "book-club", name: "Book Club", apps: [{ slug: "web", name: "Club Reading List" }] }] }] });

  it("says a place by its name, in a code span or bare in a sentence", () => {
    expect(readableReply("It lives at ( `frostaura/community/book-club/web` ).", names)).toBe("It lives at ( Club Reading List ).");
    expect(readableReply("Always on was turned off at frostaura/community.", names)).toBe("Always on was turned off at Community.");
  });

  it("lets other code break only after / . _, and leaves fenced code alone", () => {
    expect(readableReply("See `src/Designer.cs`.", names)).toBe("See `src/​Designer.​cs`.");
    expect(readableReply("```\nfrostaura/community\n```", names)).toBe("```\nfrostaura/community\n```");
  });
});

describe("words said in the console's own words (real-stack 18)", () => {
  const tree = {
    organisation: { slug: "frostaura", name: "FrostAura" },
    divisions: [{ slug: "community", name: "Community", projects: [{ slug: "book-club", name: "Club reading list", apps: [{ slug: "web", name: "Web" }] }] }],
  };
  it("says an app named only 'Web' by its project's name, and never 'the factory'", () => {
    expect(plainWords("Change Web: let members join a waitlist", tree)).toBe("Change Club reading list: let members join a waitlist");
    expect(plainWords("I have asked the factory to start.", tree)).toBe("I have asked Endgame's builders to start.");
    expect(plainWords("It lives at frostaura/community/book-club/web now.", tree)).toBe("It lives at Club reading list now.");
  });
});

describe("a long file name, shortened (conversation #28)", () => {
  it("is cut in the middle with one ellipsis, no space, its end and extension whole", async () => {
    const { middleName } = await import("./attachments");
    const said = middleName("screenshot-of-the-booking-page-on-a-phone.png");
    expect(said.length).toBeLessThanOrEqual(30);
    expect(said).toMatch(/^screenshot[^…]*…[^…\s]*phone\.png$/);
    expect(said).not.toMatch(/\.\.|…\.|\s…|…\s/);
    expect(middleName("rules.md")).toBe("rules.md");
  });
});
