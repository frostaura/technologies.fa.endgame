import { describe, expect, it } from "vitest";
import { messageCostShort, roundCeiling } from "../home/conversationModel";

describe("the composer's cost line (conversation 12, real-stack 8)", () => {
  it("rounds a ceiling up to a round figure, so it stays true and never reads as an odd one", () => {
    expect(roundCeiling(1.38)).toBe(1.4);
    expect(roundCeiling(8.67)).toBe(8.7);
    expect(roundCeiling(3.2)).toBe(3.2);
    expect(roundCeiling(12.1)).toBe(13);
    expect(roundCeiling(0.04)).toBe(0.1);
  });

  it("says the usual figure, and leaves a ceiling far above it to the tooltip", () => {
    expect(messageCostShort(0.5, 1.38)).toBe("A message here costs at most 1.4 credits, usually about 0.5.");
    expect(messageCostShort(0.3, 169)).toBe("Usually under 1 credit a message.");
    expect(messageCostShort(0.3, 169)).not.toMatch(/169/);
  });
});
