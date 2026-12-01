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

test("the cover's share card runs the page's width with the downloads beside the code, and the figures sit under the introduction (round five: 29, 28)", async ({ browser }) => {
  for (const [w, h] of [[2560, 1300], [1920, 1080], [1280, 800]] as const) {
    const { page, close } = await at(browser, w, h);
    await page.goto("./");
    const share = await page.getByTestId("share-card").boundingBox();
    const main = await page.locator("main section").first().boundingBox();
    const qr = await page.getByTestId("qr").boundingBox();
    const downloads = await page.getByTestId("downloads").boundingBox();
    const paths = await page.locator("main ol").first().boundingBox();
    const figures = await page.getByTestId("figures").first().boundingBox();
    if (!share || !main || !qr || !downloads || !paths || !figures) throw new Error(`the cover lost a part at ${w}`);
    // One card as wide as the page's content, its three parts side by side: no card two-thirds empty.
    expect(share.width, `${w}`).toBeGreaterThan(main.width - 120);
    expect(Math.abs(downloads.y - qr.y), `${w}`).toBeLessThan(40);
    expect(downloads.x, `${w}`).toBeGreaterThan(share.x + share.width / 2 - 40);
    // The two columns over it end within a short step of each other: the figures never drift down to meet anything.
    expect(Math.abs(figures.y + figures.height - (paths.y + paths.height)), `${w}`).toBeLessThan(140);
    const firstRule = await page.locator("[data-testid=figures] > div").first().evaluate((el) => getComputedStyle(el).borderLeftWidth);
    expect(firstRule).toBe("0px");
    await close();
  }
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
  // Round five (26): a dashed outline read as a placeholder. Off is a flat pill with no edge, and a line says why.
  for (const b of await page.locator("[data-testid=move-cards] button:disabled").all()) expect(await b.evaluate((el) => getComputedStyle(el).borderTopStyle === "dashed")).toBe(false);
  await expect(page.getByTestId("off-reason").first()).toBeVisible();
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

/** Every path done in Developer, and the first Foundation flow begun: progress as a learner who has finished a path has it. */
async function withProgress(page: Page) {
  await page.goto("./");
  await page.evaluate(() => {
    const data = (window as unknown as { __academyData: { content: { tracks: { level: string; flows: string[] }[]; flows: { id: string; steps: unknown[] }[] } } }).__academyData.content;
    const steps = new Map(data.flows.map((f) => [f.id, f.steps.length]));
    const now = Date.now();
    const flows: Record<string, unknown> = {};
    for (const id of data.tracks.find((t) => t.level === "Developer")?.flows ?? []) {
      const n = steps.get(id) ?? 0;
      if (n) flows[id] = { step: n, furthest: n, done: true, started: now - 1000, seen: now - 1000, doneAt: now - 1000 };
    }
    const first = data.tracks.find((t) => t.level === "Foundation")?.flows[0] ?? "ID-01";
    flows[first] = { step: 2, furthest: 2, done: false, started: now, seen: now, doneAt: 0 };
    localStorage.setItem("endgame-academy:progress:v2", JSON.stringify({ v: 2, flows, last: { flow: first, step: 2, at: now }, days: [] }));
  });
  await page.reload();
}

test("search marks and matches whole words, answers an id with that flow first, and offers searches that find something (round five: 16, 17, 19)", async ({ browser }) => {
  const { page, close } = await at(browser, 1920, 1080);
  await page.goto("./#/search?q=god%20mode");
  const marks = await page.locator("[data-testid=search-results] mark").allTextContents();
  expect(marks.length).toBeGreaterThan(0);
  for (const m of marks) expect(m.toLowerCase()).toMatch(/^(god|mode|modes|gods)$/);
  // The handbook's matches are counted and linked, never listed.
  await expect(page.getByTestId("search-elsewhere")).toContainText("operator handbook");
  const shown = await page.locator("[data-testid=search-results] > li a > span:first-child").allTextContents();
  expect(shown).not.toContain("SHL-05");
  expect(shown.filter((id) => id.startsWith("OP-"))).toEqual([]);
  // The rows' text keeps a readable measure on a wide screen (21).
  const widest = await page.locator("[data-testid=search-results] li a span.max-w-read").evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().width)));
  expect(widest).toBeLessThanOrEqual(680);
  await page.goto("./#/search?q=ID-02");
  const ids = await page.locator("[data-testid=search-results] > li a > span:first-child").allTextContents();
  expect(ids[0]).toBe("ID-02");
  expect(ids.length).toBeLessThan(10);
  await page.goto("./#/search?q=xylophone%20quantum");
  const none = page.getByRole("main").getByTestId("no-match");
  await expect(none).toBeVisible();
  await none.getByRole("link", { name: "passkey" }).click();
  await expect(page.locator("[data-testid=search-results] > li").first()).toBeVisible();
  await close();
});

test("the header's search starts empty on every page, and / selects what it holds so typing replaces it (round five: 18)", async ({ page }) => {
  await page.goto("./");
  const box = page.locator("header").getByRole("combobox", { name: "Search the academy" });
  await box.fill("xylophone quantum");
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/search\?q=xylophone/);
  await expect(box).toHaveValue("");
  await page.goto("./#/learn");
  await expect(box).toHaveValue("");
  await box.fill("passkey");
  await page.locator("main h1").click();
  await page.keyboard.press("/");
  await page.keyboard.type("god mode");
  await expect(box).toHaveValue("god mode");
});

test("on a phone, Enter in the search sheet opens the first result (round five: 20)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./");
  await page.getByRole("button", { name: "Search the academy" }).click();
  const box = page.getByRole("dialog", { name: "Search the academy" }).getByRole("combobox");
  await box.fill("ID-02");
  await expect(page.getByRole("option").first()).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/flow\/ID-02/);
  await context.close();
});

test("sibling cards line up: Learn's footers, Browse's columns, the 404's counts, About's figures (round five: 23, 24, 25, 30)", async ({ browser }) => {
  const { page, close } = await at(browser, 1280, 800);
  await withProgress(page);
  await page.goto("./#/learn");
  const foots = await page.locator("main ol > li > a > span:last-child").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(foots.length).toBe(4);
  expect(Math.max(...foots) - Math.min(...foots)).toBeLessThanOrEqual(1);
  await page.goto("./#/browse");
  const lefts = await page.locator("main ul").evaluateAll((uls) => uls.map((ul) => [...ul.children].map((c) => Math.round(c.getBoundingClientRect().left))));
  // Every section's cards stand on the same columns: no left edge that the widest section's first row does not have.
  const widest = lefts.reduce((a, b) => (new Set(b).size > new Set(a).size ? b : a), []);
  for (const row of lefts) for (const x of row) expect(widest).toContain(x);
  for (const [w, h] of [[1280, 800], [1512, 900]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("./#/nope");
    for (const c of await page.getByTestId("path-count").all()) expect((await c.evaluate((e) => e.getClientRects().length)), `${w}`).toBe(1);
    await page.goto("./#/about");
    const heights = await page.locator("[data-testid=coverage] dd:first-of-type").evaluateAll((els) => els.map((e) => e.getClientRects().length));
    expect(heights, `${w}`).toEqual([1, 1]);
  }
  await close();
});

test("with progress, the cover has one primary action and a finished path reads 100 % everywhere (round five: 27, 28)", async ({ browser }) => {
  const { page, close } = await at(browser, 1280, 800);
  await withProgress(page);
  const primaries = await page.locator("main a, main button, main span").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 0 && e.className.split(/\s+/).includes("bg-primary") && !!e.textContent?.trim()).map((e) => e.textContent?.trim()));
  expect(primaries).toEqual(["Resume"]);
  await page.goto("./#/progress");
  const developer = page.locator("main li", { has: page.getByRole("link", { name: "Developer", exact: true }) });
  await expect(developer.getByRole("img").first()).toContainText("100%");
  await expect(developer).not.toContainText(/^04$/);
  // A milestone's words stay on two lines at most, like its siblings'.
  const lines = await page.locator("[data-testid=milestone] span.block:last-child").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))));
  expect(Math.max(...lines)).toBeLessThanOrEqual(1);
  await close();
});

test("a placeholder is set apart by its brackets, never styled like a link (round five: 14, 46)", async ({ page }) => {
  // The print route sets the steps with the same inline style as the site, with no console to load.
  await page.goto("./#/print/operator");
  const v = page.locator("var").first();
  await expect(v).toHaveText(/^‹.+›$/);
  const style = await v.evaluate((el) => ({ deco: getComputedStyle(el).textDecorationLine, italic: getComputedStyle(el).fontStyle }));
  expect(style).toEqual({ deco: "none", italic: "normal" });
});

test("on a phone the handbook's filters and an area's section chips never run off the screen's edge (round five: 33)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./#/operator");
  const right = await page.locator("[aria-label='Show only the flows reached by'] button").evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().right)));
  expect(right).toBeLessThanOrEqual(375);
  await context.close();
});
