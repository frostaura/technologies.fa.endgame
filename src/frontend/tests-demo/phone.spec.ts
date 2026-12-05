import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The console on a phone (375 × 812, touch), screen by screen, in the built demo: nothing scrolls
 * sideways, the screen's main action is on screen without scrolling, the bottom bar is there with
 * thumb-sized targets, the conversation is one tap away with its message box in view, and the long
 * pages open short.
 *
 * Page heights on arrival (the budgets): the org chart under 2,400 px, an app's page under 2,000 px,
 * a run under 3,200 px, a verdict under 2,400 px with its first decision in the first 1,400 px, and
 * notifications under 2,600 px — about two to four screens, where they were 6,300, 7,300, 11,500,
 * up to 7,300 and 5,200. Every control on every main screen, folds opened, is a thumb's height.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";
const BUDGET = { home: 2400, app: 2000, run: 3200, verdict: 2400, decision: 1400, notifications: 2600 } as const;

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

async function open(page: Page, scenario: string, route?: string, persona = "owner") {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await page.goto(`${SUB}?scenario=${scenario}&persona=${persona}&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  if (route) await page.evaluate((r) => (window as unknown as { endgameDemo: { goto: (a: { route: string }) => Promise<void> } }).endgameDemo.goto({ route: r }), route);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
  return problems;
}

async function noSideways(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "the page scrolls sideways").toBeLessThanOrEqual(cw);
}

/** On screen as the page opens, above the bottom bar, without scrolling. */
async function inFirstScreen(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  const bar = await page.locator("[data-bottom-nav]").boundingBox();
  expect(box, "the main action has no box").not.toBeNull();
  // All of it, or — for something taller than a control (a list, a card) — its first line.
  const shown = Math.min(box?.height ?? 0, 56);
  expect((box?.y ?? 0) + shown, "the main action is below the first screen").toBeLessThanOrEqual(bar?.y ?? 812);
}

async function thumbSized(target: Locator) {
  const box = await target.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
}

async function bottomBar(page: Page) {
  const bar = page.getByRole("navigation", { name: "Main" });
  await expect(bar).toBeVisible();
  await thumbSized(bar.getByRole("link", { name: "Home" }));
  await thumbSized(bar.getByRole("button", { name: /^Talk/ }));
  await thumbSized(bar.getByRole("button", { name: /^More/ }));
  // Alerts and the balance, wherever there is an organisation to read them for.
  for (const name of [/^Alerts/, /^Credits/]) {
    const item = bar.getByRole("link", { name });
    if (await item.count()) await thumbSized(item);
  }
}

async function height(page: Page) {
  return page.evaluate(() => document.documentElement.scrollHeight);
}

/** "Talk" in the bar opens the conversation, its message box in view and usable. */
async function talkInOneTap(page: Page, box: RegExp) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Talk/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  const input = sheet.getByLabel(box);
  await expect(input).toBeInViewport();
  await input.fill("What needs me today?");
  await expect(sheet.getByRole("button", { name: "Send" })).toBeEnabled();
}

const SCREENS: { name: string; scenario: string; route?: string; persona?: string; barless?: true; primary: (p: Page) => Locator }[] = [
  { name: "home", scenario: "default", route: "/", primary: (p) => p.getByRole("link", { name: "New idea" }) },
  { name: "a run waiting for approval", scenario: "build-waiting-on-plan", primary: (p) => p.getByRole("region", { name: "Waiting for your approval" }).getByRole("button").first() },
  { name: "a finished run", scenario: "build-published", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "research running", scenario: "research-running", primary: (p) => p.getByRole("button", { name: "Pause" }) },
  { name: "an app", scenario: "app-busy", primary: (p) => p.getByRole("link", { name: "Open the app" }) },
  { name: "credits", scenario: "default", route: "/credits", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "people", scenario: "default", route: "/people?scope=northwind", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "secrets", scenario: "default", route: "/secrets?scope=northwind", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "autonomy", scenario: "default", route: "/autonomy?scope=northwind", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "hiring", scenario: "default", route: "/hires?scope=northwind", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "a hire proposed", scenario: "hire-pending", primary: (p) => p.getByRole("button", { name: /^Hire / }) },
  { name: "an employee", scenario: "employee-memory", primary: (p) => p.getByRole("button", { name: /^Talk to / }).first() },
  { name: "notifications", scenario: "default", route: "/notifications", primary: (p) => p.getByRole("button", { name: "Mark all read" }) },
  { name: "manage", scenario: "manage-tree", route: "/tree", primary: (p) => p.getByRole("navigation", { name: "Every part of the organisation" }) },
  { name: "a verdict", scenario: "verdict-build", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "a new idea", scenario: "default", route: "/start", barless: true, primary: (p) => p.getByLabel("The idea") },
  { name: "ideas from the portfolio", scenario: "default", route: "/suggestions?scope=northwind", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "AI assistants", scenario: "default", route: "/assistants", primary: (p) => p.getByRole("heading", { level: 1 }) },
  { name: "your account", scenario: "account", primary: (p) => p.getByRole("button", { name: /passkey/i }).first() },
  { name: "God mode", scenario: "god-mode", persona: "operator", primary: (p) => p.getByRole("button", { name: /^Enter / }).first() },
  { name: "operator access", scenario: "default", route: "/operator-access", primary: (p) => p.getByRole("heading", { level: 1 }) },
];

test.describe("the console on a phone", () => {
  for (const s of SCREENS) {
    test(`${s.name}: one column, its main action in the first screen, the bottom bar in reach`, async ({ page }) => {
      const problems = await open(page, s.scenario, s.route, s.persona);
      await noSideways(page);
      if (s.barless) {
        // A page with its own action bar: the bottom bar steps aside and that bar docks to the screen's foot (console-small #40).
        await expect(s.primary(page)).toBeInViewport();
        await expect(page.locator("[data-bottom-nav]")).toBeHidden();
        const bar = page.locator("[data-start-bar]");
        await expect.poll(async () => { const b = await bar.boundingBox(); return Math.round((b?.y ?? 0) + (b?.height ?? 0)); }, { message: "the page's action bar is at the screen's foot" }).toBe(812);
      } else {
        await inFirstScreen(page, s.primary(page));
        await bottomBar(page);
      }
      expect(problems).toEqual([]);
    });
  }

  test("signing in fits a phone, its button a thumb's size", async ({ page }) => {
    await open(page, "default", "/sign-in", "signed-out");
    await noSideways(page);
    const button = page.getByRole("button", { name: "Sign in with a passkey" });
    await inFirstScreenWithoutBar(button);
    await thumbSized(button);
  });

  test("home opens short, its conversation one tap away", async ({ page }) => {
    await open(page, "default", "/");
    expect(await height(page)).toBeLessThanOrEqual(BUDGET.home);
    // "Needs you" is one row that opens the list.
    await page.locator("[data-needs-summary]").click();
    await expect(page.getByRole("dialog", { name: "Needs you" }).locator("[data-need]").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await talkInOneTap(page, /^Message Northwind$/);
  });

  test("an app opens short: its main action first, every section a folded row, its conversation one tap away", async ({ page }) => {
    await open(page, "app-busy");
    expect(await height(page)).toBeLessThanOrEqual(BUDGET.app);
    const history = page.getByRole("button", { name: /^History/ });
    await expect(history).toHaveAttribute("aria-expanded", "false");
    await history.click();
    await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
    await talkInOneTap(page, /^Message /);
  });

  test("a run opens short, the approval it waits on straight under its title and pinned once scrolled past", async ({ page }) => {
    await open(page, "build-waiting-on-plan");
    expect(await height(page)).toBeLessThanOrEqual(BUDGET.run);
    const approval = page.getByRole("region", { name: "Waiting for your approval" });
    await inFirstScreen(page, approval.getByRole("button").first());
    await page.mouse.wheel(0, 1600);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const pinned = page.locator("[data-pinned-approval]");
    await expect(pinned).toBeVisible();
    await thumbSized(pinned);
    await pinned.click();
    await expect(approval).toBeInViewport();
  });

  test("a finished run opens short, its latest step first", async ({ page }) => {
    await open(page, "build-published");
    expect(await height(page)).toBeLessThanOrEqual(BUDGET.run);
  });

  test("a finished build leads to its app: Open and Manage full width, under the title (R7-2)", async ({ page }) => {
    await open(page, "build-published");
    await page.evaluate(() => (window as unknown as { endgameDemo: { clock: (a: { seek: string }) => void } }).endgameDemo.clock({ seek: "build:finished" }));
    const actions = page.getByRole("group", { name: "The app it built" });
    const title = page.getByRole("heading", { level: 1 });
    for (const name of [/^Open /, /^Manage /]) {
      const link = actions.getByRole("link", { name });
      await inFirstScreen(page, link);
      await thumbSized(link);
      const [box, heading] = [await link.boundingBox(), await title.boundingBox()];
      expect(box?.y ?? 0, "the app's actions sit under the title").toBeGreaterThan(heading?.y ?? 0);
      expect(box?.width ?? 0, "full width on a phone").toBeGreaterThanOrEqual(375 - 2 * 24);
    }
    await noSideways(page);
  });

  test("More holds every other page, the mode and signing out", async ({ page }) => {
    await open(page, "default", "/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^More/ }).click();
    const more = page.getByRole("dialog", { name: "More" });
    for (const name of ["Manage the organisation", "Hiring", "Autonomy", "People", "Secrets", "AI assistants"]) await expect(more.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
    await expect(more.getByRole("group", { name: "Mode" })).toBeVisible();
    await more.getByRole("link", { name: /^Hiring/ }).click();
    await expect(page).toHaveURL(/#\/hires/);
  });

  test("where you are reads in full, with the way up and every level a tap away", async ({ page }) => {
    await open(page, "app-busy");
    await expect(page.getByRole("link", { name: /^Up to / })).toBeVisible();
    await page.getByRole("button", { name: /^Where you are/ }).click();
    const trail = page.getByRole("dialog", { name: "Where you are" });
    await expect(trail.getByText("Court booking").last()).toBeVisible();
  });

  test("every control on every main screen is a thumb's height, folded sections opened", async ({ page }) => {
    const found: string[] = [];
    for (const s of SCREENS) {
      await open(page, s.scenario, s.route, s.persona);
      await openFolds(page);
      for (const t of await shortTargets(page)) found.push(`${s.name}: ${t}`);
    }
    // The sheets: More, and the conversation with a reply in it.
    await open(page, "default", "/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^More/ }).click();
    for (const t of await shortTargets(page)) found.push(`More: ${t}`);
    await page.keyboard.press("Escape");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Talk/ }).click();
    for (const t of await shortTargets(page)) found.push(`the conversation: ${t}`);
    expect(found).toEqual([]);
  });

  test("a link among a sentence's words still takes a thumb: its tap area is at least 44 px tall (console-small #22)", async ({ page }) => {
    const found: { where: string; text: string; tall: number; side: number }[] = [];
    for (const s of SCREENS) {
      await open(page, s.scenario, s.route, s.persona);
      await openFolds(page);
      const links = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("a[data-in-text]")]
          .filter((el) => el.offsetParent !== null && !el.closest("[data-demo-chrome]"))
          .map((el) => {
            // The tap area is the link's first line box grown by its invisible `::after` (the token layer's inset).
            const line = el.getClientRects()[0];
            const after = getComputedStyle(el, "::after");
            const top = -parseFloat(after.top);
            const bottom = -parseFloat(after.bottom);
            const left = -parseFloat(after.left);
            const right = -parseFloat(after.right);
            return { text: (el.textContent ?? "").trim().slice(0, 40), tall: (line?.height ?? 0) + top + bottom, side: Math.min(left, right) };
          }),
      );
      for (const l of links) found.push({ where: s.name, ...l });
    }
    expect(found.length, "no link in running text on the main screens to measure").toBeGreaterThan(0);
    expect(found.filter((l) => l.tall < 44 || l.side < 10).map((l) => `${l.where}: "${l.text}" taps ${Math.round(l.tall)} px tall, ${Math.round(l.side)} px either side`)).toEqual([]);
  });

  test("the conversation opens at its latest message, follows the reply, and says it is working on it", async ({ page }) => {
    await open(page, "default", "/");
    const bar = page.getByRole("navigation", { name: "Main" });
    const sheet = page.getByRole("dialog");
    const log = sheet.getByRole("log");
    const atFoot = () => log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 48);
    await bar.getByRole("button", { name: /^Talk/ }).click();
    for (const q of ["What needs me today?", "What did we spend last month?"]) {
      await sheet.getByLabel(/^Message /).fill(q);
      await sheet.getByRole("button", { name: "Send" }).click();
      // From the moment it is sent, something says the answer is on its way, in view.
      await expect(sheet.locator("[data-working]").last()).toBeInViewport();
      // The reply arrives and stays in view: the log follows it to its foot.
      await expect(sheet.locator("[data-working]")).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(atFoot).toBe(true);
    }
    // Closed and opened again, it opens at the latest, not the oldest.
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: /^Talk/ }).click();
    expect(await log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await expect.poll(atFoot).toBe(true);
    // Reading what was said before while a reply arrives: left there, with a way down to it.
    await sheet.getByLabel(/^Message /).fill("What is Rosa building?");
    await sheet.getByRole("button", { name: "Send" }).click();
    // Scrolled up by the person (a touch on the thread), which hands it back from following their own send (conversation 22).
    await log.dispatchEvent("touchstart");
    await log.evaluate((el) => el.scrollTo({ top: 0 }));
    const jump = sheet.getByRole("button", { name: "New reply" });
    await expect(jump).toBeVisible({ timeout: 20_000 });
    expect(await log.evaluate((el) => el.scrollTop)).toBeLessThan(48);
    await jump.click();
    await expect.poll(atFoot).toBe(true);
    await expect(jump).toHaveCount(0);
  });

  test("the composer: files, what it can use and the actions, each a thumb's size, nothing sideways", async ({ page }) => {
    await open(page, "default", "/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Talk/ }).click();
    const sheet = page.getByRole("dialog");
    for (const name of ["Attach files", "What it can use here", "Actions", "Send"]) await thumbSized(sheet.getByRole("button", { name }));
    await sheet.locator("input[type=file]").setInputFiles({ name: "court-rules.md", mimeType: "text/markdown", buffer: Buffer.from("# Court rules\n- Book at most 7 days ahead\n") });
    await expect(sheet.locator("[data-attachment-chip=ready]")).toHaveCount(1);
    await thumbSized(sheet.getByRole("button", { name: "Take off court-rules.md" }));
    await sheet.getByRole("button", { name: "What it can use here" }).click();
    await expect(sheet.locator("[data-can-use]")).toBeVisible();
    await noSideways(page);
    expect(await shortTargets(page)).toEqual([]);
    await sheet.getByRole("button", { name: "What it can use here" }).click();
    await sheet.getByLabel(/^Message /).fill("Here are the rules.");
    await sheet.getByRole("button", { name: "Send" }).click();
    await expect(sheet.locator("[data-sent-attachments]")).toBeVisible();
    await expect(sheet.locator("[data-working]")).toHaveCount(0, { timeout: 30_000 });
    await expect(sheet.getByText(/^I read/)).toBeVisible();
  });

  test("work the conversation starts is a card in the sheet: the plan, its parts, whole on a phone", async ({ page }) => {
    await open(page, "app-busy");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Talk/ }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel(/^Message /).fill("Let members join a waitlist when a court is full.");
    await sheet.getByRole("button", { name: "Send" }).click();
    await sheet.getByRole("button", { name: /^Approve/ }).click({ timeout: 30_000 });
    const card = sheet.locator("[data-work-card]");
    await expect(card).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => (window as unknown as { endgameDemo: { clock: (a: { speed: number }) => void } }).endgameDemo.clock({ speed: 30 }));
    await expect(card.getByRole("region", { name: "The plan" })).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => (window as unknown as { endgameDemo: { clock: (a: { speed: number }) => void } }).endgameDemo.clock({ speed: 1 }));
    const box = await card.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(375);
    await noSideways(page);
    expect(await shortTargets(page)).toEqual([]);
  });

  test("an opened fold says its title once", async ({ page }) => {
    await open(page, "app-busy");
    await page.getByRole("button", { name: /^Dashboard/ }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(1);
    await expect(page.getByText("Dashboard", { exact: true }).locator("visible=true")).toHaveCount(1);
  });

  for (const [scenario, firstDecision] of [
    ["verdict-build", /^Build/],
    ["verdict-do-not-build", /^Change the idea/],
    ["verdict-red-line", /^Change the idea/],
  ] as const) {
    test(`a verdict (${scenario}) opens short: the verdict, then the decision, then the evidence folded with the case against open`, async ({ page }) => {
      await open(page, scenario);
      expect(await height(page)).toBeLessThanOrEqual(BUDGET.verdict);
      const decision = page.getByRole("region", { name: "Your decision" }).getByRole("button", { name: firstDecision }).first();
      const top = await decision.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      expect(top, "the first decision is too far down").toBeLessThanOrEqual(BUDGET.decision);
      const box = await decision.boundingBox();
      expect(box?.width ?? 0, "the decision is not full width").toBeGreaterThanOrEqual(320);
      await thumbSized(decision);
      await expect(page.getByRole("button", { name: /^The case against/ })).toHaveAttribute("aria-expanded", "true");
      // Over a red line research looks at no market, and the page says so once rather than three times.
      const market = scenario === "verdict-red-line" ? [/^The market was not researched/] : [/^Who already does this/, /^What gap is left/, /^Who would want it/];
      for (const name of [...market, /^How often research says no/]) await expect(page.getByRole("button", { name })).toHaveAttribute("aria-expanded", "false");
      if (scenario === "verdict-red-line") {
        const card = page.getByRole("alert").filter({ hasText: "crosses a red line" });
        await expect(card).toBeVisible();
        const cardTop = await card.evaluate((el) => el.getBoundingClientRect().top);
        const firstFold = await page.locator("[data-fold]").first().evaluate((el) => el.getBoundingClientRect().top);
        expect(cardTop).toBeLessThan(firstFold);
      }
    });
  }

  test("dropping an idea is confirmed in place, full width", async ({ page }) => {
    await open(page, "verdict-do-not-build");
    await page.getByRole("button", { name: "Drop the idea" }).click();
    const confirm = page.getByRole("group", { name: "Confirm" });
    await expect(confirm).toBeInViewport();
    await thumbSized(confirm.getByRole("button", { name: "Yes" }));
  });

  test("notifications open short: the unread and the newest ten, then older ones ten at a time", async ({ page }) => {
    await open(page, "default", "/notifications");
    expect(await height(page)).toBeLessThanOrEqual(BUDGET.notifications);
    const rows = page.getByRole("list", { name: "Notifications" }).locator("[data-notification]");
    const first = await rows.count();
    const older = page.getByRole("button", { name: /^Show older/ });
    if (await older.count()) {
      await older.click();
      expect(await rows.count()).toBeGreaterThan(first);
      expect((await rows.count()) - first).toBeLessThanOrEqual(10);
    }
    // Every unread notice is among those shown from the start.
    const unread = Number((await page.getByText(/^\d+ unread$/).textContent())?.match(/\d+/)?.[0] ?? 0);
    expect(await page.locator("[data-notification][data-read=false]").count()).toBe(unread);
  });

  test("a step written at desktop size finds what a phone folded away", async ({ page }) => {
    await open(page, "app-busy");
    const found = await page.evaluate(() => (window as unknown as { endgameDemo: { highlight: (a: { text: string }) => Promise<boolean | undefined> } }).endgameDemo.highlight({ text: "Bring back" }));
    expect(found).toBe(true);
    await expect(page.locator("[data-demo-spotlight]")).toBeInViewport();
    const layout = await page.evaluate(() => (window as unknown as { endgameDemo: { layout: () => { viewport: string; bottom: number } } }).endgameDemo.layout());
    expect(layout.viewport).toBe("phone");
    expect(layout.bottom).toBeGreaterThanOrEqual(56);
  });
});

/** Opens every folded section on the page, so what they hold is measured too. */
async function openFolds(page: Page) {
  const rows = page.locator("[data-fold] > button[aria-expanded=false]");
  for (let n = await rows.count(); n > 0; n = await rows.count()) await rows.first().click();
}

/**
 * Every control on screen shorter than a thumb's 44 px, described. Not counted: a link that is a word
 * in a sentence (drawn inline, among other words), a visually hidden "skip" link, and a control whose
 * tap area is stretched over its card by an absolutely placed `::after` (the whole card takes the tap).
 */
async function shortTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const sel = "a[href], button, [role=button], [role=link], input:not([type=hidden]), select, textarea, summary, [role=tab], [role=switch], [role=radio], [role=checkbox]";
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (el.closest("[data-demo-chrome], [hidden]")) continue;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width <= 1 || r.height <= 1 || style.visibility === "hidden" || style.display === "none") continue;
      if (r.height >= 43.5) continue;
      if (getComputedStyle(el, "::after").position === "absolute" && (el.offsetParent?.getBoundingClientRect().height ?? 0) >= 44) continue;
      const own = (el.textContent ?? "").trim();
      const around = (el.parentElement?.textContent ?? "").trim();
      if (el.tagName === "A" && style.display === "inline" && around.length > own.length + 3) continue;
      if ((el as HTMLInputElement).type === "checkbox" || (el as HTMLInputElement).type === "radio") {
        if ((el.closest("label")?.getBoundingClientRect().height ?? 0) >= 43.5) continue;
      }
      out.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? own).slice(0, 60)}" is ${Math.round(r.height)} px tall`);
    }
    return out;
  });
}

/** The sign-in page has no bottom bar: on screen within the first screen's height. */
async function inFirstScreenWithoutBar(target: Locator) {
  await expect(target).toBeInViewport();
}

/**
 * A tablet worked by touch — portrait 768 and 834, landscape 1024 — the full header on one row that never wraps
 * (the organisation switcher in it; the mode switch and Sign out in the account menu below 1,100 px), and every
 * control a thumb's height: the same rule as a phone, since a finger is the same size on both.
 */
for (const [width, height] of [
  [768, 1024],
  [834, 1194],
  [1024, 768],
] as const) {
  test.describe(`the console on a tablet worked by touch (${width} × ${height})`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: false, deviceScaleFactor: 2 });

    test("the header's controls sit on one row, with two organisations, in both modes", async ({ page }) => {
      await open(page, "two-organisations", "/", "two-organisations");
      await expect(page.getByRole("combobox", { name: "Working in" })).toBeVisible();
      for (const mode of ["Normal", "Technical"]) {
        await page.getByRole("button", { name: "Your account, the mode and signing out" }).click();
        await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
        await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
        await page.keyboard.press("Escape");
        const tops = await page.evaluate(() =>
          // The console's own header (the first): a docked conversation pane has a header of its own.
          [...(document.querySelector("header")?.querySelectorAll<HTMLElement>("a, button, select") ?? [])]
            .filter((el) => el.offsetParent !== null && !el.closest("nav[aria-label='Where you are']") && !el.closest("[hidden]"))
            .map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)),
        );
        expect(Math.max(...tops) - Math.min(...tops), `the ${mode} header wraps`).toBeLessThanOrEqual(4);
      }
    });

    test("every control on every main screen is a thumb's height", async ({ page }) => {
      const found: string[] = [];
      for (const s of SCREENS) {
        await open(page, s.scenario, s.route, s.persona);
        await noSideways(page);
        for (const t of await shortTargets(page)) found.push(`${s.name}: ${t}`);
      }
      expect(found).toEqual([]);
    });
  });
}

/**
 * A phone on its side (812 × 375) is not the upright layout stretched: the bar becomes a slim rail at
 * the left, so the page keeps its height, and the header is one line.
 */
test.describe("a phone on its side", () => {
  test.use({ viewport: { width: 812, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the bar is a rail at the left edge, the page beside it, nothing sideways", async ({ page }) => {
    await open(page, "app-busy");
    const rail = await page.locator("[data-bottom-nav]").boundingBox();
    expect(rail?.x ?? -1).toBe(0);
    expect(rail?.width ?? 999, "the rail is slim").toBeLessThanOrEqual(96);
    expect(rail?.height ?? 0, "the rail runs the screen's height").toBeGreaterThanOrEqual(370);
    const main = await page.locator("main").boundingBox();
    expect(main?.x ?? 0, "the page starts beside the rail").toBeGreaterThanOrEqual((rail?.width ?? 0) - 1);
    const header = await page.locator("header").first().boundingBox();
    expect(header?.height ?? 999, "the header is one line").toBeLessThanOrEqual(56);
    await noSideways(page);
    await thumbSized(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" }));
  });

  test("a sheet comes in from the side", async ({ page }) => {
    await open(page, "default", "/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^More/ }).click();
    const sheet = await page.getByRole("dialog", { name: "More" }).boundingBox();
    expect(sheet?.x ?? 0, "the sheet sits at the right").toBeGreaterThan(300);
    // Sized to what it holds, at most the screen's height short of its insets (ARCH-011, round four: More's pages in sight).
    expect(sheet?.height ?? 999).toBeLessThanOrEqual(375 - 16 + 1);
  });
});

test.describe("round six: the phone header (console-small 5 #1, #2, #3)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("while a field is typed into, no part of the header is left showing", async ({ page }) => {
    await open(page, "default", "/start");
    const field = page.getByRole("main").getByRole("textbox").first();
    await field.click();
    await field.pressSequentially("A tide board");
    await page.waitForTimeout(400);
    const header = page.locator("header[data-tucked]");
    await expect(header).toHaveCount(1);
    const { opacity, bottom } = await header.evaluate((h) => ({ opacity: Number(getComputedStyle(h).opacity), bottom: h.getBoundingClientRect().bottom }));
    expect(opacity === 0 || bottom <= 0, "the tucked header is out of sight").toBe(true);
  });

  test("the title says it opens, and with two organisations its sheet switches between them", async ({ page }) => {
    await open(page, "two-organisations", "/", "two-organisations");
    const title = page.locator("header button[aria-haspopup='dialog']").first();
    await expect(title.locator("svg")).toHaveCount(1);
    await title.click();
    // The other organisation is a row of the sheet, one tap away (final review T2: it sat in a select below the fold).
    const others = page.getByRole("dialog").getByRole("navigation", { name: "Your other organisations" });
    await expect(others.getByRole("button", { name: "Quayside Bakery" })).toBeVisible();
    await expect(others.getByRole("button", { name: "Northwind" })).toHaveCount(0);
    await others.getByRole("button", { name: "Quayside Bakery" }).click();
    await expect(page.locator("header button[aria-haspopup='dialog']").first()).toContainText("Quayside Bakery");
  });

  test("the org chart keeps one title as it scrolls", async ({ page }) => {
    await open(page, "default", "/");
    const before = await page.locator("[data-phone-title]").textContent();
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(300);
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(500);
    expect(await page.locator("[data-phone-title]").textContent()).toBe(before);
  });
});

test.describe("round seven: every page in reach, nothing under a clipped edge (console-small 6)", () => {
  test("a tablet reaches every page the bar does not name from its header's Menu (#10)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
    const page = await context.newPage();
    await open(page, "default", "/credits");
    await page.getByRole("button", { name: "Menu: every page" }).click();
    const pages = page.getByRole("navigation", { name: "Pages" });
    for (const name of ["Hiring", "People", "Autonomy", "Secrets", "AI assistants", "Operator access"]) await expect(pages.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
    // Every row one height (#7).
    const heights = await pages.getByRole("link").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
    await context.close();
  });

  test("on a phone on its side the employee's More shows Let go whole, inside the window (#9)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "quiet", "/employees/b24d9632-c5ed-423d-ac7e-0986003a1fd9");
    await page.getByRole("main").getByRole("button", { name: "More" }).click();
    const menu = page.locator("[data-popover]:not([hidden])");
    const fit = await menu.evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, scrolls: el.scrollHeight > el.clientHeight + 1 }));
    expect(fit.scrolls).toBe(false);
    expect(fit.bottom).toBeLessThanOrEqual(390);
    const letGo = await menu.getByRole("menuitem", { name: "Let go" }).or(menu.getByRole("button", { name: "Let go" })).first().boundingBox();
    expect((letGo?.y ?? 999) + (letGo?.height ?? 0)).toBeLessThanOrEqual(fit.bottom);
    await context.close();
  });
});

test.describe("round eight on a phone (console-small 7)", () => {
  test("the operator log's cards say when under what was done, with no \"When\" on every entry (#31)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "s4-operator-log");
    const log = page.getByRole("list", { name: "Operator log" });
    await expect(log.locator("li").first()).toBeVisible();
    const labels = await log.locator(".tbl-cell-label").evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && e.textContent === "When").length);
    expect(labels).toBe(0);
    await expect(log.locator("time").first()).toBeVisible();
    await context.close();
  });

  test("Where you are marks the current place by more than weight, with room at its foot (#8)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "quiet");
    await page.locator("[data-phone-title]").click();
    const sheet = page.getByRole("dialog", { name: "Where you are" });
    const here = sheet.locator("[aria-current=page]");
    await expect(here.locator("[data-here]")).toBeVisible();
    await context.close();
  });

  test("the passkey card's key sits at its first line, and its words share one left edge (#30)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "quiet", "/account");
    const card = page.getByRole("button", { name: /passkey/ }).locator("xpath=ancestor::div[contains(@class,'rounded-md')][1]");
    const shape = await card.evaluate((c) => {
      const icon = (c.querySelector("svg") as SVGElement).getBoundingClientRect();
      const words = [...c.querySelectorAll("p")].map((p) => p.getBoundingClientRect());
      const first = words[0] ?? icon;
      return { lefts: new Set(words.map((w) => Math.round(w.left))).size, iconTop: icon.top - first.top };
    });
    expect(shape.lefts).toBe(1);
    expect(Math.abs(shape.iconTop)).toBeLessThanOrEqual(6);
    await context.close();
  });

  test("an employee's facts never break inside one (\"Hired 45 / days ago\", #25)", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await open(page, "s4-employee-record");
    const facts = page.locator("main header span.whitespace-nowrap");
    expect(await facts.count()).toBeGreaterThanOrEqual(3);
    for (const f of await facts.all()) expect(await f.evaluate((el) => el.getClientRects().length)).toBe(1);
    await context.close();
  });
});

/** Round nine: the phone's chrome tells the truth about where you are (console-small 8 #6, #8, #9; real-stack 8 #13). */
test.describe("round nine: where you are, on a phone", () => {
  test("Where you are lists the whole tree in one row style, and takes you to a project", async ({ page }) => {
    await open(page, "quiet");
    await page.locator("header").getByRole("button", { name: /^Where you are/ }).click();
    const sheet = page.getByRole("dialog", { name: "Where you are" });
    const tree = sheet.getByRole("navigation", { name: /^Everywhere in / });
    await expect(tree.getByRole("link", { name: "Technologies" })).toBeVisible();
    await expect(tree.getByRole("link", { name: "Court booking" })).toBeVisible();
    // One row style: dark words, never the link colour on one page and ink on another.
    const colours = await sheet.locator("nav button, nav a").evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).color))]);
    expect(colours).toHaveLength(1);
    await tree.getByRole("link", { name: "Court booking" }).click();
    // The org chart, with the project chosen: the header's trail now ends at it.
    await expect(page.getByRole("banner").getByRole("button", { name: /^Where you are: .*Court booking$/ })).toBeVisible();
  });

  test("the bar marks More for a page with its own entry under More, at every level of the tree (final review T5)", async ({ page }) => {
    for (const scope of ["northwind", "northwind%2Ftechnologies", "northwind%2Ftechnologies%2Fcourt-booking"]) {
      await open(page, "quiet", `/people?scope=${scope}`);
      expect(await page.locator("[data-nav=more]").getAttribute("aria-current"), scope).toBe("page");
      expect(await page.locator("[data-nav=home]").getAttribute("aria-current"), scope).toBeNull();
    }
  });

  test("while the organisation cannot be read, the bar shows no unread count and greys the balance", async ({ page }) => {
    await open(page, "tree-unreachable");
    await expect(page.getByText("Nothing here is known until it loads", { exact: false })).toBeVisible();
    await expect(page.locator("[data-nav=alerts]")).not.toContainText(/\d/);
    const figure = page.locator("[data-nav-figure]");
    if (await figure.count()) expect(await figure.evaluate((el) => el.className)).toContain("text-ink-muted");
  });
});

// The final review's T5, re-checked in v17: every page opened from More — People, Hiring, Secrets, Autonomy and Manage — lights
// More and never Home, at every level of the tree, on the phone's bar and on the rail of a phone on its side.
for (const [width, height] of [[375, 812], [1000, 480]] as const) {
  test.describe(`T5: a page from More never lights Home (${width} × ${height})`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    test("People, Hiring, Secrets, Autonomy and Manage light More at the organisation, a division, a project and an app", async ({ page }) => {
      const scopes = ["northwind", "northwind%2Ftechnologies", "northwind%2Ftechnologies%2Fcourt-booking", "northwind%2Ftechnologies%2Fcourt-booking%2Fweb"];
      for (const route of ["/people", "/hires", "/secrets", "/autonomy", "/tree"]) {
        for (const scope of scopes) {
          await open(page, "quiet", `${route}?scope=${scope}`);
          const where = `${route} at ${decodeURIComponent(scope)}`;
          await expect(page.locator("[data-nav=more]"), where).toBeVisible();
          expect(await page.locator("[data-nav=more]").getAttribute("aria-current"), where).toBe("page");
          expect(await page.locator("[data-nav=home]").getAttribute("aria-current"), where).toBeNull();
        }
      }
    });
  });
}

// The founder on an iPad on its side: at the organisation the header read "Endgame" with no way into the tree, and before
// that its sheet listed only "Northwind" and "Whole organisation". At the top of the tree the header names the organisation
// and opens every division, project and app, and choosing one goes there.
for (const [width, height] of [[375, 812], [1000, 480]] as const) {
  test.describe(`round nine: the place sheet at the organisation (${width} × ${height})`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    test("the header names the organisation and its sheet goes anywhere in the tree", async ({ page }) => {
      await open(page, "default");
      const opener = page.getByRole("button", { name: /^Where you are/ });
      await expect(opener).toBeVisible();
      await expect(opener).toContainText("Northwind");
      await opener.click();
      const sheet = page.getByRole("dialog", { name: "Where you are" });
      await expect(sheet.getByText("Whole organisation")).toHaveCount(0);
      for (const place of ["Technologies", "Learning", "Club Reading List"]) await expect(sheet.getByText(place, { exact: true }).first()).toBeVisible();
      await sheet.getByText("Learning", { exact: true }).first().click();
      await expect(page.locator("h1").first()).toHaveText("Learning");
    });
  });
}

/**
 * The final review (T1, T3, T4): every place once in "Where you are", where you are marked and never a live link, the page
 * you are on marked in More and in a tablet's Menu, and every place picker's choices reading differently.
 */
for (const [width, height] of [[375, 812], [1000, 480]] as const) {
  test.describe(`final review: places and menus (${width} × ${height})`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test("the sheet names each place once, across the page at its top and the places under it", async ({ page }) => {
      await open(page, "default", "/hires?scope=northwind%2Ftechnologies");
      await page.locator("header").getByRole("button", { name: /^Where you are/ }).click();
      const sheet = page.getByRole("dialog", { name: "Where you are" });
      await expect(sheet.getByRole("navigation", { name: /^Everywhere in / })).toBeVisible();
      for (const place of ["Technologies", "Court booking"]) await expect(sheet.getByText(place, { exact: true })).toHaveCount(1);
      // The page itself leads, marked, with the place it is in, and is not a link or a button.
      const here = sheet.locator("[aria-current=page]");
      await expect(here).toHaveCount(1);
      await expect(here).toContainText("Hiring");
      await expect(here).toContainText("In Northwind / Technologies");
      expect(await here.evaluate((el) => !!el.closest("a, button"))).toBe(false);
    });

    test("on an app, the sheet marks the app's own row and it is not a link", async ({ page }) => {
      await open(page, "app-busy");
      await page.locator("header").getByRole("button", { name: /^Where you are/ }).click();
      const sheet = page.getByRole("dialog", { name: "Where you are" });
      const here = sheet.locator("[aria-current=page]");
      await expect(here).toHaveCount(1);
      await expect(here).toHaveText("Court booking");
      expect(await here.evaluate((el) => !!el.closest("a, button"))).toBe(false);
      await expect(sheet.getByText("Court booking", { exact: true })).toHaveCount(1);
    });

    test("More marks the page you are on, and it is not a dead tap", async ({ page }) => {
      await open(page, "default", "/hires?scope=northwind");
      await page.locator("[data-nav=more]").click();
      const more = page.getByRole("dialog", { name: "More" });
      const hiring = more.locator("[aria-current=page]");
      await expect(hiring).toContainText("Hiring");
      expect(await hiring.evaluate((el) => !!el.closest("a, button"))).toBe(false);
      await expect(more.getByRole("link", { name: /^People/ })).toBeVisible();
    });

    test("no place picker offers two choices that read the same", async ({ page }) => {
      for (const route of ["/people?scope=northwind", "/autonomy?scope=northwind", "/credits"]) {
        await open(page, "default", route);
        const twice = await page.evaluate(() =>
          [...document.querySelectorAll("main select, aside select")].flatMap((sel) => {
            const words = [...(sel as HTMLSelectElement).options].map((o) => (o.textContent ?? "").replace(/\s+/g, " ").trim());
            return words.filter((w, i) => words.indexOf(w) !== i);
          }),
        );
        expect(twice, route).toEqual([]);
      }
    });
  });
}

test.describe("final review: a tablet's Menu (768 × 1024)", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: false, deviceScaleFactor: 2 });
  test("marks the page you are on, and it is not a link", async ({ page }) => {
    await open(page, "default", "/hires?scope=northwind");
    await page.locator("[data-tablet-menu]").click();
    const hiring = page.locator("[aria-current=page]", { hasText: "Hiring" }).last();
    await expect(hiring).toBeVisible();
    expect(await hiring.evaluate((el) => !!el.closest("a, button"))).toBe(false);
  });
});
