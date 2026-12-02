import { expect, test, type Browser, type Page } from "@playwright/test";
import { channels, roles } from "../../frontend/src/lib/tokens.ts";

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

test("the figures sit under the introduction, and the two columns over the share band end together (round five: 28)", async ({ browser }) => {
  for (const [w, h] of [[2560, 1300], [1920, 1080], [1280, 800]] as const) {
    const { page, close } = await at(browser, w, h);
    await page.goto("./");
    const paths = await page.locator("main ol").first().boundingBox();
    const figures = await page.getByTestId("figures").first().boundingBox();
    if (!paths || !figures) throw new Error(`the cover lost a part at ${w}`);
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
  // The words, and the two joined by a hyphen ("God-mode") marked whole (round six: 21).
  for (const m of marks) expect(m.toLowerCase()).toMatch(/^(god|mode|modes|gods|god-mode)$/);
  // The handbook's matches are listed after the client results, under their own heading, each marked as the handbook's (round six: 21).
  await expect(page.getByTestId("search-handbook").getByRole("link", { name: /SHL-05/ })).toContainText("Operator handbook");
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
  // Round six (24): the results page's own box holds the query; the header carries no second, empty one there.
  await expect(box).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("combobox", { name: "Search the academy" })).toHaveValue("xylophone quantum");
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

test("Enter in the header's search opens a flow only when the query names it beyond doubt or a row is picked with the arrows, else the results (round eight, academy 11; ARCH-010, Search)", async ({ page }) => {
  await page.goto("./#/learn");
  const box = page.locator("header").getByRole("combobox", { name: "Search the academy" });
  const marked = page.locator("[role=option][aria-selected=true]");
  await box.fill("passkey invitation");
  await expect(page.getByRole("option").first()).toBeVisible();
  // A few words name no flow: no row is marked, so none looks like what Enter opens.
  await expect(marked).toHaveCount(0);
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/search\?q=passkey%20invitation/);
  // A button several flows press is no one flow's name either.
  await page.goto("./#/learn");
  await box.fill("Sign in with a passkey");
  await expect(page.getByRole("option").first()).toBeVisible();
  await expect(marked).toHaveCount(0);
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/search\?q=Sign%20in%20with%20a%20passkey/);
  // A flow's title, word for word, names it: its row is marked and Enter opens it.
  await page.goto("./#/learn");
  await box.fill("try to register without an invitation");
  await expect(marked).toContainText("ID-07");
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/flow\/ID-07/);
  await page.goto("./#/learn");
  await box.fill("kit-12");
  await expect(page.getByRole("option").first()).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/flow\/KIT-12/);
  await page.goto("./#/learn");
  await box.fill("passkey");
  await expect(page.getByRole("option").nth(1)).toBeVisible();
  const second = (await page.getByRole("option").nth(1).locator("a > span").first().textContent())?.trim();
  // The first arrow down picks the first row, the second the next: the row marked is always the one Enter opens.
  await box.press("ArrowDown");
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  await expect(page.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(page).toHaveURL(new RegExp(`#/flow/${second}`));
});

test("an id searched for is matched as that id: every result names it, and nothing marks its word alone (round eight, academy 10)", async ({ page }) => {
  await page.goto("./#/search?q=KIT-12");
  const ids = await page.locator("[data-testid=search-results] > li a > span:first-child").allTextContents();
  expect(ids[0]).toBe("KIT-12");
  // The flows after it are the ones that name KIT-12, and their lines show where.
  for (const row of (await page.locator("[data-testid=search-results] > li").all()).slice(1)) await expect(row).toContainText("KIT-12");
  const marks = await page.locator("[data-testid=search-results] mark").allTextContents();
  for (const m of marks) expect(m.toUpperCase()).toBe("KIT-12");
});

test("sibling cards line up: Learn's footers, Browse's columns, the 404's counts, About's figures (round five: 23, 24, 25, 30)", async ({ browser }) => {
  const { page, close } = await at(browser, 1280, 800);
  await withProgress(page);
  await page.goto("./#/learn");
  const foots = await page.locator("main ol > li > a > span:last-child").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(foots.length).toBe(4);
  expect(Math.max(...foots) - Math.min(...foots)).toBeLessThanOrEqual(1);
  await page.goto("./#/browse");
  await browseRowsFill(page);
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

test("on a phone the handbook's filter is one select inside the screen, never a tray of pills over ragged rows (round five: 33, round six: 32)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./#/operator");
  const select = page.getByTestId("reach-select");
  await expect(select).toBeVisible();
  const box = await select.boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(375);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await expect(page.locator("[aria-label='Show only the flows reached by'] button").first()).toBeHidden();
  await select.selectOption("cli");
  await expect(page.getByRole("status")).toContainText("flows reached by Command line");
  await context.close();
});

/**
 * Browse's rule (round seven, academy 25; round six: 26): one grid per width for every section of the
 * page — every card, in every section, the same width and standing on the grid's columns, every row
 * starting at its left edge — so no section's cards are stretched wider and emptier than another's.
 */
async function browseRowsFill(page: Page) {
  const sections = await page.getByTestId("choice-grid").evaluateAll((uls) =>
    uls.map((ul) => {
      const g = ul.getBoundingClientRect();
      const rows = new Map<number, { left: number; right: number }[]>();
      for (const c of ul.children) {
        const r = c.getBoundingClientRect();
        const top = Math.round(r.top);
        rows.set(top, [...(rows.get(top) ?? []), { left: Math.round(r.left), right: Math.round(r.right) }]);
      }
      return { left: Math.round(g.left), right: Math.round(g.right), rows: [...rows.values()] };
    }),
  );
  expect(sections.length).toBe(3);
  const widths = new Set(sections.flatMap((s) => s.rows.flat().map((c) => c.right - c.left)));
  // One card width everywhere (a pixel of rounding apart).
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  const widest = Math.max(...sections.flatMap((s) => s.rows.map((r) => r.length)));
  const full = sections.flatMap((s) => s.rows.filter((r) => r.length === widest).map((r) => ({ s, r })));
  const columns = new Set(full.flatMap(({ s, r }) => r.map((c) => c.left - s.left)));
  // Every card of a full row stands on one of the grid's columns, and every full row starts at the grid's left edge.
  expect(columns.size).toBe(widest);
  for (const { s, r } of full) expect(r[0]?.left).toBe(s.left);
  // A short last row is centred under them, never a row ending in an empty slot (round eight, academy 9).
  for (const s of sections) {
    const last = s.rows[s.rows.length - 1] ?? [];
    if (last.length === widest) continue;
    const before = (last[0]?.left ?? 0) - s.left;
    const after = s.right - (last[last.length - 1]?.right ?? 0);
    expect(Math.abs(before - after)).toBeLessThanOrEqual(2);
    expect(before).toBeGreaterThan(0);
  }
}

test("Browse keeps one grid per width in every section, a short last row centred (round eight, academy 9; round seven, academy 25; round six: 26, 27)", async ({ browser }) => {
  for (const [w, h] of [[1512, 900], [2560, 1300], [1280, 800], [768, 1024]] as const) {
    const { page, close } = await at(browser, w, h);
    for (const address of ["./#/browse", "./#/operator/browse"]) {
      await page.goto(address);
      await browseRowsFill(page);
    }
    // A count of one reads "1 flow".
    const units = await page.getByTestId("choice-grid").locator("a > span:first-child > span:first-child").evaluateAll((els) => els.map((e) => e.textContent?.trim() ?? ""));
    expect(units).toContain("1flow");
    expect(units).not.toContain("1flows");
    await close();
  }
});

test("search finds every word whole: “run 13” opens RUN-13 and never a flow that has “13” only inside another id (round six: 21)", async ({ page }) => {
  await page.goto("./#/search?q=run%2013");
  const ids = await page.locator("[data-testid=search-results] > li a > span:first-child").allTextContents();
  expect(ids[0]).toBe("RUN-13");
  for (const wrong of ["AST-07", "ID-03", "KIT-13", "VERD-03"]) expect(ids).not.toContain(wrong);
  // "run" inside "first-run" is never marked.
  const marks = await page.locator("[data-testid=search-results] mark").allTextContents();
  for (const m of marks) expect(m.toLowerCase()).toMatch(/^(run|runs|13)$/);
});

test("search results keep a reading measure and use a wide screen, with the path chip after the title (round six: 23)", async ({ browser }) => {
  const { page, close } = await at(browser, 1920, 1080);
  await page.goto("./#/search?q=passkey");
  const rows = await page.locator("[data-testid=search-results] > li").evaluateAll((els) => els.slice(0, 4).map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width), top: Math.round(r.top) }; }));
  // Two columns of rows, each no wider than a reading measure and its gutter.
  expect(new Set(rows.map((r) => r.x)).size).toBe(2);
  for (const r of rows) expect(r.w).toBeLessThanOrEqual(760);
  const first = page.locator("[data-testid=search-results] > li").first();
  const title = await first.locator("span.text-base").first().boundingBox();
  const chip = await first.locator("span.rounded-full").first().boundingBox();
  expect(Math.abs((chip?.y ?? 0) + (chip?.height ?? 0) / 2 - ((title?.y ?? 0) + (title?.height ?? 0) / 2))).toBeLessThan(8);
  await page.goto("./#/search?q=xylophone%20quantum");
  const card = await page.getByRole("main").getByTestId("no-match").boundingBox();
  expect(card?.width ?? 9999).toBeLessThanOrEqual(1400);
  await close();
});

test("on a phone the search icon opens search alone, with searches to try, and the menu is the menu (round six: 25)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./");
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "The Endgame Academy" });
  await expect(menu.getByRole("link", { name: "Learn", exact: true })).toBeVisible();
  await expect(menu.getByRole("combobox")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Search the academy" }).click();
  const sheet = page.getByRole("dialog", { name: "Search the academy" });
  await expect(sheet.getByTestId("search-try")).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Learn", exact: true })).toHaveCount(0);
  await sheet.getByRole("button", { name: "passkey" }).click();
  await expect(sheet.getByRole("option").first()).toBeVisible();
  await context.close();
});

test("the progress page's off buttons look lighter than the one that is on: a faint edge, no fill, muted words (round six: 29)", async ({ page }) => {
  await page.goto("./#/progress");
  const look = (name: string) =>
    page.getByRole(name === "Choose a file" ? "button" : "button", { name }).or(page.getByText(name, { exact: true })).first().evaluate((el) => {
      const cs = getComputedStyle(el);
      const lum = (c: string) => { const [r, g, b] = (c.match(/[\d.]+/g) ?? []).map(Number); return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0); };
      const alpha = (c: string) => { const m = c.match(/[\d.]+/g) ?? []; return m.length > 3 ? Number(m[3]) : 1; };
      return { bg: cs.backgroundColor, bgAlpha: alpha(cs.backgroundColor), border: lum(cs.borderTopColor), text: lum(cs.color), textAlpha: alpha(cs.color) };
    });
  const off = await look("Download a file");
  const on = await look("Choose a file");
  // No fill: the ground shows through.
  expect(off.bgAlpha).toBe(0);
  // Its edge and its words are lighter than the live control's.
  expect(off.border).toBeGreaterThan(on.border);
  expect(off.textAlpha < 1 || off.text > on.text).toBe(true);
});

test("Learn's card and the path page name the same start (round six: 31; round seven: 18)", async ({ page }) => {
  await page.goto("./#/learn");
  const card = page.locator("main ol > li", { has: page.getByText("Core", { exact: true }) }).first();
  // "Next: ID-08 …" and "after ID-01": the button on the path page opens the flow to learn first, after which the path's own goes on.
  const flowLine = card.getByTestId("next-flow");
  const named = ((await flowLine.locator("[data-start-id]").count()) ? await flowLine.locator("[data-start-id]").textContent() : await flowLine.locator("[data-next-id]").textContent())?.trim();
  expect(named).toMatch(/^[A-Z]{2,5}-\d{2}$/);
  await page.goto("./#/path/Core");
  await expect(page.getByRole("link", { name: new RegExp(`^(Begin|Continue) with ${named}$`) })).toBeVisible();
});

test("a path's next flow is said one way on Learn, the closing page and your progress (round eight, academy 7)", async ({ page }) => {
  const said: Record<string, string[]> = {};
  for (const address of ["./#/learn", "./#/finish", "./#/progress"]) {
    await page.goto(address);
    said[address] = await page.getByTestId("next-flow").evaluateAll((els) => els.map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim()));
  }
  expect(said["./#/learn"]?.length).toBe(4);
  expect(said["./#/finish"]).toEqual(said["./#/learn"]);
  expect(said["./#/progress"]).toEqual(said["./#/learn"]);
  // Each names its own path's next flow, not one shared prerequisite for every path.
  expect(new Set(said["./#/learn"]?.map((l) => l.match(/^Next: ([A-Z]+-\d+)/)?.[1])).size).toBe(4);
});

test("Learn's card feet and About's two columns start on one line (round six: 33, 34)", async ({ browser }) => {
  const { page, close } = await at(browser, 768, 1024);
  await page.goto("./#/learn");
  const foots = await page.locator("main ol > li > a > span:last-child").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(foots.length).toBe(4);
  // Two rows of two at 768: each row's feet on one line.
  expect(Math.abs((foots[0] ?? 0) - (foots[1] ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((foots[2] ?? 0) - (foots[3] ?? 0))).toBeLessThanOrEqual(1);
  const rings = await page.locator("main ol > li > a > span:last-child [role=img]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(Math.abs((rings[2] ?? 0) - (rings[3] ?? 0))).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1512, height: 900 });
  await page.goto("./#/about");
  const lead = await page.locator("main .grid > div > p").first().boundingBox();
  const coverage = await page.getByRole("heading", { name: "Coverage" }).boundingBox();
  expect(Math.abs((lead?.y ?? 0) - (coverage?.y ?? 99))).toBeLessThanOrEqual(6);
  await close();
});

test("the cover's columns end close together and its PDF pills are as wide as their words on a very wide screen (round six: 28)", async ({ browser }) => {
  for (const [w, h] of [[1512, 900], [2560, 1300]] as const) {
    const { page, close } = await at(browser, w, h);
    await page.goto("./");
    const hero = await page.locator("main section > div").first().boundingBox();
    const paths = await page.locator("main section > div").nth(1).boundingBox();
    // No band of nothing between the introduction and the paths, nor a column left short by more than a little under the other.
    expect((paths?.x ?? 0) - ((hero?.x ?? 0) + (hero?.width ?? 0)), `${w}`).toBeLessThanOrEqual(80);
    const gapTop = Math.abs((hero?.y ?? 0) - (paths?.y ?? 0));
    const gapFoot = Math.abs((hero?.y ?? 0) + (hero?.height ?? 0) - ((paths?.y ?? 0) + (paths?.height ?? 0)));
    expect(Math.abs(gapTop - gapFoot), `${w}`).toBeLessThanOrEqual(60);
    if (w === 2560) for (const pill of await page.locator("[data-testid=pdf-links] a").all()) expect((await pill.boundingBox())?.width ?? 999).toBeLessThanOrEqual(260);
    await close();
  }
});

test("the header's mark is drawn with the page, never an image that can fail on its own (round six: 1)", async ({ page }) => {
  await page.goto("./#/learn");
  await expect(page.locator("header").getByTestId("mark")).toBeVisible();
  expect(await page.locator("header img").count()).toBe(0);
});

test("a script that fails to load leaves the header and a way to try again, never a blank page (round six: 2)", async ({ page }) => {
  await page.route("**/assets/academy-data-*.js", (route) => route.abort());
  // The data script's failure is the point of this test: its console errors are expected.
  page.removeAllListeners("console");
  page.removeAllListeners("pageerror");
  await page.goto("./#/flow/TREE-03");
  await expect(page.locator("header")).toContainText("Endgame");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("did not finish loading", { timeout: 15_000 });
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  errors = [];
});

test("a code script that fails leaves a styled page: a 32–40 px mark, a sans face and the accent button, centred (round eight, academy 1, 2)", async ({ browser }) => {
  for (const [w, h] of [[375, 812], [1512, 900]] as const) {
    const { page, close } = await at(browser, w, h);
    await page.route("**/assets/index-*.js", (route) => route.abort());
    // The script's failure is the point of this test: its console errors are expected.
    page.removeAllListeners("console");
    page.removeAllListeners("pageerror");
    await page.goto("./#/flow/ID-01");
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("did not finish loading");
    const mark = await page.locator("header svg").boundingBox();
    expect(mark?.width, `the mark at ${w}`).toBeGreaterThanOrEqual(32);
    expect(mark?.width, `the mark at ${w}`).toBeLessThanOrEqual(40);
    const look = await alert.evaluate((card) => {
      const button = card.querySelector("button");
      const r = card.getBoundingClientRect();
      return { font: getComputedStyle(card).fontFamily, button: button ? getComputedStyle(button).backgroundColor : "", radius: button ? getComputedStyle(button).borderRadius : "", left: r.left, right: window.innerWidth - r.right, top: r.top, bottom: window.innerHeight - r.bottom };
    });
    expect(look.font).toMatch(/system-ui/);
    expect(look.font).not.toMatch(/Times/);
    expect(look.button).toBe(`rgb(${channels(roles.primary.DEFAULT).split(" ").join(", ")})`);
    expect(parseFloat(look.radius)).toBeGreaterThan(20);
    // Centred in what the header leaves, never floating at the top left of a wide window.
    expect(Math.abs(look.left - look.right), `left and right at ${w}`).toBeLessThanOrEqual(2);
    expect(look.top, `top at ${w}`).toBeGreaterThan(100);
    await close();
  }
  errors = [];
});

test("on a touch screen an id in running text has a 44 px hit area, and a placeholder is a monospace token (round six: 14, 19)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./#/flow/ID-02");
  // An id the flow's own words name (set by Inline), not the player's "Learn first" row.
  const link = page.locator("main a.relative.font-mono").first();
  await expect(link).toBeAttached();
  const hit = await link.evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const at = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("a") === el;
    return { up: at(cx, cy - 20), down: at(cx, cy + 20), left: at(cx - 21, cy), right: at(cx + 21, cy) };
  });
  expect(hit).toEqual({ up: true, down: true, left: true, right: true });
  const v = page.locator("main var").first();
  if (await v.count()) expect(await v.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/mono|Menlo|Consolas|Courier/i);
  await context.close();
});

test("a path starts with a “Learn first” it still lacks, never past it, and every place names that start (round seven, academy 18)", async ({ browser }) => {
  const { page, close } = await at(browser, 1280, 800);
  await page.goto("./#/path/Core");
  const start = page.getByTestId("path-start");
  const id = (await start.textContent())?.match(/[A-Z]{2,5}-\d{2}/)?.[0] ?? "";
  // The path's own first flow needs it first: the button opens the prerequisite, not the flow past it.
  const prerequisite = await page.evaluate((startId) => {
    const data = (window as unknown as { __academyData: { content: { tracks: { level: string; flows: string[] }[]; flows: { id: string; learnFirst: string[]; level: string }[] } } }).__academyData.content;
    const first = data.flows.find((f) => f.id === data.tracks.find((t) => t.level === "Core")?.flows[0]);
    return { first: first?.id, needs: first?.learnFirst ?? [], level: data.flows.find((f) => f.id === startId)?.level };
  }, id);
  expect(id).not.toBe(prerequisite.first);
  expect(prerequisite.level).not.toBe("Core");
  await expect(start).toHaveAttribute("href", `#/flow/${id}`);
  // One row is tinted, and it is the one the button opens.
  const tinted = page.locator("main ol [data-next]");
  await expect(tinted).toHaveCount(1);
  await expect(tinted).toContainText(id);
  // The Learn card names the path's own next flow and, after it, the prerequisite the button opens.
  await page.goto("./#/learn");
  const card = page.locator("main ol > li", { has: page.getByText("Core", { exact: true }) }).first();
  await expect(card.getByTestId("next-flow").locator("[data-next-id]")).toHaveText(prerequisite.first ?? "");
  await expect(card.getByTestId("next-flow").locator("[data-start-id]")).toHaveText(id);
  await close();
});

test("on a phone a path's rows give the title the row's width, its marks on a line above it (round seven, academy 16, 17)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./#/path/Core");
  const rows = await page.locator("main ol.divide-y > li > a").evaluateAll((els) =>
    els.slice(0, 6).map((a) => {
      const r = a.getBoundingClientRect();
      const title = a.querySelector("span.text-base")?.getBoundingClientRect();
      const label = a.querySelector("[data-testid=learn-first-label]");
      return { titleIndent: (title?.left ?? 999) - r.left, labelOnTitleLine: !!label && label.getBoundingClientRect().width > 0 && Math.abs(label.getBoundingClientRect().top - (title?.top ?? 0)) < 4 };
    }),
  );
  expect(rows.length).toBe(6);
  for (const r of rows) {
    expect(r.titleIndent).toBeLessThanOrEqual(20);
    expect(r.labelOnTitleLine).toBe(false);
  }
  await context.close();
});

test("a finished path's card says it in two whole lines, never a line broken into ragged columns (round seven, academy 30)", async ({ browser }) => {
  const { page, close } = await at(browser, 1280, 800);
  await withProgress(page);
  await page.goto("./#/progress");
  const done = page.getByTestId("path-complete");
  await expect(done.first()).toBeVisible();
  const lines = await done.first().locator("p").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))));
  expect(lines).toEqual([1, 1]);
  await close();
});

test("the cover's introduction and its paths leave no empty gutter between them on a wide screen (round eight, academy 4, 5)", async ({ browser }) => {
  for (const [w, h] of [[1920, 1080], [2560, 1300]] as const) {
    const { page, close } = await at(browser, w, h);
    await page.goto("./");
    const gap = await page.evaluate(() => {
      const h1 = document.querySelector("main h1")?.closest("div");
      const lead = h1?.querySelector("p");
      const paths = [...document.querySelectorAll("main h2")].find((e) => e.textContent?.startsWith("Four paths"))?.parentElement;
      return { gap: (paths?.getBoundingClientRect().left ?? 0) - (lead?.getBoundingClientRect().right ?? 0) };
    });
    expect(gap.gap, `at ${w}`).toBeLessThanOrEqual(140);
    // "Not started" sits on its path's own line, beside the count, never at the row's far end.
    const notStarted = await page.getByTestId("not-started").evaluateAll((els) => els.map((e) => {
      const count = e.previousElementSibling?.getBoundingClientRect();
      return Math.round(e.getBoundingClientRect().left - (count?.right ?? 0));
    }));
    expect(notStarted.length).toBe(4);
    for (const d of notStarted) expect(d).toBeLessThanOrEqual(12);
    await close();
  }
});

test("on a phone the header's way back names its flow; Progress's lede is every page's; its tiles say what they count (round eight, academy 14, 35, 36)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./");
  await withProgress(page);
  await expect(page.getByTestId("header-resume")).toContainText(/[A-Z]{2,5}-\d{2}/);
  await context.close();
  const { page: wide, close } = await at(browser, 1512, 900);
  const lede = async (address: string) => {
    await wide.goto(address);
    return wide.locator("main h1").first().locator("xpath=../following-sibling::p[1]").evaluate((e) => getComputedStyle(e).fontSize);
  };
  expect(await lede("./#/browse")).toBe(await lede("./#/progress"));
  await expect(wide.getByTestId("overall")).not.toContainText("Started");
  await expect(wide.getByTestId("overall")).toContainText("In progress");
  await close();
});

test("on a touch screen a link in a sentence, and one standing alone, is 44 px to press (round eight, academy 19)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  for (const [address, name] of [["./#/about", "your progress"], ["./#/learn", "Browse every flow"], ["./", /^All \d+ flows on/]] as const) {
    await page.goto(address);
    const link = page.getByRole("link", { name }).first();
    await link.scrollIntoViewIfNeeded();
    const hit = await link.evaluate((a) => {
      const r = a.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const at = (y: number) => a.contains(document.elementFromPoint(x, y));
      return { up: at(r.top + r.height / 2 - 21), down: at(r.top + r.height / 2 + 21) };
    });
    expect(hit, address).toEqual({ up: true, down: true });
  }
  await context.close();
});

test("the share band is two cards that hold what they show, on the cover and the closing page (round seven, academy 20, 32, 33)", async ({ browser }) => {
  for (const [w, h] of [[1280, 800], [1920, 1080], [2560, 1300]] as const) {
    const { page, close } = await at(browser, w, h);
    for (const address of ["./", "./#/finish"]) {
      await page.goto(address);
      const cards = await page.getByTestId("share-band").locator(":scope > section").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          // How far its content reaches across it: no wide empty band inside a card.
          const right = Math.max(...[...el.querySelectorAll("p, a, button, svg")].map((c) => c.getBoundingClientRect().right));
          return { top: Math.round(r.top), height: Math.round(r.height), width: r.width, used: (right - r.left) / r.width };
        }),
      );
      expect(cards.length, `${address} ${w}`).toBe(2);
      // The two cards are one shape (round eight, academy 3): an eyebrow, then a heading, from the card's top — never a lone line centred in a slab.
      const shape = await page.getByTestId("share-band").locator(":scope > section").evaluateAll((els) =>
        els.map((el) => {
          const eyebrow = el.querySelector("p.uppercase");
          return { eyebrow: !!eyebrow, heading: !!eyebrow?.nextElementSibling?.className.includes("font-display"), inset: Math.round((eyebrow?.getBoundingClientRect().top ?? 0) - el.getBoundingClientRect().top), width: Math.round(el.getBoundingClientRect().width) };
        }),
      );
      for (const c of shape) expect(c, `${address} ${w}`).toMatchObject({ eyebrow: true, heading: true });
      if (address === "./" || w < 1536) {
        expect(Math.abs((shape[0]?.inset ?? 0) - (shape[1]?.inset ?? 0)), `${address} ${w}`).toBeLessThanOrEqual(24);
        expect(Math.abs((shape[0]?.width ?? 0) - (shape[1]?.width ?? 0)), `${address} ${w}`).toBeLessThanOrEqual(1);
      }
      // Side by side; the closing page sets the band beside its header on a very wide screen, its cards one over the other.
      if (address === "./" || w < 1536) expect(cards[0]?.top, `${address} ${w}`).toBe(cards[1]?.top);
      for (const c of cards) expect(c.used, `${address} ${w}`).toBeGreaterThan(0.5);
    }
    await close();
  }
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./#/finish");
  const widths = await page.locator("main a").filter({ hasText: /^(Choose another path|Open the live demo)$/ }).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  expect(widths.length).toBe(2);
  expect(widths[0]).toBe(widths[1]);
  // The address keeps to one line on a phone (23).
  const address = page.getByTestId("share-card").locator("p.font-mono");
  expect(await address.evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)))).toBe(1);
  await context.close();
});
