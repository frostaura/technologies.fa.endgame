import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import jsQR from "jsqr";

const SITE_URL = process.env.SITE_URL?.trim() || "https://frostaura.github.io/technologies.fa.endgame/";
const double = readFileSync(path.resolve(import.meta.dirname, "../test-double/demo/index.html"), "utf8");

/** Every test fails on any console error or uncaught exception. */
let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function withDemo(page: Page) {
  await page.route("**/demo/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: double }));
}

async function received(page: Page): Promise<string[]> {
  const frame = page.frameLocator("[data-testid=demo-frame]");
  return frame.locator("#log li").allTextContents();
}

test("the cover names the academy and its QR code reads the site's address", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "The Endgame Academy" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start learning" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the live demo" })).toBeVisible();
  const pixels = await page.locator("[data-testid=qr] svg").evaluate(async (svg) => {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const [rect, pathEl] = [svg.querySelector("rect"), svg.querySelector("path")];
    clone.querySelector("rect")?.setAttribute("fill", getComputedStyle(rect as Element).fill);
    clone.querySelector("path")?.setAttribute("fill", getComputedStyle(pathEl as Element).color);
    clone.setAttribute("width", "400");
    clone.setAttribute("height", "400");
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(img, 0, 0, 400, 400);
    return Array.from(ctx.getImageData(0, 0, 400, 400).data);
  });
  const code = jsQR(Uint8ClampedArray.from(pixels), 400, 400);
  expect(code?.data).toBe(SITE_URL);
  await expect(page.getByText(SITE_URL.replace(/^https:\/\//, ""), { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "The academy (PDF)" })).toHaveAttribute("href", "./academy.pdf");
  const pdf = await page.request.get("./academy.pdf");
  expect(pdf.status()).toBe(200);
});

test("a refusal message someone saw on screen finds the flow that explains it", async ({ page }) => {
  await withDemo(page);
  await page.goto("./");
  await page.keyboard.press("/");
  const box = page.getByRole("combobox", { name: "Search the academy" });
  await expect(box).toBeFocused();
  await box.fill("Endgame is invite-only. Sign in, or register with the invitation code");
  // A sentence only one flow's screen shows names that flow beyond doubt (ARCH-010, Search): its row is the one marked,
  // and Enter opens it with no arrow pressed — the person pasted what they saw, not a few words to browse by.
  const option = page.getByRole("option").filter({ hasText: "ID-07" });
  await expect(option).toBeVisible();
  await expect(option).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[role=option][aria-selected=true]")).toHaveCount(1);
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/flow\/ID-07/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Try to register without an invitation");
});

test("stepping through a scripted flow sends the live console each op in order", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/IDEA-02");
  await expect.poll(() => received(page)).toEqual([
    "reset {}",
    'goto {"route":"/","persona":"owner","scenario":"established"}',
    expect.stringMatching(/^act \{"actions":\[\{"click":\{"text":"New idea"\}\}/),
    expect.stringMatching(/^highlight \{"text":"New idea"/),
  ]);
  const ops = async () => (await received(page)).map((l) => l.split(" ")[0]);
  const first = ["reset", "goto", "act", "highlight"];
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[aria-current=step]")).toContainText("Where it goes");
  await expect.poll(ops).toEqual([...first, "act", "highlight"]);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[aria-current=step]")).toContainText("Type the idea");
  await expect.poll(ops).toEqual([...first, "act", "highlight", "act", "highlight"]);
  // A step with nothing to do in the console only moves the spotlight.
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/#\/flow\/IDEA-02\/step\/4$/);
  await expect.poll(ops).toEqual([...first, "act", "highlight", "act", "highlight", "highlight"]);
  expect((await received(page))[6]).toContain('"text":"A court-booking waiting list');
  // "Show me again" resets the console and replays up to this step.
  await page.getByRole("button", { name: "Show me again" }).click();
  await expect.poll(async () => (await received(page)).slice(9).map((l) => l.split(" ")[0]).at(-1)).toBe("highlight");
  const replay = (await received(page)).slice(9).map((l) => l.split(" ")[0]);
  expect(replay[0]).toBe("reset");
});

test("a terminal step types its command and prints its output", async ({ page }) => {
  await page.goto("./#/flow/OPS-12/step/2");
  await expect(page.getByTestId("terminal")).toContainText("BACKUP_ID=", { timeout: 10_000 });
  await expect(page.getByRole("banner")).toContainText("Operator handbook");
});

test("under reduced motion, the terminal shows its whole output at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#/flow/OPS-12/step/2");
  await expect(page.getByTestId("terminal")).toContainText("BACKUP_ID=", { timeout: 1000 });
});

test("without the demo, a live step says once that the console could not be loaded and still teaches", async ({ page }) => {
  await page.route("**/demo/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("./#/flow/ORG-04");
  await expect(page.getByText("The live console could not be loaded here")).toBeVisible({ timeout: 15_000 });
  // The step's captured picture stands in for the console; with none captured, the flow's facts do.
  await expect(page.locator('img[src*="shots/"]').or(page.getByTestId("facts")).first()).toBeVisible();
  await expect(page.getByText("The header shows:")).toBeVisible();
  errors = errors.filter((e) => !/404|Failed to load resource/.test(e));
});

test("the academy works from the keyboard alone", async ({ page }) => {
  await withDemo(page);
  await page.goto("./");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
  await page.keyboard.press("/");
  await page.keyboard.type("Sign in with a passkey");
  // A button several flows press names none of them (ARCH-010, Search): no row is marked until the arrows pick one, and
  // the first arrow down picks the first row — the one Enter then opens.
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  await expect(page.locator("[role=option][aria-selected=true]")).toHaveCount(0);
  const at = (await options.allTextContents()).findIndex((t) => t.includes("ID-02"));
  expect(at).toBeGreaterThanOrEqual(0);
  for (let i = 0; i <= at; i++) await page.keyboard.press("ArrowDown");
  await expect(options.nth(at)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/flow\/ID-02/);
  await expect(page.locator("#main")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[aria-current=step]")).toContainText("asks the server for options");
  await expect(page.locator("[aria-current=step]")).toBeFocused();
  let found = false;
  for (let i = 0; i < 60 && !found; i++) {
    await page.keyboard.press("Tab");
    found = (await page.evaluate(() => document.activeElement?.textContent ?? "")).includes("Mark as done");
  }
  expect(found).toBe(true);
  await page.keyboard.press("Enter");
  // The one done toggle: the same control, now pressed and saying so.
  await expect(page.getByRole("button", { name: "Done", pressed: true })).toBeVisible();
  // And the way on takes the focus, one key from the next flow.
  await expect(page.getByTestId("next-flow").first()).toBeFocused();
});

test("progress is remembered, and the cover offers to resume", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/ID-01/step/3");
  await expect(page.locator("[aria-current=step]")).toContainText("They fill in");
  // A step counts as seen once it has been on screen for a moment.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("endgame-academy:progress:v2") ?? "")).toContain('"ID-01"');
  await page.goto("./#/");
  const card = page.getByRole("region", { name: "Pick up where you left off" });
  await expect(card).toContainText("ID-01");
  await expect(card).toContainText(/Step 3 of \d+/);
  await card.getByRole("link").click();
  await expect(page).toHaveURL(/#\/flow\/ID-01\/step\/3$/);
});

test("client navigation never mixes in the operator handbook", async ({ page }) => {
  for (const level of ["Foundation", "Core", "Advanced", "Developer"]) {
    await page.goto(`./#/path/${level}`);
    const ids = await page.locator("ol a span.font-mono").allTextContents();
    expect(ids.length).toBeGreaterThan(10);
    for (const operatorFlow of ["OP-02", "OPS-01", "OPS-12"]) expect(ids).not.toContain(operatorFlow);
  }
  await page.goto("./#/search?q=backup");
  await expect(page.getByRole("status")).toBeVisible();
  // The client results never list a handbook flow; the handbook's own hits follow under their heading, each marked as the handbook's.
  expect(await page.getByTestId("search-results").getByRole("link", { name: /OPS-12/ }).count()).toBe(0);
  await expect(page.getByTestId("search-handbook").getByRole("link", { name: /OPS-12/ })).toContainText("Operator handbook");
});

test("the address is the step: keys, Back and Forward, an edited address and scrolling all move it, and everything agrees", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/IDEA-02/step/1");
  const card = page.locator("[aria-current=step]");
  await expect(card).toContainText("New idea");
  const agrees = async (n: number, words: string) => {
    await expect(page).toHaveURL(new RegExp(`#/flow/IDEA-02/step/${n}$`));
    await expect(card).toContainText(words);
    await expect(page.getByText(new RegExp(`^Step ${n} of \\d+$`))).toBeVisible();
    // The console was last asked for this step's own spotlight.
    await expect.poll(async () => (await received(page)).filter((l) => l.startsWith("highlight")).length).toBeGreaterThan(0);
  };
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await agrees(3, "Type the idea");
  await page.goBack();
  await agrees(2, "Where it goes");
  await page.goForward();
  await agrees(3, "Type the idea");
  // A link to another step of the same flow, pasted into the address bar.
  await page.evaluate(() => (window.location.hash = "#/flow/IDEA-02/step/5"));
  await agrees(5, "");
  // Scrolling the steps beside the console, once it has come to rest on step 5: the step crossing the reading line becomes the step in the address.
  await page.waitForTimeout(1600);
  await page.evaluate(() => {
    const col = document.querySelector<HTMLElement>("[data-testid=side-column]");
    const el = document.getElementById("step-2");
    if (col && el) col.scrollTo({ top: col.scrollTop + el.getBoundingClientRect().top - col.getBoundingClientRect().top - col.clientHeight * 0.3 + 8 });
  });
  await agrees(2, "Where it goes");
});

test("the step being read has one outline; the keyboard's focus is a separate ring; a kind is named only where a flow mixes kinds", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/ORG-01/step/1");
  await page.keyboard.press("ArrowRight");
  const button = page.locator("[aria-current=step]");
  await expect(button).toBeFocused();
  const card = page.locator("[data-testid=step-card]", { has: button });
  // Focus is the academy's one ring, set inset on the step's button (round nine, academy #22: a dashed black outline on
  // step cards, clipped by the scroll area, where everything else had the blue ring); the step being read is the card's
  // own 2 px border round the whole card — two marks on two boxes, never one look for both (35).
  const ring = await button.evaluate((b) => ({ outline: getComputedStyle(b).outlineStyle, outlineColour: getComputedStyle(b).outlineColor, shadow: getComputedStyle(b).boxShadow }));
  // No outline is drawn (Tailwind's outline-none is a transparent one, kept for forced-colours mode).
  expect(ring.outline === "none" || ring.outlineColour === "rgba(0, 0, 0, 0)", `${ring.outline} ${ring.outlineColour}`).toBe(true);
  expect(ring.shadow).toMatch(/inset/);
  // Read once the card's border has finished easing in (its colour transitions; read mid-way it was 3% of the accent).
  await expect.poll(() => card.evaluate((c) => getComputedStyle(c).borderTopColor)).toMatch(/^rgb\(/);
  const edge = await card.evaluate((c) => ({ width: getComputedStyle(c).borderTopWidth, colour: getComputedStyle(c).borderTopColor }));
  expect(edge.width).toBe("2px");
  // The ring is drawn in the accent, the card's read border's colour: the same blue as every other focus ring.
  expect(ring.shadow).toContain(edge.colour);
  const [c, chip] = [await card.boundingBox(), await card.getByText("Request", { exact: true }).boundingBox()];
  expect(c && chip && chip.y + chip.height <= c.y + c.height && chip.y >= c.y).toBe(true);
  // A flow that shows every step the same way names no kind under its steps (47).
  await page.goto("./#/flow/OPS-12/step/1");
  await expect(page.getByTestId("side-column").getByText("Terminal", { exact: true })).toHaveCount(0);
  await page.goto("./#/flow/IDEA-02/step/1");
  await expect(page.getByTestId("side-column").getByText("Live", { exact: true })).toHaveCount(0);
});

test("a step's placeholders read as what they stand for, and quoted words on the end card stay legible", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/IDEA-02/step/2");
  const steps = page.getByRole("list", { name: "Steps" });
  await expect(steps.locator("var", { hasText: "your organisation’s name" }).first()).toBeVisible();
  await expect(steps).not.toContainText("{Org}");
  await page.goto("./#/flow/ID-02");
  const quoted = page.locator("#worked strong").first();
  await expect(quoted).toHaveText("“Sign out”");
  const [ink, ground] = await quoted.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el.closest("section") as Element).backgroundColor]);
  const lum = (rgb: string) => {
    const [r, g, b] = (rgb.match(/\d+/g) ?? []).slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(ink), lum(ground)].sort((a, b) => b - a) as [number, number];
  expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
});

const columnTop = (page: Page) => page.evaluate(() => document.querySelector("[data-testid=side-column]")?.scrollTop ?? -1);

test("a flow opened from the end of another starts at its top, on its first step", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/ID-02/step/4");
  await expect.poll(() => columnTop(page)).toBeGreaterThan(100);
  // The way on, pinned under the steps column.
  await page.getByTestId("side-footer").getByRole("link", { name: /^Next flow:/ }).click();
  await expect(page).toHaveURL(/#\/flow\/(?!ID-02)[A-Z]+-\d+\/step\/1$/);
  await expect.poll(() => columnTop(page)).toBe(0);
  // It stays there: the reading line does not carry the step on once the page has come to rest.
  await page.waitForTimeout(1200);
  await expect(page).toHaveURL(/\/step\/1$/);
  await expect(page.getByText(/^Step 1 of \d+$/)).toBeVisible();
});

/* ------------------------------------------------------------------ on a phone */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } as const;
const KEY = "endgame-academy:progress:v2";

async function phone(browser: import("@playwright/test").Browser, progress?: unknown) {
  const context = await browser.newContext(PHONE);
  if (progress) await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(progress)] as const);
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await withDemo(page);
  return { page, context };
}

const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** A sideways swipe, as touch events on the element under the point. */
async function swipe(page: Page, x0: number, x1: number, y: number) {
  await page.evaluate(
    ([a, b, yy]) => {
      const el = document.elementFromPoint(a, yy) as Element;
      const t = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(a)], changedTouches: [t(a)] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(b)] }));
    },
    [x0, x1, y] as const,
  );
}

const started = (flows: Record<string, [number, number, boolean]>, last: [string, number]) => {
  const now = Date.now();
  return {
    v: 2,
    flows: Object.fromEntries(Object.entries(flows).map(([id, [step, furthest, done]]) => [id, { step, furthest, done, started: now - 1e6, seen: now - 1e5, doneAt: done ? now - 1e5 : 0 }])),
    last: { flow: last[0], step: last[1], at: now - 1e5 },
    days: [],
  };
};

test("on a phone, every kind of page fits the width, with nothing to scroll sideways", async ({ browser }) => {
  const { page, context } = await phone(browser, started({ "ID-01": [3, 3, false] }, ["ID-01", 3]));
  for (const address of ["./", "./#/learn", "./#/path/Foundation", "./#/browse", "./#/area/01", "./#/search?q=invite", "./#/flow/IDEA-02/step/2", "./#/flow/OPS-12/step/2", "./#/progress", "./#/about", "./#/finish", "./#/operator", "./#/nowhere"]) {
    await page.goto(address);
    await expect(page.locator("#main")).toBeVisible();
    await page.waitForTimeout(300);
    expect(await fitsWidth(page), address).toBe(true);
  }
  await context.close();
});

test("on a phone, the cover and the header offer to pick up exactly where the learner left off", async ({ browser }) => {
  const { page, context } = await phone(browser, started({ "IDEA-02": [3, 4, false] }, ["IDEA-02", 3]));
  await page.goto("./");
  const card = page.getByRole("region", { name: "Pick up where you left off" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("IDEA-02");
  await expect(card).toContainText("Step 3 of 5");
  // The resume card is on the first screen, above the fold.
  const box = await card.boundingBox();
  expect(box && box.y + box.height <= 844 + 200).toBe(true);
  await expect(page.getByTestId("header-resume")).toBeVisible();
  await page.getByTestId("header-resume").click();
  await expect(page).toHaveURL(/#\/flow\/IDEA-02\/step\/3$/);
  await context.close();
});

test("on a phone, a path shows its progress and what is next, and a done flow is ticked in words too", async ({ browser }) => {
  const { page, context } = await phone(browser, started({ "ID-01": [7, 7, true] }, ["ID-01", 7]));
  await page.goto("./#/path/Foundation");
  await expect(page.getByTestId("path-progress")).toContainText(/1 of \d+/);
  await expect(page.getByRole("img", { name: /1 of \d+ flows done/ })).toBeVisible();
  const row = page.locator("#main ol").getByRole("link", { name: /ID-01/ }).first();
  await expect(row).toContainText("Done");
  await expect(page.locator("#main ol").getByText("Next up", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Continue with / })).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  await context.close();
});

test("on a phone, the player keeps the step and its controls in reach: buttons, swipes, the phone frame on top, nothing off screen", async ({ browser }) => {
  const { page, context } = await phone(browser);
  await page.goto("./#/flow/IDEA-02/step/1");
  const frame = page.getByTestId("frame");
  await expect(page.getByTestId("demo-frame")).toBeVisible();
  // The phone's own console, in a phone-shaped frame (frame 1).
  await expect(frame).toHaveAttribute("data-device", "phone");
  await expect(page.getByTestId("demo-frame")).toHaveAttribute("data-console-width", "390");
  // The full title is above the frame (academy 23).
  const title = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(title && (await frame.boundingBox()) && title.y + title.height <= ((await frame.boundingBox())?.y ?? 0)).toBe(true);
  const controls = page.getByRole("group", { name: "Step controls" });
  const next = controls.getByRole("button", { name: "Next step" });
  const prev = controls.getByRole("button", { name: "Previous step" });
  // The controls are fixed to the bottom edge, inside the screen, and their targets are at least 44 px.
  for (const b of [next, prev, controls.getByRole("button", { name: "Try it yourself" }), controls.getByRole("button", { name: "Show me again" })]) {
    const r = await b.boundingBox();
    expect(r && r.height >= 44 && r.width >= 44 && r.y + r.height <= 844 && r.x >= 0 && r.x + r.width <= 390).toBe(true);
  }
  await expect(prev).toBeDisabled();
  await next.click();
  await expect(page).toHaveURL(/\/step\/2$/);
  await expect(controls.getByText("Step 2 of 5")).toBeVisible();
  // The frame is on screen above the controls, and the caption under it carries the step's short note; "Read step" opens the step's own words.
  await expect
    .poll(async () => {
      const [f, p] = [await frame.boundingBox(), await controls.boundingBox()];
      return !!(f && p && f.y >= 0 && f.y + f.height <= p.y);
    })
    .toBe(true);
  // "Read step" (never "More": the phone's console has its own) opens the step's words in full in a sheet; the strip keeps its height.
  const strip = await page.getByTestId("caption-strip").boundingBox();
  await page.getByTestId("caption-strip").getByRole("button", { name: "Read step" }).click();
  const more = page.getByRole("dialog", { name: "Step 2" });
  await expect(more).toContainText("Where it goes");
  expect((await page.getByTestId("caption-strip").boundingBox())?.height).toBe(strip?.height);
  await page.keyboard.press("Escape");
  await expect(more).toBeHidden();
  // A swipe left over the stage moves on; a swipe right goes back.
  await page.waitForTimeout(1200);
  await swipe(page, 320, 80, 300);
  await expect(page).toHaveURL(/\/step\/3$/);
  await page.waitForTimeout(1200);
  await swipe(page, 80, 320, 300);
  await expect(page).toHaveURL(/\/step\/2$/);
  // The controls stay on the bottom edge however far the page is scrolled (academy 26).
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => Math.round(((await controls.boundingBox())?.y ?? 0) + ((await controls.boundingBox())?.height ?? 0))).toBe(844);
  await page.evaluate(() => window.scrollTo(0, 0));
  const fb = await frame.boundingBox();
  expect(fb && fb.x >= 0 && fb.x + fb.width <= 390).toBe(true);
  // "Larger console" is a full-screen sheet with a visible Close (academy 34).
  await page.getByRole("button", { name: "Larger console" }).click();
  const sheet = page.getByRole("dialog", { name: /^Larger console/ });
  await expect(sheet).toBeVisible();
  const big = await frame.boundingBox();
  expect(big && fb && big.height > fb.height).toBe(true);
  await expect(sheet.getByRole("button", { name: "Close" })).toBeInViewport();
  await expect(sheet.getByRole("button", { name: "Next step" })).toBeInViewport();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toHaveCount(0);
  expect(await fitsWidth(page)).toBe(true);
  await context.close();
});

test("on a phone, finishing a flow says so and makes the next one a single tap", async ({ browser }) => {
  const { page, context } = await phone(browser);
  await page.goto("./#/flow/ID-02/step/4");
  const controls = page.getByRole("group", { name: "Step controls" });
  await controls.getByRole("button", { name: "Finish" }).click();
  const done = page.getByTestId("flow-done");
  await expect(done).toBeVisible({ timeout: 5000 });
  await expect(done).toContainText("Done");
  await expect(page.getByTestId("worked").getByRole("link", { name: /^Next: [A-Z]+-\d+/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Flow done." })).toHaveCount(1);
  const go = controls.getByRole("link", { name: /^Next flow: / });
  await expect(go).toBeVisible();
  const to = (await go.getAttribute("href")) ?? "";
  await go.click();
  await expect(page).toHaveURL(new RegExp(`${to.replace(/[#/]/g, ".")}/step/1$`));
  // The flow just finished is ticked, and the milestone stands.
  await page.goto("./#/progress");
  await expect(page.getByTestId("milestones")).toContainText("First flow");
  await expect(page.getByRole("img", { name: "First flow: earned" })).toBeVisible();
  await context.close();
});

test("opening a flow begun earlier resumes at its step, and it can start from the beginning", async ({ browser }) => {
  const { page, context } = await phone(browser, started({ "IDEA-02": [3, 3, false] }, ["IDEA-02", 3]));
  await page.goto("./#/flow/IDEA-02");
  await expect(page).toHaveURL(/#\/flow\/IDEA-02\/step\/3$/);
  await expect(page.getByText("Picked up where you left off, at step 3.")).toBeVisible();
  await page.getByRole("button", { name: "Start from the beginning" }).click();
  await expect(page).toHaveURL(/\/step\/1$/);
  await expect(page.getByText("Picked up where you left off")).toHaveCount(0);
  await context.close();
});

test("the progress page counts the paths, moves progress by code, and resets only after asking", async ({ browser }) => {
  const { page, context } = await phone(browser, started({ "ID-01": [7, 7, true], "OPS-12": [2, 2, false] }, ["ID-01", 7]));
  await page.goto("./#/progress");
  await expect(page.getByTestId("privacy")).toContainText("nothing leaves it");
  await expect(page.getByTestId("overall")).toContainText(/1 of \d+/);
  // The operator handbook is counted on its own, not in the client total.
  await expect(page.getByRole("region", { name: "The operator handbook" })).toContainText(/0 of \d+ done/);
  // Export as a code, reset, and bring it back.
  await page.getByRole("button", { name: "Copy a code" }).click();
  const code = await page.locator("input[readonly]").inputValue();
  expect(code).toMatch(/^EGA2\./);
  await page.getByRole("button", { name: "Reset progress…" }).click();
  const dialog = page.getByRole("dialog", { name: "Reset your progress?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("overall")).toContainText(/1 of \d+/);
  await page.getByRole("button", { name: "Reset progress…" }).click();
  await dialog.getByRole("button", { name: "Reset progress" }).click();
  await expect(page.getByTestId("overall")).toContainText(/0 of \d+/);
  expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY)) ?? "{}").flows).toEqual({});
  await page.getByLabel("Paste a progress code, or choose a file.").fill(code);
  await page.getByRole("button", { name: "Bring it in" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Brought in 2 flows" })).toBeVisible();
  await expect(page.getByTestId("overall")).toContainText(/1 of \d+/);
  expect(await fitsWidth(page)).toBe(true);
  await context.close();
});

test("on a phone, the menu opens as a sheet with search and every way in, and closes on Escape", async ({ browser }) => {
  const { page, context } = await phone(browser);
  await page.goto("./");
  await page.getByRole("button", { name: "Menu" }).click();
  const sheet = page.getByRole("dialog", { name: "The Endgame Academy" });
  await expect(sheet).toBeVisible();
  // Named as the header names them (round eight, academy 28).
  for (const name of ["Learn", "Browse", "Progress", "Live demo", "Alternatives"]) await expect(sheet.getByRole("link", { name, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Search the academy" }).click();
  await expect(page.getByRole("combobox", { name: "Search the academy" })).toBeFocused();
  await page.keyboard.type("passkey");
  await page.getByRole("option").first().click();
  await expect(page).toHaveURL(/#\/flow\//);
  await expect(sheet).toBeHidden();
  await context.close();
});

test("without storage (a private window), progress still works for the visit and says so quietly", async ({ browser }) => {
  const context = await browser.newContext(PHONE);
  await context.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("denied", "SecurityError"); } });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await withDemo(page);
  await page.goto("./#/flow/ID-01/step/2");
  await page.waitForTimeout(1200);
  // Within the visit (no reload), the step just read is remembered.
  await page.evaluate(() => (window.location.hash = "#/progress"));
  await expect(page.getByRole("note")).toContainText("only for this visit");
  await expect(page.getByTestId("header-resume")).toBeVisible();
  await context.close();
});

test("the print version carries no device-local progress", async ({ page }) => {
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(started({ "ID-01": [7, 7, true] }, ["ID-01", 7]))] as const);
  await page.goto("./#/print");
  await expect(page.locator("body")).not.toContainText("Pick up where you left off");
  await expect(page.locator("body")).not.toContainText("Your progress");
  await expect(page.getByTestId("header-resume")).toHaveCount(0);
});

/* ------------------------------------------------------------------ layout guarantees */

const DESKTOPS = [
  { width: 1280, height: 800 },
  { width: 1512, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1300 },
] as const;

const inside = (r: { x: number; y: number; width: number; height: number } | null, vw: number, vh: number) => !!r && r.x >= 0 && r.y >= 0 && r.x + r.width <= vw + 0.5 && r.y + r.height <= vh + 0.5;

test("on arrival at every desktop size, the title, the whole console and every step control are in view, with nothing to scroll", async ({ browser }) => {
  for (const viewport of DESKTOPS) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await withDemo(page);
    for (const address of ["./#/flow/IDEA-02", "./#/flow/ORG-08/step/3", "./#/flow/ID-02/step/4"]) {
      await page.goto(address);
      const frame = page.getByTestId("demo-frame");
      await expect(frame).toBeVisible();
      const controls = page.getByRole("group", { name: "Step controls" });
      const targets = [
        page.getByRole("heading", { level: 1 }),
        frame,
        controls.getByRole("button", { name: "Previous step" }),
        controls.getByText(/^Step \d+ of \d+$/),
        controls.getByRole("button", { name: "Next step" }).or(controls.getByRole("button", { name: "Finish" })).or(controls.getByRole("link")).first(),
        page.getByRole("button", { name: "Try it yourself" }).first(),
        page.getByRole("button", { name: "Show me again" }),
      ];
      await expect.poll(async () => inside(await page.getByRole("heading", { level: 1 }).boundingBox(), viewport.width, viewport.height)).toBe(true);
      for (const t of targets) expect(inside(await t.boundingBox(), viewport.width, viewport.height), `${address} at ${viewport.width}×${viewport.height}`).toBe(true);
      const layout = await page.getByTestId("player").getAttribute("data-mode");
      if (layout === "desk") {
        // Beside the steps: one unit, the page itself never scrolls, so the console never slides under the header (A1–A3).
        expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
        const [header, f] = [await page.getByRole("banner").boundingBox(), await frame.boundingBox()];
        expect(header && f && f.y >= header.y + header.height).toBe(true);
      } else {
        // The steps under the frame: the page is never scrolled to make room — the site's header, the title, the frame and its bar all fit (frame #2).
        expect(layout).toBe("stack");
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        const [header, title, f, bar] = [await page.getByRole("banner").boundingBox(), await page.getByTestId("title-row").boundingBox(), await page.getByTestId("frame").boundingBox(), await page.getByTestId("stage-bar").boundingBox()];
        expect(header && header.y === 0 && f && f.y >= header.y + header.height).toBe(true);
        expect(title && title.y >= (header?.height ?? 0)).toBe(true);
        expect(f && bar && bar.y >= f.y + f.height && bar.y + bar.height <= viewport.height + 0.5).toBe(true);
      }
      expect(await fitsWidth(page)).toBe(true);
    }
    // On a wide screen the console is the hero: it takes the width after the side column (A4).
    if (viewport.width >= 1920) expect(((await page.getByTestId("demo-frame").boundingBox())?.width ?? 0) / viewport.width).toBeGreaterThan(0.55);
    await context.close();
  }
});

test("a laptop window always gets the laptop's console as large as its height allows, and one page around it: the title heads the column beside it", async ({ browser }) => {
  // [window, layout, least scale]: the frame as tall as the window allows under the site's header, the column beside it headed by
  // the flow's title (academy #4); only a window about as wide as the frame (1,100) puts the title over the frame.
  const cases: [number, number, "desk" | "stack", number][] = [
    // A short window draws the console at 0.8 or more beside a rail (visual review 8, frame #16); 1,512 gives the column 360 px (academy #20).
    [1280, 800, "desk", 0.8], [1366, 768, "desk", 0.76], [1512, 900, "desk", 0.8], [1100, 900, "stack", 0.79],
    [1920, 1080, "desk", 1.1], [2560, 1300, "desk", 1.25], [1490, 930, "desk", 0.8],
  ];
  for (const [width, height, layout, least] of cases) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await withDemo(page);
    await page.goto("./#/flow/TALK-01/step/1");
    await expect(page.getByTestId("demo-frame")).toBeVisible();
    await expect(page.getByTestId("player")).toHaveAttribute("data-mode", layout);
    await expect(page.getByTestId("demo-frame")).toHaveAttribute("data-console-width", "1280");
    const scale = await page.getByTestId("demo-frame").evaluate((f) => f.getBoundingClientRect().width / (f as HTMLElement).offsetWidth);
    expect(scale, `${width}×${height}`).toBeGreaterThanOrEqual(least - 0.005);
    expect(scale).toBeLessThanOrEqual(1.25);
    // The caption and the controls follow the frame's bottom edge, never far below it, and end inside the window.
    const [f, bar, header] = [await page.getByTestId("frame").boundingBox(), await page.getByTestId("stage-bar").boundingBox(), await page.getByRole("banner").boundingBox()];
    expect(f && bar && bar.y - (f.y + f.height) >= 0 && bar.y - (f.y + f.height) <= 24 && bar.y + bar.height <= height + 0.5, `${width}×${height}`).toBe(true);
    // Nothing over the frame but the site's header, from the header's own edge.
    expect(f && header && f.y >= header.y + header.height && f.x <= Math.max(41, (width - 2200) / 2 + 41), `${width}×${height}: the frame at ${f?.x}, ${f?.y}`).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    if (layout === "desk" && (await page.getByTestId("player").getAttribute("data-column")) === "rail") {
      // A rail beside the console: the title and the step being read, whole; every step a press away, in full.
      const [title, side] = [await page.getByRole("heading", { level: 1 }).boundingBox(), await page.getByTestId("side-column").boundingBox()];
      expect(title && side && f && side.x >= f.x + f.width && side.x + side.width <= width && side.width >= 180, `${width}×${height}: the rail`).toBe(true);
      await expect(page.getByTestId("rail-step")).toContainText("Step 1 of");
      await page.getByTestId("steps-button").click();
      await expect(page.getByTestId("steps-sheet")).toBeVisible();
      await page.getByTestId("steps-sheet").getByRole("button").nth(2).click();
      await expect(page).toHaveURL(/step\/3$/);
      await expect(page.getByTestId("rail-step")).toContainText("Step 3 of");
    } else if (layout === "desk") {
      // The column beside the frame: the trail and the title at its head, level with the frame's top; the steps once, each whole.
      const [crumbs, title, side] = [await page.getByTestId("desk-crumbs").boundingBox(), await page.getByRole("heading", { level: 1 }).boundingBox(), await page.getByTestId("side-column").boundingBox()];
      expect(crumbs && title && side && f && side.x >= f.x + f.width && Math.abs(crumbs.y - f.y) <= 12 && title.y > crumbs.y && side.x + side.width <= width, `${width}×${height}: the column`).toBe(true);
      expect(side?.width ?? 0, `${width}×${height}: the column's width`).toBeGreaterThanOrEqual(319);
      await expect(page.getByRole("list", { name: "Steps" })).toHaveCount(1);
      await page.getByRole("list", { name: "Steps" }).getByRole("button").nth(2).click();
      await expect(page).toHaveURL(/step\/3$/);
      await expect(page.getByTestId("steps-button")).toHaveCount(0);
    } else {
      // With no room beside the frame, the steps are a sheet away from the bar — each in full.
      await page.getByTestId("steps-button").click();
      await expect(page.getByTestId("steps-sheet")).toBeVisible();
      await page.getByTestId("steps-sheet").getByRole("button").nth(2).click();
      await expect(page).toHaveURL(/step\/3$/);
      await expect(page.getByTestId("steps-sheet")).toBeHidden();
    }
    await context.close();
  }
  // Under 1,100 px (a tablet on its side) the phone's console, beside its caption.
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  const page = await context.newPage();
  await withDemo(page);
  await page.goto("./#/flow/TALK-01/step/1");
  await expect(page.getByTestId("demo-frame")).toHaveAttribute("data-console-width", "390");
  await context.close();
});

test("full screen at 1920 draws the frame's rounded corners whole: no black wedge, and the console fills the height (frame #14, #15)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  // The real console (site/demo): the wedge showed over its composited frame, never over the test double.
  await page.goto("./#/flow/RUN-05/step/1");
  await expect(page.getByTestId("demo-frame")).toBeVisible();
  // Once the lesson has played its first step, as a learner reaches for it.
  await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Full screen" }).click();
  await page.waitForTimeout(2500);
  const f = await page.getByTestId("frame").boundingBox();
  if (!f) throw new Error("no frame");
  // Most of the screen's height (its bar under it), never a frame barely larger than the page's own.
  expect(f.height / 1080).toBeGreaterThan(0.85);
  // The wedge was the compositor's: a headless screenshot is painted without it, so reading its pixels back passed with and
  // without the fix. What is held instead is the fix itself — the frame is a compositing layer of its own (a transform), so
  // a resize repaints its rounded corners whole.
  const transform = await page.getByTestId("frame").evaluate((el) => getComputedStyle(el).transform);
  expect(transform, "the frame is not on a layer of its own").not.toBe("none");
  await context.close();
});

test("the steps are set out once at every width, each whole: a step's list is in the one list of steps, never cut short beside the console and repeated under it (academy #3)", async ({ browser }) => {
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 1512, height: 900 }, { width: 1920, height: 1080 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 1024 });
    const page = await context.newPage();
    await withDemo(page);
    await page.goto("./#/flow/ORG-11/step/1");
    await expect(page.getByTestId("demo-frame")).toBeVisible();
    await page.waitForTimeout(400);
    const at = `${viewport.width}×${viewport.height}`;
    // One heading "4 steps" in view, one list of them, and the step's own list ("Paused", "Nothing to do") inside it.
    const lists = page.locator("[aria-label='Steps']").filter({ visible: true });
    if ((await page.getByTestId("player").getAttribute("data-column")) === "rail") {
      // A short laptop window (ARCH-010, round nine): the rail sets out the step being read, whole, its list too, and no list
      // of steps at all; "All n steps" opens the one list, every step in full.
      await expect(lists, at).toHaveCount(0);
      await expect(page.getByTestId("rail-step-words"), at).toContainText("Nothing to do");
      await expect(page.getByTestId("rail-step-words"), at).toContainText("Hovering shows the activity");
      await page.getByTestId("steps-button").click();
    }
    await expect(lists, at).toHaveCount(1);
    await expect(lists.first(), at).toContainText("Nothing to do");
    await expect(lists.first(), at).toContainText("Hovering shows the activity");
    await context.close();
  }
});

test("the frame has an accessible name and no title, so no browser tooltip covers the page (A17)", async ({ page }) => {
  await withDemo(page);
  for (const address of ["./#/flow/IDEA-02", "./#/demo"]) {
    await page.goto(address);
    const frame = page.locator("iframe");
    await expect(frame).toHaveCount(1);
    expect(await frame.getAttribute("title")).toBeNull();
    await expect(frame).toHaveAccessibleName(/Endgame live demo|Live demo console: /);
  }
  // Nothing is drawn over the console while it plays: no "Tap to try it yourself" pill (A8).
  await page.goto("./#/flow/IDEA-02");
  await expect(page.getByText("Tap to try it yourself")).toHaveCount(0);
});

test("on a phone held upright the phone frame is the hero, on a tablet the phone's console reads beside its caption, and the caption is never in the frame", async ({ browser }) => {
  for (const viewport of [{ width: 375, height: 812 }, { width: 390, height: 844 }, { width: 768, height: 1024 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 768, hasTouch: true });
    const page = await context.newPage();
    await withDemo(page);
    await page.goto("./#/flow/IDEA-02/step/1");
    await expect(page.getByTestId("demo-frame")).toBeVisible();
    const box = await page.getByTestId("frame").boundingBox();
    if (viewport.width < 640) expect((box?.height ?? 0) / viewport.height, `${viewport.width}×${viewport.height}`).toBeGreaterThanOrEqual(0.6);
    // Never a console too small to read (ARCH-010: the laptop's at 0.8 or more, else the phone's).
    const scale = await page.getByTestId("demo-frame").evaluate((f) => f.getBoundingClientRect().width / (f as HTMLElement).offsetWidth);
    expect(scale, `${viewport.width}×${viewport.height}`).toBeGreaterThanOrEqual(0.75);
    const caption = await page.getByTestId("caption-strip").boundingBox();
    expect(caption && box && (caption.y >= box.y + box.height || caption.x >= box.x + box.width)).toBe(true);
    await expect.poll(async () => (await received(page)).filter((l) => l.startsWith("highlight")).length).toBeGreaterThan(0);
    for (const l of (await received(page)).filter((x) => x.startsWith("highlight"))) expect(l).not.toContain('"note"');
    expect(await fitsWidth(page)).toBe(true);
    await context.close();
  }
});

test("on a phone on its side, the frame takes the whole height and the controls sit in a strip beside it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 812, height: 375 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await withDemo(page);
  await page.goto("./#/flow/IDEA-02/step/1");
  const frame = await page.getByTestId("frame").boundingBox();
  const controls = await page.getByRole("group", { name: "Step controls" }).boundingBox();
  expect(frame && frame.height >= 375 * 0.9).toBe(true);
  expect(controls && frame && controls.x >= frame.x + frame.width && controls.y + controls.height <= 375).toBe(true);
  // The site's header steps aside, and the player carries its own way back.
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("link", { name: /^← / })).toBeVisible();
  expect(await fitsWidth(page)).toBe(true);
  await context.close();
});

test("no page scrolls sideways, at any size", async ({ browser }) => {
  const sizes = [{ width: 375, height: 812 }, { width: 812, height: 375 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }, { width: 2560, height: 1300 }];
  for (const viewport of sizes) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await withDemo(page);
    for (const address of ["./", "./#/learn", "./#/path/Developer", "./#/browse", "./#/area/02", "./#/who/owner", "./#/reach/none", "./#/search?q=passkey", "./#/progress", "./#/about", "./#/finish", "./#/operator", "./#/nope", "./#/flow/OPS-01", "./#/flow/APP-01/step/3", "./#/demo"]) {
      await page.goto(address);
      await page.waitForTimeout(150);
      expect(await fitsWidth(page), `${address} at ${viewport.width}×${viewport.height}`).toBe(true);
    }
    await context.close();
  }
});

test("the headline figures are one set: the cover, your progress and About agree", async ({ page }) => {
  await page.goto("./");
  const flows = await page.locator("[data-figure=flows]").first().textContent();
  const steps = await page.locator("[data-figure=steps]").first().textContent();
  expect(Number(flows)).toBeGreaterThan(100);
  await page.goto("./#/about");
  expect(await page.locator("[data-figure=flows]").first().textContent()).toBe(flows);
  expect(await page.locator("[data-figure=steps]").first().textContent()).toBe(steps);
  await expect(page.getByTestId("figures-note")).toContainText(`${flows} flows and ${steps} steps`);
  // Progress is counted against the flows the paths teach, which About names (final review A8).
  const onPaths = (await page.locator("[data-figure=path-flows]").count()) ? await page.locator("[data-figure=path-flows]").first().textContent() : flows;
  await page.goto("./#/progress");
  await expect(page.getByTestId("overall")).toContainText(`of ${onPaths}`);
  // The cover's flows are what Browse lists: its area cards add up to it.
  await page.goto("./#/browse");
  const areaCounts = await page.getByTestId("choice-grid").first().locator("li").evaluateAll((lis) => lis.map((li) => Number(/\d+/.exec(li.textContent ?? "")?.[0] ?? 0)));
  expect(areaCounts.reduce((a, b) => a + b, 0)).toBe(Number(flows));
});

test("Next always leads to another flow, never the one being read (A21)", async ({ page }) => {
  await withDemo(page);
  for (const id of ["ID-01", "OPS-01"]) {
    await page.goto(`./#/flow/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const link of await page.getByRole("link", { name: /^Next/ }).all()) expect(await link.getAttribute("href")).not.toMatch(new RegExp(`/flow/${id}$`));
    await expect(page.locator("#worked")).toBeVisible();
    await expect(page.getByText(new RegExp(`Next: ${id}\\b`))).toHaveCount(0);
  }
});

/* ------------------------------------------------------------------ with the real console */


test("nothing is written over the console: the ring carries the step's number, the caption is a strip under the frame, and the frame keeps its size from step to step (A5, A16, frame 14, 25, 33)", async ({ browser }) => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 640, hasTouch: viewport.width < 640 });
    const page = await context.newPage();
    // One flow, a console step, a request step and a console step again: one frame size throughout.
    let size: string | null = null;
    for (const n of [1, 2, 3]) {
      await page.goto(`./#/flow/ORG-01/step/${n}`);
      await expect(page.getByTestId("frame")).toBeVisible();
      await page.waitForTimeout(400);
      const fb = await page.getByTestId("frame").boundingBox();
      const now = `${Math.round(fb?.width ?? 0)}×${Math.round(fb?.height ?? 0)}`;
      size ??= now;
      expect(now, `ORG-01 step ${n} at ${viewport.width}`).toBe(size);
      const strip = await page.getByTestId("caption-strip").boundingBox();
      expect(strip && fb && (strip.y >= fb.y + fb.height || strip.x >= fb.x + fb.width), `ORG-01 step ${n}: the caption is under or beside the frame`).toBe(true);
    }
    for (const address of ["./#/flow/ORG-08/step/1", "./#/flow/IDEA-02/step/1", "./#/flow/CRED-01/step/2"]) {
      await page.goto(address);
      const frame = page.frameLocator("[data-testid=demo-frame]");
      // The ring is drawn; its number hangs on it only where there is clear ground for it (frame #12), and is the caption's number.
      await expect(frame.locator("[data-demo-spotlight]")).toBeVisible({ timeout: 20_000 });
      await expect(frame.locator("[data-demo-note]")).toHaveCount(0);
      if (await frame.locator("[data-demo-marker]").isVisible()) expect((await frame.locator("[data-demo-marker]").textContent())?.trim()).toBe(address.split("/").at(-1));
      await expect(page.getByTestId("caption-strip")).toContainText(address.split("/").at(-1) ?? "");
      const [fb, strip] = [await page.getByTestId("frame").boundingBox(), await page.getByTestId("caption-strip").boundingBox()];
      expect(strip && fb && (strip.y >= fb.y + fb.height || strip.x >= fb.x + fb.width), `${address}: the caption is under or beside the frame`).toBe(true);
    }
    await context.close();
  }
});

test("on a phone, a long console address never widens the page (A18)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("./#/flow/APP-01/step/3");
  await expect(page.getByTestId("demo-frame")).toBeVisible();
  await page.waitForTimeout(4000);
  expect(await fitsWidth(page)).toBe(true);
  await context.close();
});

/* ------------------------------------------------------------------ list pages (academy-pages lane) */

test("each path card names its own next flow, not one prerequisite shared by every card", async ({ page }) => {
  await page.goto("./#/learn");
  const nexts = await page.locator("#main ol > li").evaluateAll((cards) => cards.map((c) => /Next:\s*([A-Z]+-\d+)/.exec(c.textContent ?? "")?.[1] ?? ""));
  expect(nexts).toHaveLength(4);
  expect(new Set(nexts).size).toBe(4);
});

test("a list page carries a named trail back to Browse, and the operator handbook filters its list in place", async ({ page }) => {
  await page.goto("./#/area/03");
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail).toContainText("Browse");
  await expect(trail).toContainText("By area");
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText(/Area \d/);
  await page.goto("./#/operator");
  const rows = page.locator("#main ol > li");
  const all = await rows.count();
  await page.getByRole("button", { name: /^Command line/ }).click();
  await expect(page.getByRole("button", { name: /^Command line/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/#\/operator$/);
  expect(await rows.count()).toBeLessThan(all);
});

test("on a phone, an area keeps a row of section chips in reach as the list scrolls", async ({ browser }) => {
  const { page, context } = await phone(browser);
  await page.goto("./#/area/03");
  const chips = page.getByRole("navigation", { name: "Sections, small screens" });
  await expect(chips).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 4000));
  await page.waitForTimeout(300);
  const box = await chips.boundingBox();
  expect(box && box.y >= 0 && box.y < 120).toBe(true);
  for (const b of await chips.getByRole("button").all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await context.close();
});

test("search results mark the words searched for, and the live-demo bar on a phone is one short line", async ({ browser, page }) => {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Search the academy" }).fill("passkey");
  await expect(page.getByRole("option").first().locator("mark").first()).toHaveText(/passkey/i);
  const { page: p, context } = await phone(browser);
  await p.goto("./#/demo");
  const back = p.getByRole("link", { name: "Back to the academy" });
  await expect(back).toHaveText(/Academy/);
  expect((await back.boundingBox())?.height ?? 0).toBeLessThanOrEqual(48);
  await expect(p.getByText("Sample data", { exact: true })).toBeVisible();
  await context.close();
});

test("on a wide screen the frame starts on the title's edge with no dead strip beside it, the steps column takes the rest, and a step's table hides no column", async ({ browser }) => {
  // The windows where the steps sit beside the frame (1,490 × 930 and up); smaller ones put them under it.
  for (const viewport of [{ width: 1490, height: 930 }, { width: 1600, height: 1000 }, { width: 1920, height: 1080 }, { width: 2560, height: 1300 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await withDemo(page);
    await page.goto("./#/flow/ORG-05");
    const frame = page.getByTestId("demo-frame");
    await expect(frame).toBeVisible();
    const at = `${viewport.width}×${viewport.height}`;
    const [title, column, f, side] = await Promise.all([page.getByRole("heading", { level: 1 }).boundingBox(), page.getByTestId("frame-column").boundingBox(), frame.boundingBox(), page.getByTestId("side-column").boundingBox()]);
    if (!title || !column || !f || !side) throw new Error(`no layout at ${at}`);
    // The frame fills its column (no strip either side), and the title heads the column beside it.
    expect(column.width - f.width, at).toBeLessThanOrEqual(4);
    expect(title.x >= column.x + column.width && Math.abs(title.x - side.x) <= 4, at).toBe(true);
    // The steps column is never squeezed under its least width (200 px; the frame gives up scale first).
    expect(side.width, at).toBeGreaterThanOrEqual(200);
    // The done toggle and the way on are pinned under the steps, in view without scrolling.
    const footer = page.getByTestId("side-footer");
    expect(inside(await footer.boundingBox(), viewport.width, viewport.height), at).toBe(true);
    await expect(footer.getByTestId("done-toggle")).toHaveText("Mark as done");
    // The step's table keeps all five columns: nothing runs past its box.
    const table = page.getByTestId("flow-table").first();
    expect(await table.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), at).toBe(true);
    await expect(table).toContainText("Goes to");
    expect(await fitsWidth(page)).toBe(true);
    await context.close();
  }
});

test("marking a flow done is one toggle: a tick by the title, the toggle pressed, and taking it back undoes both", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/ORG-05/step/1");
  const toggle = page.getByTestId("side-footer").getByTestId("done-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveText("Done");
  await expect(page.getByRole("heading", { level: 1 }).getByRole("img", { name: "Done" })).toBeVisible();
  await expect(page.getByTestId("flow-done")).toContainText("Done");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("heading", { level: 1 }).getByRole("img", { name: "Done" })).toHaveCount(0);
});

test("finishing the first flow is a milestone: its badge rises in, and the progress page shows it in colour", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/ORG-05/step/1");
  await page.getByTestId("side-footer").getByTestId("done-toggle").click();
  // One celebration (ARCH-010, Progress): "Mark as done" brings the finish card into view beside the console (round nine,
  // academy #15), so the badge rises in there, in view — and the toast, which is for a card out of view, does not rise as well.
  const earned = page.getByTestId("milestone-earned");
  await expect(earned).toContainText("Milestone earned");
  await expect(earned).toContainText("First flow");
  await expect(earned).toBeInViewport();
  await page.waitForTimeout(1200);
  await expect(page.getByTestId("milestone-toast")).toHaveCount(0);
  await page.goto("./#/progress");
  await expect(page.getByRole("img", { name: "First flow: earned" })).toBeVisible();
  // A badge still to come is the same emblem in grey, saying what is left.
  await expect(page.getByRole("img", { name: /^Ten flows: not yet, 9 flows to go$/ })).toBeVisible();
});

test("the progress page's move-or-reset cards set their buttons right under their words, and Browse fills its rows", async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 900 });
  await page.goto("./#/progress");
  // Round six (academy 30): buttons pushed to the foot to line up with Import's field left a dead band under Export's and Reset's words.
  const gaps = await page.getByTestId("card-actions").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top - (el.previousElementSibling?.getBoundingClientRect().bottom ?? 0)));
  expect(gaps.length).toBe(3);
  for (const g of gaps) expect(g).toBeLessThanOrEqual(20);
  await page.goto("./#/browse");
  // Each row of choice cards: every card in a row one height, and no row leaves a column empty beside a shorter last row.
  const rows = await page.locator("main ul").evaluateAll((uls) => uls.map((ul) => [...ul.children].map((li) => { const r = li.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; })));
  for (const cards of rows.filter((r) => r.length > 1)) {
    const byTop = new Map<number, number[]>();
    for (const [top, h] of cards) byTop.set(top ?? 0, [...(byTop.get(top ?? 0) ?? []), h ?? 0]);
    for (const hs of byTop.values()) expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
  }
});

test("a branch from “What else can happen” plays in the same frame, walks its own steps, and never moves or finishes the flow", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await withDemo(page);
  await page.goto("./#/flow/ID-02/step/1");
  await expect(page.getByTestId("demo-frame")).toBeVisible();
  const before = await page.getByTestId("frame").boundingBox();
  await page.locator("summary", { hasText: "What else can happen" }).first().click();
  await page.getByRole("list", { name: "Branches you can watch" }).getByRole("button").first().click();
  const controls = page.getByRole("group", { name: "Step controls" });
  // One counter, the branch's own; the branch named in the caption; the frame where and as large as it was.
  await expect(controls.getByText("Step 1 of 2")).toBeVisible();
  await expect(page.getByTestId("caption")).toContainText("Arrive at Credits signed out");
  const after = await page.getByTestId("frame").boundingBox();
  expect([after?.width, after?.height, after?.x]).toEqual([before?.width, before?.height, before?.x]);
  await controls.getByRole("button", { name: "Next step" }).click();
  await expect(controls.getByText("Step 2 of 2")).toBeVisible();
  // The flow's own step is where the learner left it, and its last step is not seen by the branch.
  await expect(page).toHaveURL(/flow\/ID-02\/step\/1$/);
  await controls.getByRole("button", { name: "Done: back to the steps" }).click();
  await expect(controls.getByText(/^Step 1 of \d+$/)).toBeVisible();
  await page.waitForTimeout(1000);
  const flow = await page.evaluate(() => (JSON.parse(localStorage.getItem("endgame-academy:progress:v2") ?? "{}") as { flows?: Record<string, { done: boolean; furthest: number }> }).flows?.["ID-02"]);
  expect(flow?.done ?? false).toBe(false);
  expect(flow?.furthest ?? 1).toBe(1);
  await context.close();
});

test("while a branch plays, the steps list beside the console is the branch's, its playing step outlined (frame #15)", async ({ browser }) => {
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 800 }, { width: 768, height: 1024 }]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 1024 });
    const page = await context.newPage();
    await withDemo(page);
    await page.goto("./#/flow/ID-02/step/3");
    await expect(page.getByTestId("demo-frame")).toBeVisible();
    await page.locator("summary", { hasText: "What else can happen" }).first().click();
    await page.getByRole("list", { name: "Branches you can watch" }).getByRole("button").first().click();
    const controls = page.getByRole("group", { name: "Step controls" });
    await expect(controls.getByText("Step 1 of 2")).toBeVisible();
    // Every step outlined in view is the branch's first: no step of the flow (its third) stays outlined.
    const current = async () => page.locator('[aria-current="step"]').evaluateAll((els) => els.filter((e) => (e as HTMLElement).checkVisibility()).map((e) => (e.textContent ?? "").trim().slice(0, 1)));
    if ((await page.getByTestId("player").getAttribute("data-column")) === "rail") {
      // A short laptop window's rail (ARCH-010, round nine) lists no steps: it reads the branch's step, named as the branch's,
      // and its "All n steps" sheet is the branch's list, its playing step outlined; back, the rail reads the flow's step again.
      const rail = page.getByTestId("rail-step");
      await expect(rail, `${viewport.width}`).toContainText("What else can happen");
      await expect(rail).toContainText("Step 1 of 2");
      await expect(page.getByTestId("steps-button")).toHaveText("All 2 steps");
      await page.getByTestId("steps-button").click();
      await expect(page.getByTestId("steps-sheet").getByRole("button")).toHaveCount(2);
      await expect.poll(current).toEqual(["1"]);
      await page.getByTestId("steps-sheet").getByRole("button").nth(1).click();
      await expect(rail).toContainText("Step 2 of 2");
      await expect(controls.getByText("Step 2 of 2")).toBeVisible();
      await controls.getByRole("button", { name: "Done: back to the steps" }).click();
      await expect(rail).toContainText(/^Step 3 of \d+/);
      await expect(page).toHaveURL(/flow\/ID-02\/step\/3$/);
      await context.close();
      continue;
    }
    await expect.poll(current, `${viewport.width}: the outlined step`).toEqual(expect.arrayContaining(["1"]));
    expect((await current()).every((n) => n === "1"), `${viewport.width}: ${await current()}`).toBe(true);
    await controls.getByRole("button", { name: "Next step" }).click();
    await expect.poll(async () => (await current()).every((n) => n === "2") && (await current()).length > 0).toBe(true);
    // Back: the flow's own step is outlined again.
    await controls.getByRole("button", { name: "Done: back to the steps" }).click();
    await expect.poll(async () => (await current()).every((n) => n === "3") && (await current()).length > 0).toBe(true);
    await context.close();
  }
});

test("the window is never scrolled by the player: on arrival and after “Try it yourself”, at 1280 and 1512 (frame #2)", async ({ browser }) => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 1512, height: 900 }, { width: 1366, height: 768 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await withDemo(page);
    for (const address of ["./#/flow/ID-02", "./#/flow/TALK-01/step/3"]) {
      await page.goto(address);
      await expect(page.getByTestId("demo-frame")).toBeVisible();
      await page.waitForTimeout(800);
      expect(await page.evaluate(() => window.scrollY), `${address} at ${viewport.width}`).toBe(0);
      await expect(page.getByRole("banner")).toBeInViewport({ ratio: 1 });
      await page.getByRole("group", { name: "Step controls" }).getByRole("button", { name: "Try it yourself" }).click();
      await expect(page.getByRole("button", { name: "Back to the lesson" })).toBeVisible();
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.scrollY), `${address} at ${viewport.width}, trying`).toBe(0);
      await page.getByRole("group", { name: "Step controls" }).getByRole("button", { name: "Next step" }).click();
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.scrollY), `${address} at ${viewport.width}, next`).toBe(0);
    }
    await context.close();
  }
});

test("with the real console, at a phone's and a tablet's width, the page is never scrolled by the player at any step of the lessons whose console scrolls itself (frame #3, academy #12)", async ({ browser }) => {
  test.setTimeout(300_000);
  // The assembled site's own demo, not the double: the console's own scrollIntoView and focus are what moved the page.
  const real = await browser.newContext();
  const probe = await real.newPage();
  const has = (await probe.request.get("./demo/index.html")).ok();
  await real.close();
  test.skip(!has, "the assembled site has no demo");
  for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }]) {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport.width < 640 });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    for (const [flow, steps] of [["ONT-02", 6], ["ONT-04", 3], ["ORG-19", 4]] as const) {
      for (let n = 1; n <= steps; n++) {
        if (n === 1) await page.goto(`./#/flow/${flow}/step/1`);
        else await page.getByRole("group", { name: "Step controls" }).getByRole("button", { name: "Next step" }).click();
        await expect(page).toHaveURL(new RegExp(`step/${n}$`));
        // Until the step has played and its ring has landed (the scroll the console did by itself came then).
        await expect.poll(() => page.locator("[data-testid=demo-frame]").evaluate((f) => !(f as HTMLElement).hasAttribute("data-busy")), { timeout: 20_000 }).toBe(true);
        await page.waitForTimeout(600);
        expect(await page.evaluate(() => window.scrollY), `${flow} step ${n} at ${viewport.width}`).toBe(0);
      }
    }
    await context.close();
  }
});

test("at 768 the frame has one place and size, chosen by the window alone: the same on every lesson and before, during and after a branch (frame #1)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  await withDemo(page);
  const frame = async () => {
    await expect(page.getByTestId("demo-frame")).toBeVisible();
    await page.waitForTimeout(400);
    // Where it sits on the page (the learner may have scrolled to choose a branch), and its size —
    // read in one frame once the page is at rest: choosing a branch scrolls the page back up to the
    // frame smoothly, and a box and a scroll offset read apart during that scroll disagreed by 2 px
    // (the CI failure: 208 against 210), which is the reading, not the frame, moving.
    await expect.poll(async () => {
      const a = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(120);
      return a === (await page.evaluate(() => window.scrollY));
    }).toBe(true);
    const b = await page.getByTestId("frame").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height };
    });
    return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
  };
  const seen: (number[] | null)[] = [];
  for (const address of ["./#/flow/ID-02/step/1", "./#/flow/IDEA-02/step/1", "./#/flow/TALK-01/step/2", "./#/flow/ID-02/step/3"]) {
    await page.goto(address);
    seen.push(await frame());
  }
  await page.locator("summary", { hasText: "What else can happen" }).first().click();
  await page.getByRole("list", { name: "Branches you can watch" }).getByRole("button").first().click();
  await expect(page.getByTestId("caption-strip")).toContainText("Arrive at Credits signed out");
  seen.push(await frame());
  await page.getByTestId("branch-close").click();
  seen.push(await frame());
  for (const b of seen) expect(b, JSON.stringify(seen)).toEqual(seen[0]);
  // Beside the phone's console, the caption and under it the steps: the column is never an empty strip.
  await expect(page.getByTestId("beside-column").getByTestId("step-rail")).toBeVisible();
  await context.close();
});

test("opening a flow of one step does not finish it: “Finish” does", async ({ page }) => {
  await withDemo(page);
  await page.goto("./#/flow/OPS-02/step/1");
  await page.waitForTimeout(1500);
  const read = () => page.evaluate(() => (JSON.parse(localStorage.getItem("endgame-academy:progress:v2") ?? "{}") as { flows?: Record<string, { done: boolean }> }).flows?.["OPS-02"]?.done ?? false);
  expect(await read()).toBe(false);
  await page.getByRole("group", { name: "Step controls" }).getByRole("button", { name: "Finish" }).click();
  await expect.poll(read).toBe(true);
});

/* ------------------------------------------------------------------ round eight: the player keeps pace */

/** Whether the assembled site carries the real console (the tests below need it, not the double). */
async function hasRealDemo(browser: import("@playwright/test").Browser): Promise<boolean> {
  const context = await browser.newContext();
  const ok = (await (await context.newPage()).request.get("./demo/index.html")).ok();
  await context.close();
  return ok;
}

/** The number on the ring in the console now, or null while none shows. */
async function ringNumber(page: Page): Promise<string | null> {
  const frame = page.frameLocator("[data-testid=demo-frame]");
  const marker = frame.locator("[data-demo-marker]");
  return (await marker.isVisible().catch(() => false)) ? ((await marker.textContent().catch(() => null))?.trim() ?? null) : null;
}

test("with the real console, a lesson that types and sends never shows a ring numbered for another step, and each step's own ring lands within its budget (frame #1)", async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(!(await hasRealDemo(browser)), "the assembled site has no demo");
  // The rule: on Next the step before's ring and number come off at once (`interrupt`), and the step's
  // own ring — round where its actions play, then round what it shows — is up within the budget.
  // A step that acts on what is on screen rings it within about 0.6 s; one that waits on the control plane
  // (a sign-in: the device approves, the session opens, the next screen loads) rings what it shows once
  // that has landed, about 1.4 s here. The budget holds both, with room for a loaded CI machine.
  const BUDGET_MS = 2000;
  for (const [flow, from, to] of [["ID-01", 2, 6], ["CHG-02", 1, 3]] as const) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto(`./#/flow/${flow}/step/${from}`);
    await expect.poll(() => ringNumber(page), { timeout: 30_000 }).toBe(String(from));
    await expect.poll(() => page.getByTestId("demo-frame").evaluate((f) => !f.hasAttribute("data-busy")), { timeout: 30_000 }).toBe(true);
    for (let n = from + 1; n <= to; n++) {
      const started = Date.now();
      await page.getByRole("group", { name: "Step controls" }).getByRole("button", { name: "Next step" }).click();
      await expect(page).toHaveURL(new RegExp(`step/${n}$`));
      let own: number | null = null;
      const stale: string[] = [];
      while (Date.now() - started < 8000) {
        const shown = await ringNumber(page);
        if (shown !== null && shown !== String(n)) stale.push(`${Date.now() - started} ms: ${shown}`);
        if (shown === String(n) && own === null) own = Date.now() - started;
        if (own !== null && Date.now() - started > own + 600) break;
        await page.waitForTimeout(40);
      }
      expect(stale, `${flow} step ${n}: a ring numbered for another step under its caption`).toEqual([]);
      expect(own, `${flow} step ${n}: its own ring`).not.toBeNull();
      expect(own ?? Infinity, `${flow} step ${n}: its own ring landed after ${own} ms`).toBeLessThanOrEqual(BUDGET_MS);
      await expect.poll(() => page.getByTestId("demo-frame").evaluate((f) => !f.hasAttribute("data-busy")), { timeout: 8000, message: `${flow} step ${n} settles` }).toBe(true);
    }
    await context.close();
  }
});

test("with the real console, at a phone's and a tablet's width, Next walks EMP-11 one step at a time and each step plays its own state (frame #2)", async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(!(await hasRealDemo(browser)), "the assembled site has no demo");
  for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }]) {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport.width < 640 });
    const page = await context.newPage();
    await page.goto("./#/flow/EMP-11/step/1");
    const controls = page.getByRole("group", { name: "Step controls" });
    await expect.poll(() => ringNumber(page), { timeout: 30_000 }).toBe("1");
    for (let n = 2; n <= 4; n++) {
      // Pressed as a learner does, by tap, and by the keyboard on the last step.
      if (n < 4) await controls.getByRole("button", { name: "Next step" }).tap();
      else await page.keyboard.press("ArrowRight");
      await expect(page, `${viewport.width}: Next from step ${n - 1}`).toHaveURL(new RegExp(`step/${n}$`));
      await expect(controls.getByText(`Step ${n} of 4`)).toBeVisible();
      await expect.poll(() => ringNumber(page), { timeout: 15_000, message: `${viewport.width}: step ${n}'s own ring` }).toBe(String(n));
      // The console's own confirmation never takes the keyboard from the lesson.
      expect(await page.evaluate(() => document.activeElement?.tagName), `${viewport.width}: step ${n}`).not.toBe("IFRAME");
    }
    await context.close();
  }
});

test("beside the console the column is at least 320 px (a short window's rail 180), “More below” never stands over its words, and the frame's bar ends with the column (academy #1, #2, #7)", async ({ browser }) => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 1512, height: 900 }, { width: 2560, height: 1300 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await withDemo(page);
    await page.goto("./#/flow/ID-01/step/1");
    await expect(page.getByTestId("demo-frame")).toBeVisible();
    await page.waitForTimeout(500);
    const at = `${viewport.width}×${viewport.height}`;
    const column = await page.getByTestId("side-column").boundingBox();
    expect(column?.width ?? 0, at).toBeGreaterThanOrEqual(viewport.width === 1280 ? 180 : 320);
    // "More below" sits in its own gutter, under the column's view: nothing of the column's words is under it.
    const more = page.getByTestId("side-more");
    await expect(more, at).toBeVisible();
    const [m, c] = [await more.boundingBox(), column];
    expect(m && c && m.y >= c.y + c.height - 1, `${at}: "More below" under the column's view`).toBe(true);
    // The frame's bar and the column's foot end on one line.
    const [bar, foot] = [await page.getByTestId("stage-bar").boundingBox(), await page.getByTestId("side-footer").boundingBox()];
    expect(Math.abs((bar?.y ?? 0) + (bar?.height ?? 0) - ((foot?.y ?? 0) + (foot?.height ?? 0))), at).toBeLessThanOrEqual(2);
    expect(await fitsWidth(page)).toBe(true);
    await context.close();
  }
});
