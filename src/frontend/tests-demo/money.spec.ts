import { expect, test, type Page } from "@playwright/test";

/**
 * Credits, autonomy, notifications, AI assistants, the operator log, God mode, secrets and system
 * status at desktop widths, in the built demo: nothing scrolls sideways, siblings sit on one grid,
 * long lists stay short, and the shapes the visual reviews found broken stay fixed — the budget tree
 * as a dense table (console-desktop 50, real-stack 37), one stage-by-rule table with no rule said
 * twice (console-desktop 51–52), a feed grouped by day that opens short (real-stack 21), addresses
 * that break only at "/" (real-stack 40), a single-column operator log (real-stack 41), and God mode's
 * organisations on one grid with their figures aligned (console-desktop 58).
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

test.use({ viewport: { width: 1920, height: 1080 } });

async function open(page: Page, scenario: string, route?: string, persona = "owner", technical = false) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto(`${SUB}?scenario=${scenario}&persona=${persona}&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  if (route) await page.evaluate((r) => (window as unknown as { endgameDemo: { goto: (a: { route: string }) => Promise<void> } }).endgameDemo.goto({ route: r }), route);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
  if (technical) await page.getByRole("button", { name: "Technical" }).first().click();
  return problems;
}

async function noSideways(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "the page scrolls sideways").toBeLessThanOrEqual(cw);
}

const PAGES: { name: string; scenario: string; route?: string; persona?: string; technical?: boolean }[] = [
  { name: "credits", scenario: "default", route: "/credits" },
  { name: "autonomy", scenario: "default", route: "/autonomy?scope=northwind" },
  { name: "notifications", scenario: "default", route: "/notifications" },
  { name: "AI assistants", scenario: "default", route: "/assistants" },
  { name: "secrets", scenario: "default", route: "/secrets?scope=northwind/technologies/court-booking" },
  { name: "operator log", scenario: "s4-operator-log" },
  { name: "God mode", scenario: "god-mode", persona: "operator" },
  { name: "system status", scenario: "status-unhealthy", technical: true },
];

test.describe("the money and settings pages at desktop and tablet widths", () => {
  for (const width of [768, 1280, 1920, 2560]) {
    test(`nothing scrolls sideways at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      for (const p of PAGES) {
        const problems = await open(page, p.scenario, p.route, p.persona, p.technical);
        await expect(page.getByRole("heading", { level: 1 }).first(), p.name).toBeVisible();
        await noSideways(page);
        expect(problems, `${p.name}: page errors`).toEqual([]);
      }
    });
  }
});

test.describe("credits", () => {
  test("the budget tree is a dense table: one line a row, the action at its end, the cap note said once", async ({ page }) => {
    await open(page, "default", "/credits");
    const tree = page.getByRole("list", { name: "Budgets" });
    const rows = tree.locator(":scope > li");
    const n = await rows.count();
    expect(n).toBeGreaterThan(20);
    for (let i = 0; i < n; i++) {
      const row = rows.nth(i);
      const box = await row.boundingBox();
      expect(box?.height ?? 0, `row ${i} is too tall`).toBeLessThanOrEqual(64);
      // The action is on the row's own line, at its end.
      const action = row.getByRole("button", { name: /^(Set a cap on|Change the cap on) / });
      const a = await action.boundingBox();
      expect((a?.x ?? 0) + (a?.width ?? 0), `row ${i}'s action is not at its end`).toBeGreaterThan((box?.x ?? 0) + (box?.width ?? 0) - 40);
    }
    // "No cap here …" is a cell's name and a legend, never a sentence repeated on every row.
    await expect(tree.getByText(/No cap here/)).toHaveCount(0);
    await expect(page.getByText("no cap here or above it", { exact: false })).toHaveCount(1);
    // A division folds away what is in it.
    const before = n;
    await page.getByRole("button", { name: "Hide what is in Learning" }).click();
    expect(await rows.count()).toBeLessThan(before);
    await page.getByRole("button", { name: "Show what is in Learning" }).click();
    expect(await rows.count()).toBe(before);
  });

  test("at 1600 and wider the month's figures and the top-ups sit beside the tree, and no amount wraps", async ({ page }) => {
    await open(page, "default", "/credits");
    const tree = await page.getByRole("list", { name: "Budgets" }).boundingBox();
    const figures = await page.getByRole("region", { name: "How the month went" }).boundingBox();
    expect(figures?.x ?? 0).toBeGreaterThan((tree?.x ?? 0) + (tree?.width ?? 0));
    expect(Math.abs((figures?.y ?? 0) - (tree?.y ?? 0))).toBeLessThan(120);
    for (const amount of await page.getByRole("list", { name: "Top-ups made" }).getByText(/^\+/).all()) {
      expect((await amount.boundingBox())?.height ?? 99, "a top-up amount wraps").toBeLessThanOrEqual(26);
    }
  });
});

test.describe("autonomy", () => {
  test("one stage-by-rule table, each stage one row, no rule said twice", async ({ page }) => {
    await open(page, "default", "/autonomy?scope=northwind");
    const table = page.getByRole("list", { name: "Rules for each stage" });
    // Northwind sets rules for every stage and for Building: those two are rows, and the five with none of their own are one
    // line under them, never a row each of dashes (real-stack 44).
    const stages = table.locator(":scope > li[data-stage]");
    await expect(stages).toHaveCount(2);
    await expect(table.locator(":scope > li[data-quiet-stages]")).toContainText("Research");
    const lefts = new Set<number>();
    for (const stage of await stages.all()) lefts.add(Math.round((await stage.locator("h3").boundingBox())?.x ?? 0));
    expect(lefts.size, "the stages' names are not in one column").toBe(1);
    // Northwind's "every stage" rules refuse two different commands: one line says so, once.
    await expect(table.locator('[data-stage="all"]').getByText("Run commands and tests, limited")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1500);
  });

  test("each checkpoint's switch sits beside its title", async ({ page }) => {
    await open(page, "default", "/autonomy?scope=northwind");
    for (const name of ["Before work starts", "Before the plan is carried out", "Before anyone is hired"]) {
      const sw = await page.getByRole("switch", { name }).boundingBox();
      const title = await page.getByText(name, { exact: true }).boundingBox();
      expect((title?.x ?? 0) - ((sw?.x ?? 0) + (sw?.width ?? 0)), `${name}: switch far from its title`).toBeLessThan(40);
    }
  });

  test("the technical rule editor's examples show whole", async ({ page }) => {
    await open(page, "default", "/autonomy?scope=northwind", "owner", true);
    await page.locator('[data-stage="build"]').getByRole("button", { name: "Change" }).click();
    for (const input of await page.locator('[data-stage="build"] fieldset input').all()) {
      const fits = await input.evaluate((el) => {
        const field = el as HTMLInputElement;
        const probe = document.createElement("span");
        probe.style.font = getComputedStyle(field).font;
        probe.textContent = field.placeholder;
        document.body.appendChild(probe);
        const wide = probe.getBoundingClientRect().width;
        probe.remove();
        return wide <= field.clientWidth;
      });
      expect(fits, "a placeholder is cut").toBe(true);
    }
  });
});

test.describe("notifications", () => {
  test("grouped by day, unread marked one way, and the side card ends with its content", async ({ page }) => {
    await open(page, "default", "/notifications");
    const feed = page.getByRole("main").getByRole("list", { name: "Notifications" });
    await expect(feed.getByRole("heading", { name: "Today" })).toBeVisible();
    // Unread is a dot read as "Unread", never a "New" word, never a tinted card.
    await expect(feed.getByText("New", { exact: true })).toHaveCount(0);
    const fills = await feed.locator("li[data-notification]").evaluateAll((items) => new Set(items.map((li) => getComputedStyle(li).backgroundColor)).size);
    expect(fills).toBe(1);
    const card = await page.locator("[data-side-panel] > *").first().boundingBox();
    expect(card?.height ?? 0).toBeLessThan(500);
    // "Mark read" sits on its row's tag line, never alone between the time and the tags (real-stack 17).
    const row = feed.locator('li[data-notification][data-read="false"]').first();
    const button = await row.getByRole("button", { name: "Mark read" }).boundingBox();
    const tag = await row.locator("span.rounded-full.h-6").first().boundingBox();
    expect(Math.abs((button?.y ?? 0) + (button?.height ?? 0) / 2 - ((tag?.y ?? 99) + (tag?.height ?? 0) / 2))).toBeLessThanOrEqual(6);
  });
});

test.describe("AI assistants", () => {
  test("the key form has room, and an address breaks only after a slash", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, "default", "/assistants");
    const form = await page.getByRole("region", { name: "Make a key" }).boundingBox();
    expect(form?.width ?? 0).toBeGreaterThan(600);
    const lines = await page.getByRole("list", { name: "App addresses" }).locator("code").evaluateAll((codes) =>
      codes.map((code) => {
        // Every line the address is laid out on starts just after a "/" (or is its first).
        const range = document.createRange();
        range.selectNodeContents(code);
        const rects = [...range.getClientRects()];
        const tops = new Set(rects.map((r) => Math.round(r.top)));
        return { text: code.textContent ?? "", lines: tops.size, slashes: (code.textContent ?? "").split("/").length - 1 };
      }),
    );
    for (const l of lines) expect(l.lines, `${l.text} broke more often than it has slashes`).toBeLessThanOrEqual(l.slashes + 1);
  });
});

test.describe("the operator log", () => {
  test("one list, newest first, every time in the same place", async ({ page }) => {
    await open(page, "s4-operator-log");
    const log = page.getByRole("list", { name: "Operator log" });
    const times = await log.locator("time").evaluateAll((els) => els.map((t) => ({ x: Math.round(t.getBoundingClientRect().x), at: Date.parse(t.getAttribute("datetime") ?? "") })));
    expect(times.length).toBeGreaterThan(5);
    expect(new Set(times.map((t) => t.x)).size, "the times are not in one column").toBe(1);
    for (let i = 1; i < times.length; i++) expect(times[i]?.at ?? 0).toBeLessThanOrEqual(times[i - 1]?.at ?? 0);
  });
});

test.describe("God mode", () => {
  test("organisations on one grid, figures aligned, and a top-up opening breaks no other card", async ({ page }) => {
    await open(page, "god-mode", undefined, "operator");
    const cards = page.getByRole("list", { name: "Organisations" }).locator(":scope > li");
    const n = await cards.count();
    expect(n).toBeGreaterThan(2);
    const offsets = new Set<string>();
    const heights: number[] = [];
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      const box = await card.boundingBox();
      heights.push(box?.height ?? 0);
      const balance = await card.getByText("Balance", { exact: true }).boundingBox();
      offsets.add(`${Math.round(box?.x ?? 0)}:${Math.round((balance?.x ?? 0) - (box?.x ?? 0))}`);
      for (const value of await card.locator("dd.font-semibold").all()) expect((await value.boundingBox())?.height ?? 99, "a figure wraps").toBeLessThanOrEqual(26);
    }
    expect(offsets.size, "the cards' figures are not on one grid").toBe(1);
    await cards.nth(1).getByRole("button", { name: "Top up" }).click();
    for (let i = 0; i < n; i++) if (i !== 1) expect((await cards.nth(i).boundingBox())?.height).toBeCloseTo(heights[i] ?? 0, 0);
  });

  test("red is the band alone: the page beneath it is calm", async ({ page }) => {
    await open(page, "operator-no-organisation", undefined, "operator");
    const panel = page.getByRole("region", { name: "God mode" });
    await expect(panel).toBeVisible();
    const border = await panel.evaluate((el) => getComputedStyle(el).borderTopColor);
    const band = await page.locator("[data-god-mode]").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(border).not.toBe(band);
    await expect(panel.getByRole("region", { name: "Every organisation at a glance" })).toBeVisible();
  });
});

/** The texts that start a new line anywhere but just after `after`: each is walked a character at a time. */
async function breaksNotAfter(codes: ReturnType<Page["locator"]>, after: string) {
  return codes.evaluateAll((els, ch) =>
    els.flatMap((code) => {
      const bad: string[] = [];
      const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
      let prev: { top: number; ch: string } | null = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        for (let i = 0; i < text.length; i++) {
          const r = document.createRange();
          r.setStart(node, i);
          r.setEnd(node, i + 1);
          const top = Math.round(r.getBoundingClientRect().top);
          if (prev && top > prev.top + 2 && prev.ch !== ch) bad.push(code.textContent ?? "");
          prev = { top, ch: text[i] ?? "" };
        }
      }
      return bad;
    }),
  after);
}

/** Whether an element's text is cut: what it holds is wider than its box. */
async function cut(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent ?? ""));
}

test.describe("round three", () => {
  // One shape, each part drawn once (the row draws its time in two places and shows one): where the page is wide the time
  // is on the title's line; narrower it ends the tag line, before "Mark read" (console-small 36: a time column beside the
  // title squeezed it to five lines at 320).
  test("every notice is one shape: the time on the title's line where wide, on the tag line narrow, 'Mark read' whole at the tag line's end (real-stack 16–18)", async ({ page }) => {
    for (const width of [375, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "default", "/notifications");
      const rows = page.getByRole("main").locator('li[data-notification][data-read="false"]');
      expect(await rows.count()).toBeGreaterThan(3);
      const rights = new Set<number>();
      for (const row of await rows.all()) {
        const title = await row.getByRole("link").first().boundingBox();
        await expect(row.locator("time:visible"), `${width}: the time is shown once`).toHaveCount(1);
        const time = await row.locator("time:visible").boundingBox();
        const mark = row.getByRole("button", { name: "Mark read" });
        const markBox = await mark.boundingBox();
        const middle = (b: { y: number; height: number } | null) => (b?.y ?? 0) + (b?.height ?? 0) / 2;
        // Round nine: where the page column is widest (here, beside the collapsed pane) the time joins the tags under the title as
        // it does narrow, never 1,300 px from the words at the row's edge (desktop 22); between the two, on the title's line.
        const underTitle = await row.locator("time:visible").evaluate((t, w) => w < 1920 || !!t.parentElement?.querySelector("span"), width);
        if (!underTitle) expect(Math.abs((time?.y ?? 0) - (title?.y ?? 0)), `${width}: the time is not on the title's line`).toBeLessThanOrEqual(14);
        else {
          // Narrow, the time follows the tags, in their block beside "Mark read", under the title and its line.
          const block = await row.locator("time:visible").evaluate((t) => {
            const r = t.parentElement?.getBoundingClientRect();
            return { top: r?.top ?? 0, bottom: r?.bottom ?? 0, badge: !!t.parentElement?.querySelector("span") };
          });
          expect(block.badge && (time?.y ?? 0) >= block.top - 0.5 && (time?.y ?? 0) + (time?.height ?? 0) <= block.bottom + 0.5, `${width}: the time is not in the tags' block`).toBe(true);
          expect((time?.y ?? 0) > (title?.y ?? 0) + (title?.height ?? 0) - 1, `${width}: the time is not under the title`).toBe(true);
          expect(Math.abs(middle({ y: block.top, height: block.bottom - block.top }) - middle(markBox)), `${width}: "Mark read" is not on the tags' line`).toBeLessThanOrEqual(8);
        }
        expect(await mark.evaluate((b) => b.scrollWidth <= b.clientWidth && !(b.textContent ?? "").includes("…")), `${width}: "Mark read" is cut`).toBe(true);
        const box = await mark.boundingBox();
        rights.add(Math.round((box?.x ?? 0) + (box?.width ?? 0)));
        // The dot sits on the title's first line.
        const dot = await row.locator("span.rounded-full.size-2").boundingBox();
        const first = await row.getByRole("link").first().evaluate((a) => {
          const r = document.createRange();
          r.selectNodeContents(a);
          const rect = r.getClientRects()[0];
          return rect ? rect.top + rect.height / 2 : 0;
        });
        expect(Math.abs((dot?.y ?? 0) + (dot?.height ?? 0) / 2 - first), `${width}: the dot is off the title's first line`).toBeLessThanOrEqual(4);
      }
      expect(rights.size, `${width}: "Mark read" ends at different places`).toBe(1);
    }
  });

  test("credits: no caption is cut, and a row's figure sits on its name's line", async ({ page }) => {
    for (const width of [375, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "default", "/credits");
      expect(await cut(page, "main span.truncate.text-sm"), `${width}: a caption is cut`).toEqual([]);
    }
    const row = page.getByRole("list", { name: "Budgets" }).locator(':scope > li[data-level="division"]').first();
    const name = await row.locator('[data-primary] span.min-w-0').first().boundingBox();
    const spent = await row.locator('[data-kind="text"] span.tabular-nums').first().boundingBox();
    expect(Math.abs((name?.y ?? 0) + (name?.height ?? 0) / 2 - ((spent?.y ?? 0) + (spent?.height ?? 0) / 2))).toBeLessThanOrEqual(4);
  });

  test("System in normal mode answers in plain words and uses the page (console-desktop 49)", async ({ page }) => {
    await open(page, "status-unhealthy");
    await expect(page.getByRole("heading", { name: "Is Endgame working?" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Part of Endgame is not answering" })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("Runner");
    const answer = await page.getByRole("region", { name: "Whether Endgame is working" }).boundingBox();
    expect(answer?.width ?? 0).toBeGreaterThan(1000);
    await expect(page.getByRole("button", { name: "Switch to technical mode" })).toBeVisible();
  });

  test("sign-in keeps its gutter on a phone, and its aside opens on a heading in ink (real-stack 59, console-desktop 51)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, "fresh-install", undefined, "signed-out");
    const card = await page.getByRole("heading", { name: "Sign in" }).locator("xpath=ancestor::div[contains(@class,'shadow-card')][1]").boundingBox();
    expect(card?.x ?? 0).toBeGreaterThanOrEqual(16);
    expect(375 - (card?.x ?? 0) - (card?.width ?? 0)).toBeGreaterThanOrEqual(16);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, "fresh-install", undefined, "signed-out");
    // No small-caps grey label: the aside opens on a heading in ink.
    expect(await page.getByRole("complementary", { name: "What Endgame does" }).getByRole("heading").first().evaluate((p) => getComputedStyle(p).textTransform)).toBe("none");
  });

  test("the operator with no organisation sees the organisations and what waits, not an empty screen", async ({ page }) => {
    await open(page, "operator-no-organisation", undefined, "operator");
    const table = page.getByRole("list", { name: "The organisations" });
    await expect(table).toBeVisible();
    expect(await table.locator(":scope > li").count()).toBeGreaterThan(2);
    await expect(page.getByRole("list", { name: "Waiting requests" })).toBeVisible();
  });

  test("God mode's prices use the width: three fields a row, the changes under the form (console-desktop 53)", async ({ page }) => {
    await open(page, "god-mode", undefined, "operator");
    const form = await page.locator("form").filter({ hasText: "Save the prices" }).boundingBox();
    const changes = await page.getByRole("list", { name: "Price changes" }).boundingBox();
    expect(changes?.y ?? 0).toBeGreaterThan((form?.y ?? 0) + (form?.height ?? 0));
    const tops = await page.locator("form").filter({ hasText: "Save the prices" }).locator("input").evaluateAll((els) => els.slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
  });

  test("a secret's name breaks only after an underscore (console-small 30)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page, "default", "/secrets?scope=northwind/technologies/court-booking");
    const breaks = await breaksNotAfter(page.getByRole("main").locator("code"), "_");
    expect(breaks, "a name broke inside a word").toEqual([]);
    await noSideways(page);
  });

  // The whole address is Technical mode's (real-stack 18): there it breaks only after a slash and never scrolls. In
  // Normal mode an app's address is its name, Copy and Show; shown, the whole of it, breaking only after a slash.
  test("an assistant's address breaks only after a slash, never inside an app's id (real-stack 55, 18)", async ({ page }) => {
    for (const width of [375, 1512, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // The mode is the person's own setting (kept in the browser): Technical at every width, a phone's included.
      await open(page, "default", "/assistants");
      await page.evaluate(() => localStorage.setItem("endgame.mode", "technical"));
      await open(page, "default", "/assistants");
      const codes = page.getByRole("list", { name: "App addresses" }).locator("code");
      expect(await codes.count()).toBeGreaterThan(2);
      expect(await breaksNotAfter(codes, "/"), `${width}: an address broke inside a segment`).toEqual([]);
      expect(await codes.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length), `${width}: an address scrolls`).toBe(0);

      await page.evaluate(() => localStorage.setItem("endgame.mode", "normal"));
      await open(page, "default", "/assistants");
      // Normal mode: an app's address is its name and Copy, told apart by name; the address itself is shown on demand,
      // whole and breaking only after a slash — never six lines cut to the same text (real-stack 12).
      const apps = page.getByRole("list", { name: "App addresses" });
      expect(await apps.locator("code").count(), `${width}: app addresses are shown before they are asked for`).toBe(0);
      const named = await apps.locator("[data-address-of]").evaluateAll((els) => els.map((e) => e.getAttribute("data-address-of") ?? ""));
      expect(named.length).toBeGreaterThan(2);
      expect(new Set(named).size, `${width}: two apps' addresses cannot be told apart`).toBe(named.length);
      await apps.getByRole("button", { name: /^Show the address for / }).first().click();
      const shown = apps.locator("code");
      expect(await shown.count()).toBe(1);
      expect(await shown.first().textContent()).toMatch(/\/mcp\/apps\/[0-9a-f-]{36}$/);
      expect(await breaksNotAfter(shown, "/"), `${width}: a shown address broke inside a segment`).toEqual([]);
    }
  });
});

test.describe("round four", () => {
  test("credits on a phone: every level a block with its two figures in the same two places, a 44 px fold (console-small 2)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, "default", "/credits");
    await page.getByRole("button", { name: /Every level/ }).click();
    const rows = page.getByRole("list", { name: "Budgets" }).locator(":scope > li");
    expect(await rows.count()).toBeGreaterThan(8);
    const spentX = new Set<number>();
    const capX = new Set<number>();
    for (const row of await rows.all()) {
      const [spent, cap] = await row.locator("dd").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      spentX.add(spent ?? -1);
      capX.add(cap ?? -1);
    }
    expect(spentX.size, "the spent figures wander").toBe(1);
    expect(capX.size, "the caps wander").toBe(1);
    for (const fold of await page.getByRole("button", { name: /what is in/ }).all()) {
      const box = await fold.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
    }
    await noSideways(page);
  });

  test("credits on a desktop: each column's figures end on one edge, whatever the row's action says (console-desktop 39, real-stack 23)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "default", "/credits");
    const rows = page.getByRole("list", { name: "Budgets" }).locator(":scope > li");
    const spent = await rows.locator('[data-kind="text"] span.tabular-nums').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
    const caps = await rows.locator('[data-kind="figure"] span.whitespace-nowrap').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
    expect(new Set(spent).size).toBe(1);
    expect(new Set(caps).size).toBe(1);
  });

  test("notifications: a day group's times agree with it, and a wide row keeps its time and 'Mark read' on one line under its title (real-stack 20–21, desktop 22)", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1300 });
    await open(page, "default", "/notifications");
    const groups = page.getByRole("main").getByRole("list", { name: "Notifications" }).locator(":scope > li");
    for (const group of await groups.all()) {
      const day = (await group.locator("h2").textContent()) ?? "";
      for (const time of await group.locator("time").allTextContents()) {
        // One way on every row, the clock under its day's heading (desktop 35): never "2 days ago" under "Yesterday".
        expect(time, `${day}: ${time}`).toMatch(/^\d\d:\d\d( · Also e-mailed)?$/);
      }
    }
    const row = page.getByRole("main").locator('li[data-notification][data-read="false"]').first();
    const title = await row.getByRole("link").first().boundingBox();
    const mark = await row.getByRole("button", { name: "Mark read" }).boundingBox();
    const time = await row.locator("time:visible").boundingBox();
    // Round nine: the line under the title holds the tags, the time and "Mark read" (desktop 22).
    expect((mark?.y ?? 0) + (mark?.height ?? 0) / 2 - ((time?.y ?? 0) + (time?.height ?? 0) / 2), "Mark read is not on the time's line").toBeLessThanOrEqual(12);
    expect(time?.y ?? 0, "the time is not under the title").toBeGreaterThan((title?.y ?? 0) + (title?.height ?? 0) - 1);
    // v17: where the page column is this wide, the row's words, tags, time and "Mark read" are held to one width (the notice
    // token) rather than "Mark read" standing 1,200 px from the words at the card's edge (desktop 22, the final desktop review).
    expect((mark?.x ?? 0) + (mark?.width ?? 0) - (title?.x ?? 0), "Mark read is far from its words").toBeLessThan(820);
  });

  test("God mode: no figure's caption is cut, and a phone's card actions are a grid (console-desktop 38, console-small 46)", async ({ page }) => {
    for (const width of [1440, 1512, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, "god-mode", undefined, "operator");
      expect(await cut(page, "[data-org] span.truncate, [data-org] p.truncate, [data-org] .sm\\:truncate"), `${width}: a caption is cut`).toEqual([]);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, "god-mode", undefined, "operator");
    const card = page.locator("[data-org]").first();
    const top = await card.getByRole("button", { name: "Top up" }).boundingBox();
    const deepest = await card.getByRole("button", { name: "Overdraft limit" }).boundingBox();
    expect(Math.abs((top?.y ?? 0) - (deepest?.y ?? -99))).toBeLessThanOrEqual(1);
    // Nothing on a card's buttons is cut at 375 ("Deepest overdr…", console-small 34).
    const clipped = await card.getByRole("button").evaluateAll((els) => els.filter((b) => [b, ...b.querySelectorAll("span")].some((e) => e.scrollWidth > e.clientWidth + 0.5)).map((b) => b.textContent));
    expect(clipped).toEqual([]);
  });

  test("System in technical mode: what is not answering first, each card ending with its content (console-desktop 41)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "status-unhealthy", "/system", "owner", true);
    const cards = page.getByRole("list", { name: "Services" }).locator("[data-service]");
    expect(await cards.first().getAttribute("data-state")).not.toBe("healthy");
    const heights = await cards.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(Math.min(...heights)).toBeLessThan(Math.max(...heights));
  });

  test("sign-in is two full-height panes from lg, the card centred in its own, and against the seam from 1600 (console-desktop 38, real-stack 5, real-stack 7 #40)", async ({ page }) => {
    for (const [width, height] of [[1280, 800], [1512, 900], [1920, 1080], [2560, 1300]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, "fresh-install", undefined, "signed-out");
      const card = await page.getByRole("heading", { name: "Sign in" }).locator("xpath=ancestor::div[contains(@class,'shadow-card')][1]").boundingBox();
      const aside = await page.getByRole("complementary", { name: "What Endgame does" }).boundingBox();
      if (!card || !aside) throw new Error("no card or aside");
      expect(aside.x, `${width}: the aside starts at the left edge`).toBeLessThanOrEqual(1);
      expect(Math.abs(aside.width - width / 2), `${width}: the aside is half the screen`).toBeLessThanOrEqual(2);
      expect(aside.height, `${width}: the aside is the screen's height`).toBeGreaterThanOrEqual(height - 1);
      // Centred in its pane up to 1600; from there it stands against the seam, so a wide window is one composition, not
      // two islands a screen apart (real-stack 7 #40) — and the aside's words end against the seam from the other side.
      if (width < 1600) expect(Math.abs(card.x + card.width / 2 - width * 0.75), `${width}: the card is centred in its pane`).toBeLessThanOrEqual(2);
      else expect(card.x - width / 2, `${width}: the card stands against the seam`).toBeLessThanOrEqual(81);
      expect(Math.abs(card.y + card.height / 2 - height / 2), `${width}: the card is centred in the height`).toBeLessThanOrEqual(24);
    }
  });

  test("an empty operator log on a phone has what it would hold straight under it (console-small 45)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, "s4-operator-log-empty");
    const empty = await page.getByText("If anyone does, it is written here first.").boundingBox();
    const note = await page.getByRole("heading", { name: "What is written here" }).boundingBox();
    expect((note?.y ?? 9999) - ((empty?.y ?? 0) + (empty?.height ?? 0))).toBeLessThan(80);
  });
});

test.describe("round eight: credits (console-desktop 7)", () => {
  test("a spent budget is said at the top of Credits, in the first screen (desktop 7 #35)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "budget-spent", "/credits");
    const alert = page.getByTestId("budgets-spent");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("Technologies");
    expect(((await alert.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }).y).toBeLessThan(400);
  });

  for (const width of [1920, 2560]) {
    test(`at ${width} the balance hero uses its width: the balance on the left, the month on the right (desktop 8 #7)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1300 });
      await open(page, "quiet", "/credits");
      const hero = (await page.getByRole("region", { name: "Balance" }).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      const month = (await page.getByRole("region", { name: "This month" }).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      // The month stands in the hero's right half, never bunched at its left with half the card empty.
      expect(month.x - hero.x).toBeGreaterThan(hero.width * 0.4);
      // One figure for the month, its parts its line: never three equals, one of them their sum.
      await expect(page.getByRole("region", { name: "This month" })).toContainText(/on AI work · .* on hosting/);
    });
  }

});

/** v17: the page lane's layout findings (real-stack 30, 46, 47, 12; console-desktop 7, 22). */
test.describe("v17: pages", () => {
  test("on a phone, Asking for more is folded like its siblings, and the top-up note opens it (real-stack 30)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, "default", "/credits");
    const fold = page.getByRole("button", { name: /^Asking for more/ });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: /^If you run out/ })).toHaveAttribute("aria-expanded", "false");
  });

  test("sign-in reads in one order at every width: what Endgame does first, then the card; on a phone a short pitch over it (real-stack 46, 47)", async ({ page }) => {
    for (const [width, height] of [[375, 812], [768, 1024], [1280, 800], [2560, 1300]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, "fresh-install", undefined, "signed-out");
      const pitch = await page.getByRole("complementary", { name: "What Endgame does" }).getByRole("heading").first().boundingBox();
      const card = await page.getByRole("heading", { name: "Sign in" }).locator("xpath=ancestor::div[contains(@class,'shadow-card')][1]").boundingBox();
      if (!pitch || !card) throw new Error(`${width}: no pitch or card`);
      if (width < 768) expect(pitch.y + pitch.height, `${width}: the pitch is above the card`).toBeLessThanOrEqual(card.y);
      else expect(pitch.x + pitch.width, `${width}: the pitch is left of the card`).toBeLessThanOrEqual(card.x);
    }
  });

  test("at 2560 a notice's Mark read stays near its words (console-desktop 22)", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1300 });
    await open(page, "default", "/notifications");
    const row = page.locator("li[data-notification][data-read='false']").first();
    const title = await row.locator("a, span").first().boundingBox();
    const mark = await row.getByRole("button", { name: "Mark read" }).boundingBox();
    if (!title || !mark) throw new Error("no notice");
    expect(mark.x + mark.width - title.x).toBeLessThan(820);
  });

  test("at 2560 the System answer spreads its figures across the card (console-desktop 7)", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1300 });
    await open(page, "status-unhealthy", "/system");
    const card = await page.getByRole("region", { name: "Whether Endgame is working" }).boundingBox();
    const figure = await page.getByText("Not answering", { exact: true }).first().boundingBox();
    if (!card || !figure) throw new Error("no card");
    expect(figure.x - card.x).toBeGreaterThan(card.width / 2);
  });

  test("the unread count sits off the bell's glyph, at every width (real-stack 12)", async ({ page }) => {
    for (const [width, height] of [[375, 812], [768, 1024], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, "default");
      const count = page.locator("[data-bell-count]:visible").first();
      const glyph = await count.locator("xpath=preceding-sibling::*[1]").boundingBox();
      const badge = await count.boundingBox();
      if (!glyph || !badge) throw new Error(`${width}: no bell`);
      // The glyph is drawn inside its box with ~2 px of air at each side: the count starts where the drawing ends.
      expect(badge.x, `${width}: the count covers the bell`).toBeGreaterThanOrEqual(glyph.x + glyph.width - 4);
    }
  });
});
