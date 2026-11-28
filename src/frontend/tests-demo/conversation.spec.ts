import { expect, test, type Page } from "@playwright/test";

/**
 * The conversation pane in the built demo (ARCH-012), held to what the round-three visual review found: the pane never
 * lies over the page, a window under 1,200 px keeps the page whole (the pane a rail and a drawer), full width uses a wide
 * screen, a reply's table is never clipped, a phone's sheet header holds its close, a phone on its side keeps the thread,
 * and a work card says its status once, never shows an empty box, and keeps everything inside it.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

async function open(page: Page, scenario: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`${SUB}?scenario=${scenario}&persona=owner&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
}

async function noSideways(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "the page scrolls sideways").toBeLessThanOrEqual(cw);
}

/** Nothing inside an element reaches past its edges, and no line of text in it is cut short. */
async function holdsInside(page: Page, selector: string) {
  const r = await page.evaluate((sel) => {
    const box = document.querySelector(sel) as HTMLElement;
    const edge = box.getBoundingClientRect();
    const out: string[] = [];
    for (const el of box.querySelectorAll<HTMLElement>("*")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || el.closest(".sr-only")) continue;
      if (b.right > edge.right + 1 || b.left < edge.left - 1) out.push(`${el.tagName}: ${(el.textContent ?? "").slice(0, 30)}`);
    }
    return out;
  }, selector);
  expect(r, `${selector}: past its edge`).toEqual([]);
}

test.describe("the docked pane by the window's width", () => {
  test("at 1280 the pane sits beside the page and offers no wider step that would cover it", async ({ page }) => {
    await open(page, "talk-rich-replies", 1280, 800);
    await expect(page.getByRole("button", { name: "Make the pane wider" })).toHaveCount(0);
    const { mainRight, paneLeft } = await page.evaluate(() => ({ mainRight: (document.querySelector("main") as HTMLElement).getBoundingClientRect().right, paneLeft: (document.querySelector("aside[data-dock]") as HTMLElement).getBoundingClientRect().left }));
    expect(mainRight).toBeLessThanOrEqual(paneLeft + 1);
    // The header wraps its words rather than cutting them.
    const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-pane-header] h2, [data-pane-header] span")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut).toEqual([]);
    await noSideways(page);
  });

  test("at 1024 every page keeps its width: the pane is the rail, and opens as a drawer over the page", async ({ page }) => {
    await open(page, "talk-rich-replies", 1024, 768);
    await expect(page.locator("aside[data-dock=collapsed]")).toBeVisible();
    const main = await page.locator("main").boundingBox();
    expect(main?.width ?? 0).toBeGreaterThan(900);
    await page.getByRole("button", { name: /^Open the conversation with/ }).click();
    const drawer = page.getByRole("dialog", { name: "Conversation" });
    await expect(drawer).toBeVisible();
    await expect(page.locator("[data-drawer-scrim]")).toBeVisible();
    await expect(page.getByLabel("Message Northwind")).toBeFocused();
    // The page under it did not move.
    expect((await page.locator("main").boundingBox())?.width).toBe(main?.width);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await noSideways(page);
  });

  test("full width on a wide screen uses the room beside the thread, and the thread, header and composer share their edges", async ({ page }) => {
    await open(page, "talk-many-parts", 1920, 1080);
    await page.getByRole("button", { name: "Open full width" }).click();
    await expect(page.locator("[data-full-side]")).toBeVisible();
    const edges = await page.evaluate(() => {
      const thread = (document.querySelector("[data-full-column]") as HTMLElement).getBoundingClientRect();
      const box = (document.querySelector("[data-composer]") as HTMLElement).getBoundingClientRect();
      return { left: Math.round(thread.left), right: Math.round(thread.right), cLeft: Math.round(box.left), cRight: Math.round(box.right) };
    });
    expect(edges.cLeft).toBe(edges.left);
    expect(edges.cRight).toBe(edges.right);
    await noSideways(page);
  });

  test("the collapsed rail runs the window's height, its count of the work under way a badge", async ({ page }) => {
    await open(page, "talk-many-parts", 1512, 900);
    await page.getByRole("button", { name: "Collapse the pane" }).click();
    const rail = await page.locator("aside[data-dock=collapsed] button").boundingBox();
    const aside = await page.locator("aside[data-dock=collapsed]").boundingBox();
    expect(rail?.height).toBe(aside?.height);
    await expect(page.locator("[data-rail-busy]")).toHaveText(/^\d+$/);
  });
});

test.describe("the thread", () => {
  test("a reply's table is never clipped: in the docked pane its rows are cards inside the reply", async ({ page }) => {
    await open(page, "talk-rich-replies", 1512, 900);
    const table = page.getByTestId("reply-table").first();
    await table.scrollIntoViewIfNeeded();
    const r = await table.evaluate((t) => ({ sw: t.scrollWidth, cw: t.clientWidth, cards: getComputedStyle(t.querySelector(".tbl-head") as HTMLElement).display === "none" }));
    expect(r.sw).toBeLessThanOrEqual(r.cw);
    expect(r.cards).toBe(true);
    await holdsInside(page, "[data-reply]:has([data-testid=reply-table])");
  });
});

test.describe("the phone's sheet", () => {
  for (const [width, height] of [
    [320, 640],
    [375, 812],
  ] as const)
    test(`at ${width}×${height} the header holds its close, one design`, async ({ page }) => {
      await open(page, "talk-rich-replies", width, height);
      await page.getByRole("button", { name: /^Talk to/ }).first().click();
      const header = await page.locator("[data-pane-header=sheet]").boundingBox();
      const close = await page.getByRole("button", { name: /^Close: / }).boundingBox();
      expect(header?.height ?? 0).toBeGreaterThanOrEqual(52);
      expect((close?.y ?? 0) + (close?.height ?? 0)).toBeLessThanOrEqual((header?.y ?? 0) + (header?.height ?? 0) + 1);
      await noSideways(page);
    });

  test("on its side (812×375) the thread keeps most of the height", async ({ page }) => {
    await open(page, "talk-plan-approval", 812, 375);
    await page.getByRole("button", { name: /^Talk to/ }).first().click();
    const thread = await page.locator("[data-thread]").last().boundingBox();
    expect(thread?.height ?? 0).toBeGreaterThanOrEqual(220);
  });
});

test.describe("the work card", () => {
  test("waiting at its plan: one status, no empty box, the question its own section", async ({ page }) => {
    await open(page, "talk-plan-approval", 1512, 1400);
    const card = page.locator("[data-work-card]").first();
    await card.scrollIntoViewIfNeeded();
    await expect(card.getByText("Waiting for you")).toHaveCount(1);
    await expect(card.getByText("Needs you")).toHaveCount(0);
    await expect(card.locator("[data-open-part]")).toHaveCount(0);
    await expect(card.locator("[data-card-approval=in-card]")).toBeVisible();
    // Each part's state sits on its own row's line: its top within the row's first line.
    const tops = await card.locator("[data-part-state] > div > button").evaluateAll((rows) => rows.map((r) => {
      const name = (r.querySelector("span") as HTMLElement).getBoundingClientRect().top;
      const tag = (r.querySelector("[class*=rounded]") as HTMLElement).getBoundingClientRect().top;
      return Math.abs(name - tag);
    }));
    for (const gap of tops) expect(gap).toBeLessThan(8);
    await holdsInside(page, "[data-work-card]");
  });

  test("over its estimate and when it fails, the card says so plainly and keeps everything inside it", async ({ page }) => {
    await open(page, "talk-over-estimate", 1512, 1400);
    await expect(page.locator("[data-credit-meter=over] [data-estimate-tick]")).toBeVisible();
    await holdsInside(page, "[data-work-card]");
    await open(page, "talk-card-failed", 1512, 1400);
    await expect(page.locator("[data-failure]")).toContainText(/Part \d of \d did not pass/);
    await expect(page.locator("[data-plan=summary] [data-plan-track]")).toBeVisible();
    await holdsInside(page, "[data-work-card]");
  });
});
