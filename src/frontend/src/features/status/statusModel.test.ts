import { describe, expect, it } from "vitest";
import { describeError, formatLatency, toViewState, unhealthyFirst } from "./statusModel";

describe("toViewState", () => {
  it("is loading with no data and no error", () => {
    expect(toViewState({ isLoading: true, isError: false })).toEqual({ kind: "loading" });
  });

  it("is failed — not loaded-and-empty — when the first read errors", () => {
    expect(toViewState({ isLoading: false, isError: true, error: { status: 500, data: null } })).toEqual({
      kind: "failed",
      reason: "The control plane answered 500.",
      status: 500,
    });
  });

  it("keeps data and marks it stale when a refresh errors", () => {
    const status = { overall: "healthy" as const, checkedAt: "x", services: [] };
    const view = toViewState({ data: status, isLoading: false, isError: true, error: { status: "FETCH_ERROR", error: "x" } });
    expect(view).toEqual({ kind: "loaded", status, stale: { reason: "The control plane could not be reached." } });
  });
});

describe("formatting", () => {
  it("formats latency", () => {
    expect(formatLatency(42)).toBe("42 ms");
    expect(formatLatency(2000)).toBe("2.0 s");
  });

  it("describes a serialized error by its message", () => {
    expect(describeError({ message: "nope" })).toBe("nope");
  });
});

describe("the services, what is wrong first (console-desktop 41)", () => {
  it("puts every service not answering first and keeps the server's order within each", () => {
    const list = [{ key: "a", state: "healthy" }, { key: "b", state: "unhealthy" }, { key: "c", state: "healthy" }, { key: "d", state: "unhealthy" }];
    expect(unhealthyFirst(list).map((s) => s.key)).toEqual(["b", "d", "a", "c"]);
  });
});
