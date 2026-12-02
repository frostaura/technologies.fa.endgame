import { describe, expect, it } from "vitest";
import { gistOf, hasMarkdown, plainMarkdown, underPart, withoutTryAgain } from "./runWords";

describe("a run's words (round four)", () => {
  it("takes Markdown's marks out and keeps its words (real-stack 54)", () => {
    expect(plainMarkdown("the **Compressor Service Log** app")).toBe("the Compressor Service Log app");
    expect(plainMarkdown("see [the log](https://x.example) and `make test`")).toBe("see the log and make test");
    expect(hasMarkdown("the **Compressor Service Log** app")).toBe(true);
    expect(hasMarkdown("a plain line, with 3 * 4 in it")).toBe(false);
  });

  it("leaves out the offer of Try again where the page makes none (real-stack 44)", () => {
    expect(withoutTryAgain("It still did not work. Its work so far is saved and the repairs were not charged; “Try again” carries on from it.")).toBe(
      "It still did not work. Its work so far is saved and the repairs were not charged.",
    );
    expect(withoutTryAgain("Club Reading List is built.")).toBe("Club Reading List is built.");
    expect(withoutTryAgain("Use “Try again”.")).toBe("Use “Try again”.");
  });

  it("says a plan's gist in whole sentences, never cut mid-word (desktop 6)", () => {
    const detail = "Club Reading List is a new app. It will live in Learning as a new project of its own. A private reading list for the supper club, with members signing in. 3 parts, each built, then checked.";
    const gist = gistOf(detail);
    expect(gist).toBe("Club Reading List is a new app. It will live in Learning as a new project of its own.");
    expect(gist.endsWith("…")).toBe(false);
    expect(gistOf("One long sentence that is the whole of it")).toBe("One long sentence that is the whole of it");
  });
});

describe("a line under a part says the part's words once, in the heading (real 16)", () => {
  const part = "A diver opens a trip's share link, enters their name, and ticks off items — all without signing in.";
  it("takes the part's words out of every line under it", () => {
    expect(underPart("Theo took on: A diver opens a trip’s share link, enters their name, and ticks off items — all without signing in.", part)).toBe("Theo took on the build");
    expect(underPart("Nadia took on: Check: A diver opens a trip's share link, enters their name, and ticks off items — all without signing in.", part)).toBe("Nadia took on the check");
    expect(underPart("Checked and failed: A diver opens a trip’s share link, enters their name, and ticks off items — all without signing in.", part)).toBe("Checked — did not pass");
    expect(underPart("Sent back for repair, at no charge: A diver opens a trip's share link, enters their name, and ticks off items — all without signing in (0 of 2 of your requirements shown working in the running app).", part)).toBe(
      "Sent back for repair, at no charge (0 of 2 of your requirements shown working in the running app).",
    );
    expect(underPart("The check of “A diver opens a trip's share link, enters their name, and ticks off items — all without signing in” is finished: it goes back for repair.", part)).toBe("The check is finished: it goes back for repair.");
  });
  it("leaves a line that does not name the part as it was", () => {
    expect(underPart("Work started", part)).toBe("Work started");
    expect(underPart("Built it: Short", "Short")).toBe("Built it: Short");
  });
});
