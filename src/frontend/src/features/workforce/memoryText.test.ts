import { describe, expect, it } from "vitest";
import { evidenceText, foldRepeats, isEngineering, isMachineText, joinCut, memoryBody, memoryGist, memoryTitle, readable, splitMemory } from "./memoryText";

// The shape the real stack wrote (real-stack 50): BuildWorkflow's "Sent back" lesson, cut by the harness.
const TITLE = "Sent back: The trip leader sees a readin ... [862 characters cut] ... rst responsive layout with large tap targets and full-width cards for phone use.";
const BODY =
  'Requirement r4 ("Make the trip leader\'s readiness view the product and treat the checklist as just its content") is marked met, but its evidence names no call_app call that was made (calls made: GET api/trips, POST api/trips, GET api/trips/01a2187c-16e8-7f11-80cd-8eeb98d554a4, POST api/shared-trips/b8efa6ecefaa7f47e4cc1b3bae91f2b8/\n\n... [1487 characters cut] ...\n\n1f2b8/packers/01a2187c-3856-72a5-af88-974d59e8d589/items, PUT api/shared-trips/b8ef/items).';

describe("a memory a person can read (real-stack 50)", () => {
  it("joins a cut title at whole words, with one ellipsis and no marker", () => {
    expect(joinCut(TITLE)).toBe("Sent back: The trip leader sees a … responsive layout with large tap targets and full-width cards for phone use.");
  });

  it("splits a body of machine text into the sentence before it and the evidence, kept whole", () => {
    const { words, evidence } = splitMemory(BODY);
    expect(words).toBe('Requirement r4 ("Make the trip leader\'s readiness view the product and treat the checklist as just its content") is marked met, but its evidence names no call_app call that was made.');
    expect(evidence).toContain("GET api/trips/01a2187c-16e8-7f11-80cd-8eeb98d554a4");
    expect(evidence).toContain("… 1487 characters not kept …");
    expect(evidence).not.toMatch(/characters cut/);
  });

  it("leaves prose as prose: a path or two is not machine text", () => {
    const prose = "Odile reads member-facing words; propose them in docs/app.md, never in src/app.tsx.";
    expect(isMachineText(prose)).toBe(false);
    expect(splitMemory(prose)).toEqual({ words: prose, evidence: null });
  });

  it("says the marker in words in the evidence", () => {
    expect(evidenceText("a ... [12 characters cut] ... b")).toBe("a\n… 12 characters not kept …\nb");
  });

  it("offers no sentence when nothing before the machine text is one", () => {
    expect(splitMemory("GET api/a/1, GET api/b/2, GET api/c/3").words).toBe("");
  });

  it("reads code ticks, heading hashes and the quoted marker as a person would (real-stack 63, Theo)", () => {
    expect(readable("Sent back: The home page shows a line ... loaded. Update `docs/app.md` row")).toBe("Sent back: The home page shows a line … loaded. Update docs/app.md row");
    expect(readable('PROGRESS.md keeps truncated "... [N characters cut] ..." bullets under "## Next".')).not.toMatch(/characters cut|##|\.\.\./);
    expect(readable("Courts are booked in 40-minute slots.")).toBe("Courts are booked in 40-minute slots.");
  });

  it("never ends its sentence inside a quotation it opened", () => {
    const { words } = splitMemory('Requirement k1 ("Delete. GET api/a/1, GET api/b/2, GET api/c/3');
    expect(words).not.toMatch(/\("|"$/);
  });
});


// Theo's entries as the real stack served them (real-stack review 5, #1): the cut already joined by the server, mid-word.
const THEO_TITLE = "Sent back: The home page shows a line ab … e loaded. Update docs/app.md list-every-book feature row to mention the count.";
const theo = (order: string, id: string) => ({
  id,
  kind: "lesson",
  scope: "northwind/community/book-club",
  title: THEO_TITLE,
  body: `Requirement r2 ("as a line above the list") is marked met, but its evidence names no call_app call that was made (calls made: ${order}).`,
});

describe("a memory that reads like a person wrote it (real-stack review 5, #1)", () => {
  it("cuts a title only at whole words before the cut, never 'ab … e'", () => {
    expect(memoryTitle(THEO_TITLE)).toBe("Sent back: The home page shows a line…");
    expect(memoryTitle("Sent back: The trip leader sees a readin ... [862 characters cut] ... rst responsive layout")).toBe("Sent back: The trip leader sees a…");
  });

  it("drops code asides, commands, placeholders, paths and ticks, and names files in words", () => {
    expect(memoryBody(theo("GET api/books, POST api/books", "a").body)).toBe('Requirement r2 ("as a line above the list") is marked met, but its evidence names no call app call that was made.');
    const body = memoryBody('PROGRESS.md keeps truncated bullets under "## Next". When touched, rewrite that tail (head -n <last good line> then append) into a clean section. Then run `npm test`.');
    expect(body).toBe('The progress notes keeps truncated bullets under "Next". When touched, rewrite that tail into a clean section.');
    expect(body).not.toMatch(/`|<|head -n|\.md/);
    expect(memoryTitle("PROGRESS.md accumulates truncated bullets")).toBe("The progress notes accumulates truncated bullets");
  });

  it("keeps plain words as they are", () => {
    expect(memoryTitle("Bookings are in minutes")).toBe("Bookings are in minutes");
    expect(memoryBody("Courts are sold by playing minutes, never credits.")).toBe("Courts are sold by playing minutes, never credits.");
  });

  it("cuts a long title between words", () => {
    const title = memoryTitle(Array(30).fill("reading").join(" "));
    expect(title.length).toBeLessThanOrEqual(90);
    expect(title).toMatch(/ reading…$/);
  });

  it("folds near-identical lessons into one, counted, and leaves others apart", () => {
    const other = { id: "o", kind: "lesson", scope: "northwind/community/book-club", title: "Seed data", body: "Seed three books before the check." };
    const fact = { ...theo("GET api/books", "f"), kind: "fact" };
    const folded = foldRepeats([theo("GET api/books, POST api/books", "1"), theo("POST api/books, GET api/books", "2"), other, theo("POST api/books, GET api/books", "3"), { ...theo("GET api/books", "4"), times: 2 }, fact]);
    expect(folded.map((e) => [e.id, e.times])).toEqual([["1", 5], ["o", 1], ["f", 1]]);
  });
});

describe("a memory's bodyless repeats (real-stack 7 #22)", () => {
  it("counts a heading with no words on the entry of the same heading, and keeps the one that has words", () => {
    const at = "frostaura/community";
    const e = (id: string, kind: string, title: string, body: string) => ({ id, kind, scope: at, title, body });
    const folded = foldRepeats([e("1", "lesson", "Seed the books first", ""), e("2", "fact", "Seed the books first", "Seed three books before the check runs."), e("3", "lesson", "Seed the books first", ""), e("4", "lesson", "Something else entirely", "")]);
    expect(folded.map((x) => [x.id, x.times])).toEqual([["2", 3], ["4", 1]]);
  });

  it("keeps two different entries that share a heading but both have words", () => {
    const at = "frostaura/community";
    const folded = foldRepeats([
      { id: "a", kind: "fact", scope: at, title: "Opening hours", body: "The club opens at seven on weekdays." },
      { id: "b", kind: "fact", scope: at, title: "Opening hours", body: "On Sundays the bar shuts at four and the courts at six." },
    ]);
    expect(folded.map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("a memory's one plain line (real-stack review 6, #10)", () => {
  // Theo's four entries as the real stack served them; the same inputs as MemoryDistilTests' gist theory.
  const cases: [string, string, string][] = [
    [
      "Recreated workspace may already contain the feature",
      "When the workspace is recreated from the last commit after a send-back, the feature (and its repair commits) may already be at HEAD: check git log and the files before rebuilding.",
      "Check what is already done before redoing work that was sent back",
    ],
    ["Sent back: The home page shows a line…", 'Requirement r2 ("as a line above the list") is marked met, but its evidence names no call app call that was made.', "Show proof that each requirement is met before marking it done"],
    ["The progress notes accumulates truncated bullets", 'The progress notes keeps accumulating truncated bullets under "Next" from summarised sessions.', "The progress notes accumulates truncated bullets"],
    [
      "Proving a front-end-only change in the running app",
      'For a UI-only plan item, the running-app proof that lands is two throwaway drivers, both removed before the commit: an xUnit test using EndgameAppFactory + CreateClientFor("ada@example.test") that drives every API part and writes its report to /tmp, and a temporary Vitest file that mounts the real page over the exact running data.',
      "Prove a change works in the running app before calling it done",
    ],
  ];

  it.each(cases)("says %s plainly", (title, body, gist) => {
    const said = memoryGist(title, body);
    expect(said).toBe(gist);
    expect(isEngineering(said)).toBe(false);
    expect(said.length).toBeLessThanOrEqual(120);
  });

  it("prefers the gist the server stored", () => {
    expect(memoryGist("x", "y", "Courts are sold in minutes")).toBe("Courts are sold in minutes");
  });

  it("keeps a plain entry's own title, gives a cut title way to a plain body, and names a note it cannot say plainly", () => {
    expect(memoryGist("Bookings are in minutes", "Courts are sold by playing minutes, never credits.")).toBe("Bookings are in minutes");
    expect(memoryGist("Sent back: The home page shows a line…", "The count line was missing above the list.")).toBe("The count line was missing above the list");
    expect(memoryGist("Use AsNoTracking", "Call AsNoTracking() on every read-only query.")).toBe("A technical note on how the work is done here");
    expect(memoryGist("The head of the club signs off each trip", "Ask them first.")).toBe("The head of the club signs off each trip");
  });
});
