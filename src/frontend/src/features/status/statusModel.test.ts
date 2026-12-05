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

describe("the parts' grid keeps one shape at every width (real-stack 7 #39, real-stack 40)", () => {
  it("runs the parts down balanced columns", async () => {
    const { partCell, partPlace } = await import("./statusModel");
    // Seven parts run down two columns as 4 + 3, and down three as 3 + 2 + 2: never an orphan row across the card (real-stack 40).
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => partCell(i, 7, 2).column)).toEqual([0, 0, 0, 0, 1, 1, 1]);
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => partCell(i, 7, 3).column)).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(partCell(5, 7, 3)).toEqual({ column: 2, row: 0 });
    expect(partPlace(4, 8)).toBe("page-medium:col-start-2 page-medium:row-start-1 page-split:col-start-2 page-split:row-start-2");
    expect(partPlace(0, 20)).toBe("");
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
