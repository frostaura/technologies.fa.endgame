import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The home page and Manage at desktop and tablet sizes, in the built demo: what the visual reviews
 * found broken stays fixed. The org chart is a masonry (no column ends with a hole under a short
 * division, every column's first division starts on one line), its wires end at their last project,
 * the shortcut row is one line that never wraps, the graph views stay inside their card, and Manage is two
 * panes from 1024 up.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

async function open(page: Page, scenario: string, route?: string, persona = "owner") {
  await page.goto(`${SUB}?scenario=${scenario}&persona=${persona}&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  if (route) await page.evaluate((r) => (window as unknown as { endgameDemo: { goto: (a: { route: string }) => Promise<void> } }).endgameDemo.goto({ route: r }), route);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
}

/**
 * What the visual reviews found broken in the graph views stays fixed: nothing in the panel reaches
 * past its card, no word is cut short (an element whose text overflows it) or set under 14 px, and
 * the key shows exactly the marks drawn below it.
 */
async function graphHolds(page: Page, tab: string) {
  const r = await page.evaluate(() => {
    const panel = document.querySelector("#chart-panel") as HTMLElement;
    const edge = panel.getBoundingClientRect();
    const out: string[] = [];
    const cut: string[] = [];
    const small: string[] = [];
    for (const el of panel.querySelectorAll<HTMLElement>("*")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || el.closest(".sr-only")) continue;
      const text = (el.textContent ?? "").slice(0, 30);
      // The data-flow matrix narrower than its least width scrolls sideways inside its card (real-stack R8 #11): what lies past
      // the card's edge in that scroller is reached by scrolling, not cut, and the scroller itself is no cut word.
      const scrolled = el.closest("[data-scrolls]");
      if (!scrolled && (b.right > edge.right + 1 || b.left < edge.left - 1)) out.push(`${el.tagName}: ${text}`);
      if (!el.hasAttribute("data-scrolls") && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") cut.push(text);
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim());
      if (own && parseFloat(getComputedStyle(el).fontSize) < 14) small.push(`${text} (${getComputedStyle(el).fontSize})`);
    }
    const key = panel.querySelector("ul[aria-label='Key']");
    const marks = (els: Element[]) => [...new Set(els.map((m) => m.getAttribute("data-mark")))].sort();
    const all = [...panel.querySelectorAll("[data-mark]")];
    return { out, cut, small, key: marks(all.filter((m) => key?.contains(m))), body: marks(all.filter((m) => !key?.contains(m))) };
  });
  expect(r.out, `${tab}: past its card`).toEqual([]);
  expect(r.cut, `${tab}: cut short`).toEqual([]);
  expect(r.small, `${tab}: text under 14 px`).toEqual([]);
  expect(r.key, `${tab}: the key does not match the marks drawn`).toEqual(r.body);
}

/** A division's project grid: every row's cards start on one line, and none is stretched past its own content. */
async function rowsOf(grid: Locator) {
  return grid.evaluate((g) => {
    const across = Number((g as HTMLElement).dataset.projectColumns ?? 1);
    const cards = [...g.children] as HTMLElement[];
    const ragged: string[] = [];
    for (let i = 0; i < cards.length; i += across) {
      const tops = cards.slice(i, i + across).map((c) => Math.round(c.getBoundingClientRect().top));
      if (new Set(tops).size > 1) ragged.push(`row ${i / across + 1}: ${tops.join(", ")}`);
    }
    const stretched = cards.filter((a) => a.getBoundingClientRect().bottom - (a.lastElementChild?.getBoundingClientRect().bottom ?? 0) > 40).length;
    return { ragged, stretched };
  });
}

async function noSideways(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "the page scrolls sideways").toBeLessThanOrEqual(cw);
}

for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1920, 1080],
  [2560, 1300],
] as const) {
  test.describe(`home at ${width}`, () => {
    test.use({ viewport: { width, height } });

    test("the chart's columns start level, each division hangs under the shortest, and its wire ends at its last project", async ({ page }) => {
      await open(page, "default", "/");
      await noSideways(page);
      const chart = page.getByRole("region", { name: "Organisation chart" });
      await expect(chart).toBeVisible();
      // The columns settle once every division is measured (and a live build may grow one): wait for them to start level.
      const layout = () =>
        chart.locator("[data-chart-item]").evaluateAll((els) => {
          const cols = new Map<string, { top: number; bottom: number }[]>();
          for (const e of els) {
            const r = e.getBoundingClientRect();
            const c = e.getAttribute("data-column") ?? "0";
            cols.set(c, [...(cols.get(c) ?? []), { top: r.top, bottom: r.bottom }].sort((a, b) => a.top - b.top));
          }
          return [...cols.values()];
        });
      await expect.poll(async () => new Set((await layout()).map((c) => Math.round(c[0]?.top ?? 0))).size, { message: "column tops differ" }).toBe(1);
      // Masonry: when a column's last division was placed, that column was the shortest, so it starts no lower than any other column ends.
      const columns = await layout();
      for (const [i, col] of columns.entries()) {
        const last = col[col.length - 1];
        if (col.length < 2 || !last) continue;
        const others = columns.filter((_, k) => k !== i).map((c) => c[c.length - 1]?.bottom ?? 0);
        expect(last.top - 24, "a division waited under a column that was not the shortest").toBeLessThanOrEqual(Math.min(...others) + 1);
      }
      // No two divisions overlap.
      for (const col of columns) for (let k = 1; k < col.length; k++) expect((col[k]?.top ?? 0) + 1, "two divisions overlap").toBeGreaterThanOrEqual(col[k - 1]?.bottom ?? 0);
      // Each division's wire: one node per branch, and the last branch's wire ends at its node.
      // Read in one pass: the live build places its project while the page is read, and the chart may re-flow between two reads.
      const wires = await chart.locator("ol[aria-label^='In ']").evaluateAll((lists) =>
        lists.map((list) => {
          const items = [...list.children].filter((c) => c.tagName === "LI");
          const last = items[items.length - 1];
          const wire = last?.querySelector("[data-wire]")?.getBoundingClientRect();
          const node = last?.querySelector("[data-node]")?.getBoundingClientRect();
          return { nodes: items.filter((li) => li.querySelector(":scope > [data-node]")).length, branches: items.length, wire: wire?.bottom ?? 0, node: node ? node.top + node.height / 2 : 0 };
        }),
      );
      for (const w of wires) {
        expect(w.nodes).toBe(w.branches);
        expect(Math.abs(w.wire - w.node), "the wire runs past its last project").toBeLessThanOrEqual(2);
      }
      // Archived divisions are folded away after the chart, not left in its columns.
      await expect(chart.locator("[data-archived]")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Archived \(1\)/ })).toBeVisible();
    });

    test("the shortcut row is one line, and what does not fit is under More", async ({ page }) => {
      await open(page, "default", "/");
      const nav = page.getByRole("navigation", { name: "Manage" });
      const box = await nav.boundingBox();
      expect(box?.height ?? 0, "the shortcut row wrapped").toBeLessThanOrEqual(60);
      const shown = await nav.locator(":scope > a").count();
      const more = nav.getByRole("button", { name: "More" });
      if (shown < 8) {
        await more.click();
        await expect(page.locator("[data-more-menu] a")).toHaveCount(8 - shown);
      } else await expect(more).toHaveCount(0);
    });

    test("More opens above everything, whole on the screen, every item pressable (console-desktop 1, real-stack 1)", async ({ page }) => {
      await open(page, "default", "/");
      const more = page.getByRole("navigation", { name: "Manage" }).getByRole("button", { name: "More" });
      if ((await more.count()) === 0) return;
      // The bar part-way down the screen, as the reviewers had it, and then near its foot, where the list must open upward.
      for (const at of [0.55, 0.85]) {
        await more.evaluate((b, f) => window.scrollBy(0, b.getBoundingClientRect().top - window.innerHeight * f), at);
        await more.click();
        const items = page.locator("[data-more-menu] a");
        await expect(items.first()).toBeVisible();
        const r = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("[data-more-menu] a")].map((a) => {
            const b = a.getBoundingClientRect();
            const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            return { label: a.textContent, covered: !a.contains(hit), inView: b.top >= 0 && b.bottom <= window.innerHeight };
          }),
        );
        for (const i of r) {
          expect(i.covered, `${i.label} is painted over`).toBe(false);
          expect(i.inView, `${i.label} is off the screen`).toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(items.first()).toBeHidden();
      }
    });

    test("Add a division belongs to the chart, not to the two readings of it (console-desktop 11)", async ({ page }) => {
      await open(page, "default", "/");
      await expect(page.getByRole("link", { name: "Add a division" })).toBeVisible();
      for (const tab of ["Who works on what", "How data flows"]) {
        await page.getByRole("tab", { name: tab }).click();
        await expect(page.getByRole("link", { name: "Add a division" })).toHaveCount(0);
      }
    });

    test("neither graph view leaves its card, cuts a word while there is room, or sets text under 14 px", async ({ page }) => {
      for (const scenario of ["default", "messy-tree"]) {
        await open(page, scenario, "/");
        for (const tab of ["Who works on what", "How data flows"]) {
          await page.getByRole("tab", { name: tab }).click();
          await expect(page.getByRole("list", { name: "Key" })).toBeVisible();
          await noSideways(page);
          await graphHolds(page, tab);
        }
        // With the room, the data flow is a matrix of apps by services that fills the card's width.
        const table = page.getByRole("table", { name: "How data flows" });
        if (width >= 1920) await expect(table).toBeVisible();
        if (await table.isVisible()) {
          const fit = await page.evaluate(() => ({ panel: document.querySelector("#chart-panel")?.getBoundingClientRect().width ?? 0, table: document.querySelector("table[aria-label='How data flows']")?.getBoundingClientRect().width ?? 0 }));
          expect(fit.table, "the matrix leaves its card half empty").toBeGreaterThanOrEqual(fit.panel - 4);
        }
      }
    });

    test("the chart takes the columns its width holds, or fewer that end together, and its first row is the organisation's order (console-desktop 3, 5; r6 1)", async ({ page }) => {
      for (const scenario of ["quiet", "messy-tree", "default"]) {
        await open(page, scenario, "/");
        const r = await page.evaluate(() => {
          const grid = document.querySelector<HTMLElement>("section[aria-label='Organisation chart'] [data-columns]");
          const items = [...document.querySelectorAll<HTMLElement>("section[aria-label='Organisation chart'] [data-chart-item]")];
          const names = items.map((i) => i.querySelector("[data-division-name]")?.textContent ?? "");
          const firstRow = items.filter((i) => Math.abs(i.getBoundingClientRect().top - (items[0]?.getBoundingClientRect().top ?? 0)) < 2).sort((x, y) => x.getBoundingClientRect().left - y.getBoundingClientRect().left);
          return { columns: Number(grid?.dataset.columns ?? 1), width: grid?.clientWidth ?? 0, count: items.length, names, firstRow: firstRow.map((i) => i.querySelector("[data-division-name]")?.textContent ?? "") };
        });
        // Round seven changed the rule: as many columns as fit, or fewer — down to half of them — where fewer leave far less
        // empty under the short ones (desktop 1, real-stack 20: 700+ px holes). The count is still decided from the width and the
        // divisions' shape, never a drifting height, and the first row is still the organisation's order.
        const fit = Math.max(1, Math.min(4, r.count, Math.floor((r.width + 24) / (384 + 24))));
        expect(r.columns, `${scenario}: more columns than the width holds`).toBeLessThanOrEqual(fit);
        expect(r.columns, `${scenario}: fewer than half the columns the width holds`).toBeGreaterThanOrEqual(Math.ceil(fit / 2));
        expect(r.firstRow, `${scenario}: the first row is out of order`).toEqual(r.names.slice(0, r.columns));
      }
    });

    test("an app tile's figures sit level and together, its tags are one line, nothing in it is cut, and Open the app keeps one place (console-desktop 2)", async ({ page }) => {
      await open(page, "quiet", "/");
      await expect(page.locator("[data-app-open] a").first()).toBeVisible();
      const r = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("ul[aria-label^='Apps in'] > li")].map((tile) => {
          const values = [...tile.querySelectorAll<HTMLElement>("[data-stat-value]")].map((v) => v.getBoundingClientRect());
          const cut = [...tile.querySelectorAll<HTMLElement>("*")].filter((el) => !el.closest("[data-chip-line], .sr-only") && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible" && (el.textContent ?? "").trim()).map((el) => el.textContent);
          const line = tile.querySelector<HTMLElement>("[data-chip-line]");
          const chips = [...(line?.querySelectorAll<HTMLElement>(":scope > span") ?? [])].filter((c) => c.offsetWidth > 0).map((c) => Math.round(c.getBoundingClientRect().top));
          const open = tile.querySelector<HTMLElement>("[data-app-open] a")?.getBoundingClientRect();
          const box = tile.getBoundingClientRect();
          return { tops: values.map((v) => Math.round(v.top)), apart: values.length === 2 ? Math.round((values[1]?.left ?? 0) - (values[0]?.left ?? 0)) : 0, cut, chips, left: open ? Math.round(open.left - box.left) : null, href: tile.querySelector("[data-app-open] a")?.getAttribute("href") ?? null };
        }),
      );
      expect(r.length).toBeGreaterThan(0);
      for (const t of r) {
        expect(new Set(t.tops).size, `figures not level: ${t.tops.join(", ")}`).toBe(1);
        expect(t.apart, "the two figures sit far apart").toBeLessThanOrEqual(200);
        expect(t.cut, "a word in an app tile is cut").toEqual([]);
        expect(new Set(t.chips).size, "the tags wrap onto a second line").toBeLessThanOrEqual(1);
      }
      const placed = r.filter((t) => t.left !== null);
      expect(placed.length).toBeGreaterThan(0);
      expect(new Set(placed.map((t) => t.left)).size, "Open the app moves within its tile").toBe(1);
      // It opens the app itself, at its own address — never the app's page in the console.
      for (const t of placed) expect(t.href ?? "").toMatch(/^https:\/\//);
    });

    test("the hero says each count once, its figures level and grouped", async ({ page }) => {
      await open(page, "messy-tree", "/");
      const hero = page.getByRole("region", { name: "Organisation", exact: true });
      await expect(hero).not.toContainText(/\d+ projects? ·/);
      const tops = await hero.locator("[data-org-figures] [data-stat-value]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(tops).toHaveLength(5);
      expect(new Set(tops).size, `figure values ${tops.join(", ")}`).toBe(1);
      // One group of equal columns between the name and "New idea" (console-desktop 7 asked them to share the row rather than
      // leave a screen of white before the button); still a group, never five numbers strewn across a 2560 banner (desktop 6).
      const lefts = await hero.locator("[data-org-figures] [data-stat-value]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
      for (let i = 1; i < lefts.length; i++) expect((lefts[i] ?? 0) - (lefts[i - 1] ?? 0), "two figures sit far apart").toBeLessThanOrEqual(340);
    });

    test("the banner says the level selected, with its own figures (console-desktop 4)", async ({ page }) => {
      await open(page, "default", "/");
      await page.locator("[data-division-header] button").first().click();
      const hero = page.getByRole("region", { name: "Organisation", exact: true });
      await expect(hero.getByRole("heading", { level: 1 })).toHaveText("Technologies");
      await expect(hero).toContainText("Division in Northwind");
      await hero.getByRole("button", { name: "Back to Northwind" }).click();
      await expect(hero.getByRole("heading", { level: 1 })).toHaveText("Northwind");
    });

    test("a paused app's reason is said once", async ({ page }) => {
      await open(page, "budget-spent", "/");
      const card = page.getByRole("article", { name: "Stock Counter" });
      await expect(card).toBeVisible();
      expect(((await card.textContent()) ?? "").match(/Paused: /g)?.length ?? 0).toBe(1);
    });

    test("Manage is two panes, the outline's names whole", async ({ page }) => {
      await open(page, "default", "/tree?scope=northwind%2Ftechnologies");
      await noSideways(page);
      const outline = await page.getByRole("navigation", { name: "Every part of the organisation" }).boundingBox();
      const part = await page.getByRole("region", { name: "Division: Technologies" }).boundingBox();
      expect(outline && part, "both panes are drawn").toBeTruthy();
      expect((part?.x ?? 0) - ((outline?.x ?? 0) + (outline?.width ?? 0)), "the part is not beside the outline").toBeGreaterThan(0);
      expect(Math.abs((part?.y ?? 0) - (outline?.y ?? 0))).toBeLessThanOrEqual(2);
      // The page's right edge is the part's: no third column beside it.
      const right = await page.evaluate(() => document.querySelector("main")?.getBoundingClientRect().right ?? innerWidth);
      expect(right - ((part?.x ?? 0) + (part?.width ?? 0))).toBeLessThanOrEqual(80);
      const cut = await page
        .getByRole("navigation", { name: "Every part of the organisation" })
        .locator("button span.break-words")
        .evaluateAll((spans) => spans.filter((s) => s.scrollWidth > s.clientWidth + 1).length);
      expect(cut).toBe(0);
    });
  });
}

test.describe("Manage on a portrait tablet", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test("is two panes, the part chosen beside the outline (console-small 35)", async ({ page }) => {
    await open(page, "default", "/tree?scope=northwind%2Ftechnologies");
    await noSideways(page);
    const outline = await page.getByRole("navigation", { name: "Every part of the organisation" }).boundingBox();
    const part = await page.getByRole("region", { name: "Division: Technologies" }).boundingBox();
    expect((part?.x ?? 0) - ((outline?.x ?? 0) + (outline?.width ?? 0))).toBeGreaterThan(0);
    expect(Math.abs((part?.y ?? 0) - (outline?.y ?? 0))).toBeLessThanOrEqual(2);
  });
});

test.describe("home on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("a long division name is whole on a phone, four lines at most, and never broken inside a word (console-small 12, small 3)", async ({ page }) => {
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      await open(page, "messy-tree", "/");
      const names = await page.locator("[data-division-name]").evaluateAll((els) =>
        els.map((e) => ({ text: e.textContent ?? "", lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), widest: Math.max(...(e.textContent ?? "").split(/\s+/).map((w) => { const r = document.createRange(); const span = document.createElement("span"); span.textContent = w; span.style.font = getComputedStyle(e).font; span.style.whiteSpace = "nowrap"; document.body.appendChild(span); const width = span.getBoundingClientRect().width; span.remove(); r.detach(); return width; })), box: e.getBoundingClientRect().width })),
      );
      for (const n of names.filter((x) => x.box > 0)) {
        expect(n.lines, `${n.text} at ${width}`).toBeLessThanOrEqual(width < 375 ? 5 : 4);
        expect(n.widest, `${n.text} breaks inside a word at ${width}`).toBeLessThanOrEqual(n.box + 1);
      }
      // "Technologies and the club's own digital services" is read whole, never cut to "Technologies and the…".
      const tech = page.locator("[data-division-name]").filter({ hasText: "Technologies" }).first();
      expect(await tech.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), `the long name is cut at ${width}`).toBe(true);
      // Its meta line stays clear of the Manage mark beside it.
      const meta = await tech.evaluate((e) => (e.previousElementSibling as HTMLElement).getBoundingClientRect().right);
      const mark = await page.getByRole("link", { name: /^Manage Technologies/ }).boundingBox();
      expect(meta, `the meta line runs under the Manage mark at ${width}`).toBeLessThanOrEqual((mark?.x ?? 0) + 1);
    }
  });

  test("the banner's figures are three and three, none left alone on a row and no hole under Apps (console-small 5, final review small 1)", async ({ page }) => {
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 812 });
      await open(page, "default", "/");
      const tops = await page.locator("[data-org-figures] [data-stat-value]").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => Math.round(e.getBoundingClientRect().top)));
      const rows = [...new Set(tops)].map((t) => tops.filter((x) => x === t).length);
      expect(rows, `at ${width}`).toEqual([3, 3]);
      await expect(page.locator("[data-org-figures]")).toContainText("Working");
    }
  });

  test("on a phone the data flow is one list whose marks stand in one column (small 5)", async ({ page }) => {
    await open(page, "default", "/");
    await page.getByRole("tab", { name: /^(How data flows|Data flow)$/ }).first().click();
    await expect(page.locator("[data-flow-line]").first()).toBeVisible();
    const lefts = await page.locator("[data-flow-line] > :last-child [data-mark]").evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().left)))]);
    expect(lefts.length, "the marks land at more than one place").toBe(1);
  });

  test("the Archived row lines up with the division rows: the same tile slot and the same trailing chevron column (small 2)", async ({ page }) => {
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 812 });
      await open(page, "default", "/");
      const r = await page.evaluate(() => {
        const head = document.querySelector<HTMLElement>("[data-division-header]");
        const name = head?.querySelector<HTMLElement>("[data-division-name]");
        const chevron = head?.querySelector<HTMLElement>("button[aria-expanded] svg");
        const row = document.querySelector<HTMLElement>("[data-fold-tile]");
        const title = row?.querySelector<HTMLElement>(".font-display");
        const mark = [...(row?.querySelectorAll<SVGElement>("svg[data-fold-chevron]") ?? [])].find((c) => c.getBoundingClientRect().width > 0);
        return { name: name?.getBoundingClientRect().left ?? 0, title: title?.getBoundingClientRect().left ?? 0, chevron: chevron?.getBoundingClientRect().right ?? 0, mark: mark?.getBoundingClientRect().right ?? 0 };
      });
      expect(Math.abs(r.title - r.name), `the Archived title starts off the division names at ${width}`).toBeLessThanOrEqual(2);
      expect(Math.abs(r.mark - r.chevron), `the Archived chevron is off the division chevrons at ${width}`).toBeLessThanOrEqual(2);
    }
  });

  test("choosing a graph view brings it into view (console-small 16)", async ({ page }) => {
    await open(page, "default", "/");
    await page.getByRole("tab", { name: "Who works on what" }).click();
    await expect.poll(async () => (await page.getByRole("tablist", { name: "View" }).boundingBox())?.y ?? 9999, { message: "the view's tabs stay far down the screen" }).toBeLessThan(200);
  });

  test("Manage names the part, and its address breaks only after a slash (console-small 25, 26)", async ({ page }) => {
    // The app: a project or a division is opened at no address of its own, so it shows none (real-stack 8 #35); an app shows
    // where people open it, a long address that must still break only after a "/".
    await open(page, "default", "/tree?scope=northwind%2Ftechnologies%2Fcourt-booking%2Fweb");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Manage Court booking");
    const broken = await page.getByText(/^Its address:/).evaluate((el) => {
      const r = document.createRange();
      const lines = new Map<number, string>();
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode())
        for (let i = 0; i < (n.textContent ?? "").length; i++) {
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const top = Math.round(r.getBoundingClientRect().top);
          lines.set(top, (lines.get(top) ?? "") + (n.textContent ?? "")[i]);
        }
      return [...lines.values()];
    });
    for (const line of broken.slice(0, -1)) expect(line.trim(), `the address breaks inside a word: ${broken.join(" | ")}`).toMatch(/\/$|:$/);
  });

  test("the More sheet's pages are not drawn again at the top level; a division gets its own folded row", async ({ page }) => {
    await open(page, "default", "/");
    await noSideways(page);
    await expect(page.getByRole("navigation", { name: "Manage" })).toBeHidden();
    await page.getByRole("button", { name: /Technologies/ }).first().click();
    await expect(page.getByRole("button", { name: /^Pages for Technologies/ })).toBeVisible();
  });

  test("the graph views are cards, whole on the screen, marked as the key marks them, with thumb-sized links", async ({ page }) => {
    for (const scenario of ["default", "messy-tree"]) {
      await open(page, scenario, "/");
      for (const tab of ["Who works on what", "How data flows"]) {
        await page.getByRole("tab", { name: tab }).click();
        const list = page.getByRole("list", { name: tab });
        await expect(list).toBeVisible();
        await noSideways(page);
        await graphHolds(page, tab);
        for (const link of (await list.getByRole("link").all()).slice(0, 12)) expect((await link.boundingBox())?.height ?? 0, "a link under 44 px").toBeGreaterThanOrEqual(44);
      }
    }
  });
});

for (const [width, height] of [
  [768, 1024],
  [812, 375],
] as const) {
  test.describe(`the graph views at ${width}×${height}, by touch`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test("stay inside their card, whole, with thumb-sized links", async ({ page }) => {
      await open(page, "messy-tree", "/");
      for (const tab of ["Who works on what", "How data flows"]) {
        await page.getByRole("tab", { name: new RegExp(`^(${tab}|Who works|Data flow)$`) }).first().click();
        await expect(page.getByRole("list", { name: "Key" })).toBeVisible();
        await noSideways(page);
        await graphHolds(page, tab);
        for (const link of (await page.locator("#chart-panel a").all()).slice(0, 12)) expect((await link.boundingBox())?.height ?? 0, "a link under 44 px").toBeGreaterThanOrEqual(44);
      }
    });
  });
}

// Round six: the banner, the bell, the notifications and the System page. Round seven: the banner's figures are one compact
// group by the name, not spread a screen apart (desktop 4), and its month figure says it is spending (desktop 3).
for (const [width, height] of [[1280, 800], [1512, 900], [1920, 1080], [2560, 1300]] as const) {
  test(`at ${width} the banner's figures spread evenly across the card, labelled as what they are, under its header row (desktop 1, 3, 4)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "default");
    const figures = await page.locator("[data-org-figures] [data-stat-value]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => ({ left: b.left, right: b.right })));
    const lefts = figures.map((f) => f.left);
    const gaps = lefts.slice(1).map((l, i) => l - (lefts[i] ?? 0));
    expect(Math.max(...gaps) - Math.min(...gaps), "the figures are not evenly spread").toBeLessThan(4);
    // Round nine (desktop 8 #8): the figures spread across the room the card gives them, never a compact group over 35–55%
    // of empty card — the band takes what the people beside it leave, and the figures share it evenly.
    const band = page.locator("[data-org-figures]");
    const [bandBox, cardBox] = [await band.boundingBox(), await page.getByRole("region", { name: "Organisation", exact: true }).boundingBox()];
    expect((bandBox?.width ?? 0) / (cardBox?.width ?? 1), "the figures are held to part of the card").toBeGreaterThan(0.5);
    expect((lefts.at(-1) ?? 0) - (lefts[0] ?? 0), "the figures bunch at the band's left").toBeGreaterThan(0.6 * (bandBox?.width ?? 0));
    await expect(band.getByText("Spent this month")).toBeVisible();
    // "New idea" is the card's header row's, at its right: above the figures, never a row of its own or adrift (desktop 1).
    const button = await page.locator("[data-new-idea]").boundingBox();
    const card = await page.getByRole("region", { name: "Organisation", exact: true }).boundingBox();
    const name = await page.getByRole("heading", { level: 1 }).boundingBox();
    expect(button && name && button.y < name.y + name.height, "New idea is not on the name's row").toBe(true);
    expect(button && card && card.x + card.width - (button.x + button.width), "New idea is not at the card's right").toBeLessThan(48);
    const row = await band.boundingBox();
    expect(button && row && button.y + button.height <= row.y + 1, "New idea sits beside or under the figures").toBe(true);
    await expect(band.getByText("Credits", { exact: true })).toHaveCount(0);
  });

  test(`at ${width} the chart's columns end together and its projects are never stretched (desktop 1, 2, real-stack 20)`, async ({ page }) => {
    test.skip(width < 1920, "the chart's balance is held where it has the room");
    await page.setViewportSize({ width, height });
    await open(page, "default", "/");
    const chart = page.getByRole("region", { name: "Organisation chart" });
    const ends = () =>
      chart.locator("[data-chart-item]").evaluateAll((els) => {
        const cols = new Map<string, number>();
        for (const e of els) cols.set(e.getAttribute("data-column") ?? "0", Math.max(cols.get(e.getAttribute("data-column") ?? "0") ?? 0, e.getBoundingClientRect().bottom));
        return [...cols.values()];
      });
    // The reviewers measured 700–780 px under the short columns; balanced, the columns end within a project card of each other.
    await expect.poll(async () => { const e = await ends(); return Math.max(...e) - Math.min(...e); }, { message: "a column ends far above the others" }).toBeLessThan(320);
    // Side by side, a division's projects sit in rows that start level, in reading order (real-stack R8 #6), and each card
    // ends with its own content (no dead band at its foot).
    for (const grid of await chart.locator("[data-project-columns]").all()) {
      const r = await rowsOf(grid);
      expect(r.ragged, "a row's project cards start at different heights").toEqual([]);
      expect(r.stretched, "a project card is stretched past its content").toBe(0);
    }
    // One card width on one grid: a lone project keeps its column, never twice its siblings' width (desktop 8).
    const widths = await chart.locator("article").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)).filter((w) => w > 0));
    expect(Math.max(...widths) - Math.min(...widths), "project cards differ in width").toBeLessThanOrEqual(2);
  });
}

test("home's spent this month is the Credits page's, figure for figure (console-desktop 7 #37)", async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 900 });
  await open(page, "default");
  // The banner's figure, read by its label, and the Credits hero's: one rule (`treeSpendShown`), one figure.
  const figure = (scope: string, label: RegExp) =>
    page.locator(`${scope} [data-stat-label]`).filter({ hasText: label }).first().locator("xpath=..").locator("[data-stat-value]").first().innerText();
  const home = await figure("[data-org-figures]", /spent this month/i);
  await page.evaluate(() => (window as unknown as { endgameDemo: { goto: (a: { route: string }) => Promise<void> } }).endgameDemo.goto({ route: "/credits" }));
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
  const credits = await figure("section[aria-label=Balance]", /spent this month/i);
  expect(home.trim()).not.toBe("");
  expect(home.trim(), "home and Credits disagree on the month's spending").toBe(credits.trim());
});

test("a Viewer is offered no New idea, and is told what waits rather than that it needs them (console-small 11)", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "default", undefined, "viewer");
  await expect(page.getByRole("link", { name: "New idea" })).toHaveCount(0);
  await expect(page.getByText(/things? (is|are) waiting/)).toBeVisible();
});

for (const [width, height] of [[1512, 900], [375, 812]] as const) {
  test(`at ${width} the bell's count sits on its corner, never over half of it or above it (real-stack r4 2)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "default");
    const r = await page.locator("[data-bell-count]:visible").first().evaluate((badge) => {
      const bell = badge.parentElement?.querySelector("svg")?.getBoundingClientRect();
      const b = badge.getBoundingClientRect();
      return bell ? { over: Math.max(0, Math.min(b.right, bell.right) - Math.max(b.left, bell.left)) * Math.max(0, Math.min(b.bottom, bell.bottom) - Math.max(b.top, bell.top)), bell: bell.width * bell.height, above: bell.top - b.top, h: b.height } : null;
    });
    expect(r).not.toBeNull();
    const { over = 1, bell = 1, above = 99, h = 0 } = r ?? {};
    expect(over / bell, "the count covers too much of the bell").toBeLessThan(0.25);
    expect(above, "the count floats above the bell").toBeLessThanOrEqual(h / 2);
  });
}

test("at 1920 a notice's title runs its row's width, not a reading measure cut with an ellipsis (desktop 22)", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await open(page, "default", "/notifications");
  const title = page.locator("li[data-notification]").filter({ hasText: "Allergen labels" }).getByRole("link").first();
  await expect(title).toHaveText(/use-by\.$/);
});

test("at 2560 a notice's tags, time and action sit under its title, and the title runs the width its words are held to (desktop 7, 10, 22)", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1300 });
  await open(page, "default", "/notifications");
  const rows = page.locator("main li[data-notification]");
  const r = await rows.evaluateAll((els) =>
    els.map((li) => {
      const card = li.getBoundingClientRect();
      const times = [...li.querySelectorAll("time")].filter((t) => (t as HTMLElement).offsetParent);
      const titleEl = li.querySelector("a");
      const title = titleEl?.getBoundingClientRect();
      // Desktop 22: on the widest column a notice's words and what ends them are held to one width (the token `notice`), so
      // "Mark read" stays by its words; the title runs that width, and that width is the notice's, not squeezed under it.
      const held = titleEl?.parentElement?.getBoundingClientRect();
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const inner = card.width - 2 * rem * 1.25;
      const tag = li.querySelector("[class*='rounded']")?.getBoundingClientRect();
      const line = li.querySelector("p")?.getBoundingClientRect();
      const time = times[0]?.getBoundingClientRect();
      return {
        // Its time and its tags never stand a screen from its words: they are the line under them, from the title's left.
        apart: time && title ? time.left - title.left : 0,
        under: time && title ? time.top >= title.bottom - 1 : false,
        titleWidth: title && held ? title.width / held.width : 0,
        heldWidth: held ? held.width / Math.min(inner, 48 * rem) : 0,
        tagLeft: tag && title ? Math.abs(tag.left - title.left) : 0,
        titleToLine: title && line ? Math.round(line.top - title.bottom) : null,
      };
    }),
  );
  for (const x of r) {
    expect(x.under, "the time is not under the title").toBe(true);
    expect(x.apart, "the time stands far from the title's words").toBeLessThan(700);
    expect(x.titleWidth, "the title does not take the width its words are held to").toBeGreaterThan(0.8);
    expect(x.heldWidth, "the notice's words are squeezed narrower than the width they are held to").toBeGreaterThan(0.9);
  }
  const gaps = new Set(r.map((x) => x.titleToLine).filter((g): g is number => g !== null));
  expect(Math.max(...gaps) - Math.min(...gaps), "titles sit at different distances from their lines").toBeLessThanOrEqual(2);
});

test("at 320 a notice's time is on its tags' line, so its title keeps the width (console-small 36)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, "default", "/notifications");
  const row = page.locator("li[data-notification]").first();
  const title = await row.getByRole("link").first().boundingBox();
  const time = await row.locator("time:visible").first().boundingBox();
  expect((time?.y ?? 0), "the time sits beside the title").toBeGreaterThan((title?.y ?? 0) + (title?.height ?? 0) - 1);
  expect(title?.width ?? 0).toBeGreaterThan(220);
});

test("the System page says what each part does, in one shape and balanced columns at every width (desktop 29, real-stack 40)", async ({ page }) => {
  for (const [width, columns] of [[768, 1], [1280, 2], [1920, 3], [2560, 3]] as const) {
    await page.setViewportSize({ width, height: 1080 });
    await open(page, "status-unhealthy", "/system");
    const parts = page.getByRole("list", { name: "Parts" }).locator("li");
    await expect(parts).toHaveCount(8);
    await expect(parts.first()).toContainText("Down");
    const boxes = await parts.evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      const tag = (e.lastElementChild as HTMLElement).getBoundingClientRect();
      const words = (e.firstElementChild as HTMLElement).getBoundingClientRect();
      return { left: Math.round(r.left), width: Math.round(r.width), tagBeside: tag.left >= words.right - 1 && Math.abs(tag.top + tag.height / 2 - (words.top + words.height / 2)) < 12 };
    }));
    // Every part is its words with its tag beside them, never stacked under them on one width and not the next.
    expect(boxes.every((b) => b.tagBeside), `${width}: a tag left its words' line`).toBe(true);
    // The columns are equal, and no part runs across the card as an orphan row.
    expect(new Set(boxes.map((b) => b.left)).size, `${width}: columns`).toBeLessThanOrEqual(columns);
    expect(new Set(boxes.map((b) => b.width)).size, `${width}: one width`).toBe(1);
  }
});

for (const [width, height] of [
  [320, 640],
  [375, 812],
  [390, 844],
] as const) {
  for (const scenario of ["status-unhealthy", "status-no-services"]) {
    test(`at ${width} the System headline keeps the card's width, its tag above it (small 37, real 38) — ${scenario}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, scenario, "/system");
      const card = page.getByRole("region", { name: "Whether Endgame is working" });
      const head = card.getByRole("heading", { level: 2 });
      const tag = card.locator("[data-verdict-head] > :last-child");
      const [c, h, t] = await Promise.all([card.boundingBox(), head.boundingBox(), tag.boundingBox()]);
      if (!c || !h || !t) throw new Error("the System card is not drawn");
      expect(h.width / c.width, "the headline is squeezed beside its tag").toBeGreaterThanOrEqual(0.6);
      expect(t.y + t.height, "the tag sits above the headline, never beside it").toBeLessThanOrEqual(h.y + 1);
      const lines = await head.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines, "the headline wraps to more than two lines").toBeLessThanOrEqual(2);
    });
  }
}

// Real-stack R8 #1 and #6, held on the real stack's shape (one division of six one-app projects) as well as the default world:
// the page ends where its content does, the chevron of "Archived" sits by its words, and the project cards are rows.
for (const [width, height] of [[1920, 1080], [2560, 1300]] as const) {
  test(`at ${width} home ends where its content ends, its project rows start level, and Archived's chevron sits by its words (real-stack 1, 6; desktop 12)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const scenario of ["default", "one-division"]) {
      await open(page, scenario, "/");
      const r = await page.evaluate(() => {
        const main = document.querySelector("main") as HTMLElement;
        const last = [...main.children].filter((c) => c.getBoundingClientRect().height > 0).pop() as HTMLElement;
        const chart = document.querySelector("section[aria-label='Organisation chart']") as HTMLElement;
        const deepest = Math.max(...[...chart.querySelectorAll<HTMLElement>("article, [data-division-header]")].map((e) => e.getBoundingClientRect().bottom));
        return { gap: Math.round(main.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom), chartGap: Math.round(chart.getBoundingClientRect().bottom - deepest), scroll: document.documentElement.scrollHeight, bottom: Math.round(main.getBoundingClientRect().bottom + scrollY) };
      });
      expect(r.chartGap, `${scenario}: an empty band under the chart's last card`).toBeLessThanOrEqual(60);
      expect(r.gap, `${scenario}: an empty band under the page's content`).toBeLessThanOrEqual(80);
      expect(r.scroll - r.bottom, `${scenario}: the page scrolls past its content`).toBeLessThanOrEqual(2);
      for (const grid of await page.locator("[data-project-columns]").all()) expect((await rowsOf(grid)).ragged, `${scenario}: a ragged row`).toEqual([]);
      if (scenario === "default") {
        const gap = await page.evaluate(() => {
          const row = document.querySelector<HTMLElement>("[data-fold-tile]");
          const title = row?.querySelector<HTMLElement>(".font-display")?.getBoundingClientRect();
          const mark = [...(row?.querySelectorAll<SVGElement>("svg[data-fold-chevron]") ?? [])].find((c) => c.getBoundingClientRect().width > 0)?.getBoundingClientRect();
          return (mark?.left ?? 9999) - (title?.right ?? 0);
        });
        expect(gap, "Archived's chevron is far from its label").toBeLessThanOrEqual(16);
      }
    }
  });
}

test("at 1280 the real stack's data flow is ONE matrix of apps by services, scrolling inside its card, never a card per app (real-stack 11)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "one-division", "/");
  await page.getByRole("tab", { name: "How data flows" }).click();
  await expect(page.getByRole("table", { name: "How data flows" })).toBeVisible();
  await expect(page.locator("#chart-panel [data-row]")).toHaveCount(await page.locator("table[aria-label='How data flows'] tbody tr").count());
  await noSideways(page);
  await graphHolds(page, "How data flows");
});

test("Manage draws a project and its one same-named app as one row, the app's place named with what it is (real-stack 36)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "one-division", "/tree?scope=northwind%2Ftechnologies%2Fcompressor-service-log%2Fweb");
  const outline = page.getByRole("navigation", { name: "Every part of the organisation" });
  await expect(outline.getByRole("button", { name: /^Compressor Service Log/ })).toHaveCount(1);
  await expect(outline.getByRole("button", { name: /^Compressor Service Log/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("region", { name: "App: Compressor Service Log" })).toContainText("App in the Compressor Service Log project");
});
