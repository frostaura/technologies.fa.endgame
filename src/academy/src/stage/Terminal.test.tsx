import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Terminal } from "./Terminal.tsx";

vi.mock("../lib/motion.ts", () => ({ useReducedMotion: () => true }));

describe("the web terminal (OPS-27)", () => {
  it("draws terminal output's “ℹ” as the printed handbook does, never as a serif fallback's bold “i”", () => {
    const { container } = render(<Terminal step={{ step: 1, kind: "terminal", command: "make test-frontend", output: ["ℹ tests 26", "ℹ suites 0", "done"] }} />);
    expect(container.querySelectorAll("svg[aria-label='ℹ']")).toHaveLength(2);
    expect([...container.querySelectorAll("pre span")].some((s) => (s.childNodes.length === 1 && s.textContent === "ℹ"))).toBe(false);
    expect(container.textContent).toContain("tests 26");
  });
});
