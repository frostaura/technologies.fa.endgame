import { expect, test, type Page } from "@playwright/test";

/**
 * The people pages' layout, in the built demo (ARCH-011): an employee's record, a hire proposal and
 * its edit form, hiring, People and your account, held to what the visual reviews asked of them.
 * Long real data never breaks a page (sixty memories and forty pieces of work stay a few screens),
 * siblings sit side by side with their tops aligned, columns read down, and on a phone nothing
 * scrolls sideways and every choice is a thumb's height.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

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

const height = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function top(page: Page, selector: string) {
  return (await page.locator(selector).first().boundingBox())?.y ?? -1;
}

test.describe("the people pages on a wide desktop", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test("a long record stays a few screens: ten memories and ten pieces of work, the memory under the work beside the docked pane", async ({ page }) => {
    const problems = await open(page, "s4-employee-long-record");
    await expect(page.getByRole("heading", { level: 1, name: "Kasper" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Memory entries" }).getByRole("listitem")).toHaveCount(10);
    await expect(page.getByRole("list", { name: "Tasks" }).getByRole("listitem")).toHaveCount(10);
    await expect(page.getByRole("button", { name: "Show all 40 pieces of work" })).toBeVisible();
    // Was 16,162 px on the real stack with ~60 memory cards (real-stack 50).
    expect(await height(page)).toBeLessThan(3200);
    // Beside the docked pane at 1920 the page column has no room for both as a table and a list: the memory goes under the
    // work, never a table squeezed into cards beside it (console-desktop 7 #12, real-stack 7 #24). With the pane
    // collapsed it has, and they stand side by side.
    expect(await top(page, "section[aria-label='Memory']")).toBeGreaterThan(await top(page, "section[aria-labelledby='work-title']"));
    // The side panel's cards end with their content.
    const job = await page.locator("section[aria-labelledby='job-title']").boundingBox();
    expect(job?.height ?? 0).toBeLessThan(700);
    // The actions are one row, and opening one never moves it.
    const group = page.getByRole("group", { name: "Actions" });
    const place = () => group.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) };
    });
    const before = await place();
    await group.getByRole("button", { name: "Edit the job" }).click();
    await expect(page.getByRole("form", { name: "Edit Kasper's job" })).toBeVisible();
    // Within a pixel: the row sits on a half-pixel at some widths, and rounding may fall either way.
    const after = await place();
    for (const k of ["x", "y", "w", "h"] as const) expect(Math.abs(after[k] - before[k]), k).toBeLessThanOrEqual(1);
    expect(before.h).toBeLessThanOrEqual(48);
    expect(problems).toEqual([]);
  });

  test("hiring: every proposal a row with its state at the same place, no orphan card, no repeated pill", async ({ page }) => {
    await open(page, "s4-hiring");
    // The one table: every proposal's state in the same column.
    const tags = page.locator("[data-table] .tbl-row > [data-kind='status']");
    await expect(tags).toHaveCount(3);
    for (const table of await page.locator("[data-table]").all()) {
      const lefts = await table.locator(".tbl-row > [data-kind='status']").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(new Set(lefts).size).toBe(1);
    }
    // The two lists side by side where the page has the room, their tops level, neither a row a screen wide (console-desktop 32).
    // Read where the layout puts them, not where their rise-in animation has them this frame.
    const place = (name: string) => page.getByRole("region", { name }).evaluate((el) => ({ top: (el as HTMLElement).offsetTop, width: (el as HTMLElement).offsetWidth }));
    const waitingBox = await place("Waiting for you");
    const decidedBox = await place("Decided");
    expect(Math.abs(waitingBox.top - decidedBox.top)).toBeLessThanOrEqual(1);
    expect(waitingBox.width).toBeLessThan(900);
    // A waiting proposal says whether it fits the budget, not "Waiting for you" again under that heading (real-stack 47).
    const waiting = page.getByRole("region", { name: "Waiting for you" });
    await expect(waiting.getByText("Waiting for you", { exact: true })).toHaveCount(0);
    await expect(waiting.getByText("Over budget", { exact: true })).toBeVisible();
    // The recurring role is a row of its card, never a card inside a card.
    const recurring = page.getByRole("list", { name: "Recurring roles" }).locator("li").first();
    expect(await recurring.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe("0px");
  });

  test("a hire proposal: the decision beside the proposal, in the side card under its cost, never floating under the job", async ({ page }) => {
    const problems = await open(page, "hire-pending");
    const card = page.getByTestId("hire-decision");
    const hire = card.getByRole("button", { name: "Hire Lark anyway" });
    await expect(hire).toBeVisible();
    const jd = await page.locator("section[aria-labelledby='jd-title']").boundingBox();
    const box = await hire.boundingBox();
    expect(box?.x ?? 0).toBeGreaterThan((jd?.x ?? 0) + (jd?.width ?? 0));
    // Every side card is named.
    await expect(page.getByRole("heading", { name: "If it has nothing to do" })).toBeVisible();
    await hire.click();
    await expect(card.getByText("Hire Lark at about 300 credits a month?")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("an employee: the work beside the memory, the memory's upkeep under the work, no column ending on empty space", async ({ page }) => {
    // Two across where the page column has the room for both (page-split): 2560 with the pane docked.
    await page.setViewportSize({ width: 2560, height: 1300 });
    await open(page, "s4-employee-record");
    const work = await page.locator("section[aria-labelledby='work-title']").boundingBox();
    const upkeep = await page.locator("section[aria-labelledby='upkeep-title']").boundingBox();
    const memory = await page.locator("section[aria-label='Memory']").boundingBox();
    expect(Math.abs((upkeep?.x ?? 0) - (work?.x ?? 99))).toBeLessThanOrEqual(1);
    const left = (upkeep?.y ?? 0) + (upkeep?.height ?? 0);
    const right = (memory?.y ?? 0) + (memory?.height ?? 0);
    expect(Math.abs(left - right)).toBeLessThan(400);
    // The last piece of work is linked from who it is, not floating over the table.
    await expect(page.locator("header").getByRole("link", { name: "Its last piece of work" })).toBeVisible();
    await expect(page.locator("section[aria-labelledby='work-title']").getByRole("link", { name: "Its last piece of work" })).toHaveCount(0);
    // "Let go" is a live red-edged control, not a greyed one.
    const letGo = page.getByRole("group", { name: "Actions" }).getByRole("button", { name: "Let go" });
    await expect(letGo).toBeEnabled();
    // No caption cut short on the track record.
    for (const caption of await page.locator("section[aria-label='Track record'] span.truncate").all()) expect(await caption.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });

  test("People: a table whose headings sit over their columns, dates on one line", async ({ page }) => {
    await open(page, "default", "/people?scope=northwind");
    const list = page.getByRole("list", { name: "People" });
    await expect(list.locator("li[data-member]")).toHaveCount(6);
    const heading = await page.getByText("Set at", { exact: true }).first().boundingBox();
    const cell = await list.locator("li[data-member='ada@northwind.example']").getByText("Set here", { exact: true }).boundingBox();
    expect(Math.abs((heading?.x ?? 0) - (cell?.x ?? 99))).toBeLessThanOrEqual(1);
    // The column says "Since"; each cell is the date alone, on one line (real-stack 6 #39).
    await expect(list.getByText(/^Since /)).toHaveCount(0);
    const dates = await list.getByText(/^\d{1,2} \w+ \d{4}$/).all();
    expect(dates.length).toBeGreaterThan(0);
    for (const since of dates) expect((await since.boundingBox())?.height ?? 99).toBeLessThan(26);
    const roles = await list.locator("li[data-member] select, li[data-member] span.min-h-touch").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(new Set(roles).size).toBe(1);
    // A role that is not changed here starts its word where a field's word starts (console-desktop 44).
    const words = await list.locator("li[data-member] select, li[data-member] span.min-h-touch").evaluateAll((els) =>
      els.map((e) => Math.round(e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft) + parseFloat(getComputedStyle(e).borderLeftWidth))),
    );
    expect(new Set(words).size).toBe(1);
  });

  test("your account uses the width: each part a row, its words beside it, nothing stranded", async ({ page }) => {
    await open(page, "account");
    const main = await page.locator("main").boundingBox();
    for (const id of ["passkeys-title", "roles-title"]) {
      const section = await page.locator(`section[aria-labelledby='${id}']`).boundingBox();
      // Each part runs the page's width (console-desktop 45): no two unequal cards side by side.
      expect(section?.width ?? 0).toBeGreaterThan((main?.width ?? 0) * 0.85);
    }
    // Its words and the part itself share a row: the card's top within a line of the heading's.
    const heading = await page.locator("#passkeys-title").boundingBox();
    const button = await page.getByRole("button", { name: "Add another passkey" }).boundingBox();
    expect(button?.x ?? 0).toBeGreaterThan((heading?.x ?? 0) + 400);
  });
});

test.describe("the people pages on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("an employee: the first action and More side by side, the rest a menu of thumb-sized rows, nothing sideways", async ({ page }) => {
    await open(page, "s4-employee-long-record");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const group = page.getByRole("group", { name: "Actions" });
    const edit = await group.getByRole("button", { name: "Edit the job" }).boundingBox();
    const more = await group.getByRole("button", { name: "More" }).boundingBox();
    expect(Math.abs((edit?.y ?? 0) - (more?.y ?? 99))).toBeLessThanOrEqual(1);
    await expect(group.getByRole("button", { name: "Let go" })).toBeHidden();
    await group.getByRole("button", { name: "More" }).click();
    // The rest are the one menu (Popover), in the page's top layer.
    const menu = page.locator("[data-popover]:visible");
    for (const name of ["Reassign", "Change budget", "Pause", "Let go"]) {
      const box = await menu.getByRole("button", { name }).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0).toBeGreaterThan(270);
    }
    await menu.getByRole("button", { name: "Let go" }).click();
    await expect(page.getByRole("group", { name: "Confirm letting go" })).toBeVisible();
    expect(await height(page)).toBeLessThan(3200);
  });

  test("editing a proposal: every choice a thumb's height, the mandate shows whole lines", async ({ page }) => {
    await open(page, "hire-pending");
    await page.getByRole("button", { name: "Edit the proposal" }).click();
    const form = page.getByRole("form", { name: "Edit the proposal" });
    for (const row of await form.locator("label:has(input[type=checkbox])").all()) expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    const mandate = form.getByLabel("Mandate");
    const fits = await mandate.evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
    expect(fits, "the mandate cuts a line").toBe(true);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test("People and hiring fit a phone", async ({ page }) => {
    await open(page, "default", "/people?scope=northwind");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await open(page, "s4-hiring");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("the people pages on a portrait tablet", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test("on a portrait tablet, inviting and what each role may do are two cards side by side under the people (real-stack 42)", async ({ page }) => {
    await open(page, "default", "/people?scope=northwind");
    const invite = await page.getByRole("heading", { name: "Invite someone" }).boundingBox();
    const roles = await page.locator("#roles-title").boundingBox();
    const people = await page.getByRole("list", { name: "People", exact: true }).boundingBox();
    if (!invite || !roles || !people) throw new Error("not drawn");
    expect(Math.abs(invite.y - roles.y)).toBeLessThanOrEqual(4);
    expect(roles.x).toBeGreaterThan(invite.x + 100);
    expect(invite.y).toBeGreaterThan(people.y + people.height);
  });
});

test.describe("round four", () => {
  test("a memory reads as words: no harness marker, three lines at most, the evidence whole behind a press in technical mode (real-stack 50, real-stack 5 #1)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "s4-employee-long-record");
    const memory = page.getByRole("list", { name: "Memory entries" });
    await expect(memory).not.toContainText("characters cut");
    // Normal mode reads sentences only; the evidence behind them is technical mode's.
    await expect(memory.getByRole("button", { name: "Show the evidence" })).toHaveCount(0);
    await expect(memory).not.toContainText("api/bookings");
    await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Technical" }).click();
    const first = memory.getByRole("listitem").first();
    await expect(first.getByRole("button", { name: "Show the evidence" })).toBeVisible();
    await first.getByRole("button", { name: "Show the evidence" }).click();
    const evidence = first.getByLabel("The evidence");
    await expect(evidence).toContainText("PUT api/bookings/");
    expect(await evidence.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/mono/i);
    // Every entry's words are three lines at most.
    const lines = await memory.locator("span.line-clamp-3").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))));
    expect(Math.max(...lines)).toBeLessThanOrEqual(3);
    await expect(page.getByText("Free", { exact: true })).toHaveCount(0);
  });

  test("People: both tables' columns stand at the same places, and a role not changed here is the field's own box (console-desktop 35, 44)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "default", "/people?scope=northwind");
    const heads = await page.locator("[data-table] .tbl-head").evaluateAll((hs) => hs.map((h) => [...h.children].slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().left))));
    expect(heads.length).toBe(2);
    expect(heads[0]).toEqual(heads[1]);
    const role = page.locator("[data-table] .tbl-row > [data-kind='text']:nth-child(2)");
    const boxes = await role.evaluateAll((els) => els.map((e) => {
      const box = (e.querySelector("[data-select], [data-role-fixed]") as HTMLElement).getBoundingClientRect();
      return [Math.round(box.left), Math.round(box.height)];
    }));
    expect(new Set(boxes.map((b) => b[0])).size).toBe(1);
    expect(new Set(boxes.map((b) => b[1])).size).toBe(1);
  });

  test("hiring: the action beside the title (console-desktop 36)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "s4-hiring");
    const title = await page.getByRole("heading", { level: 1 }).boundingBox();
    const ask = await page.getByRole("button", { name: "Ask for a hire" }).boundingBox();
    expect(Math.abs((ask?.y ?? 0) - (title?.y ?? 0))).toBeLessThanOrEqual(8);
  });

  test("an employee's page ends in one card: the job and the contractors together (console-desktop 37)", async ({ page }) => {
    await page.setViewportSize({ width: 1512, height: 900 });
    await open(page, "s4-employee-long-record");
    const job = page.locator("section[aria-labelledby='job-title']");
    const briefed = page.locator("section[aria-labelledby='contractors-title']");
    const card = await job.locator("xpath=ancestor::aside[1]/div/*[1]").boundingBox();
    const inner = await briefed.boundingBox();
    expect((inner?.y ?? 0) + (inner?.height ?? 0)).toBeLessThanOrEqual((card?.y ?? 0) + (card?.height ?? 0) + 1);
  });
});

test.describe("round four on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("forty pieces of work stay a few screens, two lines each (console-small 43)", async ({ page }) => {
    await open(page, "s4-employee-long-record");
    await page.getByRole("button", { name: "Show all 40 pieces of work" }).click();
    const list = await page.getByRole("list", { name: "Tasks" }).boundingBox();
    expect(list?.height ?? 99999).toBeLessThan(4600);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test("the employee's More is a menu over the page, never a block that pushes it down (console-small 44)", async ({ page }) => {
    await open(page, "s4-employee-long-record");
    const top = () => page.getByRole("region", { name: "Track record" }).evaluate((el) => (el as HTMLElement).offsetTop);
    const before = await top();
    await page.getByRole("group", { name: "Actions" }).getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("button", { name: "Reassign" })).toBeVisible();
    expect(await top()).toBe(before);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Reassign" })).toBeHidden();
  });

  test("your account: the three figures share a line in the header card, none stranded (console-small 5)", async ({ page }) => {
    await open(page, "account");
    const tops = await page.getByRole("region", { name: "Your account at a glance" }).locator(":scope > *").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops.length).toBe(3);
    expect(new Set(tops).size).toBe(1);
  });

  test("a hire's state is a word or two, never cut (console-small 6)", async ({ page }) => {
    await open(page, "s4-hiring");
    const tags = page.getByRole("main").locator("[data-table] .tbl-row [data-kind='status'] span");
    expect(await tags.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
  });
});

test.describe("round six: a memory reads as a person wrote it (real-stack 5 #1)", () => {
  test.use({ viewport: { width: 1512, height: 900 } });

  test("one lesson sent back four times is one entry, counted, in plain words with no code", async ({ page }) => {
    await open(page, "s4-memory-as-written");
    const entries = page.getByRole("list", { name: "Memory entries" });
    // Normal mode: one plain line per entry (real-stack 6 #10), never a requirement id, a call's name, a path or a tool.
    const lessons = entries.locator("li", { hasText: "4 times" });
    await expect(lessons).toHaveCount(1);
    const text = (await lessons.first().textContent()) ?? "";
    expect(text).toContain("Show proof that each requirement is met before marking it done");
    expect(text).not.toMatch(/`|call_app|call app|api\/bookings|docs\/app\.md|le … e|characters cut|\br\d\b/);
    expect((await entries.textContent()) ?? "").not.toMatch(/\b(?:HEAD|git log|xUnit|Vitest|\/tmp)\b/);
    await expect(lessons.first().getByRole("button", { name: "Show the evidence" })).toHaveCount(0);
    // Technical mode: the note as written.
    await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: "Technical" }).first().click();
    await expect(entries.locator("li", { hasText: "Sent back: The booking page shows the minutes…" })).toHaveCount(1);
  });
});

test.describe("round six: Talk sits in the employee's header on a phone and a tablet (console-small 5 #25, #26)", () => {
  for (const [width, height, touch] of [
    [375, 812, true],
    [768, 1024, false],
  ] as const) {
    test(`at ${width}, Talk is above the figures, and the More menu never covers it`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const page = await context.newPage();
      await open(page, "employee-memory");
      const talk = page.locator("[data-talk-launcher]");
      await expect(talk).toBeVisible();
      const t = await talk.boundingBox();
      const figures = await page.getByRole("region", { name: "Track record" }).boundingBox();
      if (!t || !figures) throw new Error("Talk and the figures are on the page");
      expect(t.y + t.height, "Talk ends above the figures").toBeLessThanOrEqual(figures.y);
      const more = page.getByRole("main").getByRole("button", { name: "More" });
      if (await more.count()) {
        await more.click();
        const menuId = await more.getAttribute("aria-controls");
        const popover = page.locator(`[id="${menuId}"]`);
        await expect(popover).toBeVisible();
        // Placed under its trigger once it has opened (the menu eases in).
        await page.waitForTimeout(400);
        const menu = await popover.boundingBox();
        if (!menu) throw new Error("the menu is on the page");
        // Read again now: opening the menu may have scrolled the page.
        const now = await talk.boundingBox();
        if (!now) throw new Error("Talk is on the page");
        const overlap = Math.max(0, Math.min(now.y + now.height, menu.y + menu.height) - Math.max(now.y, menu.y));
        expect(overlap, "the menu opens below Talk").toBe(0);
      }
      await context.close();
    });
  }
});

test.describe("round eight: the people pages (console-desktop 7, real-stack 7)", () => {
  test("People at 1280 beside the docked pane: every role select shows its whole name (desktop 7 #19)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, "default", "/people?scope=northwind");
    const fits = await page.locator("li[data-member] select").evaluateAll((els) =>
      els.map((el) => {
        const s = el as HTMLSelectElement;
        const style = getComputedStyle(s);
        const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
        ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const words = ctx.measureText(s.selectedOptions[0]?.text ?? "").width;
        // The room for words: the box less its padding (the chevron's room is in its right padding).
        return { text: s.selectedOptions[0]?.text, fits: words <= s.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 0.5 };
      }),
    );
    expect(fits.length).toBeGreaterThan(2);
    for (const f of fits) expect(f, `${f.text} is cut`).toEqual({ text: f.text, fits: true });
  });

  test("an employee's Recent work is a table at 1920 and 2560, and two across only with the room for both (desktop 7 #12, real 7 #24)", async ({ page }) => {
    for (const [width, height] of [[1920, 1080], [2560, 1300]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, "s4-employee-long-record");
      const head = page.locator("section[aria-labelledby='work-title'] .tbl-head");
      expect(await head.evaluate((el) => getComputedStyle(el).display)).toBe("grid");
      const work = (await page.locator("section[aria-labelledby='work-title']").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      const memory = (await page.locator("section[aria-label='Memory']").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      // Side by side, or the memory under the work; never the table squeezed into cards beside it.
      if (Math.abs(memory.y - work.y) < 2) expect(work.width).toBeGreaterThanOrEqual(576);
      else expect(memory.y).toBeGreaterThan(work.y + work.height - 1);
    }
  });

  test("the memory: one quiet menu an entry, one segmented control of kinds on one line (desktop 7 #13, #15; real 7 #23)", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, "s4-employee-long-record");
    const entries = page.getByRole("list", { name: "Memory entries" });
    const rows = await entries.locator("li[data-memory]").count();
    await expect(entries.getByRole("button", { name: "What to do with this memory" })).toHaveCount(rows);
    await expect(entries.getByRole("button", { name: /^(Correct|Remove)$/ })).toHaveCount(0);
    const kinds = page.getByRole("group", { name: "Show entries of one kind" });
    const tops = await kinds.getByRole("button").evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
    expect(tops).toBe(1);
    // Its menu holds the two actions, Remove last and in red.
    await entries.getByRole("button", { name: "What to do with this memory" }).first().click();
    const menu = page.locator("[data-popover]:not([hidden])");
    await expect(menu.getByRole("button")).toHaveText(["Correct", "Remove"]);
    // "the task" is never broken across two lines (desktop 7 #14).
    for (const link of await entries.getByRole("link", { name: "the task" }).all()) expect(await link.evaluate((el) => el.getClientRects().length)).toBe(1);
  });

  test("a released employee's rehire: the label, the select and its note on one left edge (desktop 7 #17)", async ({ page }) => {
    for (const [width, height] of [[1280, 800], [2560, 1300]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, "employee-released");
      const form = page.getByRole("form", { name: /^Rehire/ });
      const lefts = await form.evaluate((f) => [...f.querySelectorAll("label, select, span.text-sm")].map((e) => Math.round(e.getBoundingClientRect().left)));
      expect(new Set(lefts).size, `at ${width}`).toBe(1);
    }
  });

  test("a hire's decision is one column of full-width buttons in its side card (desktop 7 #18)", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1300 });
    await open(page, "hire-pending");
    const boxes = await page.getByRole("region", { name: "Your decision" }).getByRole("button").evaluateAll((els) => els.map((e) => ({ x: Math.round(e.getBoundingClientRect().left), w: Math.round(e.getBoundingClientRect().width) })));
    expect(boxes.length).toBe(3);
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
    expect(new Set(boxes.map((b) => b.w)).size).toBe(1);
  });
});

/** v17: People on a phone and on a very wide screen (console-small 28 and 29, real-stack 42). */
test.describe("v17: People's layout", () => {
  test("at 320 each Remove stands beside its person's name, and names and addresses stay whole (console-small 28)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await open(page, "quiet", "/people?scope=northwind");
    const row = page.locator("li[data-member='ada@northwind.example']");
    const remove = await row.getByRole("button", { name: "Remove Ada Lovelace" }).boundingBox();
    const name = await row.getByText("Ada Lovelace", { exact: true }).boundingBox();
    const role = await row.getByLabel("Role for Ada Lovelace").boundingBox();
    if (!remove || !name || !role) throw new Error("the row is not drawn");
    // On the name's line, at the card's right, above the role — never under "Since".
    expect(remove.y).toBeLessThanOrEqual(name.y + 4);
    expect(remove.y + remove.height).toBeLessThanOrEqual(role.y + 1);
    // The address on one line: never broken mid-word beside the button.
    const email = row.getByText("ada@northwind.example", { exact: true });
    expect(await email.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)))).toBe(1);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  });

  test("at 2560 the people and the place they are shown at are one block, and inviting sits beside them (real-stack 42)", async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1300 });
    await open(page, "quiet", "/people?scope=northwind");
    const picker = await page.getByLabel("Show people at").boundingBox();
    const table = await page.getByRole("list", { name: "People", exact: true }).boundingBox();
    if (!picker || !table) throw new Error("no picker or table");
    // Directly over the table, on its left edge — not floating at the far right of the title.
    expect(table.y - (picker.y + picker.height)).toBeLessThan(80);
    expect(Math.abs(picker.x - table.x)).toBeLessThan(40);
    // The invitation and the roles are one column beside the page, not a third island between them.
    const side = page.getByRole("complementary", { name: "Beside this page" });
    await expect(side.getByRole("heading", { name: "Invite someone" })).toBeVisible();
    await expect(side.getByRole("heading", { name: "What each role may do" })).toBeVisible();
  });
});
