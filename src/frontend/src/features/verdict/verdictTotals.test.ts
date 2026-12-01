import { describe, expect, it } from "vitest";
import { normaliseVerdict, searchTotal, shownStrands } from "./verdictModel";

const strand = (id: string, searches: number | null) => ({ id, title: id, searches, sources: 3, confidence: "high" });

describe("a verdict's research totals (desktop 26)", () => {
  it("adds the strands up when every strand counted its searches", () => {
    const v = normaliseVerdict({ outcome: "change", method: { searches: 13, strands: [strand("existing", 7), strand("gap", 7), strand("demand", 7)] } }, "v");
    expect(searchTotal(v)).toBe(21);
  });

  it("keeps research's own count when a strand did not count", () => {
    const v = normaliseVerdict({ outcome: "build", method: { searches: 13, strands: [strand("existing", 7), strand("gap", null)] } }, "v");
    expect(searchTotal(v)).toBe(13);
  });

  it("lists no market strand over a red line, where the market was not researched", () => {
    const v = normaliseVerdict(
      {
        outcome: "do-not-build",
        existing: { evidence: "Not looked into further once the red line was found." },
        gap: { evidence: "Not looked into." },
        demand: { evidence: "No evidence was gathered for an idea that crosses a red line." },
        method: { strands: [strand("existing", 1), strand("red-lines", 3)] },
      },
      "v",
    );
    expect(shownStrands(v).map((x) => x.id)).toEqual(["red-lines"]);
  });
});

describe("the demand figure agrees with the demand words (real-stack 10)", () => {
  it("calls listed mentions weak, never strong demand, when research says nobody wants it", async () => {
    const { heroFacts } = await import("./verdictModel");
    const signals = Array.from({ length: 18 }, (_, i) => ({ text: `A forum post ${i} that names the problem`, source: null }));
    const none = normaliseVerdict({ outcome: "do-not-build", method: { sources: ["https://a.example"], strands: [strand("demand", 3)] }, demand: { evidence: "Across 18 mentions, no evidence was found that anyone wants to pay for this.", signals } }, "v");
    expect(heroFacts(none).find((f) => f.label === "Demand")).toEqual({ label: "Demand", value: "Weak", caption: "18 mentions, no demand" });
    const some = normaliseVerdict({ outcome: "build", method: { sources: ["https://a.example"], strands: [strand("demand", 3)] }, demand: { evidence: "Clubs ask for this every season.", signals } }, "v");
    expect(heroFacts(some).find((f) => f.label === "Demand")?.value).toBe("18");
  });
});
