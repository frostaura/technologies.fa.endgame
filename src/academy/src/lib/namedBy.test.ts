import { describe, expect, it } from "vitest";
import { MESSAGE_WORDS, namedBy } from "./data.ts";

/** What Enter in the search box opens without an arrow (ARCH-010, Search): only a flow the query names beyond doubt. */
describe("namedBy", () => {
  it("names the one flow whose screen shows a pasted refusal, cut short or not", () => {
    expect(namedBy("Endgame is invite-only. Sign in, or register with the invitation code")?.id).toBe("ID-07");
    expect(namedBy("“Endgame is invite-only. Sign in, or register with the invitation code you were sent.”")?.id).toBe("ID-07");
  });

  it("names a flow by its title, word for word, whatever the case and punctuation", () => {
    expect(namedBy("try to register without an invitation")?.id).toBe("ID-07");
    expect(namedBy("Sign in to the console with a passkey.")?.id).toBe("ID-02");
  });

  it("names nothing for a few words, or for words several flows show", () => {
    expect(namedBy("passkey invitation")).toBeUndefined();
    expect(namedBy("Sign in with a passkey")).toBeUndefined();
    expect(namedBy("invite")).toBeUndefined();
    expect(namedBy("")).toBeUndefined();
    // Under MESSAGE_WORDS words a phrase is a search, never a quote of a screen.
    expect("with the invitation code".split(" ").length).toBeLessThan(MESSAGE_WORDS);
    expect(namedBy("with the invitation code")).toBeUndefined();
  });

  it("keeps to the scope searched: the client's box never names a handbook flow", () => {
    expect(namedBy("try to register without an invitation", "operator")).toBeUndefined();
  });
});
