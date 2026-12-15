import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { interpret, researchEstimate } from "./chat.ts";
import { START, STOPS, road, stopAt, type RoadState } from "./road.ts";
import { CONCEPTS, concept } from "./concepts.ts";
import { DECISIONS, WORLD, allApps, rulesAt, used } from "./world.ts";
import { JustAsk } from "./JustAsk.tsx";
import { Today } from "./Today.tsx";
import { Street } from "./Street.tsx";
import { Road } from "./Road.tsx";
import { AlternativePage, Alternatives } from "../pages/Alternatives.tsx";

afterEach(cleanup);

describe("the concepts", () => {
  it("are at least three, each with a distinct id and every section filled", () => {
    expect(CONCEPTS.length).toBeGreaterThanOrEqual(3);
    expect(new Set(CONCEPTS.map((c) => c.id)).size).toBe(CONCEPTS.length);
    for (const c of CONCEPTS) {
      for (const text of [c.name, c.tagline, c.bestFor, c.idea, c.first, c.finding]) expect(text.trim().length).toBeGreaterThan(0);
      expect(c.needs.length).toBeGreaterThan(0);
      expect(c.leavesOut.length).toBeGreaterThan(0);
      expect(c.judge.length).toBeGreaterThan(0);
    }
    expect(concept("nope")).toBeUndefined();
  });

  it("never name infrastructure in their copy (normal mode, rule 12)", () => {
    const words = JSON.stringify({ CONCEPTS, WORLD, DECISIONS, STOPS });
    expect(words).not.toMatch(/\b(container|docker|stack|repositor|server|deploy)/i);
  });
});

describe("the sample business", () => {
  it("says where each rule at a division comes from: its own first, the organisation's otherwise", () => {
    const community = WORLD.divisions.find((d) => d.id === "community");
    if (!community) throw new Error("no community");
    const rules = rulesAt(community);
    expect(rules.find((r) => r.label === "Who can see everything")).toMatchObject({ from: "Community", value: "You, Sam and Priya" });
    expect(rules.find((r) => r.label === "Monthly limit")).toMatchObject({ from: WORLD.name });
  });

  it("measures use as a whole percentage, capped, and full when there is no limit", () => {
    expect(used(123, 150)).toBe(82);
    expect(used(900, 100)).toBe(100);
    expect(used(5, 0)).toBe(100);
  });

  it("asks a person, never the team, to open an app to everyone (rule 10)", () => {
    const pub = DECISIONS.find((d) => d.kind === "public");
    expect(pub?.why).toMatch(/only a person/i);
  });
});

describe("what a sentence in Just ask means", () => {
  const apps = Object.fromEntries(allApps().map((a) => [a.name.toLowerCase(), a.id]));
  it.each([
    ["hello", "help"],
    ["What needs me today?", "status"],
    ["What have we spent?", "money"],
    ["Who is working on what?", "people"],
    ["show me my apps", "apps"],
    ["add the payment key", "key"],
    ["make order desk public", "public"],
    ["how is order desk?", "app"],
  ])("%s → %s", (text, kind) => {
    expect(interpret(text, apps).kind).toBe(kind);
  });

  it("takes a description as an idea, with the wording that introduced it stripped", () => {
    expect(interpret("I want customers to book a table online")).toEqual({ kind: "idea", idea: "customers to book a table online" });
    expect(interpret("Build me a gift-card shop")).toEqual({ kind: "idea", idea: "a gift-card shop" });
    expect(interpret("a page listing our opening hours")).toEqual({ kind: "idea", idea: "a page listing our opening hours" });
  });

  it("prices research between 8 and 16 credits", () => {
    expect(researchEstimate("a")).toBe(8);
    expect(researchEstimate("word ".repeat(100))).toBe(16);
  });
});

describe("the road", () => {
  const walk = (...actions: Parameters<typeof road>[1][]) => actions.reduce<RoadState>(road, START);

  it("refuses an empty name and a too-short idea, and stays where it is", () => {
    expect(walk({ type: "name", business: "  " })).toMatchObject({ at: 0, refusal: expect.stringMatching(/name/) });
    const s = walk({ type: "name", business: "Juniper" }, { type: "idea", idea: "orders" });
    expect(s.at).toBe(1);
    expect(s.refusal).toMatch(/a little more/);
  });

  it("walks from a name to opening the app to everyone, in order", () => {
    let s = walk({ type: "name", business: "Juniper" }, { type: "idea", idea: "customers order bread online" });
    expect(stopAt(s)).toBe("price");
    s = [1, 2, 3, 4, 5].reduce<RoadState>((acc) => road(acc, { type: "continue" }), s);
    expect(stopAt(s)).toBe("invite");
    expect(road(s, { type: "continue" }).refusal).toMatch(/Invite at least one/);
    expect(road(s, { type: "invite", email: "not-an-address" }).refusal).toMatch(/e-mail/);
    s = road(s, { type: "invite", email: "Sam@Example.com" });
    expect(road(s, { type: "invite", email: "sam@example.com" }).refusal).toMatch(/already/);
    s = road(s, { type: "continue" });
    expect(stopAt(s)).toBe("public");
    expect(road(s, { type: "public", confirmed: false }).isPublic).toBe(false);
    expect(road(s, { type: "public", confirmed: true }).isPublic).toBe(true);
    expect(road(s, { type: "continue" })).toBe(s);
  });

  it("goes back to the idea when it is dropped", () => {
    const s = walk({ type: "name", business: "Juniper" }, { type: "idea", idea: "customers order bread online" }, { type: "drop" });
    expect(s).toMatchObject({ at: 1, idea: "", dropped: true, business: "Juniper" });
  });
});

describe("each concept, played", () => {
  it("Just ask answers an idea with an estimate, then a verdict, then something to try, spending as it goes", () => {
    render(<JustAsk />);
    fireEvent.change(screen.getByLabelText("Ask your business anything"), { target: { value: "I want customers to book a table online" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const research = screen.getByRole("button", { name: /Research it · \d+ credits/ });
    const cost = Number(/(\d+) credits/.exec(research.textContent ?? "")?.[1]);
    fireEvent.click(research);
    expect(screen.getByTestId("ask-balance").textContent).toContain(String(WORLD.balance - cost));
    fireEvent.click(screen.getByRole("button", { name: /Build it/ }));
    expect(screen.getByText(/A day later: it is ready/)).toBeTruthy();
    expect(screen.getByTestId("ask-balance").textContent).toContain(String(WORLD.balance - cost - 40));
  });

  it("Just ask takes a key in a locked box, never as a message", () => {
    render(<JustAsk />);
    fireEvent.change(screen.getByLabelText("Ask your business anything"), { target: { value: "add the payment key" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const box = screen.getByLabelText("Card-payment key");
    expect(box.getAttribute("type")).toBe("password");
    fireEvent.change(box, { target: { value: "sk_live_x" } });
    fireEvent.click(screen.getByRole("button", { name: "Lock it away" }));
    expect(screen.queryByText("sk_live_x")).toBeNull();
    expect(screen.getAllByText(/Key saved and locked/).length).toBeGreaterThan(0);
  });

  it("Today puts one decision in front of you at a time until you are caught up", () => {
    render(<Today />);
    expect(screen.getByTestId("today-headline").textContent).toBe(`${DECISIONS.length} things need you today`);
    for (const d of DECISIONS) {
      const card = screen.getByRole("article", { name: d.title });
      fireEvent.click(within(card).getByRole("button", { name: d.yes }));
      expect(screen.getByRole("status").textContent).toContain(d.afterYes);
    }
    expect(screen.getByTestId("today-headline").textContent).toBe("You're all caught up");
    fireEvent.click(screen.getByRole("button", { name: "Show me everything" }));
    for (const a of allApps()) expect(screen.getAllByText(a.name, { exact: false }).length).toBeGreaterThan(0);
  });

  it("The street opens a building to show what applies there, and builds on an empty plot", () => {
    render(<Street />);
    fireEvent.click(screen.getByRole("button", { name: /^Community:/ }));
    const inside = screen.getByRole("complementary", { name: "Inside" });
    expect(within(inside).getByText("Set in this building")).toBeTruthy();
    fireEvent.change(within(inside).getByLabelText("An idea for Community"), { target: { value: "Bake-off voting" } });
    fireEvent.click(within(inside).getByRole("button", { name: "Add" }));
    expect(within(inside).getByText("Bake-off voting")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Empty plot/ }));
    fireEvent.change(screen.getByLabelText("Name of the new part"), { target: { value: "Catering" } });
    fireEvent.click(screen.getByRole("button", { name: "Build it" }));
    expect(screen.getByRole("button", { name: /^Catering:/ })).toBeTruthy();
  });

  it("One step at a time shows only the step you are on, and refuses going public unconfirmed", () => {
    render(<Road />);
    fireEvent.change(screen.getByLabelText("What is your business called?"), { target: { value: "Juniper" } });
    fireEvent.click(screen.getByRole("button", { name: "That's the name" }));
    fireEvent.change(screen.getByLabelText("What would you like Juniper to have?"), { target: { value: "customers order bread online" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    for (const name of ["Research it", "See the recommendation", /Build it/, /let me try it/, "It works — next"]) fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.change(screen.getByLabelText("Invite someone by e-mail"), { target: { value: "sam@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    fireEvent.click(screen.getByRole("button", { name: /Next: opening it/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open it to everyone" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Tick the box/);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Open it to everyone" }));
    expect(screen.getByText("Juniper is open to everyone.")).toBeTruthy();
  });
});

describe("the alternatives pages", () => {
  it("lists every concept with a way to try it, and says they are not the product", () => {
    render(<Alternatives />);
    for (const c of CONCEPTS) expect(screen.getByRole("link", { name: new RegExp(c.name) }).getAttribute("href")).toBe(`#/alternatives/${c.id}`);
    expect(screen.getByTestId("alternatives-note").textContent).toMatch(/not the product/);
  });

  it("plays a concept beside its notes, and starts it again on request", () => {
    render(<AlternativePage id="today" />);
    const first = DECISIONS[0];
    if (!first) throw new Error("no decisions");
    fireEvent.click(screen.getByRole("button", { name: first.yes }));
    expect(screen.queryByRole("article", { name: first.title })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    expect(screen.getByRole("article", { name: first.title })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What Endgame would need" })).toBeTruthy();
  });

  it("an unknown concept is not found", () => {
    render(<AlternativePage id="nope" />);
    expect(screen.queryByRole("heading", { name: "What Endgame would need" })).toBeNull();
  });
});
