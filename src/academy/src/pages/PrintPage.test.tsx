import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, render, within } from "@testing-library/react";
import { LONG_WORDS, PrintPage } from "./PrintPage.tsx";
import { site } from "../lib/data.ts";
import { PRINT_SHOT, printMmPerPx } from "../theme/tokens.ts";

/**
 * Each print version (the client's and the operator's) is a whole document of some 300 flows: rendered once per file and read by every test, never once
 * per test (a dozen full renders ran over the five-second limit on a busy machine). Both renders are made before the
 * tests, under a limit sized to that work, so no test pays for it: the first test that drew it timed out under a
 * full suite's load while every assertion after it took milliseconds.
 */
const rendered = new Map<boolean, HTMLElement>();
function doc(operator: boolean) {
  const known = rendered.get(operator);
  if (known) return { container: known, ...within(known) };
  const { container } = render(<PrintPage operator={operator} />);
  rendered.set(operator, container);
  return { container, ...within(container) };
}
beforeAll(() => {
  doc(false);
  doc(true);
}, 60_000);
afterAll(cleanup);

describe("the print version", () => {
  it("links the cover's code and address, and the closing code, to the live academy", () => {
    const { container } = doc(false);
    const links = [...container.querySelectorAll<HTMLAnchorElement>(`a[href="${site.siteUrl}"]`)];
    expect(links.some((a) => a.querySelector("[data-testid=qr]"))).toBe(true);
    expect(links.some((a) => a.textContent?.includes(site.siteUrl.replace(/^https?:\/\//, "").slice(0, 10)))).toBe(true);
    expect(links.filter((a) => a.querySelector("[data-testid=qr]")).length).toBe(2);
  });

  it("makes the bookmarks the paths and flows: the contents' copies of the path titles are not headings", () => {
    const { container } = doc(false);
    const h2 = [...container.querySelectorAll("h2")].map((h) => h.textContent);
    expect(h2[0]).toBe("Contents");
    // Each path title is a heading once: the section's, not the contents line's.
    for (const title of h2.slice(1, -1)) expect(h2.filter((t) => t === title)).toHaveLength(1);
    expect(container.querySelectorAll("article h3").length).toBe(container.querySelectorAll("article").length);
  });

  it("sets 'You know it worked when' as a light card with the one accent, never a tinted box", () => {
    const { container } = doc(false);
    const eyebrow = [...container.querySelectorAll("p")].find((p) => p.textContent === "You know it worked when");
    const card = eyebrow?.parentElement;
    expect(eyebrow?.className).toContain("text-primary");
    expect(card?.className).toContain("bg-surface");
    expect(card?.className).toContain("border");
    expect(card?.className).not.toMatch(/success|night/);
  });
});

describe("the print version's pages (round eight, academy 32, 34)", () => {
  it("keeps 'You know it worked when' in one unbreakable block with the step or branch before it, never alone atop a page", () => {
    for (const operator of [false, true]) {
      const { container } = doc(operator);
      const cards = [...container.querySelectorAll<HTMLElement>("[data-testid=print-worked]")];
      expect(cards.length).toBeGreaterThan(10);
      const alone = cards.filter((card) => {
        const block = card.closest(".break-inside-avoid");
        // The block holds more than the card: a step's words, a branch, or the picture a step shows.
        return !block || block === card || !block.querySelector("li, ol, img");
      });
      // The card follows on its own only after what may split across a page: a step whose words run long (a list, a table) or a block of code.
      const last = (card: HTMLElement) => card.closest(".break-inside-avoid")?.previousElementSibling;
      const unexplained = alone.filter((card) => {
        const before = last(card);
        return !before?.querySelector("[data-words-end], [data-testid=print-code]") && !before?.matches("[data-testid=print-code]");
      });
      expect(unexplained.map((c) => c.closest("article")?.getAttribute("data-flow"))).toEqual([]);
    }
  });

  it("sets the cover and the closing page on the whole sheet, the named page that has no running head or number", () => {
    const { container, getByTestId } = doc(false);
    expect(container.querySelector(".print-doc")?.getAttribute("data-doc")).toBe("academy");
    expect(container.querySelectorAll(".print-cover")).toHaveLength(2);
    expect(getByTestId("print-closing").className).toContain("print-cover");
  });
});

describe("the print version's long words (round nine gate run: RUN-01 left page 69 45% full)", () => {
  it("lets a step whose one paragraph runs long continue on the next page, never move on whole and leave a hole", () => {
    const { container } = doc(false);
    const article = container.querySelector<HTMLElement>("article[data-flow=RUN-01]");
    const step = [...(article?.querySelectorAll("li") ?? [])].find((li) => li.textContent?.includes("Every step is one row"));
    expect((step?.textContent ?? "").length).toBeGreaterThan(LONG_WORDS);
    // Not held whole by any block, and its end marked for the filling, as a list's or a table's is.
    expect(step?.closest(".break-inside-avoid")).toBeNull();
    expect(step?.querySelector("[data-words-end]")).not.toBeNull();
    // A short step's words still never split.
    const short = [...(article?.querySelectorAll("li") ?? [])].find((li) => li.textContent?.includes("Steps arrive under"));
    expect(short?.querySelector(".break-inside-avoid")?.textContent).toContain("Steps arrive under");
  });
});

describe("the print version's lines (round five: 44, 45, 47)", () => {
  it("names every flow in the contents by its title alone: no two flows share one", () => {
    for (const operator of [false, true]) {
      const { container } = doc(operator);
      const titles = [...container.querySelectorAll("#contents ~ div li a > span:nth-child(2)")].map((s) => s.textContent ?? "");
      expect(titles.length).toBeGreaterThan(10);
      expect(titles.filter((t) => t.includes(" · "))).toEqual([]);
    }
  });

  it("sets the closing page from one left edge: nothing in it is centred", () => {
    const { getByTestId } = doc(false);
    const closing = getByTestId("print-closing");
    for (const el of [closing, ...closing.querySelectorAll("*")]) expect(el.className.toString()).not.toMatch(/\b(text-center|items-center justify-center|mx-auto)\b/);
    expect(closing.querySelector("figcaption")).toBeNull();
  });

  it("draws terminal output's “ℹ” rather than leave it to a serif fallback (round eight, second pass 38)", () => {
    const { container } = doc(false);
    const code = [...container.querySelectorAll("[data-testid=print-code]")];
    expect(code.some((c) => c.querySelector("svg[aria-label='ℹ']"))).toBe(true);
    expect(code.filter((c) => (c.textContent ?? "").includes("ℹ"))).toEqual([]);
  });

  it("keeps a value whole in a long line of code: it wraps between words, never inside a date", () => {
    const { container } = doc(true);
    const kept = [...container.querySelectorAll("[data-testid=print-code] span.whitespace-nowrap")].map((s) => s.textContent ?? "");
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every((t) => !/\s/.test(t))).toBe(true);
  });
});

describe("a step picture's print size", () => {
  it("prints the smallest text at the set size, never larger than the cap, never wider than the column", () => {
    const pt = (font: number, width: number) => (font * printMmPerPx(width, font) * 72) / 25.4;
    expect(pt(14, 600)).toBeCloseTo(PRINT_SHOT.smallestPt, 5);
    expect(printMmPerPx(400, 10)).toBe(PRINT_SHOT.mmPerPx);
    expect(2000 * printMmPerPx(2000, 12)).toBeLessThanOrEqual(PRINT_SHOT.columnMm + 1e-9);
  });
});
