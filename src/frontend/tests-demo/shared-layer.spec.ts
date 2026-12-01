import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The console's shared layer (ARCH-011), held in the built demo:
 *
 * - every confirmation in the console opens as the one ConfirmCard, right under (or beside) the control that
 *   asked for it — never at the far side of the page or over the next row;
 * - a short window that is upright (a phone with its keyboard open) keeps the phone layout: the page keeps its
 *   width, its fields, and its primary action reachable above the bar.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

async function open(page: Page, scenario: string, route?: string, persona = "owner") {
  await page.goto(`${SUB}?scenario=${scenario}&persona=${persona}&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  if (route) await page.evaluate((r) => (window as unknown as { endgameDemo: { goto: (a: { route: string }) => Promise<void> } }).endgameDemo.goto({ route: r }), route);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
}

/** Every trigger of a confirmation the demo can show, and where to find it. */
const CONFIRMS: { name: string; scenario: string; route?: string; trigger: (p: Page) => Locator }[] = [
  { name: "People: Remove", scenario: "quiet", route: "/people?scope=northwind", trigger: (p) => p.getByRole("button", { name: /^Remove Ada/ }) },
  { name: "Secrets: Remove", scenario: "quiet", route: "/secrets?scope=northwind", trigger: (p) => p.getByRole("main").getByRole("button", { name: /^Remove/ }) },
  { name: "AI assistants: Revoke", scenario: "quiet", route: "/assistants", trigger: (p) => p.getByRole("button", { name: /^Revoke/ }) },
  { name: "App: Stop sharing", scenario: "app-busy", trigger: (p) => p.getByRole("button", { name: /^Stop sharing with/ }) },
  { name: "App history: Bring back", scenario: "app-long-history", trigger: (p) => p.getByRole("button", { name: /^Bring back/ }) },
  { name: "Employee: Let go", scenario: "employee-memory", trigger: (p) => p.getByRole("main").getByRole("button", { name: "Let go", exact: true }) },
  { name: "Hire: Decline", scenario: "hire-pending", trigger: (p) => p.getByRole("button", { name: /^Decline/ }) },
  { name: "Verdict: Drop the idea", scenario: "verdict-build", trigger: (p) => p.getByRole("button", { name: "Drop the idea" }) },
  { name: "Run: Cancel", scenario: "build-running", trigger: (p) => p.getByRole("main").getByRole("button", { name: "Cancel", exact: true }) },
];

/** The gap between two boxes along one axis: 0 when they overlap. */
const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, b0 - a1, a0 - b1);

test.describe("one confirmation, anchored to its trigger", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const c of CONFIRMS) {
    test(`${c.name} opens the ConfirmCard right under the control that asked`, async ({ page }) => {
      await open(page, c.scenario, c.route);
      const trigger = c.trigger(page).first();
      await trigger.scrollIntoViewIfNeeded();
      const t = await trigger.boundingBox();
      expect(t, "the trigger is on the page").not.toBeNull();
      await trigger.click();
      const card = page.locator("[data-confirm]").first();
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport();
      // Where it was when it was pressed: the page may have scrolled the card into view since.
      const scrolled = await page.evaluate(() => window.scrollY);
      const k = await card.boundingBox();
      const after = await page.evaluate(() => window.scrollY);
      if (!t || !k) return;
      const dy = after - scrolled;
      const top = k.y + dy;
      expect(top, "the card opens below the top of its trigger, never above it").toBeGreaterThanOrEqual(t.y - 4);
      expect(gap(t.y, t.y + t.height, top, top + k.height), "the card opens right under its trigger").toBeLessThanOrEqual(72);
      expect(gap(t.x, t.x + t.width, k.x, k.x + k.width), "the card sits beside its trigger, not across the page").toBeLessThanOrEqual(48);
    });
  }
});

/** The pages a person types into, for the short-window check. */
const FORMS: { name: string; scenario: string; route: string; field: (p: Page) => Locator; action: (p: Page) => Locator }[] = [
  { name: "New idea", scenario: "quiet", route: "/start", field: (p) => p.getByLabel("The idea"), action: (p) => p.getByRole("button", { name: "Research this idea" }) },
  { name: "Invite someone", scenario: "quiet", route: "/people?scope=northwind", field: (p) => p.getByLabel("E-mail address"), action: (p) => p.getByRole("button", { name: "Invite" }) },
  { name: "AI assistants", scenario: "quiet", route: "/assistants", field: (p) => p.getByRole("main").getByRole("textbox").first(), action: (p) => p.getByRole("main").getByRole("button").last() },
];

for (const [width, height] of [
  [375, 450],
  [390, 480],
] as const) {
  test.describe(`a short upright window (${width} × ${height}, a phone with its keyboard open)`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    for (const f of FORMS) {
      test(`${f.name} keeps the phone layout, its field and its primary action usable`, async ({ page }) => {
        await open(page, f.scenario, f.route);
        // New idea has its own action bar, and the bottom bar steps aside for it (console-small #40): no bar, no rail.
        if (f.route === "/start") await expect(page.locator("[data-bottom-nav]")).toBeHidden();
        else {
          const bar = await page.locator("[data-bottom-nav]").boundingBox();
          expect(bar?.y ?? 0, "the bar is at the foot, not a rail at the side").toBeGreaterThan(height / 2);
        }
        const main = await page.locator("main").boundingBox();
        expect(main?.width ?? 0, "the page keeps the window's width").toBeGreaterThanOrEqual(width - 1);
        const title = await page.getByRole("heading", { level: 1 }).first().boundingBox();
        expect(title?.width ?? 0, "the title is not crushed").toBeGreaterThan(200);
        const field = f.field(page);
        await field.scrollIntoViewIfNeeded();
        await expect(field).toBeInViewport();
        expect((await field.boundingBox())?.width ?? 0, "the field is usable").toBeGreaterThan(200);
        const action = f.action(page).first();
        await action.scrollIntoViewIfNeeded();
        await expect(action).toBeInViewport();
        const a = await action.boundingBox();
        const nav = f.route === "/start" ? null : await page.locator("[data-bottom-nav]").boundingBox();
        expect((a?.y ?? 0) + (a?.height ?? 0), "the primary action is above the bar").toBeLessThanOrEqual((nav?.y ?? height) + 1);
        const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
        expect(sw).toBeLessThanOrEqual(cw);
      });
    }
  });
}

/** The standalone demo (no `embed`): the demo's own strip above the console. */
async function openStandalone(page: Page, scenario = "default", persona = "owner") {
  await page.goto(`${SUB}?scenario=${scenario}&persona=${persona}`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
}

test.describe("the frame never moves between pages (round four)", () => {
  test.use({ viewport: { width: 2560, height: 1300 } });

  test("the header spans the same box beside the docked pane and without it", async ({ page }) => {
    const box = async () =>
      page.evaluate(() => {
        const mark = document.querySelector('header a[aria-label="Endgame home"]')?.getBoundingClientRect();
        const header = document.querySelector("header")?.getBoundingClientRect();
        return { mark: Math.round(mark?.left ?? -1), left: Math.round(header?.left ?? -1), width: Math.round(header?.width ?? -1) };
      });
    await open(page, "default");
    await expect(page.getByRole("complementary", { name: "Conversation pane" })).toBeVisible();
    const withPane = await box();
    await open(page, "default", "/credits");
    // A page with no conversation keeps the pane's collapsed rail (console-desktop 6 #37), and the header its box.
    await expect(page.locator("aside[data-dock=rail-only]")).toBeVisible();
    expect(await box()).toEqual(withPane);
  });
});

test.describe("menus open above the page (round four)", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("the account menu is drawn over the docked pane, every item pressable, and Escape closes it", async ({ page }) => {
    await open(page, "default");
    const trigger = page.getByRole("button", { name: "Your account, the mode and signing out" });
    await trigger.click();
    for (const name of ["Your account", "System status"]) {
      const item = page.getByRole("link", { name });
      await expect(item).toBeVisible();
      const b = await item.boundingBox();
      if (!b) throw new Error(`${name} has no box`);
      const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest("[data-popover]") !== null, [b.x + b.width / 2, b.y + b.height / 2]);
      expect(hit, `${name} is the top thing where it is drawn`).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("link", { name: "System status" })).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe("a phone (375 × 812, round four)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("the standalone demo strip is one 44 px bar whose controls open in a sheet", async ({ page }) => {
    await openStandalone(page);
    const strip = page.getByRole("region", { name: "Demo controls" });
    const b = await strip.boundingBox();
    expect(b?.height ?? 0).toBeLessThanOrEqual(46);
    await strip.getByRole("button", { name: "Change" }).click();
    const sheet = page.getByRole("dialog", { name: "Demo controls" });
    await expect(sheet.getByRole("combobox", { name: "Scenario" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Reset the demo" })).toBeVisible();
  });

  test("More lists the pages first, System status among them, and you last", async ({ page }) => {
    await open(page, "default");
    await page.locator("[data-nav=more]").click();
    const sheet = page.getByRole("dialog", { name: "More" });
    const pages = sheet.getByRole("navigation", { name: "Pages" });
    await expect(pages.getByRole("link", { name: /^Manage the organisation/ })).toBeInViewport();
    await expect(pages.getByRole("link", { name: /^System status/ })).toBeVisible();
    const [nav, you] = await Promise.all([pages.boundingBox(), sheet.getByRole("region", { name: "You" }).boundingBox()]);
    expect((nav?.y ?? 0) < (you?.y ?? 0), "the pages come before you").toBe(true);
    const mode = sheet.getByRole("group", { name: "Mode" });
    await mode.scrollIntoViewIfNeeded();
    const halves = await mode.getByRole("button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ w: Math.round(r.width), h: Math.round(r.height) })));
    expect(halves[0]?.w).toBe(halves[1]?.w);
    for (const h of halves) expect(h.h).toBeGreaterThanOrEqual(44);
  });

  test("a tab's own page shows no way up, and the balance stands in its slot, not on its icon", async ({ page }) => {
    for (const route of ["/notifications", "/credits"]) {
      await open(page, "default", route);
      expect(await page.getByRole("button", { name: /^Up to / }).count(), route).toBe(0);
      expect(await page.getByRole("link", { name: /^Up to / }).count(), route).toBe(0);
    }
    const slot = await page.locator("[data-nav=credits]").boundingBox();
    const figure = await page.locator("[data-nav-figure]").boundingBox();
    if (!slot || !figure) throw new Error("no credits slot");
    expect(figure.x).toBeGreaterThanOrEqual(slot.x);
    expect(figure.x + figure.width).toBeLessThanOrEqual(slot.x + slot.width + 0.5);
  });

  test("figures in a row of tiles stand on one line when one label wraps", async ({ page }) => {
    await open(page, "default", "/credits");
    const tops = await page.locator("[data-stat-row]").first().locator("[data-stat-value]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops.length).toBeGreaterThan(1);
    expect(new Set(tops).size, `value tops ${tops.join(", ")}`).toBe(1);
  });

  test("the header comes back as soon as the page is scrolled up", async ({ page }) => {
    await open(page, "default");
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(() => page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().top ?? 0)).toBeLessThan(-10);
    await page.evaluate(() => window.scrollBy(0, -200));
    await expect.poll(() => page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().top ?? -1)).toBe(0);
  });
});

test("a first run's three tabs share the bar evenly, with no hole", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  await open(page, "default", undefined, "first-run");
  const widths = await page.locator("[data-bottom-nav] li").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  expect(widths).toHaveLength(3);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  await page.close();
});

test.describe("a phone on its side (812 × 375, round four)", () => {
  test.use({ viewport: { width: 812, height: 375 }, hasTouch: true, isMobile: true });

  test("the rail never covers the demo strip, and the balance stays inside the rail", async ({ page }) => {
    await openStandalone(page);
    const rail = await page.locator("[data-bottom-nav]").boundingBox();
    const strip = await page.getByRole("region", { name: "Demo controls" }).boundingBox();
    const figure = await page.locator("[data-nav-figure]").boundingBox();
    if (!rail || !strip || !figure) throw new Error("missing box");
    expect(strip.x).toBeGreaterThanOrEqual(rail.x + rail.width - 0.5);
    expect(figure.x + figure.width).toBeLessThanOrEqual(rail.x + rail.width);
  });

  test("More opens with the pages in sight, using the screen's height", async ({ page }) => {
    await open(page, "default");
    await page.locator("[data-nav=more]").click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet.getByRole("link", { name: /^Manage the organisation/ })).toBeInViewport();
    const b = await sheet.boundingBox();
    expect(b?.height ?? 0).toBeGreaterThan(375 * 0.85);
  });
});

test.describe("round five: one confirmation layout, a header that stays, a bar that knows where you are", () => {
  test("every confirmation points at its control, is no wider than it needs, and lays its choices out one way", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    for (const c of CONFIRMS.filter((x) => ["People: Remove", "Employee: Let go", "Verdict: Drop the idea", "Hire: Decline"].includes(x.name))) {
      await open(page, c.scenario, c.route);
      const trigger = c.trigger(page).first();
      await trigger.scrollIntoViewIfNeeded();
      await trigger.click();
      const card = page.locator("[data-confirm]").first();
      await expect(card).toBeVisible();
      expect(await card.getAttribute("data-pointer"), `${c.name}: a pointer`).not.toBeNull();
      const choices = await card.locator("[data-confirm-choices] > button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), h: Math.round(r.height) })));
      expect(choices).toHaveLength(2);
      expect(choices[0]?.top, `${c.name}: the choices side by side`).toBe(choices[1]?.top);
      expect((await card.boundingBox())?.width ?? 9999, `${c.name}: no wider than a form`).toBeLessThanOrEqual(641);
    }
  });

  test("the header stays in view on a page with no conversation (real-stack 1)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, "quiet", "/people?scope=northwind");
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => Math.round(document.querySelector("header")?.getBoundingClientRect().top ?? -1))).toBe(0);
  });
});

test.describe("round five on a phone (375 × 812)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("the bar marks More on a page listed under More, Home on an employee, and steps aside while typing", async ({ page }) => {
    await open(page, "quiet", "/people?scope=northwind");
    expect(await page.locator("[data-nav=more]").getAttribute("aria-current")).toBe("page");
    await open(page, "employee-memory");
    expect(await page.locator("[data-nav=home]").getAttribute("aria-current")).toBe("page");
    // Typed into on a page that keeps the bar (New idea has none: its own action bar takes the foot, console-small #40).
    await open(page, "quiet", "/people?scope=northwind");
    await page.getByLabel("E-mail address").focus();
    await expect(page.locator("[data-bottom-nav]")).toBeHidden();
    await page.getByLabel("E-mail address").blur();
    await expect(page.locator("[data-bottom-nav]")).toBeVisible();
    await open(page, "quiet", "/start");
    await expect(page.locator("[data-bottom-nav]")).toBeHidden();
  });

  test("four figure tiles are two by two at one size (console-small 25)", async ({ page }) => {
    await open(page, "employee-memory");
    const row = page.getByRole("region", { name: "Track record" });
    const boxes = await row.locator("[data-stat-value]").evaluateAll((els) => els.map((e) => ({ top: Math.round(e.getBoundingClientRect().top), size: getComputedStyle(e).fontSize })));
    expect(new Set(boxes.map((b) => b.top)).size, "two lines of two").toBe(2);
    const first = boxes.filter((b) => b.top === boxes[0]?.top);
    expect(new Set(first.map((b) => b.size)).size, "one size on a line").toBe(1);
  });
});

/**
 * Round six, console-desktop 5 #6 (HIGH): at 1280 the verdict's trail read "Northwind / / A spoiler-safe…" — the division's
 * step drawn at a flex basis of 0 took no room beside a long current place. The rule: the current place gives way first,
 * and no step of the trail is ever narrower than a few characters or cut while the current place still has room to give.
 */
test.describe("round six: every step of the trail keeps its words", () => {
  for (const [width, height] of [
    [1024, 768],
    [1280, 800],
    [1512, 900],
  ] as const) {
    test(`at ${width}, the organisation and the division read whole beside a long verdict`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const scenario of ["verdict-long", "verdict-long-red-line"]) {
        await open(page, scenario);
        const steps = await page.locator('nav[aria-label="Where you are"]').first().locator("li").evaluateAll((lis) =>
          lis.map((li) => {
            const words = li.querySelector("a, button, span[aria-current]") as HTMLElement;
            return { text: words.textContent ?? "", width: words.getBoundingClientRect().width, cut: words.scrollWidth > words.clientWidth + 1 };
          }),
        );
        expect(steps.length, `${scenario}: the trail has the organisation, the division and the idea`).toBeGreaterThanOrEqual(3);
        for (const step of steps.slice(0, -1)) {
          expect(step.width, `${scenario}: "${step.text}" takes room`).toBeGreaterThan(24);
          expect(step.cut, `${scenario}: "${step.text}" is not cut while the current place can give way`).toBe(false);
        }
        expect(steps[steps.length - 1]?.width ?? 0, `${scenario}: the current place keeps a few words`).toBeGreaterThanOrEqual(90);
      }
    });
  }
});
