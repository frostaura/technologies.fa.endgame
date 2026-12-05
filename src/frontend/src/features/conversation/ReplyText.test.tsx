import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReplyText } from "./ReplyText";

vi.mock("@/lib/useActiveOrganisation", () => ({ useActiveTree: () => ({ data: undefined }) }));

afterEach(cleanup);

describe("a reply's chips (conversation #18)", () => {
  it("keeps the punctuation after a chip joined to it, so a full stop never stands alone on the next line", () => {
    const { container } = render(<ReplyText text="Shift Rota is down: [Shift Rota](/apps/a1). Ask [Kasper](/employees/e1), or wait." />);
    const runs = [...container.querySelectorAll("[data-chip-run]")];
    expect(runs.map((r) => r.textContent)).toEqual(["Shift Rota.", "Kasper,"]);
    for (const r of runs) {
      expect(r.className).toContain("whitespace-nowrap");
      expect(r.querySelector("a[data-chip]")).toBeTruthy();
    }
    // The words after the punctuation are left as they were, and nothing is said twice.
    expect(container.textContent).toBe("Shift Rota is down: Shift Rota. Ask Kasper, or wait.");
  });

  it("leaves a chip followed by a word or a dash on its own, free to break before them", () => {
    const { container } = render(<ReplyText text="- [Court booking](/apps/a2) — live and healthy" />);
    expect(container.querySelector("[data-chip-run]")).toBeNull();
    expect(container.querySelector("a[data-chip=app]")).toBeTruthy();
  });
});
