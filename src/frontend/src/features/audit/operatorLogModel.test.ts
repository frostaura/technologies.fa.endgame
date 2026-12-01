import { describe, expect, it } from "vitest";
import { adminLine } from "./operatorLogModel";

describe("an Admin action in the operator log (real-stack 56)", () => {
  it("keeps the control plane's own title", () => {
    expect(adminLine("admin.AcceptHire", "Accepted a hire")).toBe("As an Admin: Accepted a hire");
  });

  it("never shows an endpoint's description as the line", () => {
    const summary = "What one message in the conversation at a scope (or with one employee) is expected to cost, and the most it can";
    expect(adminLine("admin.EstimateConversation", summary)).toBe("As an Admin: Asked what a message in the conversation would cost");
    expect(adminLine("admin.SomethingNew", summary)).toBe("Changed something as an Admin");
    expect(adminLine("admin.SomethingNew", null)).toBe("Changed something as an Admin");
  });

  it("is not an Admin action without the prefix", () => {
    expect(adminLine("organisation.other", "x")).toBe("Acted on the organisation");
  });
});

describe("one act, one row (real-stack review 6, #8)", () => {
  it("folds the top-up a fulfilled request made into the request's row, and keeps a top-up of its own", async () => {
    const { mergeTopUps } = await import("./operatorLogModel");
    const op = { id: "u1", email: null, displayName: "Operator" };
    const entries = [
      { id: "a", at: "2026-11-27T20:10:00Z", action: "topup_request.fulfilled", operator: op, detail: { credits: 250 } },
      { id: "b", at: "2026-11-27T20:10:00Z", action: "credits.top_up", operator: op, detail: { credits: 250 } },
      { id: "c", at: "2026-11-27T21:00:00Z", action: "credits.top_up", operator: op, detail: { credits: 250 } },
    ];
    expect(mergeTopUps(entries).map((e) => e.id)).toEqual(["a", "c"]);
  });
});
