import { expect, test, type Page } from "@playwright/test";

/**
 * The app page's layout at every size, in the built demo (the apps visual lane): nothing scrolls
 * sideways even with long names; the address breaks only after a "/"; "Open the app" is the primary
 * button only when the app can be used; "Save" sits on its field's row; every dashboard tile has its
 * "Take off" at its top right and a single number is a short tile; the settings' chosen card is
 * unmistakable; a full dashboard opens short; and where the page column itself is wide (a container query, so beside the
 * docked conversation as well as with the pane collapsed) the page uses a second column.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";
const SIZES = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1300 },
  { width: 812, height: 375 },
] as const;

type Demo = { endgameDemo: { settled: (ms: number) => Promise<void> } };

async function open(page: Page, scenario: string, persona = "owner") {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await page.goto(`${SUB}?scenario=${scenario}&persona=${persona}&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as Partial<Demo>).endgameDemo);
  await page.evaluate(() => (window as unknown as Demo).endgameDemo.settled(6000));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The cards rise into place as the page opens (RISE): measure where they settle, not where a busy machine catches them
  // on the way. Only animations that end are waited on; a live dot's pulse never does.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => undefined))));
  return problems;
}

/** Opens every folded section, as a person reading the whole page on a phone would. */
async function openFolds(page: Page) {
  const rows = page.locator("[data-fold] > button[aria-expanded=false]");
  for (let n = await rows.count(); n > 0; n = await rows.count()) await rows.first().click();
}

async function noSideways(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "the page scrolls sideways").toBeLessThanOrEqual(cw);
}

for (const size of SIZES) {
  test.describe(`the app page at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size, hasTouch: size.width < 1024, isMobile: size.width < 640 || size.height < 500 });

    test("long names never push the page sideways, and the address is one line", async ({ page }) => {
      const problems = await open(page, "app-long-names");
      await openFolds(page);
      await noSideways(page);
      const address = page.getByTestId("app-address");
      await expect(address.getByRole("button", { name: "Copy the address" })).toBeVisible();
      // Every part between slashes is drawn on one line (its rectangles share one top).
      const split = await address
        .locator("p")
        .first()
        .locator("span.whitespace-nowrap")
        .evaluateAll((parts) => parts.filter((p) => new Set([...p.getClientRects()].map((r) => Math.round(r.top))).size > 1).map((p) => p.textContent));
      expect(split, "a part of the address broke mid-word").toEqual([]);
      // Only the host gives way: every part after it is drawn whole, so two addresses are told apart by what differs (small 12);
      // it wraps only after a "/", at most onto a second line.
      const lines = await address.locator("p").first().evaluate((p) => new Set([...p.querySelectorAll("span.whitespace-nowrap")].flatMap((s) => [...s.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)))).size);
      expect(lines, "the address runs past two lines").toBeLessThanOrEqual(2);
      const cutPath = await address.locator("p").first().locator("span.whitespace-nowrap").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
      expect(cutPath, "a part of the address after its host is cut").toBe(0);
      expect(problems).toEqual([]);
    });

    test("\"Open the app\" is primary only when the app can be used", async ({ page }) => {
      await open(page, "app-busy");
      await expect(page.getByRole("link", { name: "Open the app" })).toHaveClass(/bg-primary/);
      await expect(page.getByTestId("open-note")).toHaveCount(0);
      await open(page, "app-not-published");
      await expect(page.getByRole("link", { name: "Open the app" })).not.toHaveClass(/bg-primary/);
      await expect(page.getByTestId("open-note")).toContainText("Nothing is published yet");
    });

    test("every dashboard tile has \"Take off\" at its top right, and a single number is a short tile", async ({ page }) => {
      await open(page, "app-busy");
      await openFolds(page);
      // The tiles themselves, not the rows of an answer's own table inside one.
      const tiles = page.getByRole("list", { name: "Kept questions" }).locator(":scope > li");
      const n = await tiles.count();
      expect(n).toBeGreaterThan(1);
      for (let i = 0; i < n; i++) {
        const tile = await tiles.nth(i).boundingBox();
        const off = await tiles.nth(i).getByRole("button", { name: /^Take off “/ }).boundingBox();
        expect(tile && off).toBeTruthy();
        if (!tile || !off) continue;
        expect(off.y - tile.y, "Take off is not at the tile's top").toBeLessThan(32);
        expect(tile.x + tile.width - (off.x + off.width), "Take off is not at the tile's right").toBeLessThan(24);
      }
      const number = await tiles.filter({ hasText: "5,920" }).boundingBox();
      const table = await tiles.filter({ has: page.locator("[data-table]") }).boundingBox();
      expect((number?.height ?? 0) < (table?.height ?? 0), "the number tile is stretched to the table's height").toBe(true);
      // The first row of tiles starts on one line.
      if (size.width >= 1280 && size.height >= 500) {
        const tops = await tiles.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        expect(Math.abs((tops[0] ?? 0) - Math.min(...tops))).toBeLessThanOrEqual(1);
      }
    });

    test("the settings' chosen card is unmistakable, and \"Save\" sits on its field's row", async ({ page }) => {
      await open(page, "app-asleep");
      await openFolds(page);
      for (const legend of ["Running", "Who can open it"]) {
        const set = page.locator("fieldset").filter({ has: page.locator("legend", { hasText: legend }) });
        await expect(set.locator("label[data-chosen]")).toHaveCount(1);
        await expect(set.locator("label[data-chosen]")).toHaveClass(/border-primary/);
      }
      const field = page.getByLabel("Sleeps after this many idle minutes");
      const save = page.getByRole("form", { name: "Idle minutes before it sleeps" }).getByRole("button", { name: "Save" });
      // Both measured in one frame: the page may still be scrolling to the fold just opened at its foot.
      await expect(save).toBeVisible();
      const off = await field.evaluate((f, s) => {
        const a = f.getBoundingClientRect();
        const b = (s as HTMLElement).getBoundingClientRect();
        return Math.abs(a.top + a.height / 2 - (b.top + b.height / 2));
      }, await save.elementHandle());
      expect(off, "Save is not on its field's row").toBeLessThanOrEqual(2);
    });

    test("every chart a tile draws shows its marks: bars in the accent with their value at the end, a line over its grid", async ({ page }) => {
      await open(page, "app-busy");
      await openFolds(page);
      const list = page.getByRole("list", { name: "Kept questions" });
      const bars = list.locator("[data-share]");
      expect(await bars.count()).toBeGreaterThan(3);
      for (const bar of await bars.all()) {
        const look = await bar.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const value = el.nextElementSibling?.getBoundingClientRect();
          const tile = el.closest("li")?.getBoundingClientRect();
          return { w: r.width, h: r.height, bg: getComputedStyle(el).backgroundColor, gap: value ? value.left - r.right : -1, valueEnd: value?.right ?? 0, tileEnd: tile?.right ?? 0 };
        });
        expect(look.w, "a bar is drawn").toBeGreaterThan(8);
        expect(look.h).toBeGreaterThan(8);
        expect(look.bg, "a bar is in the accent").toBe("rgb(47, 91, 255)");
        expect(look.gap, "its value sits at the bar's end").toBeLessThanOrEqual(12);
        expect(look.valueEnd, "its value stays inside the tile").toBeLessThanOrEqual(look.tileEnd);
      }
      const line = list.locator("li").filter({ has: page.locator("polyline") });
      expect(await line.locator("[data-tick]").count()).toBeGreaterThanOrEqual(3);
      expect(await line.locator("svg line").count()).toBeGreaterThanOrEqual(3);
      expect(await line.locator("[data-point]").count()).toBeGreaterThanOrEqual(5);
      // The days along the bottom never run into each other, and stay inside the tile.
      const days = await line.locator("[data-xlabel]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right })));
      expect(days.length).toBeGreaterThanOrEqual(2);
      days.forEach((day, i) => {
        if (i > 0) expect(day.l, "two days overlap").toBeGreaterThanOrEqual((days[i - 1]?.r ?? 0) + 4);
      });
      const tile = await line.boundingBox();
      if (tile) expect(days[days.length - 1]?.r ?? 0).toBeLessThanOrEqual(tile.x + tile.width);
      await noSideways(page);
    });

    test("the figure tiles' captions are never cut", async ({ page }) => {
      for (const scenario of ["app-busy", "app-paused", "app-crashed", "app-not-published"]) {
        await open(page, scenario);
        const cut = await page
          .getByRole("region", { name: "Today" })
          .locator("span.truncate")
          .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        expect(cut, `${scenario}: a caption is cut`).toEqual([]);
      }
    });

    test("\"Also at\" opens the other address on its own line under the first", async ({ page }) => {
      await open(page, "app-busy");
      const address = page.getByTestId("app-address");
      await address.getByRole("button", { name: "Also at" }).click();
      const first = await address.locator("p").first().boundingBox();
      const other = await page.getByTestId("also-at").boundingBox();
      expect(first && other).toBeTruthy();
      if (first && other) {
        expect(other.y, "the other address is under the first").toBeGreaterThanOrEqual(first.y + first.height - 1);
        expect(Math.abs(other.x - first.x), "both start at one edge").toBeLessThanOrEqual(1);
      }
    });

    test("a full dashboard opens short", async ({ page }) => {
      await open(page, "dashboard-full");
      await openFolds(page);
      const list = page.getByRole("list", { name: "Kept questions" });
      await expect(list.locator(":scope > li")).toHaveCount(6);
      await page.getByRole("button", { name: /^Show all \d+ questions$/ }).click();
      await expect(list.locator(":scope > li")).toHaveCount(30);
      await noSideways(page);
    });

    test("the two ways to act on it sit side by side exactly where the page column is medium (48rem), whatever the window", async ({ page }) => {
      await open(page, "app-busy");
      await openFolds(page);
      const room = await page.locator("main").evaluate((m) => {
        const cs = getComputedStyle(m);
        return m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      });
      const change = await page.getByTestId("change-request").boundingBox();
      const ask = await page.getByRole("region", { name: "Asking about this app" }).boundingBox();
      expect(change && ask).toBeTruthy();
      if (change && ask) {
        const beside = Math.abs(change.y - ask.y) <= 1 && ask.x > change.x + change.width;
        expect(beside, `the page column is ${room}px`).toBe(room >= 768);
      }
    });
  });
}

test("at 1920 with the conversation collapsed to its rail the page has the room, and uses a second column", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  // The pane's state is remembered per person; start this one collapsed.
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      return String(key).startsWith("endgame.dock") ? JSON.stringify({ wide: false, collapsed: true }) : get.call(this, key);
    };
  });
  await open(page, "app-busy");
  await expect(page.locator("[data-dock=collapsed]")).toHaveCount(1);
  const change = await page.getByTestId("change-request").boundingBox();
  const ask = await page.getByRole("region", { name: "Asking about this app" }).boundingBox();
  expect(change && ask && Math.abs(change.y - ask.y) <= 1 && ask.x > change.x + change.width, "Change and Ask are side by side").toBe(true);
});

/**
 * The demo's hosted app is drawn with the app kit's header (src/appkit/sdk-web/src/ui/layout.tsx): on a phone two rows —
 * the app's name beside a 44px avatar button whose menu holds the person's name, e-mail and "Sign out" — and nothing wider
 * than the screen; on a desktop one row with the name and "Sign out" in it.
 */
test.describe("the hosted app's header, as the kit draws it", () => {
  for (const size of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
    test(`at ${size.width}×${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, "app-busy");
      await page.getByRole("link", { name: "Open the app" }).click();
      const header = page.locator("[data-slot=app-header]");
      await expect(header).toBeVisible();
      await noSideways(page);
      const signOut = header.getByRole("link", { name: "Sign out" });
      if (size.width < 640) {
        const avatar = header.getByRole("button", { name: "Your account" });
        const box = await avatar.boundingBox();
        expect(box && box.width >= 44 && box.height >= 44, "the avatar is a 44px target").toBe(true);
        await expect(signOut.first()).toBeHidden();
        await avatar.click();
        const menu = page.getByTestId("user-menu");
        await expect(menu).toBeVisible();
        await expect(menu).toContainText("@");
        await expect(menu.getByRole("link", { name: "Sign out" })).toBeVisible();
        const name = await header.getByTestId("nav-home").boundingBox();
        expect(name && box && Math.abs(name.y + name.height / 2 - (box.y + box.height / 2)) <= 2, "the name and the avatar share the first row").toBe(true);
      } else {
        await expect(signOut.first()).toBeVisible();
        await expect(header.getByRole("button", { name: "Your account" })).toBeHidden();
      }
    });
  }
});

/**
 * Round five (the work lane): how it runs and who can open it are cards in the page's own two stacks, not a 370 px side
 * panel beside a page running on 1,900 px past it (console-desktop 13); the two stacks end near each other, and the page
 * uses its width (real-stack 42); a crashed or paused app's remedy under its title (console-small 30).
 */
for (const size of [{ width: 1920, height: 1080 }, { width: 2560, height: 1300 }] as const) {
  test(`at ${size.width} the settings are wide cards in the page, and its two stacks end together`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const scenario of ["app-busy", "app-crashed", "app-not-published"]) {
      await open(page, scenario);
      await expect(page.locator("[data-side-panel]"), scenario).toHaveCount(0);
      const settings = await page.getByTestId("app-settings").boundingBox();
      expect(settings?.width ?? 0, `${scenario}: the settings column`).toBeGreaterThanOrEqual(440);
      const room = await page.locator("main").evaluate((m) => {
        const cs = getComputedStyle(m);
        return m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      });
      const sections = page.getByTestId("app-sections");
      expect(((await sections.boundingBox())?.width ?? 0) / room, `${scenario}: the sections leave the page's width empty`).toBeGreaterThan(0.97);
      // Two fixed columns, every section in the same one on every app (desktop 16): History and Secrets left, What it uses right.
      const columnOf = (title: string) => sections.locator("[data-app-column]").filter({ has: page.getByRole("heading", { name: title, exact: true }) }).first().getAttribute("data-app-column");
      expect(await columnOf("History"), `${scenario}: History`).toBe("left");
      expect(await columnOf("Secrets"), `${scenario}: Secrets`).toBe("left");
      expect(await columnOf("What it uses"), `${scenario}: What it uses`).toBe("right");
      const ends = await sections.locator("[data-app-column]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
      expect(ends).toHaveLength(2);
      expect(Math.abs((ends[0] ?? 0) - (ends[1] ?? 0)), `${scenario}: the stacks end this far apart`).toBeLessThanOrEqual(400);
    }
  });
}

// v17 polish: beside the docked conversation at 1280 the page column is about 800 px, and the sections ran as one 3,400 px
// column. From `page-medium` they are the page's two fixed stacks, with the pane open or collapsed to its rail.
for (const size of [{ width: 1280, height: 800 }, { width: 1512, height: 900 }] as const) {
  for (const pane of ["open", "collapsed"] as const) {
    test(`at ${size.width} with the conversation ${pane}, the sections are two stacks side by side`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, "app-crashed");
      if (pane === "collapsed") {
        await page.getByRole("button", { name: "Collapse the pane" }).click();
        await expect(page.getByRole("button", { name: "Collapse the pane" })).toHaveCount(0);
      }
      const boxes = await page.getByTestId("app-sections").locator("[data-app-column]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right, top: r.top, width: r.width })));
      expect(boxes).toHaveLength(2);
      const [left, right] = boxes;
      expect(left && right && right.left > left.right, "the two stacks sit side by side").toBe(true);
      expect(Math.abs((left?.top ?? 0) - (right?.top ?? 1)), "their tops are level").toBeLessThanOrEqual(1);
      expect(Math.min(left?.width ?? 0, right?.width ?? 0), "each stack is wide enough for its cards").toBeGreaterThanOrEqual(340);
    });
  }
}

test("at 2560 the two stacks of sections sit side by side, their tops level, every card the width of its stack", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1300 });
  await open(page, "app-busy");
  const columns = await page.getByTestId("app-sections").locator("[data-app-column] > *").evaluateAll((els) => {
    const cols = new Map<string, { left: number; right: number; top: number; widths: number[] }>();
    for (const e of els) {
      const r = e.getBoundingClientRect();
      const c = e.parentElement?.getAttribute("data-app-column") ?? "0";
      const was = cols.get(c) ?? { left: r.left, right: r.right, top: r.top, widths: [] };
      const card = e.firstElementChild?.getBoundingClientRect().width ?? 0;
      cols.set(c, { left: Math.min(was.left, r.left), right: Math.max(was.right, r.right), top: Math.min(was.top, r.top), widths: [...was.widths, card] });
    }
    return [...cols.values()].sort((a, b) => a.left - b.left);
  });
  const [a, b] = columns;
  expect(a && b).toBeTruthy();
  if (!a || !b) return;
  expect(Math.abs(a.top - b.top), "the stacks' tops").toBeLessThanOrEqual(1);
  expect(b.left).toBeGreaterThan(a.right);
  for (const col of [a, b]) for (const w of col.widths) expect(Math.abs(w - (col.right - col.left)), "a card narrower than its stack").toBeLessThanOrEqual(1);
  // Every version's title has a line of its own: never squeezed into a sliver beside who made it (real-stack 42).
  const titles = await page.getByRole("list", { name: "Versions" }).locator("li > div > span:first-child").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  expect(titles.length).toBeGreaterThan(1);
  for (const w of titles) expect(w).toBeGreaterThan(300);
});

for (const size of [{ width: 375, height: 812 }, { width: 1512, height: 900 }] as const) {
  test(`at ${size.width} a crashed or paused app leads with its problem and its remedy, above "Open the app"`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const [scenario, action] of [["app-crashed", "Rebuild and restart"], ["app-paused", "Raise the budget"]] as const) {
      await open(page, scenario);
      const remedy = page.getByRole(scenario === "app-paused" ? "link" : "button", { name: action });
      await expect(remedy, scenario).toBeInViewport();
      const r = await remedy.boundingBox();
      const o = await page.getByRole("link", { name: "Open the app" }).boundingBox();
      // On a phone the remedy comes first; on a desktop "Open the app" sits in the title row, the remedy right under it (desktop 14).
      if (size.width < 640) expect(r && o && r.y < o.y, `${scenario}: the remedy is not above "Open the app"`).toBe(true);
      else await expect(page.locator("[data-app-title-row]").getByRole("link", { name: "Open the app" })).toBeVisible();
      // Its current version is not "Live" while the app is down or paused (console-small 31).
      await openFolds(page);
      await expect(page.getByRole("list", { name: "Versions" }).getByText("Live", { exact: true })).toHaveCount(0);
      await expect(page.getByRole("list", { name: "Versions" }).getByText("Current version")).toHaveCount(1);
    }
  });
}

// Round six.
test("four kept questions are two columns of two, never three columns with a hole under two of them (desktop 16)", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await open(page, "app-busy");
  await page.getByRole("button", { name: "Collapse the pane" }).click().catch(() => undefined);
  const tiles = page.getByRole("list", { name: "Kept questions" }).locator(":scope > li");
  const n = await tiles.count();
  const lefts = new Set((await tiles.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)))));
  if (n === 4) expect(lefts.size, "four tiles over three columns").toBe(2);
});

test("in technical mode the health tile's caption is whole: the probe's long words are said under the tiles (desktop 15)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "app-busy");
  await page.getByRole("button", { name: "Technical", exact: true }).first().click();
  await expect(page.getByTestId("health-summary")).toBeVisible();
  const cut = await page.getByRole("region", { name: "Today" }).locator("*").evaluateAll((els) => els.filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(cut).toEqual([]);
});

// Round seven: one order on every app page, and "Open the app" in the title row (desktop 14, 15, 16).
for (const width of [1512, 1920, 2560]) {
  test(`at ${width} every app page has one order and "Open the app" at the title row's right`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    for (const scenario of ["app-busy", "app-asleep", "app-never-measured"]) {
      await open(page, scenario);
      const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
      const button = await page.getByRole("link", { name: "Open the app" }).boundingBox();
      expect(button && h1 && Math.abs(button.y - h1.y) < h1.height && button.x > h1.x + h1.width, `${scenario}: "Open the app" is not in the title row`).toBe(true);
      // The dashboard follows the figures and comes before the sections, kept or not.
      const dashboard = await page.getByRole("heading", { name: "Dashboard" }).boundingBox();
      const sections = await page.getByTestId("app-sections").boundingBox();
      expect(dashboard && sections && dashboard.y < sections.y, `${scenario}: the dashboard is not before the sections`).toBe(true);
      // Nothing loose between the figures and the sections: every child of the page column is a card or a known row.
      const loose = await page.locator("main").evaluate((m) => {
        const col = m.querySelector("[data-testid='app-sections']")?.parentElement;
        return [...(col?.children ?? [])].filter((c) => c.tagName === "P" && !(c as HTMLElement).className.includes("border")).map((c) => c.textContent);
      });
      expect(loose, `${scenario}: a loose sentence between the figures and the sections`).toEqual([]);
    }
  });
}

// Round nine: an app being built says so on its own page, with the progress home shows and the way to the work (small 13).
test("an app being built shows its build's progress and Watch the work, as home does", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${SUB}?scenario=default&persona=owner#/apps/5d85a580-ffb6-42e7-ad51-807e6a8ab911`);
  await page.waitForFunction(() => !!(window as unknown as Partial<Demo>).endgameDemo);
  await page.evaluate(() => (window as unknown as Demo).endgameDemo.settled(6000));
  const note = page.getByTestId("being-built");
  await expect(note).toBeVisible();
  await expect(note).toContainText(/step \d of 6/);
  await expect(note.getByRole("link", { name: "Watch the work" })).toHaveAttribute("href", /\/runs\//);
  const [box, line] = [await note.boundingBox(), await note.locator("span").last().boundingBox()];
  if (!box || !line) throw new Error("the note is not drawn");
  expect(line.width / box.width, "the note's words are squeezed").toBeGreaterThan(0.6);
});

test("an app built on an older shared service is rebuilt only when its owner asks", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await open(page, "app-update-available")).toEqual([]);
  const card = page.getByTestId("update-available");
  await expect(card).toContainText("Sign-in has a new version");
  await expect(card).toContainText("It is never rebuilt by itself.");
  // The estimate first; nothing starts until it is confirmed.
  await card.getByRole("button", { name: "Rebuild with the update" }).click();
  await expect(card.getByText(/^Rebuild Court booking\? Estimated /)).toBeVisible();
  await card.getByRole("button", { name: "Rebuild it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Rebuild: on the newest Sign-in/ })).toBeVisible();
});
