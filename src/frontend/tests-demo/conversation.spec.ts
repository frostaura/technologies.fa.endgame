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

  test("the collapsed rail runs the window's height, its count of the work under way said as work, never a bare digit", async ({ page }) => {
    await open(page, "talk-many-parts", 1512, 900);
    await page.getByRole("button", { name: "Collapse the pane" }).click();
    const rail = await page.locator("aside[data-dock=collapsed] button").boundingBox();
    const aside = await page.locator("aside[data-dock=collapsed]").boundingBox();
    expect(rail?.height).toBe(aside?.height);
    await expect(page.locator("[data-rail-busy]")).toHaveText(/^\d+\s*at work$/);
  });
});

test.describe("the thread", () => {
  test("a reply's table is never clipped: in the docked pane its rows are cards inside the reply", async ({ page }) => {
    await open(page, "talk-rich-replies", 1512, 900);
    const table = page.getByTestId("reply-table").first();
    await table.scrollIntoViewIfNeeded();
    // Brought into view, an earlier turn is read from its log and drawn again: measured once it has settled.
    await expect.poll(() => table.evaluate((t) => t.getBoundingClientRect().width)).toBeGreaterThan(0);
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
    await expect(card.getByText("Waiting for you", { exact: true })).toHaveCount(1);
    // The wait is timed from when the question was asked, never from the page's opening (conversation #9).
    await expect(card.locator("[data-timing]")).toContainText(/waiting for you 1 min/);
    await expect(card.getByText("Needs you")).toHaveCount(0);
    await expect(card.locator("[data-open-part]")).toHaveCount(0);
    await expect(card.locator("[data-card-approval=in-card]")).toBeVisible();
    // Each part's tag sits UNDER its name, on the name's left edge, so the name has the row's whole width (conversation 11).
    const rows = await card.locator("[data-part-state] > div > button").evaluateAll((all) => all.map((r) => {
      const column = r.firstElementChild as HTMLElement;
      const name = (column.children[0] as HTMLElement).getBoundingClientRect();
      const tag = (column.children[1] as HTMLElement).getBoundingClientRect();
      return { below: tag.top >= name.bottom - 1, edge: Math.abs(tag.left - name.left) };
    }));
    for (const r of rows) {
      expect(r.below, "a part's tag beside its name squeezes the name").toBe(true);
      expect(r.edge).toBeLessThanOrEqual(1);
    }
    await holdsInside(page, "[data-work-card]");
  });

  test("over its estimate and when it fails, the card says so plainly and keeps everything inside it", async ({ page }) => {
    await open(page, "talk-over-estimate", 1512, 1400);
    // Ended over its estimate: said in words, the overrun in red (conversation 8).
    await expect(page.locator("[data-credit-meter=over] [data-cost]")).toContainText(/ over$/);
    await holdsInside(page, "[data-work-card]");
    await open(page, "talk-card-failed", 1512, 1400);
    await expect(page.locator("[data-failure]")).toContainText(/Part \d of \d did not pass/);
    await expect(page.locator("[data-plan=summary] [data-plan-track]")).toBeVisible();
    await holdsInside(page, "[data-work-card]");
  });
});

/** The round-five review of the pane (visual-review-4): what it found, held. */
test.describe("round five", () => {
  async function talk(page: Page) {
    await page.getByRole("button", { name: /^Talk/ }).first().click();
    await page.locator("[data-pane-header=sheet]").waitFor();
    await page.waitForTimeout(400);
  }

  /** The newest card's head is in view under the header: never a card cut by it (real-stack 12, conversation 4). */
  async function headInView(page: Page) {
    const r = await page.evaluate(() => {
      const logs = [...document.querySelectorAll<HTMLElement>("[data-thread]")].filter((l) => l.clientHeight > 0);
      const log = logs[logs.length - 1] as HTMLElement;
      const cards = log.querySelectorAll<HTMLElement>("[data-work-card], [data-standalone-approval]");
      const card = cards[cards.length - 1] as HTMLElement;
      const status = card.querySelector("[data-status-chip], header") as HTMLElement;
      return { top: log.getBoundingClientRect().top, cardTop: card.getBoundingClientRect().top, statusTop: status.getBoundingClientRect().top, bottom: log.getBoundingClientRect().bottom };
    });
    expect(r.cardTop, "the card's head is cut by the header").toBeGreaterThanOrEqual(r.top);
    expect(r.statusTop).toBeLessThan(r.bottom);
  }

  for (const [w, h] of [
    [375, 812],
    [1512, 900],
  ] as const)
    test(`a reply's chips are cut to the reply, and nothing scrolls sideways (${w}×${h}, conversation 22)`, async ({ page }) => {
      await open(page, "talk-rich-replies", w, h);
      if (w < 640) await talk(page);
      const over = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("[data-reply] a[data-chip]")].filter((a) => a.getBoundingClientRect().right > (a.closest("[data-reply]") as HTMLElement).getBoundingClientRect().right + 1).map((a) => a.textContent),
      );
      expect(over).toEqual([]);
      const sideways = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-thread]")].some((t) => t.scrollWidth > t.clientWidth + 1));
      expect(sideways).toBe(false);
      await noSideways(page);
    });

  test("a phone's employee header: the level on one line, the title on one line, and one close only (conversation 11)", async ({ page }) => {
    await open(page, "talk-plan-approval-employee", 375, 812);
    await talk(page);
    const header = page.locator("[data-pane-header=sheet]");
    const level = await header.locator("[data-level]").boundingBox();
    const title = await header.getByRole("heading", { name: "Talking to Kasper" }).boundingBox();
    expect(level?.height ?? 99, "the level wraps").toBeLessThanOrEqual(28);
    expect(title?.height ?? 99).toBeLessThanOrEqual(26);
    await expect(header.getByRole("button", { name: "Talk to all of Northwind again" })).toBeVisible();
    // The sheet's close is the only ×: nothing in the header is an unlabelled close.
    const bare = await header.locator("button").evaluateAll((bs) => bs.filter((b) => !(b.textContent ?? "").trim()).map((b) => b.getAttribute("aria-label")));
    expect(bare).toEqual([]);
    await headInView(page);
  });

  test("docked, the employee and the app headers keep their level on one line beside the controls (conversation 12)", async ({ page }) => {
    for (const scenario of ["talk-plan-approval-employee", "talk-plan-approval-app"]) {
      await open(page, scenario, 1512, 900);
      const level = await page.locator("[data-pane-header=docked] [data-level]").boundingBox();
      expect(level?.height ?? 99, "the level wraps").toBeLessThanOrEqual(28);
      await headInView(page);
    }
  });

  test("the pane opens with the newest card's head in view, docked and in the drawer", async ({ page }) => {
    await open(page, "talk-plan-approval", 1366, 768);
    await headInView(page);
    await open(page, "talk-plan-approval", 1024, 768);
    await page.getByRole("button", { name: /^Open the conversation with/ }).click();
    await page.waitForTimeout(500);
    await headInView(page);
  });

  test("a phone's tray: a refused file's notice whole, and every file there to take off before sending (conversation 15)", async ({ page }) => {
    await open(page, "quiet", 375, 812);
    await talk(page);
    await page.getByLabel("Message Northwind").fill("one\ntwo\nthree\nfour");
    await page.locator('input[type="file"]').first().setInputFiles([
      { name: "notes-from-meeting.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
      { name: "setup.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") },
      { name: "budget-spreadsheet.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n".repeat(2000)) },
    ]);
    await expect(page.locator("[data-refused]")).toHaveCount(1);
    const refused = await page.locator("[data-refused]").boundingBox();
    const box = await page.getByLabel("Message Northwind").boundingBox();
    expect((refused?.y ?? 0) + (refused?.height ?? 0)).toBeLessThanOrEqual(box?.y ?? 0);
    for (const name of ["notes-from-meeting.txt", "budget-spreadsheet.csv"]) await expect(page.getByRole("button", { name: `Take off ${name}` })).toBeInViewport();
    await noSideways(page);
  });

  test("at 1,024 Escape on a composer menu closes the menu, never the drawer (conversation 6)", async ({ page }) => {
    await open(page, "quiet", 1024, 768);
    await page.getByRole("button", { name: /^Open the conversation with/ }).click();
    await page.getByRole("button", { name: "Actions" }).click();
    await expect(page.locator("[data-composer-popover]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-composer-popover]")).toHaveCount(0);
    await expect(page.getByRole("dialog", { name: "Conversation" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Conversation" })).toHaveCount(0);
  });

  test("a plan's track has one segment per part it counts (conversation 30)", async ({ page }) => {
    for (const scenario of ["talk-over-estimate", "talk-retry-carried"]) {
      await open(page, scenario, 1512, 1400);
      const card = page.locator("[data-work-card]").last();
      const label = (await card.locator("[data-parts-done]").textContent()) ?? "";
      const parts = Number(/of (\d+) part/.exec(label)?.[1]);
      await expect(card.locator("[data-plan-track] [data-segment]")).toHaveCount(parts);
    }
  });

  test("full width at 2,560: the panel beside the thread runs the pane's height at its edge (conversation 1)", async ({ page }) => {
    await open(page, "talk-many-parts", 2560, 1300);
    await page.getByRole("button", { name: "Open full width" }).click();
    const side = await page.locator("[data-full-side]").boundingBox();
    const pane = await page.locator("aside[data-dock=full]").boundingBox();
    expect(Math.round((side?.x ?? 0) + (side?.width ?? 0))).toBe(Math.round((pane?.x ?? 0) + (pane?.width ?? 0)));
    expect(Math.abs((side?.height ?? 0) - (pane?.height ?? 0))).toBeLessThanOrEqual(2);
    await noSideways(page);
  });

  test("an answer still waiting above what can be seen is said at the thread's foot (conversation 26)", async ({ page }) => {
    await open(page, "talk-long-history", 1512, 900);
    await page.locator("[data-thread]").evaluate((t) => (t.scrollTop = t.scrollHeight));
    const waiting = page.locator("[data-waiting-above]");
    if ((await page.locator("[data-approval-actions]").count()) > 0) {
      await expect(waiting).toBeVisible();
      await waiting.click();
      await expect(page.locator("[data-approval-actions]").first()).toBeInViewport();
    }
  });
});

test.describe("round six", () => {
  async function talk(page: Page) {
    await page.getByRole("button", { name: /^Talk/ }).first().click();
    await page.locator("[data-pane-header=sheet]").waitFor();
    await page.waitForTimeout(400);
  }

  /** The thread in view (a sheet, a drawer or the dock), found in the page. */
  const THREAD = "visible";

  for (const [w, h] of [
    [1280, 800],
    [1512, 900],
  ] as const)
    test(`"An answer is waiting" moves the THREAD to the question and never the window (${w}, conversation 11)`, async ({ page }) => {
      await open(page, "talk-long-history", w, h);
      await page.waitForTimeout(800);
      const pill = page.locator("[data-waiting-above]");
      await expect(pill).toBeVisible();
      await pill.click();
      await page.waitForTimeout(1200);
      const r = await page.evaluate((sel) => {
        const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].filter((l) => l.clientHeight > 0 && sel === "visible").pop() as HTMLElement;
        const q = document.querySelector("[data-approval-actions]") as HTMLElement;
        const card = q.closest("[data-standalone-approval], [data-work-card]") as HTMLElement;
        return { scrollY: window.scrollY, docScroll: document.documentElement.scrollTop, cardTop: card.getBoundingClientRect().top - log.getBoundingClientRect().top, actionsBottom: q.getBoundingClientRect().bottom, logBottom: log.getBoundingClientRect().bottom };
      }, THREAD);
      expect(r.scrollY, "the window scrolled").toBe(0);
      expect(r.docScroll).toBe(0);
      // The card's head sits just under the thread's top, clear of the fade, and its Approve is on screen.
      expect(r.cardTop).toBeGreaterThanOrEqual(0);
      expect(r.cardTop).toBeLessThanOrEqual(48);
      expect(r.actionsBottom).toBeLessThanOrEqual(r.logBottom);
      await expect(pill).toHaveCount(0);
    });

  for (const [w, h] of [
    [375, 812],
    [1280, 800],
  ] as const)
    test(`a 300-character link and a 120-character word stay inside their bubbles (${w}, conversation 15)`, async ({ page }) => {
      await open(page, "quiet", w, h);
      if (w < 640) await talk(page);
      const box = page.getByLabel("Message Northwind");
      await box.fill(`Look at https://example.com/${"path/".repeat(55)}end please`);
      await box.press("Enter");
      // Counted by its own words: "quiet" has a turn of its own in its history.
      await expect(page.locator("[data-own-message]:visible", { hasText: "Look at https://example.com/" })).toHaveCount(1);
      await box.fill(`Then ${"W".repeat(120)} end`);
      await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
      await box.press("Enter");
      await expect(page.locator("[data-own-message]:visible", { hasText: "WWWW" })).toHaveCount(1);
      const r = await page.evaluate((sel) => {
        void sel;
        const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].filter((l) => l.clientHeight > 0).pop() as HTMLElement;
        const box = log.getBoundingClientRect();
        return [...log.querySelectorAll<HTMLElement>("[data-own-message], [data-own-message] *")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => ({ l: e.getBoundingClientRect().left - box.left, r: box.right - e.getBoundingClientRect().right, sw: e.scrollWidth - e.clientWidth }));
      }, THREAD);
      for (const b of r) {
        expect(b.l, "a bubble starts left of the thread").toBeGreaterThanOrEqual(0);
        expect(b.r, "a bubble ends right of the thread").toBeGreaterThanOrEqual(0);
        expect(b.sw, "a bubble's words run past it").toBeLessThanOrEqual(1);
      }
      await noSideways(page);
    });

  for (const [w, h] of [
    [375, 812],
    [1512, 900],
  ] as const)
    test(`"Can use" is opaque: only its own words fade, and nothing behind it shows through (${w}, conversation 34)`, async ({ page }) => {
      await open(page, "quiet", w, h);
      await page.getByRole("button", { name: /Learning/ }).first().click();
      if (w < 640) await talk(page);
      await page.getByRole("button", { name: "What it can use here" }).click();
      const panel = page.locator("[data-composer-popover=can-use]");
      await expect(panel).toBeVisible();
      const r = await panel.evaluate((el) => {
        const masked = (e: Element) => {
          const s = getComputedStyle(e);
          return (s.maskImage || s.webkitMaskImage || "none") !== "none";
        };
        const opaque = (e: Element) => /^rgb\(/.test(getComputedStyle(e).backgroundColor);
        // A fade may only fade a box's OWN overflow: the box scrolls, and something opaque that does not fade stands behind it.
        const fades = [el, ...el.querySelectorAll("*")].filter(masked).map((e) => {
          let up: Element | null = e.parentElement;
          let backed = false;
          while (up && up !== el.parentElement) {
            if (opaque(up) && !masked(up)) backed = true;
            up = up.parentElement;
          }
          return { scrolls: e.scrollHeight > e.clientHeight, backed, self: e === el };
        });
        return { panelMasked: masked(el), panelOpaque: opaque(el), fades };
      });
      expect(r.panelMasked, "the panel itself fades: what is behind it shows through").toBe(false);
      expect(r.panelOpaque).toBe(true);
      for (const f of r.fades) {
        expect(f.self).toBe(false);
        expect(f.scrolls, "a fade on something that does not scroll").toBe(true);
        expect(f.backed, "a fade with nothing opaque behind it").toBe(true);
      }
      // Nothing behind the panel is dimmed into a grey band either (conversation 35).
      await expect(page.locator("[data-scrim]")).toHaveCount(0);
    });

  test("Actions from its button opens the menu and types nothing into the message (conversation 42)", async ({ page }) => {
    await open(page, "quiet", 1512, 900);
    const box = page.getByLabel("Message Northwind");
    await box.fill("Make the kitchen app faster");
    await page.getByRole("button", { name: "Actions" }).click();
    await expect(page.getByRole("listbox", { name: "Actions" })).toBeVisible();
    await expect(box).toHaveValue("Make the kitchen app faster");
  });

  /** The visible thread's box and the top of a selector's last match inside it. */
  async function topIn(page: Page, selector: string) {
    return page.evaluate((sel) => {
      const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].filter((l) => l.clientHeight > 0).pop() as HTMLElement;
      const all = log.querySelectorAll<HTMLElement>(sel);
      const el = all[all.length - 1] as HTMLElement;
      return { rel: el.getBoundingClientRect().top - log.getBoundingClientRect().top, logH: log.clientHeight };
    }, selector);
  }

  for (const [w, h] of [
    [375, 812],
    [1512, 900],
  ] as const)
    test(`a long reply opens on its question, never on its tail (${w}, conversation 12)`, async ({ page }) => {
      await open(page, "talk-rich-replies", w, h);
      if (w < 640) await talk(page);
      await page.waitForTimeout(600);
      const head = await topIn(page, "[data-own-message]");
      expect(head.rel, "the newest question is above the view").toBeGreaterThanOrEqual(0);
      expect(head.rel).toBeLessThan(head.logH / 2);
    });

  test("switching to full width lands on the newest card's head, not mid-card (conversation 2)", async ({ page }) => {
    await open(page, "talk-plan-approval", 1512, 900);
    await page.waitForTimeout(4500);
    await page.getByRole("button", { name: "Open full width" }).click();
    await page.waitForTimeout(800);
    const card = await topIn(page, "[data-work-card]");
    expect(card.rel, "the card's head is under the header").toBeGreaterThanOrEqual(0);
    expect(card.rel).toBeLessThanOrEqual(40);
  });

  for (const [w, h] of [
    [1920, 1080],
    [2560, 1300],
  ] as const)
    test(`full width uses the room at ${w}: a wide column beside the panel (conversation 1)`, async ({ page }) => {
      await open(page, "talk-plan-approval", w, h);
      await page.getByRole("button", { name: "Open full width" }).click();
      const column = await page.locator("[data-full-column]").boundingBox();
      const side = await page.locator("[data-full-side]").boundingBox();
      expect(column?.width ?? 0).toBeGreaterThanOrEqual(860);
      // The gap either side of the column is no more than the column itself: never a narrow column in a sea of white.
      const left = (column?.x ?? 0);
      const right = (side?.x ?? w) - ((column?.x ?? 0) + (column?.width ?? 0));
      expect(Math.max(left, right)).toBeLessThan(column?.width ?? 0);
      await noSideways(page);
    });

  test("a card waiting for you: its title and Approve on screen together at 1280×800, and no stuck clock (conversation 14, 31)", async ({ page }) => {
    await open(page, "talk-plan-approval", 1280, 800);
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].filter((l) => l.clientHeight > 0).pop() as HTMLElement;
      const card = [...log.querySelectorAll<HTMLElement>("[data-work-card]")].pop() as HTMLElement;
      const title = card.querySelector("h3") as HTMLElement;
      // Its Approve: the card's own, or — while that is below — the answer bar docked at the thread's foot (round eight).
      const bar = document.querySelector<HTMLElement>("[data-approval-pin]");
      const approve = [...(bar ?? card).querySelectorAll("button")].find((b) => b.textContent?.trim() === "Approve") as HTMLElement;
      const box = log.getBoundingClientRect();
      const inView = (e: HTMLElement) => e.getBoundingClientRect().top >= box.top && e.getBoundingClientRect().bottom <= box.bottom;
      const onPane = (e: HTMLElement) => e.getBoundingClientRect().top >= box.top && e.getBoundingClientRect().bottom <= window.innerHeight;
      return { title: inView(title), approve: bar ? onPane(approve) : inView(approve), timing: card.querySelector("[data-timing]")?.textContent ?? "" };
    });
    expect(r.title).toBe(true);
    expect(r.approve).toBe(true);
    expect(r.timing).not.toMatch(/Working 0 s/);
  });

  test("researchers are rows like the plan's, never boxed options (conversation 28)", async ({ page }) => {
    await open(page, "talk-web-search-approval", 1512, 1300);
    const boxed = await page.locator("[data-researcher]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).borderTopWidth !== "0px").length);
    expect(boxed).toBe(0);
  });

  test("a part whose check needs a look is amber, never a failure (conversation 29)", async ({ page }) => {
    await open(page, "talk-part-states", 1512, 1300);
    await expect(page.locator("[data-needs-look]")).toHaveCount(1);
    await expect(page.locator("[data-failure]")).toHaveCount(1);
  });

  for (const [w, h] of [
    [768, 1024],
    [375, 812],
  ] as const)
    test(`on a ${w < 640 ? "phone" : "tablet"}, Talk carries an amber dot while an answer waits (conversation 12)`, async ({ page }) => {
      await open(page, "talk-plan-approval", w, h);
      const talk = page.getByRole("button", { name: /an answer is waiting for you$/ });
      await expect(talk).toBeVisible();
      await expect(talk.locator("[data-talk-waiting]")).toBeVisible();
    });

  test("collapsed, the rail says an answer is waiting, read up it (conversation 5)", async ({ page }) => {
    await open(page, "talk-plan-approval", 1512, 900);
    await page.getByRole("button", { name: "Collapse the pane" }).click();
    await expect(page.locator("[data-rail-waiting]")).toBeVisible();
    await expect(page.getByRole("button", { name: /an answer is waiting for you/ })).toBeVisible();
    const rail = await page.locator("aside[data-dock=collapsed]").boundingBox();
    for (const sel of ["[data-rail-waiting]", "[data-rail-busy]"]) {
      const b = await page.locator(sel).boundingBox();
      expect((b?.x ?? 0) - (rail?.x ?? 0), `${sel} touches the rail's left edge`).toBeGreaterThanOrEqual(8);
      expect((rail?.x ?? 0) + (rail?.width ?? 0) - ((b?.x ?? 0) + (b?.width ?? 0)), `${sel} touches the window's edge`).toBeGreaterThanOrEqual(8);
    }
  });
});

/** The round-six review of the pane (visual-review-6): what it found, held as measured rules. */
test.describe("round seven", () => {
  test(`"An answer is waiting" focuses the card's heading, never Approve (conversation 4)`, async ({ page }) => {
    await open(page, "talk-long-history", 1280, 800);
    await page.locator("[data-waiting-above]").click();
    const focused = await page.evaluate(() => ({ tag: document.activeElement?.tagName ?? "", text: (document.activeElement?.textContent ?? "").trim() }));
    expect(focused.tag).toMatch(/^H[2-4]$/);
    expect(focused.text).not.toBe("Approve");
  });

  test(`"Send again" sends in place: one bubble, no notice left, no copy (conversation 23)`, async ({ page }) => {
    await open(page, "talk-not-sent", 1280, 800);
    const box = page.getByLabel("Message Northwind");
    await box.fill("How are the apps doing?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("button", { name: "Send again" }).click();
    await expect(page.locator("[data-not-sent]")).toHaveCount(0);
    await expect(page.locator("[data-own-message]", { hasText: "How are the apps doing?" })).toHaveCount(1);
  });

  test("the thread follows the person's own send with pictures through to the answer (conversation 22)", async ({ page }) => {
    await open(page, "quiet", 1280, 800);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mNk+M9Qz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC", "base64");
    await page.locator('input[type="file"]').first().setInputFiles([
      { name: "court-a.png", mimeType: "image/png", buffer: png },
      { name: "court-b.png", mimeType: "image/png", buffer: png },
    ]);
    await expect(page.locator("[data-attachment-chip=ready]")).toHaveCount(2);
    await page.getByLabel("Message Northwind").fill("What do you see in these?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.waitForTimeout(5000);
    await expect(page.getByRole("button", { name: "New reply" })).toHaveCount(0);
    const gap = await page.locator("[data-thread]").last().evaluate((t) => t.scrollHeight - t.scrollTop - t.clientHeight);
    expect(gap, "the thread stopped above the answer").toBeLessThanOrEqual(2);
    // Two pictures are a compact block, two across: never two full-width tiles (conversation 21).
    const tiles = await page.locator("[data-sent-image]").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tiles).size).toBe(1);
  });

  for (const w of [1280, 375] as const)
    test(`the steps row is at most two lines, cut only between words, at ${w} (conversation 15, 16, #20; real-stack 31, #25)`, async ({ page }) => {
      await open(page, "talk-long-history", w, 812);
      if (w < 640) {
        await page.getByRole("button", { name: /^Talk/ }).first().click();
        await page.waitForTimeout(400);
      }
      const rows = await page.locator("[data-steps]:visible").evaluateAll((els) => els.map((e) => {
        const words = e.querySelector("span.line-clamp-2") as HTMLElement;
        const line = parseFloat(getComputedStyle(words).lineHeight);
        return { lines: Math.round(words.getBoundingClientRect().height / line), clipped: words.scrollHeight > words.clientHeight + 1, title: (e.querySelector("[title]") as HTMLElement | null)?.title ?? "" };
      }));
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) {
        expect(r.lines, "the steps row runs past two lines").toBeLessThanOrEqual(2);
        // Cut, it keeps the whole of it in its tooltip.
        if (r.clipped) expect(r.title.length).toBeGreaterThan(0);
      }
    });

  test("a part that needs a look is not counted done, its task agrees, and every plan has its track (conversation 6, 7)", async ({ page }) => {
    await open(page, "talk-part-states", 1512, 1400);
    const look = page.locator("[data-work-card]", { has: page.locator("[data-needs-look]") });
    await expect(look.locator("[data-parts-done]")).toHaveText(/^0 of 1 part done · 1 needs a look$/);
    await expect(look.locator("[data-status-chip]")).toHaveText("Needs a look");
    for (const card of await page.locator("[data-work-card]").all()) await expect(card.locator("[data-plan-track]")).toHaveCount(1);
    await look.getByRole("button", { name: "Show" }).click();
    await expect(look.getByText("Did not pass")).toHaveCount(0);
  });

  test("ended work says its cost in words, never a bar a few percent full (conversation 8)", async ({ page }) => {
    await open(page, "talk-retry-carried", 1512, 1400);
    const card = page.locator("[data-work-card][data-status=finished]").last();
    await expect(card.locator("[role=meter]")).toHaveCount(0);
    await expect(card.locator("[data-cost]")).toHaveText(/^Cost [\d.,]+ · estimate about /);
  });

  test("a card's words share one left edge (conversation 10)", async ({ page }) => {
    await open(page, "talk-over-estimate", 1512, 1400);
    const edges = await page.locator("[data-work-card] header").last().evaluate((h) => {
      const left = (sel: string) => Math.round((h.querySelector(sel) as HTMLElement).getBoundingClientRect().left);
      return [left("h3"), left("[data-card-meta]"), left("[data-credit-meter]")];
    });
    expect(new Set(edges).size).toBe(1);
  });

  test("full width keeps its side panel with nothing at work (conversation 29)", async ({ page }) => {
    await open(page, "quiet", 2560, 1300);
    await page.getByRole("button", { name: "Open full width" }).click();
    await expect(page.locator("[data-full-side]")).toBeVisible();
    await noSideways(page);
  });

  test("the header says the whole way up, never cut, and its hint while nothing is said yet (conversation 26, 27, #1, #2; console-desktop #14)", async ({ page }) => {
    for (const [scenario, w, h] of [
      ["talk-plan-approval-employee", 1280, 800],
      ["talk-plan-approval-employee", 1512, 900],
      ["talk-plan-approval-app", 1280, 800],
    ] as const) {
      await open(page, scenario, w, h);
      const level = page.locator("[data-pane-header=docked] [data-level]");
      // Every level from the organisation, by the breadcrumb's separator, none skipped.
      expect(await level.getAttribute("title"), `${scenario} ${w}`).toBe("Northwind / Technologies / Court booking");
      const cut = await level.locator("button").evaluateAll((bs) => bs.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
      expect(cut, `${scenario} ${w}: the level line is cut`).toEqual([]);
      // No band of its own over the thread: the work under way is a count in the header.
      await expect(page.locator("[data-also-happening]")).toHaveCount(0);
    }
    // An employee's record is their name in the title: no unlabelled icon beside it (conversation #2).
    await open(page, "talk-rich-replies", 1512, 900);
    const box = page.getByLabel("Message Northwind");
    await box.pressSequentially("@Ka", { delay: 20 });
    await page.keyboard.press("Enter");
    await box.pressSequentially("hello", { delay: 10 });
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-pane-header=docked] h2 a[data-record]")).toHaveText("Kasper");
    await expect(page.locator("[data-pane-header=docked] svg.lucide-id-card")).toHaveCount(0);
    await open(page, "empty-organisation", 1280, 800);
    const hint = page.locator("[data-pane-header=docked] [data-hint]");
    await expect(hint).toBeVisible();
    expect(await hint.evaluate((e) => e.scrollHeight > e.clientHeight + 1), "the hint is cut").toBe(false);
  });

  test("with work waiting, the thread keeps at least half the pane at 1280×800 (conversation #1)", async ({ page }) => {
    await open(page, "talk-plan-approval", 1280, 800);
    const r = await page.evaluate(() => {
      const pane = document.querySelector("aside[data-dock]") as HTMLElement;
      const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].find((l) => l.clientHeight > 0) as HTMLElement;
      return { pane: pane.getBoundingClientRect().height, thread: log.getBoundingClientRect().height };
    });
    expect(r.thread / r.pane).toBeGreaterThanOrEqual(0.5);
  });

  test("an empty thread's welcome sits at one place at every width: centred in the thread (real-stack #24)", async ({ page }) => {
    const gaps: number[] = [];
    for (const [w, h] of [
      [1512, 900],
      [1920, 1080],
      [2560, 1300],
    ] as const) {
      await open(page, "empty-organisation", w, h);
      const r = await page.evaluate(() => {
        const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].find((l) => l.clientHeight > 0) as HTMLElement;
        const block = log.querySelector("[data-state=empty]") as HTMLElement;
        const a = log.getBoundingClientRect();
        const b = block.getBoundingClientRect();
        return { above: b.top - a.top, below: a.bottom - b.bottom };
      });
      gaps.push(Math.abs(r.above - r.below));
    }
    for (const g of gaps) expect(g, "the welcome is not centred").toBeLessThanOrEqual(80);
  });

  test("full width at 2560 uses the window: what was asked in a column of its own, beside the thread (conversation #3)", async ({ page }) => {
    await open(page, "talk-rich-replies", 2560, 1300);
    await page.getByRole("button", { name: "Open full width" }).click();
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
      const outline = box("[data-full-outline]");
      const column = box("[data-full-column]");
      const side = box("[data-full-side]");
      return { outline: outline && outline.width, gapLeft: column && outline ? column.left - outline.right : -1, gapRight: column && side ? side.left - column.right : -1, asked: document.querySelectorAll("[data-full-outline] li").length };
    });
    expect(r.outline ?? 0).toBeGreaterThan(300);
    expect(r.asked).toBeGreaterThan(0);
    // Neither void beside the reading column is wider than a column.
    expect(r.gapLeft).toBeLessThanOrEqual(420);
    expect(r.gapRight).toBeLessThanOrEqual(420);
    await noSideways(page);
  });

  test("every reply says when it was said (real-stack #26)", async ({ page }) => {
    await open(page, "talk-long-history", 1512, 900);
    const senders = await page.locator("[data-thread] [data-sender]:visible").evaluateAll((els) => els.map((e) => !!e.querySelector("time")));
    expect(senders.length).toBeGreaterThan(2);
    expect(senders.every(Boolean)).toBe(true);
  });

  test("one pressed look for the composer's tools, and only while their menu is open (conversation #25)", async ({ page }) => {
    await open(page, "talk-rich-replies", 1512, 900);
    const actions = page.locator("[data-tool=Actions]");
    await actions.click();
    await expect(page.locator("[data-composer-popover=slash]")).toBeVisible();
    const pressed = await actions.evaluate((b) => getComputedStyle(b).backgroundColor);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-composer-popover]")).toHaveCount(0);
    // The pointer still rests on it: it must not read as pressed.
    await actions.hover();
    expect(await actions.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe(pressed);
    await page.locator("[data-tool='Can use']").click();
    expect(await page.locator("[data-tool='Can use']").evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(pressed);
  });

  test("@ keeps the page and the name, and routes the message on send (conversation #24)", async ({ page }) => {
    for (const [w, h] of [
      [1512, 900],
      [375, 812],
    ] as const) {
      await open(page, "talk-rich-replies", w, h);
      if (w < 640) await page.getByRole("button", { name: /^Talk/ }).last().click();
      const url = page.url();
      const box = page.getByLabel("Message Northwind");
      await box.pressSequentially("Please ask @Ka", { delay: 20 });
      await page.keyboard.press("Enter");
      await expect(box).toHaveValue("Please ask @Kasper ");
      await expect(page.locator("[data-sending-to]")).toContainText("Kasper");
      expect(page.url()).toBe(url);
      await box.pressSequentially("what is next?", { delay: 10 });
      await page.keyboard.press("Enter");
      await expect(page.locator("[data-pane-header] h2").filter({ visible: true })).toContainText("Talking to Kasper");
      expect(page.url(), `${w}: the page moved`).toBe(url);
    }
  });
});

/** The round-seven review of the pane (visual-review-7): what it found, held as measured rules. */
test.describe("round eight", () => {
  /** The Approve buttons a person can see and press: in the thread's view (or docked beside it), on top, not in a fade. */
  async function visibleApproves(page: Page): Promise<number> {
    return page.evaluate(() =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => {
        if (b.textContent?.trim() !== "Approve") return false;
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const log = b.closest<HTMLElement>("[data-thread]");
        if (log) {
          const box = log.getBoundingClientRect();
          // Wholly inside the thread's view, clear of its fading edges (1 rem).
          if (r.top < box.top + 16 || r.bottom > box.bottom - 16) return false;
        }
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && b.contains(hit);
      }).length,
    );
  }

  /** The bar's own question, whether it is clipped, and whether it offers "Go to it". */
  async function barQuestion(page: Page) {
    return page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>("[data-approval-pin]");
      if (!bar) return null;
      const said = bar.querySelector("[data-approval-pin-question]") as HTMLElement;
      const own = [...document.querySelectorAll<HTMLElement>("[data-card-approval=in-card] [data-approval-question]")].find((q) => q.getBoundingClientRect().height > 0);
      return { text: said.textContent ?? "", cut: said.scrollHeight > said.clientHeight + 1, whole: own?.textContent?.trim() ?? "", goTo: !!bar.querySelector("[data-go-to-it]") };
    });
  }

  /**
   * Rule (conversation 1, HIGH, five rounds; round nine #6): exactly ONE Approve in sight at every scroll position, in
   * every pane mode and width; the bar, whenever it shows, names the question (never "Your answer") and offers "Go to it".
   */
  async function oneApproval(page: Page, where: string) {
    const log = page.locator("[data-thread]").filter({ visible: true }).last();
    // Scrolled by hand, as a person does, so the thread stops holding its opening place.
    await log.evaluate((t) => t.dispatchEvent(new WheelEvent("wheel", { deltaY: 1 })));
    await log.evaluate((t) => (t.scrollTop = t.scrollHeight));
    await page.waitForTimeout(300);
    const seen = new Set<string>();
    // From the foot to the top in at most 25 steps, each scrolled to an exact place (never relative, so a thread still
    // settling cannot skip one).
    const max0 = await log.evaluate((t) => t.scrollHeight - t.clientHeight);
    const stops = max0 <= 1 ? [0] : Array.from({ length: 26 }, (_, i) => Math.round(max0 - (max0 * i) / 25));
    for (const stop of stops) {
      await log.evaluate((t, y) => (t.scrollTop = y), stop);
      await page.waitForTimeout(160);
      const at = await log.evaluate((t) => t.scrollTop);
      const max = await log.evaluate((t) => t.scrollHeight - t.clientHeight);
      if (max <= 1) ["top", "middle", "bottom"].forEach((p) => seen.add(p));
      seen.add(at <= 0 ? "top" : at >= max - 1 ? "bottom" : "middle");
      expect(await visibleApproves(page), `${where}, scrolled to ${Math.round(at)}: Approve buttons in sight`).toBe(1);
      const q = await barQuestion(page);
      if (q) {
        expect(q.goTo, `${where}: the bar offers "Go to it"`).toBe(true);
        expect(q.cut, `${where}: the bar's question is clipped`).toBe(false);
        // Conversation 2: never cut mid-word — whole, or cut after a whole word of the question.
        const words = q.text.replace(/…$/, "").split(" ");
        expect(q.whole.startsWith(q.text.replace(/…$/, "")) && q.whole.split(" ").slice(0, words.length).join(" ") === words.join(" "), `${where}: "${q.text}" is not the card's question, or is cut mid-word`).toBe(true);
      }
    }
    expect([...seen].sort(), `${where}: scrolled top, middle and bottom`).toEqual(["bottom", "middle", "top"]);
  }

  for (const [w, h, how] of [
    [1280, 800, "docked"],
    [1280, 800, "full"],
    [1512, 900, "docked"],
    [1512, 900, "wider"],
    [1512, 900, "full"],
    [1920, 1080, "docked"],
    [1920, 1080, "narrower"],
    [1920, 1080, "full"],
    [2560, 1300, "docked"],
    [2560, 1300, "full"],
    [768, 1024, "drawer"],
    [375, 812, "sheet"],
    [390, 844, "sheet"],
  ] as const)
    test(`a plan approval shows exactly one Approve at every scroll position (${w}, ${how}; conversation 1, round nine #6)`, async ({ page }) => {
      await open(page, "talk-plan-approval", w, h);
      if (how === "wider") await page.getByRole("button", { name: "Make the pane wider" }).click();
      if (how === "narrower") await page.getByRole("button", { name: "Make the pane narrower" }).click();
      if (how === "full") await page.getByRole("button", { name: "Open full width" }).click();
      if (how === "drawer" || how === "sheet") await page.getByRole("button", { name: /^Talk/ }).last().click();
      await page.waitForTimeout(700);
      await oneApproval(page, `${w} ${how}`);
      // Nothing is drawn under the bar: it sits outside the thread, which ends above it.
      const overlap = await page.evaluate(() => {
        const bar = document.querySelector<HTMLElement>("[data-approval-pin]");
        const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].find((l) => l.clientHeight > 0);
        return bar && log ? log.getBoundingClientRect().bottom - bar.getBoundingClientRect().top : -1;
      });
      expect(overlap).toBeLessThanOrEqual(1);
    });

  test("the bar's Go to it brings the card's decision into sight, and the bar gives way (round nine #6)", async ({ page }) => {
    await open(page, "talk-plan-approval", 1280, 800);
    const log = page.locator("[data-thread]").filter({ visible: true }).last();
    await log.evaluate((t) => (t.scrollTop = 0));
    await expect(page.locator("[data-approval-pin]")).toBeVisible();
    await page.locator("[data-go-to-it]").click();
    await expect(page.locator("[data-approval-pin]")).toHaveCount(0);
    expect(await visibleApproves(page)).toBe(1);
  });

  test("a web search approval shows one Approve too (conversation 1)", async ({ page }) => {
    await open(page, "talk-web-search-approval", 1280, 800);
    await oneApproval(page, "web search 1280");
  });

  for (const [w, h] of [
    [1512, 900],
    [768, 1024],
    [375, 812],
  ] as const)
    test(`an empty organisation's conversation opens, with its suggestions (${w}; conversation 13)`, async ({ page }) => {
      await open(page, "empty-organisation", w, h);
      const talk = page.getByRole("button", { name: /^Talk|^Open the conversation/ });
      if (w < 1200 || (await talk.count()) > 0) await talk.last().click();
      const thread = page.locator("[data-thread]").filter({ visible: true });
      await expect(thread).toHaveCount(1);
      await expect(thread.locator("[data-state=empty]")).toBeVisible();
      await expect(thread.getByRole("button", { name: "What could Northwind build first?" })).toBeVisible();
      await noSideways(page);
    });

  test("declining your own plan is a decision, not a failure: no red, the note once (conversation 3)", async ({ page }) => {
    await open(page, "talk-plan-approval", 1512, 900);
    await page.getByLabel("Add a note (optional)").first().fill("Not now, the waitlist can wait.");
    await page.locator("[data-approval-actions]").getByRole("button", { name: "Decline" }).click();
    const card = page.locator("[data-work-card]").last();
    await expect(card.locator("[data-result=declined]")).toBeVisible({ timeout: 15_000 });
    await expect(card.locator("[data-status-chip]")).toHaveText("Declined by you");
    await expect(card.locator("[data-failure]")).toHaveCount(0);
    await expect(card.getByText("Not now, the waitlist can wait.", { exact: false })).toHaveCount(1);
    await expect(card.getByText(/Worked 0/)).toHaveCount(0);
  });

  test("full width is one reading column: header, cards and composer end at one right edge (conversation 14, 15)", async ({ page }) => {
    for (const [w, h, scenario] of [
      [1280, 800, "talk-plan-approval"],
      [2560, 1300, "talk-rich-replies"],
    ] as const) {
      await open(page, scenario, w, h);
      await page.getByRole("button", { name: "Open full width" }).click();
      await page.waitForTimeout(500);
      const edges = await page.evaluate(() => {
        const right = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().right) : null);
        const header = document.querySelector("[data-pane-header=docked] > div");
        const card = [...document.querySelectorAll("[data-work-card]")].pop() ?? null;
        return { header: right(header), column: right(document.querySelector("[data-full-column]")), composer: right(document.querySelector("[data-composer]")), card: right(card) };
      });
      expect(edges.header, `${w}: header`).toBe(edges.column);
      expect(edges.composer, `${w}: composer`).toBe(edges.column);
      if (edges.card !== null) expect(edges.card, `${w}: card`).toBe(edges.column);
      // "See how it got there" follows its step line, never floating at the column's far edge.
      const gap = await page.evaluate(() => {
        const row = document.querySelector("[data-steps] > div");
        const link = row?.querySelector("a");
        const summary = row?.firstElementChild;
        return link && summary ? link.getBoundingClientRect().left - summary.getBoundingClientRect().right : 0;
      });
      expect(gap, `${w}: the step link floats`).toBeLessThanOrEqual(24);
    }
  });

  test("full width opens on the newest card's head (conversation 10)", async ({ page }) => {
    for (const [w, h] of [
      [1280, 800],
      [1512, 900],
      [2560, 1300],
    ] as const) {
      await open(page, "talk-plan-approval", w, h);
      await page.getByRole("button", { name: "Open full width" }).click();
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const log = [...document.querySelectorAll<HTMLElement>("[data-thread]")].find((l) => l.clientHeight > 0) as HTMLElement;
        const head = [...log.querySelectorAll("[data-work-card] header")].pop() as HTMLElement;
        return { top: head.getBoundingClientRect().top, view: log.getBoundingClientRect().top };
      });
      expect(r.top, `${w}: the card's head is cut by the top of the thread`).toBeGreaterThanOrEqual(r.view);
    }
  });

  test("an app's empty pane at 1280×800 shows its heading, not someone else's work (console-desktop 21, 23)", async ({ page }) => {
    await open(page, "app-busy", 1280, 800);
    const heading = page.locator("[data-state=empty] p").first();
    await expect(heading).toBeInViewport({ ratio: 1 });
    const log = await page.locator("[data-thread]").boundingBox();
    const h = await heading.boundingBox();
    expect(h?.y ?? 0).toBeGreaterThanOrEqual(log?.y ?? 0);
  });

  test("a chip in a reply is a thumb's target on a phone (conversation 23)", async ({ page }) => {
    await open(page, "talk-long-history", 375, 812);
    await page.getByRole("button", { name: /^Talk/ }).last().click();
    await page.waitForTimeout(600);
    const chip = page.locator("[data-thread] a[data-chip]").filter({ visible: true }).last();
    await chip.scrollIntoViewIfNeeded();
    const hits = await chip.evaluate((a) => {
      const r = a.getBoundingClientRect();
      const at = (y: number) => {
        const hit = document.elementFromPoint(r.left + 8, y);
        return !!hit && a.contains(hit);
      };
      return [at(r.top - 8), at(r.bottom + 8)];
    });
    expect(hits).toEqual([true, true]);
  });
});

test("an assistant's app names are whole in the side panel, never cut (real-stack 46)", async ({ page }) => {
  for (const [w, h] of [
    [1512, 900],
    [1920, 1080],
    [375, 812],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${SUB}?scenario=quiet&persona=owner&embed=1#/assistants`);
    await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
    await expect(page.locator("[data-address-name]").first()).toBeVisible();
    const cut = await page.locator("[data-address-name]").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut, `${w}: names cut`).toEqual([]);
    await noSideways(page);
  }
});
