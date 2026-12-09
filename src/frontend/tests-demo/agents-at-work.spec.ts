import { expect, test, type Page } from "@playwright/test";

/**
 * Agents in the conversation (ARCH-012, TALK-24), in the built demo: the organisation's pane posts the research under way —
 * who is doing it and what they are doing now — and a pause says why and what restarts it; the run's page leads with "Now".
 * Walked at a phone's, a laptop's and a wide desktop's width, each screen saved for a person to look at.
 */
const SUB = "/technologies.fa.endgame/demo/index.html";

async function open(page: Page, scenario: string, hash = "") {
  await page.goto(`${SUB}?scenario=${scenario}&persona=owner${hash}`);
}

for (const [name, width, height] of [
  ["phone", 375, 812],
  ["laptop", 1280, 800],
  ["wide", 1920, 1080],
] as const) {
  test(`the research is posted into the organisation's conversation, live, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "talk-agents-at-work");
    if (name === "phone") await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Talk/ }).click();
    else if (width < 1200) await page.getByRole("button", { name: /Open the conversation/ }).click();
    const post = page.locator("[data-agent-post=''][data-status='running']").first();
    await expect(post).toBeVisible({ timeout: 30_000 });
    await expect(post.locator("[data-poster]")).toContainText("market researcher");
    await expect(post.locator("[data-now]")).toContainText(/Searching|researchers searching|Weighing/);
    await expect(post.locator("[data-work-card]")).toBeVisible();
    await post.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results-demo/agents-at-work-${name}.png` });
  });
}

test("a pause for budget is said in the conversation with what restarts it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "talk-paused-for-budget");
  const pause = page.locator("[data-pause='budget']").first();
  await expect(pause).toBeVisible({ timeout: 30_000 });
  await expect(pause).toContainText("A top-up or a budget raise starts it again at once.");
  await expect(pause.getByRole("link", { name: "Top up or raise the budget" })).toBeVisible();
  await expect(pause.getByRole("button", { name: "Try it now" })).toBeEnabled();
  await pause.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results-demo/agents-paused-for-budget.png" });
});

test("the run's page leads with who is working and what they are doing now", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "talk-agents-at-work");
  const post = page.locator("[data-agent-post=''][data-status='running']").first();
  await expect(post).toBeVisible({ timeout: 30_000 });
  await post.getByRole("link", { name: "See the whole run" }).click();
  const now = page.locator("[data-run-now]");
  await expect(now).toBeVisible();
  await expect(now.locator("[data-now]")).not.toBeEmpty();
  await expect(now).toBeInViewport();
  await page.screenshot({ path: "test-results-demo/run-now-laptop.png" });
});
