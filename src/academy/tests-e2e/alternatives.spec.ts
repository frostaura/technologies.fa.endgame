import { expect, test } from "@playwright/test";

/**
 * The alternatives (`#/alternatives`): other ways the console could look, each a concept that plays
 * on a sample business in the browser. Reached from the header, each one played end to end in a
 * real browser, with no console error and nothing wider than the window.
 */

test("the header leads to the alternatives, and each concept is reached from its card", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await page.getByRole("navigation", { name: "Academy" }).getByRole("link", { name: "Alternatives" }).click();
  await expect(page).toHaveURL(/#\/alternatives$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Other ways Endgame could look");
  await expect(page.getByTestId("alternatives-note")).toContainText("not the product");
  for (const name of ["Just ask", "Today", "The street", "One step at a time"]) {
    await page.goto("./#/alternatives");
    await page.getByRole("list", { name: "The concepts" }).getByRole("link", { name: new RegExp(name) }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("region", { name: `${name}, a concept you can try` })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("Just ask: an idea is priced, researched and built from inside the conversation", async ({ page }) => {
  await page.goto("./#/alternatives/ask");
  await page.getByLabel("Ask your business anything").fill("I want customers to book a table online");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByRole("button", { name: /Research it · \d+ credits/ }).click();
  await page.getByRole("button", { name: /Build it/ }).click();
  await expect(page.getByRole("button", { name: "Try it" })).toBeVisible();
  // Leaving the concept unmounts it cleanly (its effect once returned a value, and React threw on leaving).
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.getByRole("link", { name: /Next: Today/ }).click();
  await expect(page.getByTestId("today-headline")).toContainText("things need you today");
  expect(errors).toEqual([]);
});

test("Today: every decision answered in turn, then everything on request", async ({ page }) => {
  await page.goto("./#/alternatives/today");
  for (let i = 0; i < 5; i++) await page.getByRole("article").getByRole("button").first().click();
  await expect(page.getByTestId("today-headline")).toHaveText("You're all caught up");
  await page.getByRole("button", { name: "Show me everything" }).click();
  await expect(page.getByText("Neighbourhood news").last()).toBeVisible();
});

test("The street and One step at a time, played on a phone with nothing wider than the window", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("./#/alternatives/street");
  await page.getByRole("button", { name: /^Community:/ }).click();
  await expect(page.getByRole("complementary", { name: "Inside" })).toContainText("Set in this building");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto("./#/alternatives/road");
  await page.getByLabel("What is your business called?").fill("Juniper & Co.");
  await page.getByRole("button", { name: "That's the name" }).click();
  await page.getByLabel(/What would you like/).fill("customers order bread online");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "See the price first" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});
