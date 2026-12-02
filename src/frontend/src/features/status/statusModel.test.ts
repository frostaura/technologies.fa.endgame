import { describe, expect, it } from "vitest";
import { describeError, formatLatency, toViewState, unhealthyFirst, answering, asAnswered } from "./statusModel";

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

describe("the parts' grid leaves no empty cell (real-stack 7 #39)", () => {
  it("lets the last row of four share its width evenly", async () => {
    const { partSpan } = await import("./statusModel");
    // Seven parts: a row of four (3 of 12 each), then three sharing the row (4 of 12 each); the seventh spans both on two columns.
    expect([0, 1, 2, 3].map((i) => partSpan(i, 7))).toEqual(Array(4).fill("page-wide:col-span-3"));
    expect([4, 5].map((i) => partSpan(i, 7))).toEqual(["page-wide:col-span-4", "page-wide:col-span-4"]);
    expect(partSpan(6, 7)).toBe("page-wide:col-span-4 page-medium:col-span-2");
    expect(partSpan(7, 8)).toBe("page-wide:col-span-3");
    expect(partSpan(4, 5)).toBe("page-wide:col-span-12 page-medium:col-span-2");
  });
});

describe("a part that served this page is answering (real 39)", () => {
  it("counts the console and the control plane as answering, and nothing else", () => {
    const shown = asAnswered([
      { key: "console", state: "unhealthy" },
      { key: "control-plane", state: "unhealthy" },
      { key: "runner", state: "unhealthy" },
    ]);
    expect(shown.map((s) => s.state)).toEqual(["healthy", "healthy", "unhealthy"]);
    expect(answering({ key: "runner", state: "unhealthy" })).toBe(false);
  });
});
