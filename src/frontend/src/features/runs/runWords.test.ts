import { describe, expect, it } from "vitest";
import { gistOf, hasMarkdown, plainMarkdown, withoutTryAgain } from "./runWords";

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
