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
    await open(page, "account");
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

test("a first run's tabs share the bar evenly, with no hole", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  await open(page, "default", undefined, "first-run");
  const widths = await page.locator("[data-bottom-nav] li").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  // Home and More: with no organisation there is no conversation, so no Talk (it did nothing: the controls sweep).
  await expect(page.locator("[data-bottom-nav]").getByRole("button", { name: /^Talk/ })).toHaveCount(0);
  expect(widths).toHaveLength(2);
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
      const choices = await card.locator("[data-confirm-choices] > button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), w: Math.round(r.width) })));
      expect(choices).toHaveLength(2);
      // One rule, read on the card's own box (`confirmAt.pair`, 18rem): side by side where two fit, else stacked, each the
      // card's full width — never wrapped unevenly.
      const room = await card.evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));
      if (room >= 288) expect(choices[0]?.top, `${c.name}: the choices side by side`).toBe(choices[1]?.top);
      else expect(choices[0]?.w, `${c.name}: stacked, one width`).toBe(choices[1]?.w);
      // One width: its column's (round nine) — never a box of its own size floating at one side of it.
      const fit = await card.evaluate((el) => {
        let col = el.parentElement;
        while (col && getComputedStyle(col).display === "contents") col = col.parentElement;
        const c = col?.getBoundingClientRect();
        const s = col ? getComputedStyle(col) : null;
        const r = el.getBoundingClientRect();
        const inner = c && s ? c.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth) : 0;
        return { card: Math.round(r.width), column: Math.round(inner) };
      });
      expect(Math.abs(fit.card - fit.column), `${c.name}: the column's width`).toBeLessThanOrEqual(1);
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

/** The relative luminance of a CSS colour ("rgb(…)" / "rgba(…)"); a transparent colour counts as the white it sits on. */
function luminance(css: string): number {
  const [r, g, b, a] = (css.match(/[\d.]+/g) ?? []).map(Number);
  if (a === 0) return 1;
  const lin = (c = 0) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const look = (l: Locator) =>
  l.evaluate((el) => {
    const s = getComputedStyle(el);
    return { fill: s.backgroundColor, text: s.color, edge: s.borderTopColor, disabled: (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true" };
  });

test.describe("round eight: the shared layer, measured (console-desktop 7, console-small 7, real-stack 7)", () => {
  test("a disabled button is clearly lighter than an enabled secondary, and a primary turns solid accent at once (desktop 7 #34)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "quiet", "/start");
    const main = page.getByRole("main");
    const research = main.getByRole("button", { name: "Research this idea" });
    const off = await look(research);
    expect(off.disabled).toBe(true);
    // A secondary on the same page, enabled: a constraint chip is a pressable toggle, so take a real secondary from Manage.
    await open(page, "manage-tree", "/tree?scope=northwind");
    const secondary = await look(page.getByRole("main").getByRole("button", { name: "Add a division" }));
    expect(secondary.disabled).toBe(false);
    // No fill; words and edge clearly lighter than the enabled secondary's.
    expect(luminance(off.fill)).toBe(1);
    expect(luminance(off.text) - luminance(secondary.text)).toBeGreaterThan(0.15);
    expect(luminance(off.edge)).toBeGreaterThan(luminance(secondary.edge) + 0.2);
    // People's "Invite", disabled until an address is typed: the same rule on another page. (Manage's "Save the name" was
    // this check's subject until it became enabled once its field holds a name, as ARCH-011's one rule says.)
    await open(page, "quiet", "/people?scope=northwind");
    // The invitation is a card of the side column beside the people (real-stack 42).
    const save = await look(page.getByRole("complementary", { name: "Beside this page" }).getByRole("button", { name: "Invite", exact: true }));
    expect(save.disabled).toBe(true);
    expect(luminance(save.text)).toBeCloseTo(luminance(off.text), 2);
    // Filled in, the primary is the solid accent within a frame or two — never a pale accent that reads as disabled.
    await open(page, "quiet", "/start");
    await page.getByLabel("The idea").fill("A board in the café that shows the day's tide times");
    await expect.poll(async () => (await look(page.getByRole("main").getByRole("button", { name: "Research this idea" }))).disabled, { timeout: 5000 }).toBe(false);
    await page.waitForTimeout(200);
    const on = await look(page.getByRole("main").getByRole("button", { name: "Research this idea" }));
    expect(on.fill).toBe("rgb(47, 91, 255)");
  });

  test("the sticky header is one height whether or not a level is chosen (desktop 7 #3, real 7 #38)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "quiet", "/");
    const header = () => page.locator("header").first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
    const before = await header();
    await page.locator("[data-division-header] button").first().click();
    await expect(page.getByRole("navigation", { name: "Where you are" }).getByRole("button")).toHaveCount(1);
    expect(await header()).toBe(before);
    const trail = await page.locator("[data-trail]").first().evaluate((el) => Math.round(el.getBoundingClientRect().height));
    expect(trail).toBe(20);
  });

  test("at 768 the header's Menu opens as a popover beside the account menu, not a phone's sheet (small 7 #2)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
    const page = await context.newPage();
    await open(page, "quiet", "/");
    const trigger = page.getByRole("button", { name: "Menu: every page" });
    await trigger.click();
    const menu = page.locator("[data-popover]:not([hidden])");
    await expect(menu.getByRole("navigation", { name: "Pages" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "More" })).toHaveCount(0);
    const [t, m] = (await Promise.all([trigger.boundingBox(), menu.boundingBox()])).map((b) => b ?? { x: 0, y: 0, width: 0, height: 0 }) as [{ x: number; y: number; width: number; height: number }, { x: number; y: number; width: number; height: number }];
    expect(m.width).toBeLessThan(400);
    expect(m.y).toBeGreaterThanOrEqual(t.y + t.height);
    expect(Math.abs(m.x + m.width - (t.x + t.width))).toBeLessThanOrEqual(40);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await context.close();
  });

  test("on a phone on its side a menu hangs from its trigger and never covers the rail (small 7 #1)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "s4-employee-record");
    const trigger = page.getByRole("main").getByRole("button", { name: "More" });
    await trigger.click();
    const menu = page.locator("[data-popover]:not([hidden])");
    await expect(menu).toBeVisible();
    const rail = (await page.locator("[data-bottom-nav]").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    const [t, m] = (await Promise.all([trigger.boundingBox(), menu.boundingBox()])).map((b) => b ?? { x: 0, y: 0, width: 0, height: 0 }) as [{ x: number; y: number; width: number; height: number }, { x: number; y: number; width: number; height: number }];
    expect(m.x).toBeGreaterThanOrEqual(rail.x + rail.width);
    // Beside or under its trigger, and never over it: the control that opened it stays in sight.
    const overlaps = m.x < t.x + t.width && t.x < m.x + m.width && m.y < t.y + t.height && t.y < m.y + m.height;
    expect(overlaps).toBe(false);
    await context.close();
  });

  for (const width of [320, 375]) {
    test(`at ${width} no figure tile's label is cut or set smaller than its neighbours' (small 7 #29)`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      for (const [scenario, persona, route] of [
        ["operator-no-organisation", "operator", undefined],
        ["quiet", "owner", "/account"],
        ["quiet", "owner", "/credits"],
        ["employee-memory", "owner", undefined],
      ] as const) {
        await open(page, scenario, route, persona);
        const rows = await page.locator("main [data-stat-row]").evaluateAll((els) =>
          els.map((row) => {
            const labels = [...row.querySelectorAll<HTMLElement>("[data-stat-label]")].filter((l) => l.closest("[data-stat-row]") === row && l.offsetParent);
            const lines = new Map<number, HTMLElement[]>();
            for (const l of labels) {
              const top = Math.round(l.getBoundingClientRect().top);
              const key = [...lines.keys()].find((k) => Math.abs(k - top) <= 2) ?? top;
              lines.set(key, [...(lines.get(key) ?? []), l]);
            }
            return {
              cut: labels.filter((l) => l.scrollWidth > l.clientWidth + 0.5).map((l) => l.textContent),
              uneven: [...lines.values()].filter((line) => new Set(line.map((l) => getComputedStyle(l).fontSize)).size > 1).map((line) => line.map((l) => `${l.textContent} ${getComputedStyle(l).fontSize}`)),
            };
          }),
        );
        for (const r of rows) {
          expect(r.cut, `${scenario} ${route ?? ""}: a label is cut`).toEqual([]);
          expect(r.uneven, `${scenario} ${route ?? ""}: labels side by side at two sizes`).toEqual([]);
        }
      }
      await context.close();
    });
  }

  test("God mode's figures at 320 stand as rows, label left and figure right (small 7 #29)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "operator-no-organisation", undefined, "operator");
    const row = page.getByRole("region", { name: "Every organisation at a glance" });
    await expect(row).toHaveAttribute("data-layout", "rows");
    const tiles = await row.locator("> *").evaluateAll((els) =>
      els.map((t) => {
        const label = (t.querySelector("[data-stat-label]") as HTMLElement).getBoundingClientRect();
        const value = (t.querySelector("[data-stat-value]") as HTMLElement).getBoundingClientRect();
        return { valueRight: value.left > label.right, sameLine: Math.abs(value.top + value.height / 2 - (label.top + label.height / 2)) < 12 };
      }),
    );
    for (const t of tiles) expect(t).toEqual({ valueRight: true, sameLine: true });
    // Wide again, the same row is tiles side by side.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(row).not.toHaveAttribute("data-layout", "rows");
    await context.close();
  });

  test("every control on my pages is a thumb's size on a phone (small 7 #4, real 7 #42)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const pages: [string, string | undefined, string][] = [
      ["quiet", "/secrets?scope=northwind", "owner"],
      ["s4-hiring", undefined, "owner"],
      ["s4-employee-record", undefined, "owner"],
      ["s4-employee-long-record", undefined, "owner"],
      ["quiet", "/people?scope=northwind", "owner"],
      ["quiet", "/credits", "owner"],
      ["operator-no-organisation", undefined, "operator"],
      ["quiet", "/account", "owner"],
      ["quiet", "/autonomy?scope=northwind", "owner"],
      ["s4-operator-log", undefined, "owner"],
    ];
    for (const [scenario, route, persona] of pages) {
      await open(page, scenario, route, persona);
      const small = await page.locator("main").evaluate((main) => {
        const out: string[] = [];
        for (const el of main.querySelectorAll<HTMLElement>("a[href], button, select, input:not([type=hidden]), [role=button]")) {
          if (el.hasAttribute("data-in-text") || el.closest("[hidden], [aria-hidden=true]")) continue;
          let r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          // A stretched link (its ::after covers the row it titles) is as tall as that row.
          const after = getComputedStyle(el, "::after");
          if (after.position === "absolute" && after.content !== "none" && after.top === "0px" && el.offsetParent) r = (el.offsetParent as HTMLElement).getBoundingClientRect();
          if (r.height < 43.5) out.push(`${el.tagName} ${Math.round(r.width)}×${Math.round(r.height)} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}`);
        }
        return out;
      });
      expect(small, `${scenario} ${route ?? ""}`).toEqual([]);
    }
    await context.close();
  });
});

/**
 * Round nine (console-desktop 8 #1–#3, HIGH and twice-surviving MED): a confirmation never leaves the card or column it
 * belongs to, never runs under the docked pane or the collapsed rail, and never opens an empty band beside itself. The
 * rule, in the primitive: the card is its column's width, and its own box is the container its layout reads.
 */
test.describe("round nine: a confirmation stays inside its column", () => {
  for (const [width, height] of [
    [1280, 800],
    [1512, 900],
    [1920, 1080],
    [2560, 1300],
  ] as const) {
    test(`at ${width}, Decline and Cancel stay in their columns, clear of the pane, with no empty band`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const [scenario, name] of [
        ["build-waiting-on-plan", "Decline"],
        ["build-running", "Cancel"],
      ] as const) {
        await open(page, scenario);
        await page.getByRole("main").getByRole("button", { name, exact: true }).first().click();
        const card = page.locator("[data-confirm]").first();
        await expect(card).toBeVisible();
        const m = await card.evaluate((el) => {
          let col = el.parentElement;
          while (col && getComputedStyle(col).display === "contents") col = col.parentElement;
          const r = el.getBoundingClientRect();
          const c = (col as HTMLElement).getBoundingClientRect();
          const main = document.querySelector("main")?.getBoundingClientRect();
          const pane = document.querySelector('aside[aria-label="Conversation pane"]')?.getBoundingClientRect();
          const question = el.querySelector("p")?.getBoundingClientRect();
          return { left: r.left, right: r.right, colLeft: c.left, colRight: c.right, mainRight: main?.right ?? 0, paneLeft: pane && pane.width > 0 ? pane.left : Infinity, questionLeft: question?.left ?? 0 };
        });
        expect(m.left, `${scenario}: inside its column on the left`).toBeGreaterThanOrEqual(m.colLeft - 0.5);
        expect(m.right, `${scenario}: inside its column on the right`).toBeLessThanOrEqual(m.colRight + 0.5);
        expect(m.right, `${scenario}: never under the pane or the rail`).toBeLessThanOrEqual(Math.min(m.mainRight, m.paneLeft) + 0.5);
        // No band of white beside it: the card starts where its column starts, and its question starts at its own left.
        expect(m.left - m.colLeft, `${scenario}: no empty band beside it`).toBeLessThanOrEqual(24);
        expect(m.questionLeft - m.left, `${scenario}: the question leads the card`).toBeLessThanOrEqual(24);
      }
    });
  }
});

/**
 * Round nine (console-small 8 #26, twice surviving): every link standing on its own is a thumb's height on a phone — a link
 * among a sentence's words counts its grown tap area (`::after`), which is what a thumb meets.
 */
test.describe("round nine: every standalone link is a thumb's height", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  for (const [scenario, route] of [
    ["s4-hiring", undefined],
    ["quiet", "/secrets?scope=northwind"],
    ["s4-employee-long-record", undefined],
    ["quiet", "/credits"],
    ["quiet", "/people?scope=northwind"],
  ] as const) {
    test(`${scenario} ${route ?? ""}`, async ({ page }) => {
      await open(page, scenario, route);
      const small = await page.locator("main").evaluate((main) => {
        const out: string[] = [];
        for (const a of main.querySelectorAll<HTMLElement>("a[href]")) {
          if (a.closest("[hidden], [aria-hidden=true]")) continue;
          let r = a.getBoundingClientRect();
          if (r.width === 0) continue;
          const after = getComputedStyle(a, "::after");
          if (after.position === "absolute" && after.content !== "none") {
            const top = parseFloat(after.top);
            const bottom = parseFloat(after.bottom);
            r = top === 0 && a.offsetParent ? (a.offsetParent as HTMLElement).getBoundingClientRect() : new DOMRect(r.x, r.y + top, r.width, r.height - top - bottom);
          }
          if (r.height < 43.5) out.push(`${Math.round(r.height)} ${(a.textContent ?? "").trim().slice(0, 40)}`);
        }
        return out;
      });
      expect(small).toEqual([]);
    });
  }
});
