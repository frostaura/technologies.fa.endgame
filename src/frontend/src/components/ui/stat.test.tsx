import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Bar } from "../states";
import { Button } from "./button";
import { Stat, StatRow } from "./stat";

afterEach(cleanup);

describe("a figure's caption", () => {
  it("is one line with its whole text in the tooltip from sm up, and wraps on a phone", () => {
    render(<Stat label="This month" value="188" caption="188 of 1,500 this month" />);
    const caption = screen.getByText("188 of 1,500 this month");
    expect(caption.getAttribute("title")).toBe("188 of 1,500 this month");
    const classes = caption.className.split(/\s+/);
    expect(classes).toContain("sm:truncate");
    expect(classes).not.toContain("truncate");
  });

  it("sits directly under its figure, the meter last at the tile's foot, so a caption that wraps moves nothing above it", () => {
    render(
      <StatRow cols={2}>
        <Stat label="Spent" value="188" caption="188 of 1,500 this month, a long line" meter={{ value: 12.5, label: "12.5% of the budget" }} />
        <Stat label="Left" value="1,312" caption="Short" />
      </StatRow>,
    );
    const [spent, left] = screen.getAllByText(/^(Spent|Left)$/).map((l) => [...(l.parentElement as HTMLElement).children]);
    // Label, value, caption in every tile, the caption straight under the figure — no hole between them (console-small #33).
    for (const slots of [spent, left]) {
      expect(slots?.[1]?.hasAttribute("data-stat-value")).toBe(true);
      expect(slots?.[2]?.hasAttribute("data-stat-caption")).toBe(true);
    }
    // The meter last, held to the tile's foot so meters side by side stand on one line whatever their captions wrap to;
    // a tile with no meter reserves nothing for one, so it leaves no hole either.
    expect(spent).toHaveLength(4);
    expect(spent?.[3]?.hasAttribute("data-stat-meter")).toBe(true);
    expect(spent?.[3]?.className).toContain("mt-auto");
    expect(left).toHaveLength(3);
  });
});

describe("a meter and a bar", () => {
  it("are drawn at their real width on the first render, never grown in from zero", () => {
    render(<Stat label="Spent" value="188" meter={{ value: 37.5, label: "37.5% of the budget" }} />);
    const fill = screen.getByRole("img", { name: "37.5% of the budget" }).firstElementChild as HTMLElement;
    expect(fill.style.width).toBe("37.5%");
    expect(fill.className).not.toMatch(/\banimate-/);
    expect(fill.className).toContain("motion-reduce:transition-none");
  });

  it("clamp to the track", () => {
    render(<Bar value={140} label="Over" />);
    const fill = screen.getByRole("img", { name: "Over" }).firstElementChild as HTMLElement;
    expect(fill.style.width).toBe("100%");
    expect(fill.className).not.toMatch(/\banimate-grow\b/);
  });

  it("carry the moving stripe only while work is live", () => {
    render(<Bar value={40} label="Live" live />);
    expect((screen.getByRole("img", { name: "Live" }).firstElementChild as HTMLElement).className).toContain("animate-sheen");
  });
});

describe("a button", () => {
  it("is capped at its column measured with its own margins, so a negative margin never cuts its words", () => {
    render(
      <Button variant="quiet" size="sm" className="-mr-2">
        Mark read
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Mark read" });
    expect(button.className).toContain("max-w-column");
    expect(button.className).not.toContain("max-w-full");
    expect(button.className).toContain("-mr-2");
  });
});

describe("a row's tiles, round five", () => {
  it("counts only its tiles: a note under four tiles never lays them out three and one", () => {
    render(
      <StatRow cols={4}>
        <Stat label="A" value="1" />
        <Stat label="B" value="2" />
        <Stat label="C" value="3" />
        <Stat label="D" value="4" />
        <p className="col-span-full">A note under them.</p>
      </StatRow>,
    );
    const row = document.querySelector("[data-stat-row]") as HTMLElement;
    expect(row.className).toContain("grid-cols-2");
    expect(row.className).not.toContain("grid-cols-6");
  });
});
