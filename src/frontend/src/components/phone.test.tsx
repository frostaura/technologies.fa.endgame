import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, ME, renderWithStore, stubApi } from "@/test/harness";
import { currentViewport } from "@/lib/useViewport";
import { breakpoints, viewportQueries } from "@/lib/tokens";
import { AppShell } from "@/features/shell/AppShell";
import { TalkLauncher } from "@/features/shell/talk";
import { AskPanel } from "@/features/apps/AskPanel";
import { BottomNav } from "./BottomNav";
import { ClampedHeading, Disclosure, Fold } from "./Fold";
import { Sheet } from "./Sheet";

/**
 * The phone's primitives — the sheet, the fold, the bottom bar — and the shell that composes them,
 * with the viewport pretended through `matchMedia` (a test document has no layout of its own).
 */

type Size = { width: number; height: number };
let size: Size | null = null;

/** A `matchMedia` that answers the shell's own queries for a viewport of `size`. */
function pretend(next: Size | null) {
  size = next;
  if (!next) {
    vi.stubGlobal("matchMedia", undefined);
    return;
  }
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      const s = size ?? { width: 1440, height: 900 };
      if (query === viewportQueries.phone) return s.width < breakpoints.sm || (s.height < breakpoints.short && s.width > s.height && s.width >= breakpoints.railMin && s.width < breakpoints.lg);
      if (query === viewportQueries.desktop) return s.width >= breakpoints.lg;
      const min = /^\(min-width: (\d+)px\)$/.exec(query);
      if (min) return s.width >= Number(min[1]);
      return false;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const PHONE = { width: 375, height: 812 };
const LANDSCAPE = { width: 812, height: 375 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1440, height: 900 };

beforeEach(() => pretend(null));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("the viewport", () => {
  it("is a desktop where nothing can say otherwise, as the console always was", () => {
    expect(currentViewport()).toBe("desktop");
  });

  it("follows the width of its own viewport, and a phone on its side is still a phone", () => {
    pretend(PHONE);
    expect(currentViewport()).toBe("phone");
    pretend(LANDSCAPE);
    expect(currentViewport()).toBe("phone");
    pretend(TABLET);
    expect(currentViewport()).toBe("tablet");
    pretend(DESKTOP);
    expect(currentViewport()).toBe("desktop");
  });
});

describe("a sheet", () => {
  function Harness({ keep = false }: { keep?: boolean }) {
    const [open, setOpen] = useState(false);
    const [n, setN] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open it
        </button>
        <Sheet open={open} onClose={() => setOpen(false)} title="Things" keepMounted={keep}>
          <button type="button" onClick={() => setN((x) => x + 1)}>
            Counted {n}
          </button>
        </Sheet>
      </>
    );
  }

  it("is a named modal dialog that takes the focus, closes on Escape and gives the focus back", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open it" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Things" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
    expect(document.documentElement.dataset.sheetOpen).toBe("");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(document.documentElement.dataset.sheetOpen).toBeUndefined();
  });

  it("closes from its own button", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open it" }));
    fireEvent.click(screen.getByRole("button", { name: "Close: Things" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("kept mounted, holds on to what happened inside it while it is closed", () => {
    render(<Harness keep />);
    fireEvent.click(screen.getByRole("button", { name: "Open it" }));
    fireEvent.click(screen.getByRole("button", { name: "Counted 0" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open it" }));
    expect(screen.getByRole("button", { name: "Counted 1" })).toBeTruthy();
  });
});

describe("a fold", () => {
  it("is not there on a desktop: what it holds shows as it always did", () => {
    render(
      <Fold title="History">
        <p>Every version</p>
      </Fold>,
    );
    expect(screen.queryByRole("button", { name: /History/ })).toBeNull();
    expect(screen.getByText("Every version")).toBeTruthy();
  });

  it("on a phone is a named row that opens to what it holds, and stays in the page while folded", () => {
    pretend(PHONE);
    render(
      <Fold title="History" summary="12 versions">
        <p>Every version</p>
      </Fold>,
    );
    const toggle = screen.getByRole("button", { name: /History/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("12 versions")).toBeTruthy();
    const body = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(body?.hidden).toBe(true);
    expect(body?.textContent).toBe("Every version");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(body?.hidden).toBe(false);
  });

  it("opens when something inside it asks to be shown (the academy's spotlight)", () => {
    render(
      <Disclosure title="Sharing">
        <button type="button">Invite</button>
      </Disclosure>,
    );
    const invite = screen.getByText("Invite");
    act(() => {
      invite.dispatchEvent(new CustomEvent("endgame:reveal", { bubbles: true }));
    });
    expect(screen.getByRole("button", { name: /Sharing/ }).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("a fold's title, said once", () => {
  it("opened, draws its section's same-named heading once — as the row, at the heading's level", () => {
    render(
      <Disclosure title="Dashboard" titleOnce>
        <section>
          <h2>Dashboard</h2>
          <p>Questions kept on it</p>
        </section>
      </Disclosure>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Dashboard/ }));
    const echo = document.querySelector("[data-fold-echo]");
    expect(echo?.textContent).toBe("Dashboard");
    const heading = screen.getAllByRole("heading", { level: 2 }).find((h) => !h.hasAttribute("data-fold-echo"));
    expect(heading?.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("on an app's page, says “Ask about this app” once on a phone, and names the question field by it (R5-2)", () => {
    pretend(PHONE);
    stubApi({ "GET /api/me": json(ME) });
    renderWithStore(
      <Fold title="Ask about this app" summary="A question about its data, answered with a chart">
        <AskPanel appId="a1" canAsk />
      </Fold>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ask about this app/ }));
    const shown = screen.getAllByRole("heading", { name: "Ask about this app" }).filter((h) => !h.hasAttribute("data-fold-echo"));
    expect(shown).toHaveLength(1);
    expect(shown[0]?.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Ask about this app" }).tagName).toBe("INPUT");
  });

  it("on a desktop, the panel keeps its own heading and there is no row", () => {
    stubApi({ "GET /api/me": json(ME) });
    renderWithStore(
      <Fold title="Ask about this app">
        <AskPanel appId="a1" canAsk />
      </Fold>,
    );
    expect(screen.queryByRole("button", { name: /Ask about this app/ })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Ask about this app" })).toBeTruthy();
  });

  it("leaves a heading of other words alone", () => {
    render(
      <Disclosure title="Sharing" titleOnce defaultOpen>
        <h2>Shared with</h2>
      </Disclosure>,
    );
    expect(document.querySelector("[data-fold-echo]")).toBeNull();
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });
});

describe("a clamped heading", () => {
  it("keeps every word in the heading, and offers no control while nothing is cut", () => {
    render(<ClampedHeading>Build: a members’ locker booking app for the club</ClampedHeading>);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Build: a members’ locker booking app for the club");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the bottom bar", () => {
  it("draws places as links and acts as buttons, each named, the current one marked", () => {
    const talk = vi.fn();
    render(
      <BottomNav
        items={[
          { key: "home", label: "Home", icon: null, href: "/", current: true },
          { key: "talk", label: "Talk", icon: null, onClick: talk, name: "Talk to Northwind" },
        ]}
      />,
    );
    const bar = screen.getByRole("navigation", { name: "Main" });
    expect(within(bar).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(bar).getByRole("button", { name: "Talk to Northwind" }));
    expect(talk).toHaveBeenCalledOnce();
  });
});

describe("the bottom bar, round five", () => {
  it("marks the tab every page belongs to, so the bar always shows where you are (console-small 1)", async () => {
    const { phoneTab } = await import("@/features/shell/phoneModel");
    expect(phoneTab("/")).toBe("home");
    for (const p of ["/apps/a1", "/runs/r1", "/ideas/i1", "/employees/e1", "/start"]) expect(phoneTab(p), p).toBe("home");
    for (const p of ["/tree", "/people", "/hires", "/secrets", "/autonomy", "/system", "/account", "/operator", "/assistants"]) expect(phoneTab(p), p).toBe("more");
    // One rule (final review T5): a page with its own entry in More is More's at every level of the tree — the tab is read
    // from the page alone, never its scope, so switching People's scope never moves the highlight from More to Home.
    expect(phoneTab.length).toBe(1);
    for (const p of ["/tree", "/people", "/hires", "/secrets", "/autonomy", "/suggestions"]) expect(phoneTab(p), p).toBe("more");
    expect(phoneTab("/hires/h1")).toBe("home");
    expect(phoneTab("/notifications")).toBe("alerts");
    expect(phoneTab("/credits")).toBe("credits");
  });

  it("draws every tab as its icon over its word: a balance is the word, never in the icon's place (console-small 2)", () => {
    render(<BottomNav items={[{ key: "credits", label: "Credits", icon: <svg data-testid="credits-icon" />, href: "/credits", figure: { text: "1,840" } }, { key: "more", label: "More", icon: null, onClick: () => undefined, current: true }]} />);
    expect(screen.getByTestId("credits-icon")).toBeTruthy();
    expect(screen.getByText("1,840").hasAttribute("data-nav-figure")).toBe(true);
    expect(screen.getByRole("button", { name: "More" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("typing on a phone (console-small 3)", () => {
  it("counts a text box, a text area and a select as typing, never a check box, a button or a sheet's own field", async () => {
    const { isTypingField } = await import("@/features/shell/phoneModel");
    const make = (html: string) => {
      const host = document.createElement("div");
      host.innerHTML = html;
      document.body.appendChild(host);
      return host.firstElementChild?.querySelector("input, textarea, select, button") ?? host.firstElementChild;
    };
    expect(isTypingField(make('<input type="text" />'))).toBe(true);
    expect(isTypingField(make("<textarea></textarea>"))).toBe(true);
    expect(isTypingField(make("<select><option>a</option></select>"))).toBe(true);
    expect(isTypingField(make('<input type="checkbox" />'))).toBe(false);
    expect(isTypingField(make("<button>Go</button>"))).toBe(false);
    expect(isTypingField(make('<div role="dialog"><textarea></textarea></div>'))).toBe(false);
    document.body.innerHTML = "";
  });
});

describe("the shell on a phone", () => {
  const TREE = { generatedAt: "t", viewerRole: "owner", organisation: { id: "o1", slug: "acme", name: "Acme", summary: null, spend: { monthCredits: 0 }, workers: [], role: "owner" }, divisions: [], needsYou: [] };
  const CREDITS = { scope: "acme", balance: 1840, month: { spent: 0, ai: 0, hosting: 0 }, monthsLeftAtPace: null, budgets: [], estimates: null, notCharged: { credits: 0, repairs: 0 }, overdraft: null, topUps: [] };
  function stub() {
    return stubApi({
      "GET /api/me": json({ ...ME, organisation: { id: "o1", slug: "acme", name: "Acme" } }),
      "GET /api/tree": json(TREE),
      "GET /api/credits": json(CREDITS),
      "GET /api/notifications": json({ organisation: "acme", unread: 3, notifications: [] }),
    });
  }

  it("names where you are in full with the way up, and keeps Home, Talk, Alerts, the balance and More one tap away", async () => {
    pretend(PHONE);
    stub();
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme", href: "/" }, { label: "Build: a members’ locker booking app for the club" }]}>
        <p>Page</p>
      </AppShell>,
    );
    expect(screen.getByRole("link", { name: "Up to Acme" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Where you are: Acme, then Build: a members’ locker booking app for the club/ })).toBeTruthy();
    const bar = screen.getByRole("navigation", { name: "Main" });
    expect(within(bar).getByRole("link", { name: "Home" })).toBeTruthy();
    // Talk, once there is an organisation whose conversation it opens (with none it did nothing: the controls sweep).
    expect(await within(bar).findByRole("button", { name: /^Talk/ })).toBeTruthy();
    expect(await within(bar).findByRole("link", { name: "Alerts: 3 unread notifications" })).toBeTruthy();
    expect(await within(bar).findByRole("link", { name: "Credits: 1,840 left" })).toBeTruthy();
    // The desktop's controls are not drawn: the mode and signing out live under More.
    expect(screen.queryByRole("group", { name: "Mode" })).toBeNull();
    fireEvent.click(within(bar).getByRole("button", { name: /^More/ }));
    const more = screen.getByRole("dialog", { name: "More" });
    expect(within(more).getByRole("group", { name: "Mode" })).toBeTruthy();
    expect(within(more).getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(within(more).getByRole("link", { name: /Hiring/ })).toBeTruthy();
  });

  it("keeps the page still under a press that takes the focus from a field, so its first tap lands (the controls sweep)", async () => {
    pretend(PHONE);
    stub();
    let laidOutAtClick: boolean | null = null;
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme", href: "/" }, { label: "New idea" }]}>
        <label>
          The idea
          <textarea />
        </label>
        <button type="button" onClick={() => (laidOutAtClick = document.querySelector("header")?.className.split(" ").includes("hidden") ?? null)}>
          Not now
        </button>
      </AppShell>,
    );
    const field = screen.getByLabelText("The idea");
    act(() => field.focus());
    await waitFor(() => expect(document.documentElement.hasAttribute("data-typing")).toBe(true));
    // A tap: the focus moves to the button, then its click follows in the same task. The bar and header come back only
    // after it, or the button would have moved from under the finger before the click.
    const button = screen.getByRole("button", { name: "Not now" });
    // Between the focus change and the click the browser runs its microtasks (where React draws a discrete update).
    await act(async () => {
      button.focus();
      await Promise.resolve();
      await Promise.resolve();
      fireEvent.click(button);
    });
    expect(laidOutAtClick).toBe(true);
    await waitFor(() => expect(document.documentElement.hasAttribute("data-typing")).toBe(false));
  });

  it("steps the bar and the header aside while a field is typed into, and brings them back after (console-small 3)", async () => {
    pretend(PHONE);
    stub();
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme", href: "/" }, { label: "New idea" }]}>
        <label>
          The idea
          <textarea />
        </label>
      </AppShell>,
    );
    const field = screen.getByLabelText("The idea");
    act(() => field.focus());
    await waitFor(() => expect(document.documentElement.hasAttribute("data-typing")).toBe(true));
    expect(document.documentElement.style.getPropertyValue("--nav-safe")).toContain("safe-area-inset-bottom");
    expect(document.querySelector("header")?.hasAttribute("data-tucked")).toBe(true);
    act(() => field.blur());
    await waitFor(() => expect(document.documentElement.hasAttribute("data-typing")).toBe(false));
    expect(document.querySelector("header")?.hasAttribute("data-tucked")).toBe(false);
  });

  it("steps the bottom bar aside on the New idea page, so its action bar docks to the screen's foot (console-small #40)", () => {
    pretend(PHONE);
    stub();
    window.history.replaceState(null, "", "/start");
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme", href: "/" }, { label: "New idea" }]}>
        <p>The form</p>
      </AppShell>,
    );
    const shell = document.querySelector<HTMLElement>("[data-shell]");
    expect(shell?.hasAttribute("data-barless")).toBe(true);
    expect(shell?.style.getPropertyValue("--nav-safe")).toContain("safe-area-inset-bottom");
    // The bar hides under a barless shell; a phone on its side keeps its rail.
    const bar = screen.getByRole("navigation", { name: "Main" });
    expect(bar.className).toContain("[[data-barless]_&]:hidden");
    expect(bar.className).toContain("rail:[[data-barless]_&]:block");
    cleanup();
    window.history.replaceState(null, "", "/people");
    renderWithStore(
      <AppShell crumbs={[{ label: "People" }]}>
        <p>A page</p>
      </AppShell>,
    );
    expect(document.querySelector("[data-shell]")?.hasAttribute("data-barless")).toBe(false);
  });

  it("lists every level above in a sheet, each one tap away", () => {
    pretend(PHONE);
    stub();
    const select = vi.fn();
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme", onSelect: select }, { label: "Technologies", onSelect: select }, { label: "Court booking" }]}>
        <p>Page</p>
      </AppShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Where you are/ }));
    const trail = screen.getByRole("dialog", { name: "Where you are" });
    fireEvent.click(within(trail).getByRole("button", { name: /Technologies/ }));
    expect(select).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog", { name: "Where you are" })).toBeNull();
  });

  const NODE = { spend: { monthCredits: 0 }, workers: [] };
  const app = (id: string, slug: string, name: string) => ({ id, slug, name, health: "healthy", running: "awake", access: "private", sharedWith: 0, visitsToday: null, lastVisitAt: null, ...NODE });
  const project = (slug: string, name: string, apps: unknown[]) => ({ id: `p-${slug}`, slug, name, stage: "live", ideaId: null, note: null, progress: null, apps, ...NODE });
  const division = (slug: string, name: string, projects: unknown[]) => ({ id: `d-${slug}`, slug, name, projects, ...NODE });

  it("names every place once across the sheet, marks where you are without a link, and offers your other organisations (final review T1, T2)", async () => {
    pretend(PHONE);
    const tree = {
      ...TREE,
      divisions: [division("technologies", "Technologies", [project("court-booking", "Court booking", [app("a1", "court-booking", "Court booking"), app("a2", "ledger", "Ledger")])])],
    };
    const memberships = [...ME.memberships, { id: "m2", scope: "quay", level: "organisation", role: "admin", organisationId: "o2", organisationSlug: "quay", organisationName: "Quayside Bakery" }];
    stubApi({
      "GET /api/me": json({ ...ME, memberships }),
      "GET /api/tree": json(tree),
      "GET /api/credits": json(CREDITS),
      "GET /api/notifications": json({ organisation: "acme", unread: 0, notifications: [] }),
    });
    window.history.replaceState(null, "", "/hires?scope=acme/technologies");
    renderWithStore(
      <AppShell scope="acme/technologies" crumbs={[{ label: "Hiring" }]}>
        <h1>Hiring</h1>
      </AppShell>,
    );
    await screen.findByRole("button", { name: /Where you are: Acme, then Technologies, then Hiring/ });
    fireEvent.click(screen.getByRole("button", { name: /Where you are/ }));
    const sheet = screen.getByRole("dialog", { name: "Where you are" });
    await within(sheet).findByRole("navigation", { name: "Everywhere in Acme" });
    // Each place once: Technologies is in the list, not again in a trail above it.
    expect(within(sheet).getAllByText("Technologies")).toHaveLength(1);
    expect(within(sheet).getAllByText("Court booking")).toHaveLength(1);
    // Where you are (this page) is marked, with the place it is in, and is not a link or a button.
    const here = sheet.querySelector("[aria-current=page]") as HTMLElement;
    expect(here.textContent).toContain("Hiring");
    expect(here.textContent).toContain("In Acme / Technologies");
    expect(here.closest("a, button")).toBeNull();
    // Your other organisation, one press away.
    const others = within(sheet).getByRole("navigation", { name: "Your other organisations" });
    expect(within(others).getByRole("button", { name: "Quayside Bakery" })).toBeTruthy();
  });

  it("marks the app you are on in the sheet, as its project's row when the two share a name, and never as a link (final review T1)", async () => {
    pretend(PHONE);
    const tree = {
      ...TREE,
      divisions: [division("technologies", "Technologies", [project("court-booking", "Court booking", [app("a1", "court-booking", "Court booking")])])],
    };
    stubApi({ "GET /api/me": json(ME), "GET /api/tree": json(tree), "GET /api/credits": json(CREDITS), "GET /api/notifications": json({ organisation: "acme", unread: 0, notifications: [] }) });
    window.history.replaceState(null, "", "/apps/a1");
    renderWithStore(
      <AppShell scope="acme/technologies/court-booking" crumbs={[{ label: "Court booking" }]}>
        <h1>Court booking</h1>
      </AppShell>,
    );
    await screen.findByRole("link", { name: "Up to Technologies" });
    fireEvent.click(screen.getByRole("button", { name: /Where you are/ }));
    const sheet = screen.getByRole("dialog", { name: "Where you are" });
    await within(sheet).findByRole("navigation", { name: "Everywhere in Acme" });
    const current = [...sheet.querySelectorAll("[aria-current=page]")];
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe("Court booking");
    expect(current[0]?.closest("a, button")).toBeNull();
    expect(within(sheet).getAllByText("Court booking")).toHaveLength(1);
  });

  it("puts the page's conversation in a sheet one tap away, with the page's own launcher where it put it", async () => {
    pretend(PHONE);
    stub();
    renderWithStore(
      <AppShell
        crumbs={[{ label: "Court booking" }]}
        talk={{
          label: "Talk to Court booking",
          content: (
            <label>
              Message Court booking
              <input />
            </label>
          ),
        }}
      >
        <TalkLauncher />
      </AppShell>,
    );
    // Where the page put it (the bar's own "Talk" carries the same name).
    const launcher = (await screen.findAllByRole("button", { name: "Talk to Court booking" })).find((b) => b.hasAttribute("data-talk-launcher"));
    expect(launcher).toBeTruthy();
    fireEvent.click(launcher as HTMLElement);
    const sheet = screen.getByRole("dialog", { name: "Talk to Court booking" });
    expect(within(sheet).getByLabelText("Message Court booking")).toBeTruthy();
    // The bar's Talk opens the same conversation.
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("button", { name: "Talk to Court booking" }));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Talk to Court booking" })).toBeTruthy());
  });

  it("keeps the desktop's header, and docks the conversation beside the page, on a desktop", () => {
    pretend(DESKTOP);
    stub();
    renderWithStore(
      <AppShell crumbs={[{ label: "Court booking" }]} talk={{ label: "Talk to Court booking", content: <p>The conversation</p> }}>
        <TalkLauncher />
      </AppShell>,
    );
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(screen.getByRole("group", { name: "Mode" })).toBeTruthy();
    expect(within(screen.getByRole("complementary", { name: "Conversation pane" })).getByText("The conversation")).toBeTruthy();
    // Docked, it needs no launcher.
    expect(screen.queryByRole("button", { name: "Talk to Court booking" })).toBeNull();
  });

  it("on a tablet, opens the conversation in a drawer from the header's Talk, never in the page", async () => {
    pretend(TABLET);
    stub();
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme" }]} talk={{ label: "Talk to Acme", content: <section aria-label="Conversation"><form><input aria-label="Message Acme" /></form></section> }}>
        <p>Page</p>
      </AppShell>,
    );
    // Below 1,100 px the mode switch and Sign out are in the account menu, so the header never wraps.
    expect(screen.queryByRole("group", { name: "Mode" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Your account, the mode and signing out" }));
    expect(screen.getByRole("group", { name: "Mode" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(screen.getByRole("main").textContent).not.toContain("Message Acme");
    fireEvent.click(screen.getByRole("button", { name: "Talk to Acme" }));
    const drawer = await screen.findByRole("dialog", { name: "Talk to Acme" });
    expect(drawer.closest("[data-sheet]")?.getAttribute("data-sheet")).toBe("side");
    expect(within(drawer).getByLabelText("Message Acme")).toBeTruthy();
  });

  it("on a tablet page with no conversation, keeps the header's Talk, and it opens the org chart's in its drawer", async () => {
    pretend(TABLET);
    stub();
    window.history.replaceState(null, "", "/account");
    vi.stubGlobal("scrollTo", () => undefined);
    renderWithStore(
      <AppShell crumbs={[{ label: "Your account" }]}>
        <p>Page</p>
      </AppShell>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Talk: open the conversation on the org chart" }));
    expect(window.location.pathname).toBe("/");
    cleanup();
    // The org chart, as it arrives, opens its conversation in the drawer.
    renderWithStore(
      <AppShell crumbs={[{ label: "Acme" }]} talk={{ label: "Talk to Acme", content: <input aria-label="Message Acme" /> }}>
        <p>Org chart</p>
      </AppShell>,
    );
    const drawer = await screen.findByRole("dialog", { name: "Talk to Acme" });
    expect(drawer.closest("[data-sheet]")?.getAttribute("data-sheet")).toBe("side");
  });
});
