import { describe, expect, it } from "vitest";

describe("the unit tests' window (src/test/setup.ts)", () => {
  it("scrolls for real: scrollTo and scrollBy move where the window is and fire scroll", () => {
    let fired = 0;
    const count = () => (fired += 1);
    window.addEventListener("scroll", count);
    window.scrollTo(0, 700);
    expect(window.scrollY).toBe(700);
    window.scrollBy({ top: -200 });
    expect(window.scrollY).toBe(500);
    window.scrollTo({ top: 0, behavior: "smooth" });
    expect(window.scrollY).toBe(0);
    expect(fired).toBe(3);
    window.removeEventListener("scroll", count);
  });
});
