import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { autonomyFixture, ideaFixture } from "@/test/fixtures";
import { exampleIdeas, nextSteps, researchPromise, roomFor, shortfall, shownRoom } from "./startModel";
import { ME, json, problem, renderWithStore, stubApi } from "@/test/harness";
import { StartView } from "./StartView";

const CREDITS = { scope: "acme", balance: 5, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };
const IDEA_TEXT = "A shared shopping list that sorts by aisle.";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function describeIdea(text = IDEA_TEXT) {
  fireEvent.change(screen.getByLabelText("The idea"), { target: { value: text } });
}

describe("StartView", () => {
  it("asks for the idea before it shows any estimate, and will not start without one", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS) });
    renderWithStore(<StartView />);
    expect(await screen.findByText(/research estimate appears here before anything is charged/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Research this idea" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the estimate loading, then the figure, before anything is charged", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "POST /api/ideas/estimate": json({ credits: 64, basis: "Three sweeps." }) });
    renderWithStore(<StartView />);
    await screen.findByLabelText("The idea");
    describeIdea();
    const panel = screen.getByRole("region", { name: "Research estimate" });
    expect(panel.querySelector('[data-state="loading"]')).not.toBeNull();
    // Beside the waiting button at every width, the reason it waits (small 23): never a pale button with nothing said.
    const state = screen.getByTestId("start-bar-state");
    expect(state.textContent).toContain("Working out the cost");
    expect(state.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect((screen.getByRole("button", { name: "Research this idea" }) as HTMLButtonElement).disabled).toBe(true);
    expect(await screen.findByText("Estimated 64 credits", {}, { timeout: 2000 })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Research this idea" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("records a failed estimate on the page and keeps research from starting", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "POST /api/ideas/estimate": problem(503, "Estimates are unavailable") });
    renderWithStore(<StartView />);
    await screen.findByLabelText("The idea");
    describeIdea();
    const alert = await screen.findByText(/The estimate could not be worked out/, {}, { timeout: 2000 });
    expect(alert.textContent).toContain("Estimates are unavailable.");
    expect((screen.getByRole("button", { name: "Research this idea" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("names the organisation on first run, sends the idea with its constraints, and opens the live research", async () => {
    const api = stubApi({
      "GET /api/me": json({ ...ME, organisation: null }),
      "POST /api/ideas/estimate": json({ credits: 50, basis: "" }),
      "POST /api/organisations": json({ id: "o9", slug: "north-star", name: "North Star" }, 201),
      "POST /api/ideas": json(ideaFixture({ id: "i9", runId: "run-9", status: "researching", verdict: null }), 201),
    });
    renderWithStore(<StartView />);
    fireEvent.change(await screen.findByLabelText("Your organisation"), { target: { value: "North Star" } });
    expect(screen.getByText(/Its apps appear at .*\/north-star\./)).toBeTruthy();
    describeIdea();
    fireEvent.click(screen.getByRole("button", { name: "Works on a phone" }));
    fireEvent.change(screen.getByLabelText("Anything else, in your own words"), { target: { value: "No ads" } });
    await screen.findByText("Estimated 50 credits", {}, { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: "Research this idea" }));
    await waitFor(() => expect(window.location.pathname).toBe("/runs/run-9"));
    expect(api.calls.find((c) => c.path === "/api/organisations")?.body).toEqual({ name: "North Star", slug: "north-star" });
    expect(api.calls.find((c) => c.path === "/api/ideas")?.body).toEqual({ text: IDEA_TEXT, constraints: ["Works on a phone", "No ads"] });
  });

  it("says research did not start, and that nothing was charged, when the request fails", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "POST /api/ideas/estimate": json({ credits: 50, basis: "" }), "POST /api/ideas": problem(402, "The budget would be exceeded") });
    renderWithStore(<StartView />);
    await screen.findByLabelText("The idea");
    describeIdea();
    await screen.findByText("Estimated 50 credits", {}, { timeout: 2000 });
    fireEvent.click(screen.getByRole("button", { name: "Research this idea" }));
    const alert = await screen.findByText(/Research did not start/);
    expect(alert.textContent).toContain("The budget would be exceeded.");
    expect(alert.textContent).toContain("Nothing was charged.");
  });
});

const TREE = {
  generatedAt: "t",
  viewerRole: "owner",
  organisation: { id: "o1", slug: "acme", name: "Acme", summary: null, spend: { monthCredits: 0 }, workers: [] },
  divisions: [
    { id: "d1", slug: "labs", name: "Labs", spend: { monthCredits: 0 }, workers: [], projects: [] },
    { id: "d2", slug: "old", name: "Old", archived: true, spend: { monthCredits: 0 }, workers: [], projects: [] },
  ],
  needsYou: [],
};

describe("where the idea goes", () => {
  it("keeps one order at every width — the idea, what it must respect, where it goes, the estimate, the start — with no link back of its own", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/tree": json(TREE), "GET /api/autonomy": json(autonomyFixture()) });
    renderWithStore(<StartView />);
    const where = await screen.findByLabelText("Where it goes");
    const idea = screen.getByLabelText("The idea");
    const respect = screen.getByRole("group", { name: /Anything it must respect/ });
    const estimate = screen.getByRole("region", { name: "Research estimate" });
    const start = screen.getByRole("button", { name: "Research this idea" });
    const order = [idea, respect, where, estimate, start];
    for (let i = 1; i < order.length; i++) expect(order[i - 1]?.compareDocumentPosition(order[i] as Node) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.queryByRole("link", { name: "Back to the org chart" })).toBeNull();
  });


  it("sends the chosen division with both the estimate and the idea, so the figure shown is the one recorded", async () => {
    const api = stubApi({
      "GET /api/me": json(ME),
      "GET /api/credits": json(CREDITS),
      "GET /api/tree": json(TREE),
      "GET /api/autonomy": json(autonomyFixture()),
      "POST /api/ideas/estimate": json({ credits: 70, basis: "" }),
      "POST /api/ideas": json(ideaFixture({ id: "i9", runId: "run-9", status: "researching", verdict: null }), 201),
    });
    renderWithStore(<StartView />);
    const where = (await screen.findByLabelText("Where it goes")) as HTMLSelectElement;
    expect([...where.options].map((o) => o.textContent)).toEqual(["The whole of Acme", "Labs"]);
    fireEvent.change(where, { target: { value: "acme/labs" } });
    expect(screen.getByText("It is researched for Labs, and built there if it is built.")).toBeTruthy();
    describeIdea();
    await screen.findByText("Estimated 70 credits", {}, { timeout: 2000 });
    expect(api.calls.filter((c) => c.path === "/api/ideas/estimate").at(-1)?.body).toEqual({ text: IDEA_TEXT, constraints: [], scope: "acme/labs" });
    fireEvent.click(screen.getByRole("button", { name: "Research this idea" }));
    await waitFor(() => expect(api.calls.find((c) => c.path === "/api/ideas")?.body).toEqual({ text: IDEA_TEXT, constraints: [], scope: "acme/labs" }));
    expect(screen.getByText("It goes in Labs, as a project with its own name.")).toBeTruthy();
  });

  it("tells someone below Builder why they cannot start, instead of a form that fails", async () => {
    stubApi({ "GET /api/me": json({ ...ME, memberships: [{ ...ME.memberships[0], role: "viewer" }] }), "GET /api/credits": json(CREDITS), "GET /api/tree": json({ ...TREE, viewerRole: "viewer" }) });
    renderWithStore(<StartView />);
    expect(await screen.findByRole("heading", { name: "Only a Builder or above starts an idea" })).toBeTruthy();
    expect(screen.getByText(/You are a Viewer in Acme/)).toBeTruthy();
    expect(screen.queryByLabelText("The idea")).toBeNull();
  });
});

describe("someone with no organisation who may not name one", () => {
  it("says organisations are set up by FrostAura, instead of a form that can never start", async () => {
    stubApi({ "GET /api/me": json({ ...ME, organisation: null, memberships: [] }), "GET /api/tree": json({ generatedAt: "2026-11-25T09:30:00Z", viewerRole: "none", organisation: null, divisions: [], needsYou: [], firstRun: false }) });
    renderWithStore(<StartView />);
    expect(await screen.findByRole("heading", { name: "Organisations are set up by FrostAura" })).toBeTruthy();
    expect(screen.queryByLabelText("Your organisation")).toBeNull();
    expect(screen.queryByLabelText("The idea")).toBeNull();
  });
});

describe("what happens next", () => {
  it("says what auto-mode does on its own", () => {
    const steps = Object.fromEntries(nextSteps(null, null));
    expect(steps.Verdict).toContain("A build or change verdict goes ahead on its own");
    expect(steps.Hiring).toContain("hired as they are needed");
    expect(researchPromise(null)).toContain("it is built on its own");
  });

  it("says what checkpoints stop for, only where they are on", () => {
    const checkpoints = autonomyFixture({ autonomy: "checkpoints", checkpoints: { start: { on: true, setAtPath: "acme" }, plan: { on: true, setAtPath: "acme" }, hire: { on: false, setAtPath: null } } }) as never;
    const steps = Object.fromEntries(nextSteps(checkpoints, "Labs"));
    expect(steps.Verdict).toBe("Build, change, or do not build. Nothing is built until you decide; you can overrule it.");
    expect(steps.Research).toContain("It waits for your word once its estimate is known.");
    expect(steps["Build, check, review"]).toContain("The plan waits for you to agree it first.");
    expect(steps.Hiring).toContain("hired as they are needed");
    expect(researchPromise(checkpoints)).toBe("You are charged for research only. Nothing is built until you have seen the verdict and decided.");
  });

  it("a refused read of what happens next is an answer, with no 'Nothing here is known'", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/autonomy": problem(403, "Not allowed here") });
    renderWithStore(<StartView />);
    const alert = await screen.findByText("What happens next could not be worked out");
    expect(alert.closest("[data-state]")?.textContent).not.toContain("Nothing here is known until it loads.");
  });

  it("says an organisation never given credits has none until FrostAura adds them, with where to ask (D63)", async () => {
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/credits": json({ ...CREDITS, balance: 0, available: 0, heldCredits: 0, neverToppedUp: true }),
      "POST /api/ideas/estimate": json({ credits: 12, basis: "" }),
    });
    renderWithStore(<StartView />);
    await screen.findByLabelText("The idea");
    describeIdea();
    const note = await screen.findByTestId("estimate-shortfall", {}, { timeout: 2000 });
    expect(note.textContent).toContain("This organisation has not been given credits yet: FrostAura adds them when you ask.");
    expect(screen.getByRole("link", { name: "Ask for a top-up" }).getAttribute("href")).toBe("/credits");
  });

  // D63: with less to spend than the research needs, the page says so before the button is pressed, and still lets it start.
  it("says beside the estimate when there is not enough to spend, and still allows the start", async () => {
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/credits": json({ ...CREDITS, balance: 0, available: 0, heldCredits: 0 }),
      "POST /api/ideas/estimate": json({ credits: 12, basis: "" }),
    });
    renderWithStore(<StartView />);
    await screen.findByLabelText("The idea");
    describeIdea();
    const note = await screen.findByTestId("estimate-shortfall", {}, { timeout: 2000 });
    expect(note.textContent).toContain("You have 0 credits to spend here, and this needs about 12 credits.");
    expect(note.textContent).toContain("waits for a top-up");
    expect(screen.getByRole("link", { name: "See credits" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Research this idea" }) as HTMLButtonElement).disabled).toBe(false);
  });

  // Real #45: "Only 1 piece of work scored so far" (the month, everyone) beside Iris's page counting 15 (all of hers).
  it("shows the researcher's own estimate record, the one their page shows, not the month's", async () => {
    const month = { pieces: 1, withinPercent: 0, under: 1, over: 0, largestMissPercent: 60, typicalGapPercent: null, typically: null, enoughToSay: false };
    const iris = { pieces: 15, withinPercent: 40, under: 8, over: 1, largestMissPercent: 70, typicalGapPercent: -41, typically: "under", enoughToSay: true };
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, available: 500, estimates: month, research: { employeeId: "e9", name: "Iris", estimates: iris } }) });
    renderWithStore(<StartView />);
    expect(await screen.findByText("across 15 pieces of Iris’s work")).toBeTruthy();
    expect(screen.queryByText(/scored so far/)).toBeNull();
  });

  it("says the month's figure is the month's before anyone researches here", async () => {
    const month = { pieces: 1, withinPercent: 0, under: 1, over: 0, largestMissPercent: 60, typicalGapPercent: null, typically: null, enoughToSay: false };
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, available: 500, estimates: month, research: null }) });
    renderWithStore(<StartView />);
    expect(await screen.findByText("only 1 piece of this month’s work scored so far")).toBeTruthy();
  });

  it("says nothing about room when there is enough", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json({ ...CREDITS, available: 500, heldCredits: 0 }), "POST /api/ideas/estimate": json({ credits: 12, basis: "" }) });
    renderWithStore(<StartView />);
    await screen.findByLabelText("The idea");
    describeIdea();
    await screen.findByText("Estimated 12 credits", {}, { timeout: 2000 });
    expect(screen.queryByTestId("estimate-shortfall")).toBeNull();
  });
});

describe("roomFor and shortfall (D63)", () => {
  it("is the tighter of what the organisation can spend and the room under each cap above the place", () => {
    const budgets = [
      { scope: "acme", name: "Acme", level: "organisation" as const, depth: 0, spentCredits: 10, capCredits: 100, appId: null },
      { scope: "acme/tools", name: "Tools", level: "division" as const, depth: 1, spentCredits: 18, capCredits: 20, appId: null },
      { scope: "acme/other", name: "Other", level: "division" as const, depth: 1, spentCredits: 0, capCredits: 1, appId: null },
    ];
    // What is held is already out of `available`: never taken off twice (real-stack 4, 5,176 against 5,177).
    expect(roomFor({ available: 45, budgets }, "acme")).toBe(45);
    expect(roomFor({ available: 45, budgets }, "acme/tools")).toBe(2);
    expect(roomFor({ available: -3, budgets: [] }, "acme")).toBe(0);
    // Where the organisation's own figure binds, the Credits page's sum as shown (availableShown, real-stack 8 #45): 4,976.4
    // and 200 read 5,176 there, so here too — never the floor of the raw 5,176.4 against a page that adds to 5,176.
    expect(shownRoom({ available: 5176.4, availableShown: 5176 }, 5176.4)).toBe(5176);
    expect(shownRoom({ available: 5175.6, availableShown: 5176 }, 5175.6)).toBe(5176);
    // A cap above binds first: the room under it, never rounded up.
    expect(shownRoom({ available: 45, availableShown: 45 }, 2.7)).toBe(2);
    expect(shortfall(45, 12)).toBeNull();
    expect(shortfall(2, 12)).toMatch(/You have 2 credits to spend here, and this needs about 12 credits\./);
  });

  it("names the work after research as it is: build, check, review — there is no design stage (D17)", () => {
    expect(nextSteps(null, null).map(([t]) => t)).toContain("Build, check, review");
  });
});

describe("ideas to start from", () => {
  const tree = { divisions: [{ archived: false, projects: [{ archived: false, apps: [{ name: "Court booking" }, { name: "Court booking" }, { name: "Old", archived: true }] }, { apps: [{ name: "Stock Counter" }] }] }, { archived: true, projects: [{ apps: [{ name: "Gone" }] }] }] } as never;

  it("takes the organisation's own suggestions first, then one idea around each app it runs", () => {
    const out = exampleIdeas([{ title: "Waiting list", idea: "When a course is full, take names." }], tree);
    expect(out.map((e) => e.from)).toEqual(["Suggested from your portfolio", "Around Court booking", "Around Stock Counter"]);
    expect(out[1]?.idea).toContain("Court booking");
  });

  it("never names an archived app, and offers nothing when there is nothing to start from", () => {
    expect(exampleIdeas([], tree).map((e) => e.from)).toEqual(["Around Court booking", "Around Stock Counter"]);
    expect(exampleIdeas([], { divisions: [] } as never)).toEqual([]);
  });

  it("fills the idea when one is pressed", async () => {
    stubApi({ "GET /api/me": json(ME), "GET /api/credits": json(CREDITS), "GET /api/ideas/suggestions": json([{ id: "s1", scope: "acme", runId: "r", status: "open", ideaId: null, createdAt: "2026-11-24T10:00:00Z", title: "Ladder", idea: "A league ladder for Wednesday nights.", gap: "g", whyUs: "w", reuses: [] }]) });
    renderWithStore(<StartView />);
    fireEvent.click(await screen.findByRole("button", { name: /A league ladder for Wednesday nights/ }));
    expect((screen.getByLabelText("The idea") as HTMLTextAreaElement).value).toBe("A league ladder for Wednesday nights.");
  });
});
