import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomNav } from "../BottomNav";
import { Link } from "../Link";
import { Checkbox, CheckRow, Radio } from "./check";
import { ChipRow, Chip, PersonChip } from "./chip";
import { ConfirmCard } from "./confirm";
import { filled, StillNeeded, stillNeeded } from "./field";
import { MenuLink } from "../MenuLink";
import { ContentGrid, Updated } from "./page";
import { Popover } from "./popover";
import { Stat, StatRow } from "./stat";
import { Cell, Table, TableRow } from "./table";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function rect(top: number, height: number, left = 600, width = 120): DOMRect {
  return { top, bottom: top + height, left, right: left + width, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

function MenuAt({ top }: { top: number }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setOpen((x) => !x)} data-top={top}>
        More
      </button>
      <Popover anchor={trigger} open={open} onClose={() => setOpen(false)} aria-label="More pages">
        <a href="/a">A</a>
      </Popover>
    </>
  );
}

describe("the one menu (Popover)", () => {
  function place(natural: number) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.dataset.top ? rect(Number(this.dataset.top), 32) : rect(0, natural);
    });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(natural);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(240);
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  }

  it("renders in the top layer, outside whatever holds its trigger, and opens below when there is room", () => {
    place(200);
    const { container } = render(<MenuAt top={100} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const panel = document.querySelector<HTMLElement>("[data-popover]");
    expect(panel?.hidden).toBe(false);
    expect(container.contains(panel)).toBe(false);
    expect(panel?.dataset.popover).toBe("below");
    expect(panel?.style.top).toBe("140px");
  });

  it("flips upward when there is no room below and more above", () => {
    place(300);
    render(<MenuAt top={700} />);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    const panel = document.querySelector<HTMLElement>("[data-popover]");
    expect(panel?.dataset.popover).toBe("above");
    expect(panel?.style.bottom).toBe("108px");
    expect(panel?.style.top).toBe("");
  });

  it("flipped upward, ends under the page's sticky header, never over it", () => {
    place(700);
    const header = document.createElement("header");
    header.dataset.top = "0";
    document.body.prepend(header);
    try {
      render(<MenuAt top={700} />);
      fireEvent.click(screen.getByRole("button", { name: "More" }));
      const panel = document.querySelector<HTMLElement>("[data-popover]");
      // Room on neither side: it runs the window's height under the header, lifted to show all it holds, never over the
      // header and never cut (console-small 6 #9).
      expect(Number.parseInt(panel?.style.top ?? "0", 10)).toBeGreaterThanOrEqual(32);
      expect(Number.parseInt(panel?.style.top ?? "0", 10) + 700).toBeLessThanOrEqual(800 - 8);
      // Its cap is the window's height under the header, over the menu's own half-a-screen.
      expect(panel?.style.maxHeight).toBe("760px");
    } finally {
      header.remove();
    }
  });

  it("on a phone on its side shows every item, the last one (Let go) included, rather than a 124 px slice (console-small 6 #9)", () => {
    place(198);
    Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
    const header = document.createElement("header");
    header.dataset.top = "57";
    document.body.prepend(header);
    try {
      render(<MenuAt top={150} />);
      fireEvent.click(screen.getByRole("button", { name: "More" }));
      const panel = document.querySelector<HTMLElement>("[data-popover]");
      const top = Number.parseInt(panel?.style.top ?? "0", 10);
      expect(top).toBeGreaterThanOrEqual(89);
      expect(top + 198).toBeLessThanOrEqual(390 - 8);
      expect(Number.parseInt(panel?.style.maxHeight ?? "0", 10)).toBeGreaterThanOrEqual(198);
    } finally {
      header.remove();
    }
  });

  it("closes on a press outside it and on Escape, giving the focus back to its trigger", () => {
    place(200);
    render(<MenuAt top={100} />);
    const trigger = screen.getByRole("button", { name: "More" });
    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByText("A"));
    expect(document.querySelector<HTMLElement>("[data-popover]")?.hidden).toBe(false);
    fireEvent.pointerDown(document.body);
    expect(document.querySelector<HTMLElement>("[data-popover]")?.hidden).toBe(true);
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector<HTMLElement>("[data-popover]")?.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it("opens when a lesson asks it to show what it holds", () => {
    function Revealed() {
      const [open, setOpen] = useState(false);
      const trigger = useRef<HTMLButtonElement>(null);
      return (
        <>
          <button ref={trigger} type="button">
            More
          </button>
          <Popover anchor={trigger} open={open} onClose={() => setOpen(false)} onReveal={() => setOpen(true)} data-fold-body="">
            <a href="/a">Hidden page</a>
          </Popover>
        </>
      );
    }
    render(<Revealed />);
    const panel = document.querySelector<HTMLElement>("[data-fold-body]");
    expect(panel?.hidden).toBe(true);
    act(() => void panel?.dispatchEvent(new CustomEvent("endgame:reveal", { bubbles: true })));
    expect(panel?.hidden).toBe(false);
  });
});

describe("a link in a sentence", () => {
  it("is marked in-text among words, so it never takes a standing link's height", () => {
    render(
      <p>
        Read <Link href="/x">the plan</Link> first.
      </p>,
    );
    expect(screen.getByRole("link", { name: "the plan" }).hasAttribute("data-in-text")).toBe(true);
  });

  it("is not, standing on its own", () => {
    render(
      <div>
        <span>Recent work</span>
        <Link href="/x">See all</Link>
      </div>,
    );
    expect(screen.getByRole("link", { name: "See all" }).hasAttribute("data-in-text")).toBe(false);
  });
});

describe("a row of figures", () => {
  it("never strands one tile: three on two columns lay out three across", () => {
    const { container } = render(
      <StatRow cols={2}>
        <Stat label="Passkeys" value="2" />
        <Stat label="Organisations" value="1" />
        <Stat label="Roles" value="1" />
      </StatRow>,
    );
    const row = container.querySelector("[data-stat-row]");
    expect(row?.className).toContain("grid-cols-6");
    expect(row?.className).toContain("[&>*:nth-child(-n+3)]:col-span-2");
  });

  it("five on three columns lay out three, then two", () => {
    const { container } = render(
      <StatRow cols={3}>
        {["a", "b", "c", "d", "e"].map((k) => (
          <Stat key={k} label={k} value="0" />
        ))}
      </StatRow>,
    );
    expect(container.querySelector("[data-stat-row]")?.className).toContain("sm:grid-cols-6");
  });

  it("keeps a page's own columns", () => {
    const { container } = render(
      <StatRow cols={3} className="max-sm:grid-cols-3">
        <Stat label="a" value="0" />
        <Stat label="b" value="0" />
        <Stat label="c" value="0" />
      </StatRow>,
    );
    expect(container.querySelector("[data-stat-row]")?.className).not.toContain("grid-cols-6");
  });

  it("wraps a label only between words, never inside one", () => {
    render(<Stat label="Spent this month" value="777" />);
    const label = screen.getByText("Spent this month");
    expect(label.className).toContain("break-normal");
    expect(label.className).not.toContain("break-words");
  });
});

describe("a table's empty cell", () => {
  it("shows the one empty mark, read out as None", () => {
    render(
      <Table label="Caps" columns={[{ key: "name", header: "Name", kind: "grow" }, { key: "cap", header: "Cap", kind: "figure" }]}>
        <TableRow>
          <Cell col="name" primary>
            Kitchen
          </Cell>
          <Cell col="cap">{null}</Cell>
        </TableRow>
      </Table>,
    );
    const empty = document.querySelector("[data-empty]");
    expect(empty?.textContent).toBe("—None");
    expect(empty?.closest(".tbl-value")).not.toBeNull();
  });
});

describe("the one rule for an empty form", () => {
  it("is filled only when every field it needs holds something", () => {
    expect(filled("Kitchen", "  ")).toBe(false);
    expect(filled("Kitchen", "x")).toBe(true);
    expect(filled([], "x")).toBe(false);
    expect(filled(0)).toBe(true);
    expect(filled(null)).toBe(false);
  });
});

describe("when it was updated", () => {
  it("says it plainly, with the time in its tooltip", () => {
    render(<Updated at={new Date()} />);
    const stamp = screen.getByText("Updated just now");
    expect(stamp.tagName).toBe("TIME");
    expect(stamp.getAttribute("title")).toMatch(/^Updated at \d\d:\d\d:\d\d$/);
  });
});

describe("chips and people", () => {
  it("wrap inline, and fold what is over the limit into one +N chip", () => {
    render(
      <ChipRow limit={3} label="Status">
        <Chip>Healthy</Chip>
        <Chip>Always on</Chip>
        <Chip>Shared with 3</Chip>
        <Chip>Private</Chip>
      </ChipRow>,
    );
    const row = screen.getByRole("group", { name: "Status" });
    expect(row.className).toContain("flex-wrap");
    expect(screen.getByText("+2").parentElement?.getAttribute("title")).toBe("Shared with 3, Private");
  });

  it("keeps a line of tags on ONE line: as many as fit, the rest one +N that names them", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-chip") ? 60 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-chip-line") ? 200 : 0;
    });
    render(
      <ChipRow line label="Tags">
        <Chip>Healthy</Chip>
        <Chip>Always on</Chip>
        <Chip>Shared with 3</Chip>
        <Chip>Private</Chip>
        <Chip>Asleep</Chip>
      </ChipRow>,
    );
    const row = screen.getByRole("group", { name: "Tags" });
    expect(row.className).toContain("flex-nowrap");
    // 200 px holds two 60 px tags and the room kept for "+N".
    expect([...row.querySelectorAll("[data-chip]")].filter((c) => !c.className.includes("hidden"))).toHaveLength(2);
    expect(screen.getByText("+3").parentElement?.getAttribute("title")).toBe("Shared with 3, Private, Asleep");
  });

  it("draws a person's state beside their chip, never inside it", () => {
    render(<PersonChip name="Ruth" id="e2" label="Ruth · Software engineer" status={<span>Paused</span>} />);
    const chip = screen.getByTitle("Ruth · Software engineer");
    expect(chip.textContent).not.toContain("Paused");
    expect(chip.parentElement?.textContent).toContain("Paused");
  });

  it("tells two people of one name apart by their place, not only their colour", () => {
    render(<PersonChip name="Theo" id="e1" label="Theo" place="Dive Trip Ready" />);
    expect(screen.getByTitle("Theo · Dive Trip Ready")).toBeTruthy();
  });
});

describe("the one confirmation, flat inside a card", () => {
  it("is part of the card it sits in — no edge, lift or fill of its own", () => {
    render(<ConfirmCard flat destructive={false} label="Add a division" question="A new division" confirm="Add" cancel="Not now" onCancel={() => undefined} onSubmit={(e) => e.preventDefault()} />);
    const flat = screen.getByRole("form", { name: "Add a division" });
    expect(flat.className).not.toMatch(/\bshadow-|\bbg-surface\b|\brounded-md\b|\bborder\b/);
    cleanup();
    render(<ConfirmCard label="Remove it" question="Remove it?" confirm="Remove" cancel="Keep it" onCancel={() => undefined} onConfirm={() => undefined} />);
    expect(screen.getByRole("group", { name: "Remove it" }).className).toContain("shadow-raised");
  });
});

describe("the one confirmation, one layout everywhere (round five)", () => {
  it("lays out its two choices the same way whatever their words: stacked on a phone, side by side from sm", () => {
    render(<ConfirmCard label="Drop" question="Drop this idea?" confirm="Yes" cancel="No" onCancel={() => undefined} onConfirm={() => undefined} />);
    const short = screen.getByRole("group", { name: "Drop" }).querySelector("[data-confirm-choices]")?.className;
    cleanup();
    render(<ConfirmCard label="Let go" question="Let Kasper go?" confirm="Yes, let Kasper go" cancel="Keep" onCancel={() => undefined} onConfirm={() => undefined} />);
    const long = screen.getByRole("group", { name: "Let go" }).querySelector("[data-confirm-choices]")?.className;
    expect(short).toBe(long);
    expect(short).toContain("flex-col");
    // Side by side where two fit (the card's own box, a container query), from sm; stacked in a narrow side column.
    expect(short).toContain("sm:confirm-pair:flex-row");
    // Neither choice is stretched to its neighbour's width: each hugs its words above one least width.
    for (const b of screen.getAllByRole("button")) expect(b.className).toContain("sm:confirm-pair:min-w-28");
  });

  it("is one width, its column's, and its own box is the container its layout reads (console-desktop 8 #1-#3)", () => {
    render(<ConfirmCard label="Drop" question="Drop this idea?" confirm="Yes" cancel="No" onCancel={() => undefined} onConfirm={() => undefined} />);
    const card = screen.getByRole("group", { name: "Drop" });
    for (const c of ["confirm-box", "w-full", "min-w-0"]) expect(card.className.split(" ")).toContain(c);
    // Never a fixed least width that pushes it out of a narrow column, under the pane or the rail.
    expect(card.className).not.toMatch(/\bmin-w-(?!0)|\bw-fit\b|max-w-form/);
    cleanup();
    render(
      <ConfirmCard destructive={false} label="Budget" question="Change the budget" confirm="Save" cancel="Cancel" onCancel={() => undefined} onSubmit={(e) => e.preventDefault()} also={<button type="button">Remove the cap</button>}>
        <input aria-label="Credits" />
      </ConfirmCard>,
    );
    const form = screen.getByRole("form", { name: "Budget" });
    expect(form.className).toContain("w-full");
    // A rarer way out sits on a line of its own under the two choices, never between the field and its save.
    const also = form.querySelector("[data-confirm-also]") as HTMLElement;
    const choices = form.querySelector("[data-confirm-choices]") as HTMLElement;
    expect(choices.compareDocumentPosition(also) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(also.textContent).toBe("Remove the cap");
  });

  it("points at the control that opened it", () => {
    const rect = (left: number, width: number) => ({ left, right: left + width, width, top: 0, bottom: 40, height: 40, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    const column = document.createElement("div");
    document.body.appendChild(column);
    column.getBoundingClientRect = () => rect(0, 1000);
    const trigger = document.createElement("button");
    column.appendChild(trigger);
    trigger.getBoundingClientRect = () => rect(100, 80);
    trigger.click();
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this === column ? rect(0, 1000) : this === trigger ? rect(100, 80) : rect(0, 1000);
    });
    render(<ConfirmCard label="Pointed" question="Remove it?" confirm="Remove" cancel="Keep it" onCancel={() => undefined} onConfirm={() => undefined} />, { container: column });
    const card = screen.getByRole("group", { name: "Pointed" });
    expect(card.hasAttribute("data-pointer")).toBe(true);
    // The card spans its column; its pointer stands over the middle of the control (100 + 80 / 2).
    expect(card.style.marginLeft).toBe("");
    expect((card.querySelector("[data-confirm-pointer]") as HTMLElement | null)?.style.left).toBe("140px");
    spy.mockRestore();
    column.remove();
  });
});

describe("the one check box and radio", () => {
  it("are the house's own, in a row a finger presses whole", () => {
    render(
      <>
        <CheckRow control={<Checkbox aria-label="Search the web" defaultChecked />}>Search the web</CheckRow>
        <CheckRow control={<Radio name="who" aria-label="Only people" />}>Only people</CheckRow>
      </>,
    );
    const box = screen.getByRole("checkbox", { name: "Search the web" });
    expect(box.className).toContain("appearance-none");
    expect(box.closest("label")?.className).toContain("touch:min-h-touch");
    expect(screen.getByRole("radio", { name: "Only people" }).className).toContain("rounded-full");
  });
});

describe("equal rows", () => {
  it("stretch sibling cards to one height when asked", () => {
    const { container } = render(
      <ContentGrid equal>
        <div>a</div>
        <div>b</div>
      </ContentGrid>,
    );
    expect(container.firstElementChild?.className).toContain("items-stretch");
  });
});

describe("the bottom bar", () => {
  it("gives each item an equal slot, and shows the balance in the icon's place, never as a badge", () => {
    render(<BottomNav items={[{ key: "home", label: "Home", icon: <span />, href: "/" }, { key: "credits", label: "Credits", icon: <span />, href: "/credits", figure: { text: "1,840" } }, { key: "more", label: "More", icon: <span />, onClick: () => undefined }]} />);
    expect(screen.getByRole("list").getAttribute("style")).toMatch(/repeat\(3, minmax\(0(?:px)?, 1fr\)\)/);
    const figure = document.querySelector("[data-nav-figure]");
    expect(figure?.textContent).toBe("1,840");
  });
});

describe("a message page's mark (console-desktop 39)", () => {
  it("draws any mark in the one 56 px tile", async () => {
    const { Welcome } = await import("./page");
    render(<Welcome label="Welcome" title="Hello" mark={<svg data-testid="m" />} />);
    const tile = screen.getByTestId("m").parentElement;
    expect(tile?.hasAttribute("data-welcome-mark")).toBe(true);
    expect(tile?.className).toContain("size-14");
  });
});

describe("a disabled form button says why (final review T6)", () => {
  it("names what is still missing, and nothing once the form is ready", () => {
    expect(stillNeeded(["a name", ""])).toBe("Add a name first.");
    expect(stillNeeded(["a name", " "], ["the value", ""])).toBe("Add a name and the value first.");
    expect(stillNeeded(["a", ""], ["b", ""], ["c", "x"], ["d", []])).toBe("Add a, b and d first.");
    expect(stillNeeded(["a name", "Kitchen"])).toBeNull();
  });

  it("draws the reason as a quiet line the button can name, and nothing without one", () => {
    const { container, rerender } = render(<StillNeeded id="why" why="Add a name first." />);
    expect(container.querySelector("#why")?.textContent).toBe("Add a name first.");
    rerender(<StillNeeded id="why" why={null} />);
    expect(container.querySelector("#why")).toBeNull();
  });

  it("keeps a ConfirmCard form's confirm off while it needs something, naming the reason, and on once it is filled", () => {
    const props = { label: "Cap", question: "Cap", confirm: "Save", cancel: "Not now", destructive: false, onSubmit: () => {}, onCancel: () => {} };
    const { rerender } = render(<ConfirmCard {...props} needs="Add a number of credits first." />);
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const why = document.getElementById(save.getAttribute("aria-describedby") ?? "");
    expect(why?.textContent).toBe("Add a number of credits first.");
    rerender(<ConfirmCard {...props} needs={null} />);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("aria-describedby")).toBe(false);
    expect(document.querySelector("[data-still-needed]")).toBeNull();
  });
});

describe("a menu's row (final review T4)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));
  it("is a link to its page, and on that page is where you are: marked, and not a link", () => {
    window.history.replaceState(null, "", "/hires?scope=acme");
    const { container } = render(
      <>
        <MenuLink href="/hires?scope=acme" className="row">
          <span>Hiring</span>
        </MenuLink>
        <MenuLink href="/people?scope=acme" className="row">
          <span>People</span>
        </MenuLink>
      </>,
    );
    const here = container.querySelector("[aria-current=page]");
    expect(here?.textContent).toBe("Hiring");
    expect(here?.closest("a")).toBeNull();
    expect(screen.getByRole("link", { name: "People" }).getAttribute("href")).toBe("/people?scope=acme");
  });
});
