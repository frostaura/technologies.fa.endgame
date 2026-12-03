import { describe, expect, it } from "vitest";
import type { Tree } from "@/store/types";
import { placeName, placeOptions } from "./places";

const tree = {
  generatedAt: "t",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "acme", name: "Acme" },
  divisions: [
    {
      slug: "tech",
      name: "Technologies",
      projects: [
        { slug: "court", name: "Court booking", apps: [{ id: "a1", slug: "court", name: "Court booking" }, { id: "a2", slug: "ledger", name: "Ledger" }] },
        { slug: "notes", name: "Course Notes", apps: [] },
      ],
    },
  ],
  needsYou: [],
} as unknown as Tree;

describe("every list of places (final review T3)", () => {
  it("names each place with what it is, so no two choices read the same in a picker that shows no indent", () => {
    const options = placeOptions(tree);
    expect(options.map((o) => o.label)).toEqual([
      "Acme (organisation)",
      "Technologies (division)",
      "Court booking (project)",
      "Court booking (app)",
      "Ledger (app)",
      "Course Notes (project)",
    ]);
    const words = options.map((o) => o.option.replace(/\s+/g, " ").trim());
    expect(new Set(words).size).toBe(words.length);
    expect(options.find((o) => o.kind === "app" && o.name === "Ledger")?.appId).toBe("a2");
  });

  it("keeps to a place and what lies beneath it, with or without the place itself", () => {
    expect(placeOptions(tree, { within: "acme/tech/court" }).map((o) => o.scope)).toEqual(["acme/tech/court", "acme/tech/court/court", "acme/tech/court/ledger"]);
    expect(placeOptions(tree, { below: true }).some((o) => o.kind === "organisation")).toBe(false);
    // The indent starts at the first place shown.
    expect(placeOptions(tree, { within: "acme/tech/court" })[0]?.option).toBe("Court booking (project)");
  });

  it("says which of two places that share a name a heading is about, and leaves a unique name alone", () => {
    expect(placeName(tree, "acme/tech/court/court")).toBe("the Court booking app");
    expect(placeName(tree, "acme/tech/court")).toBe("the Court booking project");
    expect(placeName(tree, "acme/tech")).toBe("Technologies");
    expect(placeName(tree, "acme")).toBe("Acme");
  });
});
