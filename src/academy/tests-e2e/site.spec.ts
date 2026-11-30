import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * The site's own pages (not the player): the cover, the lists, search, progress, About, Finish and
 * the 404, held to the house layout rules at the widths reviewers found them wanting.
 */

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function at(browser: Browser, width: number, height: number): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return { page, close: () => context.close() };
}

/** Every link in the set holds its own words (nothing overflows its pill) and no two overlap. */
async function pillsWhole(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) => {
    const rects = els.map((e) => e.getBoundingClientRect());
    const overflow = els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
    const overlap = rects.some((a, i) => rects.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
    // The icon and the words sit inside the pill.
    const spill = els.some((e) => [...e.children, ...e.childNodes].some((c) => {
      if (!(c instanceof Element)) return false;
      const r = c.getBoundingClientRect();
      const p = e.getBoundingClientRect();
      return r.left < p.left - 0.5 || r.right > p.right + 0.5;
    }));
    return { count: els.length, overflow, overlap, spill };
  });
}

test("the PDF downloads never overflow or overlap their pills, at any width (round four: 1366 and 1440)", async ({ browser }) => {
  for (const [w, h] of [[1366, 768], [1440, 900], [1280, 800], [1024, 768], [768, 1024], [375, 812], [1920, 1080]] as const) {
    const { page, close } = await at(browser, w, h);
    for (const address of ["./#/finish", "./"]) {
      await page.goto(address);
      const links = page.getByTestId("pdf-links");
      if (!(await links.first().isVisible())) continue;
      const r = await pillsWhole(page, "[data-testid=pdf-links] >> visible=true >> a");
      expect(r.count, `${address} at ${w}`).toBe(2);
      expect(r, `${address} at ${w}`).toEqual({ count: 2, overflow: [], overlap: false, spill: false });
    }
    await close();
  }
});

test("search asks for every word: a phrase with a nonsense word finds nothing, and the results page keeps its query", async ({ page }) => {
  await page.goto("./");
  const box = page.getByRole("combobox", { name: "Search the academy" });
  await box.fill("a very long query that will find nothing xyzzy");
  await expect(page.getByText(/No flow mentions/)).toBeVisible();
  await box.fill("invite someone");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.goto("./#/search?q=secret");
  await expect(page.getByRole("main").getByRole("combobox", { name: "Search the academy" })).toHaveValue("secret");
});
