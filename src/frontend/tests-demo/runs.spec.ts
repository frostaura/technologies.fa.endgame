import { expect, test, type Page } from "@playwright/test";

/**
 * A run's page in the built demo, at every size it is designed for: nothing scrolls sideways; the heading is a short
 * name that is never cut mid-word; the timeline is one grid, so every row's time sits in the same column; the steps are
 * gathered by part with the part the work is on open; the plan's tags sit in one place; a failed run never says it is
 * working or live; the parts' figures add up to the spent one; a part's tasks are said under it in the plan, so no side card
 * repeats them; where the page itself has the room the plan stands beside the steps; the controls sit on the heading's row;
 * and on a phone the decision comes before the controls, its note before its answers, and each step's time is a line under it.
 */

const SUB = "/technologies.fa.endgame/demo/index.html";

async function open(page: Page, scenario: string, width: number, height = 900) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await page.setViewportSize({ width, height });
  await page.goto(`${SUB}?scenario=${scenario}&persona=owner&embed=1`);
  await page.waitForFunction(() => !!(window as unknown as { endgameDemo?: unknown }).endgameDemo);
  await page.evaluate(() => (window as unknown as { endgameDemo: { settled: (ms: number) => Promise<void> } }).endgameDemo.settled(6000));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return problems;
}

async function noSideways(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "the page scrolls sideways").toBeLessThanOrEqual(cw);
}

for (const width of [375, 768, 1024, 1512, 1920, 2560]) {
  test(`a long failed run at ${width}: one grid, gathered by part, never "Live"`, async ({ page }) => {
    const problems = await open(page, "run-long", width, width < 640 ? 812 : 900);
    await noSideways(page);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText("Build: A sign-up sheet for the rowing club’s Saturday outings");
    // Two lines at most, never three.
    const lines = await h1.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    expect(lines).toBeLessThanOrEqual(width < 640 ? 3 : 2);
    await expect(page.getByText("Did not succeed").first()).toBeVisible();
    await expect(page.getByText("Live", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Working", { exact: true })).toHaveCount(0);
    // One card says how it ended: never one inside another.
    const ended = page.getByRole("region", { name: "How it ended" });
    await expect(ended).toHaveCount(1);
    expect(await ended.locator("section.rounded-md, div.rounded-md.border").count()).toBe(0);

    const parts = page.locator("ol[aria-label='Steps'] > li[data-part]");
    await expect(parts).toHaveCount(3);
    await expect(parts.nth(2)).toHaveAttribute("data-open", "true");
    await expect(parts.nth(0)).not.toHaveAttribute("data-open", "true");

    // Every row's time is in one column: the right edges of the times line up. On a phone the time is a line under the words.
    if (width >= 640) {
      const rights = await page.locator("ol[aria-label='Steps: Part 2 of 5'] > li time").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
      expect(rights.length).toBeGreaterThan(10);
      expect(new Set(rights).size, `times sit in ${new Set(rights).size} columns`).toBe(1);
    } else {
      const rows = page.locator("ol[aria-label='Steps: Part 2 of 5'] > li");
      const lines = page.locator("ol[aria-label='Steps: Part 2 of 5'] > li [data-meta-line]");
      expect(await lines.count()).toBe(await rows.count());
      // The words take the width beside the mark: no column of times and credits to their right.
      await expect(page.locator("ol[aria-label='Steps: Part 2 of 5'] > li time:visible")).toHaveCount(0);
    }

    // The status says it once: no kind word beside a heading that already opens with it.
    await expect(page.locator("header").getByText("Build", { exact: true })).toHaveCount(0);

    // The parts' figures add up to the spent figure, and what repairs used is said apart.
    const spent = (await page.getByRole("region", { name: "Cost" }).getByText(/credits$/).nth(1).textContent())?.trim();
    await expect(page.getByTestId("parts-add-up")).toContainText(`together ${spent}`);
    await expect(page.getByTestId("parts-add-up")).toContainText("never billed");

    // A part's tasks are said under it, its repeated checks once; no side card repeats them.
    await expect(page.getByTestId("part-tasks").nth(1)).toContainText("3 checks: sent back by QA engineer");
    await expect(page.getByTestId("part-tasks").nth(1)).toContainText("Check 4: did not pass by QA engineer");
    await expect(page.getByRole("list", { name: "Tasks" })).toHaveCount(0);

    // The plan's tags sit in one place on every item.
    const tags = page.locator("ol[aria-label='Parts of the plan'] > li [class*='rounded-full']");
    if (width >= 640 && (await tags.first().isVisible())) {
      const edges = await tags.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
      expect(new Set(edges).size).toBe(1);
    }

    // Every task is a part's, so there is no side panel; where the page has the room, the plan stands beside the steps.
    await expect(page.getByRole("complementary", { name: "Beside this page" })).toHaveCount(0);
    // The split is the page column's container query (`page-split:`): the frame is always there, a grid only with the room.
    const split = await page.locator("[data-split]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).display === "grid").length);
    if (width >= 1920) expect(split, "the plan stands beside the steps").toBe(1);
    if (width <= 1512) expect(split).toBe(0);
    if (split) {
      // How it ended leads the main column, over the plan and the steps at their width; the figures stand beside it (desktop 32,
      // real-stack 44).
      const steps = await page.locator("ol[aria-label='Steps']").boundingBox();
      const plan = await page.locator("section[aria-labelledby='plan-title']").boundingBox();
      const ended = await page.getByRole("region", { name: "How it ended" }).boundingBox();
      const cost = await page.getByRole("region", { name: "Cost" }).boundingBox();
      expect(plan && steps && Math.abs(plan.x - steps.x) <= 2 && plan.y < steps.y, "the plan is above the steps, in one column").toBe(true);
      expect(ended && plan && Math.abs(ended.x - plan.x) <= 2 && ended.y + ended.height <= plan.y, "how it ended leads, above the plan").toBe(true);
      expect(cost && ended && cost.x > ended.x + 300 && Math.abs(cost.y - ended.y) <= 24, "the figures stand beside how it ended, tops level").toBe(true);
      const list = await page.locator("ol[aria-label='Steps']").boundingBox();
      const planBox = await page.locator("section[aria-labelledby='plan-title']").boundingBox();
      expect(list?.width ?? 0).toBeGreaterThan(600);
      expect(planBox?.width ?? 0, "the plan is never squeezed into a side column").toBeGreaterThan(600);
    }
    // The title is never clamped to a narrow measure beside empty room: on one line from 1512 (desktop 32).
    if (width >= 1512) expect(lines).toBe(1);
    expect(problems).toEqual([]);
  });
}

test("a plan waiting on a phone: the decision first, its note before its answers, the controls after it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, "build-waiting-on-plan", 375, 812);
  await noSideways(page);
  const card = page.getByTestId("approval-card");
  const note = await card.getByLabel("Add a note (optional)").boundingBox();
  const approve = await card.getByRole("button", { name: "Approve" }).boundingBox();
  const pause = await page.getByRole("button", { name: "Pause" }).boundingBox();
  const cardBox = await card.boundingBox();
  expect(note && approve && note.y < approve.y).toBe(true);
  expect(cardBox && pause && cardBox.y < pause.y, "the decision comes before the controls").toBe(true);
});

test("a run waiting for its plan's sign-off is not shown as live or working (small 37)", async ({ page }) => {
  for (const [w, h] of [[375, 812], [1512, 900]] as const) {
    await open(page, "build-waiting-on-plan", w, h);
    await expect(page.getByText("Waiting for you", { exact: true }).first()).toBeVisible();
    await expect(page.locator("[data-live]")).toHaveCount(0);
    await expect(page.locator("ol[aria-label='Steps'] > li").getByText("Working", { exact: true })).toHaveCount(0);
  }
});

test("a failed run says so first, with no offer of a control the page does not have (real-stack 44)", async ({ page }) => {
  await open(page, "build-failed", 1512);
  const ended = page.getByRole("region", { name: "How it ended" });
  await expect(ended.getByRole("heading", { name: "It did not succeed" })).toBeVisible();
  await expect(ended).toHaveAttribute("data-tone", "bad");
});

test("a run its budget stopped says why once, in the budget's own tag (desktop 31)", async ({ page }) => {
  await open(page, "s3-budget-runs-out", 1512);
  await page.evaluate(() => (window as unknown as { endgameDemo: { clock: (a: { seek: number }) => Promise<void> } }).endgameDemo.clock({ seek: 120000 }));
  await expect(page.getByText("Stopped by its budget", { exact: true })).toBeVisible();
  await expect(page.getByText("Did not succeed", { exact: true })).toHaveCount(0);
  const ended = page.getByRole("region", { name: "How it ended" });
  await expect(ended.getByText(/credit budget ran out/)).toHaveCount(1);
});

test("a researcher with no steps yet offers nothing to open (desktop 30)", async ({ page }) => {
  await open(page, "research-running", 1512);
  await expect(page.getByText("Hide its steps")).toHaveCount(0);
  const empty = page.locator("li[data-group]").filter({ hasText: "Starting…" });
  expect(await empty.count()).toBeGreaterThan(0);
  await expect(empty.first().locator("button")).toHaveCount(0);
});

test("on a narrow page column the four cost figures sit two by two, every caption whole (small 1)", async ({ page }) => {
  await open(page, "run-long", 1024, 768);
  const cut = await page.getByRole("region", { name: "Cost" }).locator(".truncate").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  expect(cut).toEqual([]);
  const tops = await page.getByRole("region", { name: "Cost" }).locator(":scope > *").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(2);
});

test("a paused run shows no live pulse", async ({ page }) => {
  await open(page, "s3-waiting-for-budget", 1512);
  await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Live", { exact: true })).toHaveCount(0);
});

test("at 1024 the page keeps its width: no squeezed side column", async ({ page }) => {
  await open(page, "build-running", 1024, 768);
  const cost = await page.getByRole("region", { name: "Cost" }).boundingBox();
  // Beside the docked conversation (ARCH-012) the page column is what is left; the cost takes all of it.
  const main = await page.locator("main").boundingBox();
  expect(cost?.width ?? 0).toBeGreaterThan((main?.width ?? 0) - 100);
});

for (const width of [375, 768, 1280, 1920]) {
  test(`a live build at ${width}: the controls on the heading's row, one status signal, no empty tasks card`, async ({ page }) => {
    await open(page, "build-running", width, 900);
    await noSideways(page);
    // From 1024 the controls sit on the heading's row; narrower, a long name takes the row and they come under it.
    if (width >= 1024) {
      const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
      const pause = await page.getByRole("button", { name: "Pause" }).boundingBox();
      expect(h1 && pause && pause.y < h1.y + h1.height && pause.y + pause.height > h1.y, "Pause sits on the heading's row").toBe(true);
    }
    await expect(page.locator("header").getByText("Build", { exact: true })).toHaveCount(0);
    await expect(page.getByText("No tasks yet", { exact: false })).toHaveCount(0);
    // Each cost caption is one line, whole.
    const cut = await page.getByRole("region", { name: "Cost" }).locator(".truncate").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut).toEqual([]);
  });
}

test("a finished research run closes its outcome card with what was decided and what followed, never a second card (real-stack 5)", async ({ page }) => {
  await open(page, "research-verdict", 1512);
  await page.getByRole("link", { name: "See every step" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Research");
  const ended = page.getByRole("region", { name: "How it ended" });
  // This verdict was answered by auto-mode: the end says so and leads to the build that followed, never "the verdict waits"
  // (real-stack 5); one link, inside the card.
  await expect(ended).toContainText("Auto-mode chose to build it");
  await expect(ended).not.toContainText("waits for your decision");
  await expect(ended.getByRole("link", { name: /The work that followed/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /The work that followed|The verdict is ready/ })).toHaveCount(1);
});

/**
 * Round five (the work lane): how the work ended leads the page at every width — a failure is never read beside a green
 * plan (real-stack 44) — and on a long run the column beside the steps stays in view and of use all the way down: the
 * figures and an index of the parts, a press from anywhere (desktop 1).
 */
for (const [width, height] of [[1512, 900], [1920, 1080], [2560, 1300]] as const) {
  test(`a failed run at ${width}: the outcome leads, and the side column follows a long page`, async ({ page }) => {
    await open(page, "run-long", width, height);
    const ended = await page.getByRole("region", { name: "How it ended" }).boundingBox();
    const plan = await page.locator("section[aria-labelledby='plan-title']").boundingBox();
    const steps = await page.getByRole("heading", { name: "Step by step" }).boundingBox();
    expect(ended && plan && steps).toBeTruthy();
    if (!ended || !plan || !steps) return;
    // Above the plan and the steps, and never in a column to their right.
    expect(ended.y + ended.height).toBeLessThanOrEqual(plan.y);
    expect(ended.x).toBeLessThanOrEqual(plan.x + 1);
    const side = page.locator("[data-split-side]");
    if ((await side.evaluate((el) => getComputedStyle(el).display)) === "contents") return;
    // Beside the plan the index would only say the plan again (real-stack 22): it is there once the plan is out of sight.
    const index = page.getByTestId("parts-index");
    await expect(index).toHaveCount(0);
    // Scrolled to the foot of the steps, the figures and the index are on screen, under the header.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    // The index names every part of the plan, the one that stopped the work with its state.
    await expect(index).toBeVisible();
    await expect(index.locator("[data-index-part]")).toHaveCount(6);
    await expect(index.locator("[data-index-part]").filter({ hasText: "Did not pass" })).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Cost" })).toBeInViewport();
    await expect(index).toBeInViewport();
    const header = await page.locator("header").first().boundingBox();
    const cost = await page.getByRole("region", { name: "Cost" }).boundingBox();
    expect((cost?.y ?? 0) >= (header?.y ?? 0) + (header?.height ?? 0) - 1, "the figures slide under the header").toBe(true);
    // A press on a part takes the page to it, open.
    await index.locator("button[data-index-part]").filter({ hasText: "Part 1 of 5" }).click();
    const part = page.locator("li[data-part]").filter({ hasText: "Part 1 of 5" }).first();
    await expect(part).toHaveAttribute("data-open", "true");
    await expect(part).toBeInViewport();
    // And the index marks it as the part gone to, so a press on a part already in view still answers (the controls sweep).
    await expect(index.locator("button[data-index-part]").filter({ hasText: "Part 1 of 5" })).toHaveAttribute("aria-current", "step");
    // "Getting ready" too, whose key no selector can name (it did nothing at all: the controls sweep at 1,920).
    const ready = index.locator("button[data-index-part]").filter({ hasText: "Getting ready" });
    if (await ready.count()) {
      await ready.click();
      await expect(ready).toHaveAttribute("aria-current", "step");
      await expect(page.locator("li[data-part]").filter({ hasText: "Getting ready" }).first()).toBeInViewport();
    }
  });
}

test("a build waiting on its plan at 2560: one column in the side column, its gist whole, one tone for waiting on you", async ({ page }) => {
  await open(page, "build-waiting-on-plan", 2560, 1300);
  const card = page.getByTestId("approval-card");
  const words = await card.getByText("Accept this plan?").boundingBox();
  const approve = await card.getByRole("button", { name: "Approve" }).boundingBox();
  // The card heads the 32 rem sticky column beside the steps (desktop 25): two 220 px halves cut its gist and pushed Decline's
  // confirmation out of the card (desktop 1, 6), so there the answer comes under the question.
  expect(words && approve && approve.y >= words.y + words.height, "Approve stands under the question").toBe(true);
  const gist = await page.getByTestId("approval-gist").textContent();
  expect(gist?.trim().endsWith("…"), "the plan's gist is cut").toBe(false);
  // The run's tag and the card's say one thing in one tone (small 18).
  const tones = await page.locator("main").getByText(/^(Waiting for you|Needs you)$/).evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e.closest("[class*='bg-']") ?? e).backgroundColor))]);
  expect(tones).toHaveLength(1);
});

// Round six: what the fifth review found on the run page stays fixed.
for (const width of [1280, 1920]) {
  test(`at ${width} asking to cancel moves nothing above the confirmation, which opens in the flow under the controls (ARCH-011, desktop 1 by design)`, async ({ page }) => {
    await open(page, "build-running", width, 1000);
    // Measure where the header settles, not where its rise-in catches it.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => undefined))));
    const cancel = page.getByRole("main").getByRole("button", { name: "Cancel", exact: true });
    const h1 = page.getByRole("heading", { level: 1 });
    const [titleBefore, cancelBefore] = [await h1.boundingBox(), await cancel.boundingBox()];
    await cancel.click();
    const card = page.locator("[data-confirm]").first();
    await expect(card).toBeVisible();
    const [titleAfter, cancelAfter, box] = [await h1.boundingBox(), await cancel.boundingBox(), await card.boundingBox()];
    expect(Math.abs((titleAfter?.y ?? 0) - (titleBefore?.y ?? 0)), "the title moved").toBeLessThanOrEqual(1);
    expect(Math.abs((titleAfter?.height ?? 0) - (titleBefore?.height ?? 0)), "the title rewrapped").toBeLessThanOrEqual(1);
    expect(Math.abs((cancelAfter?.y ?? 0) - (cancelBefore?.y ?? 0)), "Cancel moved").toBeLessThanOrEqual(1);
    // In the flow, directly under the control row, never over the page.
    expect(await card.evaluate((el) => getComputedStyle(el).position)).not.toBe("absolute");
    const under = (box?.y ?? 0) - ((cancelAfter?.y ?? 0) + (cancelAfter?.height ?? 0));
    expect(under, "the confirmation is not directly under the controls").toBeGreaterThanOrEqual(0);
    expect(under).toBeLessThanOrEqual(24);
    // Beside the request, never an empty band the page's width under the title (desktop 2): the request stays where it was.
    const request = await page.getByTestId("run-request").boundingBox();
    expect((request?.x ?? 0) + (request?.width ?? 0), "the confirmation is not beside the request").toBeLessThanOrEqual((box?.x ?? 0) + 1);
    expect((box?.y ?? 0) - ((cancelAfter?.y ?? 0) + (cancelAfter?.height ?? 0)), "a band opens above the confirmation").toBeLessThanOrEqual(24);
    const main = await page.getByRole("main").boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0), "the confirmation runs past the page column").toBeLessThanOrEqual((main?.x ?? 0) + (main?.width ?? 0));
    // Round nine's two rules together: the full-column card and its place beside the request share the row, the request
    // never squeezed to a sliver (it read one word a line), the card never wider than its half.
    expect(request?.width ?? 0, "the request is squeezed beside the confirmation").toBeGreaterThanOrEqual(0.35 * (main?.width ?? 0));
  });
}

// Round nine: Decline's confirmation stays inside the card that asked, with the pane docked and collapsed (desktop 1).
for (const [width, height] of [
  [1280, 800],
  [1512, 900],
  [1920, 1080],
  [2560, 1300],
] as const) {
  test(`at ${width} Decline's confirmation stays inside its card and the page column`, async ({ page }) => {
    await open(page, "build-waiting-on-plan", width, height);
    const card = page.getByTestId("approval-card");
    await card.getByRole("button", { name: "Decline", exact: true }).click();
    const confirm = card.locator("[data-confirm]");
    await expect(confirm).toBeVisible();
    const [c, f, main] = [await card.boundingBox(), await confirm.boundingBox(), await page.getByRole("main").boundingBox()];
    if (!c || !f || !main) throw new Error("the card, its confirmation or the page column is not drawn");
    expect(f.x + f.width, "the confirmation leaves its card").toBeLessThanOrEqual(c.x + c.width + 1);
    expect(f.x, "the confirmation leaves its card").toBeGreaterThanOrEqual(c.x - 1);
    expect(f.x + f.width, "the confirmation slides under the pane").toBeLessThanOrEqual(main.x + main.width);
    const cut = await confirm.evaluate((el) => [...el.querySelectorAll("p")].filter((p) => p.scrollWidth > p.clientWidth + 1).length);
    expect(cut, "a sentence of the confirmation is cut").toBe(0);
    // Its column's width, never a narrow strip in a wide card (the side column's answer drew its box at 192 px), its two
    // choices side by side.
    // Measured against the card's widest column (one column in the side column; the answer's half where the card has two).
    const column = await confirm.evaluate((el) => (el.closest("[data-testid=approval-card]") as HTMLElement).getBoundingClientRect().width);
    const columns = await card.evaluate((el) => (getComputedStyle(el).display === "grid" ? 2 : 1));
    expect(f.width, "the confirmation is narrower than its card's column").toBeGreaterThanOrEqual((0.8 * (column - 48)) / columns - 24);
    const [yes, keep] = [await confirm.getByRole("button", { name: "Yes, decline" }).boundingBox(), await confirm.getByRole("button", { name: "Keep it" }).boundingBox()];
    expect(Math.abs((yes?.y ?? 0) - (keep?.y ?? 1)), "the two choices are stacked").toBeLessThanOrEqual(1);
  });
}

test("a plan's decline that stops the work is asked twice, then the plan no longer reads Proposed (desktop 2)", async ({ page }) => {
  await open(page, "build-waiting-on-plan", 1512);
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(page.getByText("Decline and stop this work?")).toBeVisible();
  await expect(page.getByText("Declined.", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Yes, decline" }).click();
  await expect(page.getByText("Declined by you").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0);
  await expect(page.locator("#plan-title").locator("xpath=../..").getByText("Proposed", { exact: true })).toHaveCount(0);
});

test("a build that failed part-way scores no saving against its estimate (console-small 32)", async ({ page }) => {
  await open(page, "build-failed", 1512);
  const cost = page.getByRole("region", { name: "Cost" });
  await expect(cost.getByText("Stopped early")).toBeVisible();
  await expect(cost.getByText(/After .* \(estimate 90\)/)).toBeVisible();
  await expect(cost.getByText(/% under/)).toHaveCount(0);
});

for (const scenario of ["build-failed", "run-long", "build-published"]) {
  test(`${scenario}: every figure on the page is the sum of the figures shown under it (desktop 21, real-stack 3, small 35)`, async ({ page }) => {
    await open(page, scenario, 1512);
    const cost = page.getByRole("region", { name: "Cost" });
    const figure = (text: string | null) => Number((/([\d.,]+)/.exec(text ?? "")?.[1] ?? "0").replace(/,/g, ""));
    const tile = async (label: string) =>
      figure(
        await cost.evaluate((region, l) => {
          for (const v of region.querySelectorAll("[data-stat-value]")) {
            let el: Element | null = v;
            while (el && el !== region && !(el.textContent ?? "").trim().startsWith(l)) el = el.parentElement;
            if (el && el !== region) return v.textContent;
          }
          return null;
        }, label),
      );
    const line = (await page.getByTestId("parts-add-up").textContent()) ?? "";
    const together = figure(/together ([\d.,]+)/.exec(line)?.[1] ?? "0");
    const repairs = figure(/and ([\d.,]+) more its repairs/.exec(line)?.[1] ?? "0");
    // The card and the line over the steps say one figure each, from the same calls.
    expect(await tile("Spent")).toBe(together);
    expect(await tile("Not charged"), "Not charged disagrees with what the parts' repairs add up to").toBe(repairs);
    // The parts' own figures add up to the line's, as shown; a part that includes lines under it says "in all" and they add up to it.
    const parts = await page.locator("ol[aria-label='Steps'] > li[data-part]").evaluateAll((lis) =>
      lis.map((li) => {
        const metas = [...li.querySelectorAll("[data-meta-line]")].map((m) => m.textContent ?? "");
        return metas;
      }),
    );
    const credits = (t: string) => Number((/([\d.,]+) credits?/.exec(t)?.[1] ?? "0").replace(/,/g, ""));
    const sum = parts.reduce((n, metas) => n + credits(metas[0] ?? ""), 0);
    expect(Math.abs(sum - together), "the parts do not add up to the line over them").toBeLessThan(together >= 10 ? 1 : 0.011);
    if (scenario === "build-failed") {
      // A stopped build is never scored as a saving, in the card or in the step that scored it.
      await expect(page.getByText(/\(\d+% under\)/)).toHaveCount(0);
      await expect(page.getByText("Stopped after 0.83 credits (estimate 90)")).toHaveCount(1);
    }
  });
}

test("a finished build's actions sit under its title, never squeezing it (real-stack 22)", async ({ page }) => {
  await open(page, "build-published", 1512);
  const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
  const actions = await page.locator("[data-run-controls]").boundingBox();
  expect(actions && h1 && actions.y >= h1.y + h1.height - 1, "the actions sit beside the title").toBe(true);
});

test("at 2560 a step's words take the row's width up to its cost column (desktop 17)", async ({ page }) => {
  await open(page, "run-long", 2560, 1300);
  const r = await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("li[data-seq]")].filter((li) => li.offsetParent);
    return rows.map((li) => {
      const words = li.querySelector<HTMLElement>("div > p, div > .text-ink-body");
      const box = li.getBoundingClientRect();
      return words ? { cap: words.getBoundingClientRect().width, row: box.width } : null;
    }).filter(Boolean) as { cap: number; row: number }[];
  });
  // No step's words are held to a reading measure: their box runs to the cost column (the row less its mark and two figure columns).
  for (const x of r) expect(x.cap, "a step's words stop short of the row").toBeGreaterThan(x.row - 2 * 16 - 32 - 12 * 3 - 104 - 84 - 40);
});

// Round eight. A waiting run keeps its decision in view where the page has a sticky column (desktop 25), and a long run's trail
// is cut by the room the row has, never at a fixed length while the header has room to spare (desktop 24).
for (const [width, height] of [[1920, 1080], [2560, 1300]] as const) {
  test(`at ${width} the decision a run waits on stays in view as the steps scroll (desktop 25)`, async ({ page }) => {
    await open(page, "build-waiting-on-plan", width, height);
    const decision = page.getByRole("region", { name: "Waiting for your approval" });
    await expect(decision).toBeVisible();
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(300);
    const box = await decision.boundingBox();
    expect(box && box.y >= 0 && box.y + 40 <= height, "the decision scrolled away").toBe(true);
    await expect(decision.getByRole("button", { name: /Approve|Agree|Accept/ }).first()).toBeInViewport();
  });

  test(`at ${width} a run's trail says its whole name when the header has the room (desktop 24)`, async ({ page }) => {
    await open(page, "run-long", width, height);
    const last = page.getByRole("navigation", { name: "Where you are" }).locator("[aria-current='page']");
    const r = await last.evaluate((el) => ({ text: el.textContent ?? "", sw: el.scrollWidth, cw: el.clientWidth }));
    expect(r.text.endsWith("…"), `the trail is cut at a fixed length: ${r.text}`).toBe(false);
    expect(r.sw, "the trail's name is cut").toBeLessThanOrEqual(r.cw + 1);
  });
}

// Round nine: on a wide card a plan's tags stand by their words, in one column (desktop 6).
test("at 2560 a plan's tags stand by their words, one column for every row", async ({ page }) => {
  await open(page, "build-waiting-on-plan", 2560, 1300);
  const rows = await page.locator("li[data-item]").evaluateAll((els) =>
    els.map((li) => {
      const grid = li.firstElementChild as HTMLElement;
      const words = grid.children[1]?.getBoundingClientRect();
      const tag = grid.children[2]?.getBoundingClientRect();
      return { gap: tag && words ? tag.left - words.right : 0, left: Math.round(tag?.left ?? 0) };
    }),
  );
  expect(rows.length).toBeGreaterThan(1);
  for (const r of rows) expect(r.gap, "a tag stands far from its words").toBeLessThan(260);
  expect(new Set(rows.map((r) => r.left)).size, "the tags are not in one column").toBe(1);
});

for (const width of [320, 375]) {
  test(`a step's words take the row's width under its mark on a ${width} phone (final review small #20)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "build-published", width, 800);
    await noSideways(page);
    const last = page.locator("ol[aria-label='Steps'] > li[data-part]").last();
    if ((await last.getAttribute("data-open")) === null) await last.locator(":scope > button").click();
    // The indent stays (the hierarchy, and the academy's step number sits in it); the detail under a title starts under the
    // mark, not beside it, so two levels of indent never leave it a 170 px column.
    const rows = await last.locator("li[data-seq]").evaluateAll((lis) =>
      lis
        .flatMap((li) => {
          const mark = li.firstElementChild?.getBoundingClientRect();
          const detail = li.querySelector("p")?.getBoundingClientRect();
          return mark && detail && detail.width > 0 ? [{ markLeft: Math.round(mark.left), left: Math.round(detail.left), width: Math.round(detail.width) }] : [];
        }),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.left, "the detail starts under the mark").toBe(r.markLeft);
      expect(r.width).toBeGreaterThanOrEqual(width - 110);
    }
  });
}
