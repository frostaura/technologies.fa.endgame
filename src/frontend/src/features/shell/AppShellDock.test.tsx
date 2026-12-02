import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ME, json, renderWithStore, stubApi } from "@/test/harness";
import { useDockLayout } from "../conversation/dockLayout";
import { AppShell } from "./AppShell";

beforeEach(() => {
  stubApi({ "GET /api/me": json(ME), "GET /api/tree": json({ generatedAt: "t", viewerRole: "owner", organisation: null, divisions: [], needsYou: [] }) });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

function Collapse() {
  const dock = useDockLayout();
  return (
    <button type="button" onClick={() => dock?.setCollapsed(true)}>
      Collapse
    </button>
  );
}

/** The docked conversation beside a page that also has side cards (ARCH-012): nothing overlaps, nothing is squeezed. */
describe("the docked pane and a page's side cards", () => {
  it("keeps the cards in the page column, beside the page only from 3xl while the pane is open", async () => {
    renderWithStore(
      <AppShell crumbs={[]} aside={<section>Side card</section>} talk={{ label: "Talk to Acme", content: <Collapse /> }}>
        <p>The page</p>
      </AppShell>,
    );
    const pane = await screen.findByRole("complementary", { name: "Conversation pane" });
    const column = document.querySelector("[data-page-column]") as HTMLElement;
    const cards = screen.getByRole("complementary", { name: "Beside this page" });
    expect(column.contains(cards)).toBe(true);
    expect(column.contains(pane)).toBe(false);
    expect(column.className).toContain("3xl:flex-row");
    expect(column.className).not.toContain("lg:flex-row");
    expect(cards.className).toContain("3xl:w-aside-wide");
    // Collapsed to its rail, the pane leaves the page room for its cards beside it from lg, as on any page.
    act(() => screen.getByRole("button", { name: "Collapse" }).click());
    expect(column.className).toContain("lg:flex-row");
    expect(pane.dataset.dock).toBe("collapsed");
  });
});

/** Side cards under the page: the page ends with its content, so a short page leaves no dead band above them (console-small 45). */
describe("the page column over its side cards", () => {
  it("lets the page end with its content where cards sit under it, and fill the frame where nothing does", async () => {
    renderWithStore(
      <AppShell crumbs={[]} aside={<section>Side card</section>} talk={{ label: "Talk to Acme", content: <Collapse /> }}>
        <p>The page</p>
      </AppShell>,
    );
    await screen.findByRole("complementary", { name: "Conversation pane" });
    const main = document.querySelector("main") as HTMLElement;
    expect(main.className).toContain("max-lg:flex-none");
    expect(main.className).toContain("lg:max-3xl:flex-none");
    expect(document.querySelector("[data-overlay]")).toBeNull();
    cleanup();
    renderWithStore(
      <AppShell crumbs={[]}>
        <p>Nothing beside it</p>
      </AppShell>,
    );
    expect((document.querySelector("main") as HTMLElement).className).not.toContain("flex-none");
  });
});

/** The header stays put on every page from a tablet up, with a docked pane or without one (real-stack 1, round five). */
describe("the sticky header", () => {
  it("sticks on a page with no conversation, and gives the page its height as scroll padding", async () => {
    window.history.replaceState(null, "", "/people");
    renderWithStore(
      <AppShell crumbs={[{ label: "People" }]}>
        <p>No pane here</p>
      </AppShell>,
    );
    await screen.findByText("No pane here");
    // No conversation of its own: only the pane's collapsed rail, which opens the org chart's (console-desktop 6 #37).
    const rail = screen.getByRole("complementary", { name: "Conversation pane" });
    expect(rail.dataset.dock).toBe("rail-only");
    expect(rail.className).toContain("w-dock-rail");
    const header = document.querySelector("header") as HTMLElement;
    expect(header.parentElement?.className).toContain("sticky");
    expect(header.parentElement?.className).toContain("top-0");
    expect(document.documentElement.style.getPropertyValue("--shell-chrome")).not.toBe("");
    expect(document.documentElement.style.scrollPaddingTop).not.toBe("");
  });
});

describe("the rail on a page with no conversation (desktop #32)", () => {
  it("is the collapsed pane's own rail: the organisation's name, read up it, and who is at work there", async () => {
    const worker = { id: "e1", name: "Kasper", role: "Software engineer", kind: "employee", standing: null, activity: "Building: the club's books", waiting: false };
    stubApi({
      "GET /api/me": json(ME),
      "GET /api/tree": json({ generatedAt: "t", viewerRole: "owner", organisation: { id: "o1", slug: "acme", name: "Acme", summary: null, spend: { monthCredits: 0 }, workers: [worker] }, divisions: [], needsYou: [] }),
    });
    window.history.replaceState(null, "", "/people");
    renderWithStore(
      <AppShell crumbs={[{ label: "People" }]}>
        <p>No pane here</p>
      </AppShell>,
    );
    const rail = await screen.findByRole("complementary", { name: "Conversation pane" });
    expect(rail.dataset.dock).toBe("rail-only");
    await waitFor(() => expect(rail.querySelector("[data-variant=collapsed]")).not.toBeNull());
    expect(rail.textContent).toContain("Talk to Acme");
    expect(rail.querySelector("[data-rail-busy]")?.textContent).toBe("1 at work");
  });
});

describe("with no organisation (desktop 7 #44)", () => {
  it("draws no Talk rail: there is no conversation to open", async () => {
    stubApi({ "GET /api/me": json({ ...ME, organisation: null, memberships: [] }), "GET /api/tree": json({ generatedAt: "t", viewerRole: "none", organisation: null, divisions: [], needsYou: [], firstRun: true }) });
    window.history.replaceState(null, "", "/people");
    renderWithStore(
      <AppShell crumbs={[{ label: "People" }]}>
        <p>No organisation yet</p>
      </AppShell>,
    );
    await screen.findByText("No organisation yet");
    await waitFor(() => expect(document.querySelector("aside[data-dock=rail-only]")).toBeNull());
  });
});

describe("a page that holds a conversation (conversation 5 #10)", () => {
  it("has its pane's column from the first paint, a skeleton in it until the conversation arrives", async () => {
    window.history.replaceState(null, "", "/runs/r1");
    renderWithStore(
      <AppShell crumbs={[{ label: "A run" }]}>
        <p>Loading the run</p>
      </AppShell>,
    );
    await screen.findByText("Loading the run");
    const pane = await screen.findByRole("complementary", { name: "Conversation pane" });
    expect(pane.getAttribute("data-dock")).toBe("reserved");
    expect(pane.getAttribute("aria-busy")).toBe("true");
  });
});

/** Before the person is known the pane's column is already held, so the page never reflows narrower on load (conversation #42). */
describe("the pane's column while the person is still being read", () => {
  it("holds the reserved pane on a page that will hold a conversation, before /api/me answers", () => {
    stubApi({ "GET /api/me": "pending", "GET /api/tree": json({ generatedAt: "t", viewerRole: "owner", organisation: null, divisions: [], needsYou: [] }) });
    window.history.replaceState(null, "", "/runs/r1");
    renderWithStore(
      <AppShell crumbs={[{ label: "A run" }]}>
        <p>Loading the run</p>
      </AppShell>,
    );
    const pane = screen.getByRole("complementary", { name: "Conversation pane" });
    expect(pane.getAttribute("data-dock")).toBe("reserved");
  });

  it("holds the collapsed rail on a page with no conversation, before /api/me answers", () => {
    stubApi({ "GET /api/me": "pending" });
    window.history.replaceState(null, "", "/people");
    renderWithStore(
      <AppShell crumbs={[{ label: "People" }]}>
        <p>No pane here</p>
      </AppShell>,
    );
    expect(screen.getByRole("complementary", { name: "Conversation pane" }).dataset.dock).toBe("rail-only");
  });
});
