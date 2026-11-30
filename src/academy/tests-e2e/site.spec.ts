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

test("the cover's two columns end together at 2560, with no channel between the share card and the paths", async ({ browser }) => {
  const { page, close } = await at(browser, 2560, 1300);
  await page.goto("./");
  const share = await page.getByTestId("share-card").boundingBox();
  const paths = await page.getByRole("heading", { name: "Four paths, in order" }).boundingBox();
  const pdfs = await page.getByTestId("pdf-links").boundingBox();
  const figures = await page.getByTestId("figures").first().boundingBox();
  if (!share || !paths || !pdfs || !figures) throw new Error("the cover lost a column's part");
  // The card runs to its column's edge: the gap to the paths is the grid's gap, not a channel.
  expect(paths.x - (share.x + share.width)).toBeLessThan(120);
  expect(Math.abs(pdfs.y + pdfs.height - (figures.y + figures.height))).toBeLessThan(16);
  // The figures open without a rule before the first.
  const firstRule = await page.locator("[data-testid=figures] > div").first().evaluate((el) => getComputedStyle(el).borderLeftWidth);
  expect(firstRule).toBe("0px");
  await close();
});

test("the 404's two columns start on one line, and About's two columns end together", async ({ browser }) => {
  const { page, close } = await at(browser, 1512, 900);
  await page.goto("./#/nope");
  const eyebrow = await page.getByText("Not found", { exact: true }).boundingBox();
  const right = await page.getByRole("heading", { name: "Start from a path" }).boundingBox();
  expect(Math.abs((right?.y ?? 0) - (eyebrow?.y ?? 999))).toBeLessThan(12);
  await page.goto("./#/about");
  const ends = await page.evaluate(() => {
    const grid = document.querySelector("main .grid");
    return [...(grid?.children ?? [])].map((c) => c.getBoundingClientRect().bottom);
  });
  expect(ends.length).toBe(2);
  expect(Math.abs((ends[0] ?? 0) - (ends[1] ?? 0))).toBeLessThan(160);
  await close();
});

test("a reference entry carries no done mark, and a flow id never breaks at its hyphen", async ({ page }) => {
  await page.goto("./#/reach/none");
  const rows = page.locator("main ol > li");
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) await expect(row.getByText(/^(Done|Started|Not started)$/)).toHaveCount(0);
  await page.setViewportSize({ width: 2560, height: 1300 });
  await page.goto("./#/path/Core");
  const broken = await page.evaluate(() =>
    [...document.querySelectorAll("main *")].filter((el) => el.children.length === 0 && /^[A-Z]{2,5}-\d{2}$/.test(el.textContent ?? "") && el.getClientRects().length > 1).map((el) => el.textContent),
  );
  expect(broken).toEqual([]);
});

test("the progress page's off buttons stay legible, and a refused code marks the field until it is edited", async ({ page }) => {
  await page.goto("./#/progress");
  const off = page.getByRole("button", { name: "Download a file" });
  await expect(off).toBeDisabled();
  expect(await off.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
  const field = page.getByLabel("Paste a progress code, or choose a file.");
  await field.fill("EGA2.nonsense");
  await page.getByRole("button", { name: "Bring it in" }).click();
  await expect(page.getByText("That is not a progress code or file from this academy.")).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("EGA2.something else");
  await expect(page.getByText("That is not a progress code or file from this academy.")).toHaveCount(0);
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
});

test("on a phone the search sheet is titled for search and holds one height as results come and go", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./");
  await page.getByRole("button", { name: "Search the academy" }).click();
  const sheet = page.getByRole("dialog", { name: "Search the academy" });
  await expect(sheet).toBeVisible();
  const box = sheet.getByRole("combobox");
  await box.fill("passkey");
  await expect(sheet.getByRole("option").first()).toBeVisible();
  const withResults = (await sheet.boundingBox())?.y;
  await box.fill("xyzzyqq");
  await expect(sheet.getByText(/No flow mentions/)).toBeVisible();
  const without = (await sheet.boundingBox())?.y;
  expect(withResults).toBeDefined();
  expect(Math.abs((withResults ?? 0) - (without ?? 0))).toBeLessThan(2);
  await context.close();
});
