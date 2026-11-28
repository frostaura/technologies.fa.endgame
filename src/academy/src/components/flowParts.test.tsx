import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DoneToggle } from "./DoneToggle.tsx";
import { Blocks } from "./Blocks.tsx";
import { Medal } from "./ProgressMarks.tsx";

afterEach(cleanup);

describe("the done toggle", () => {
  it("is one control either way: pressed when done, and pressing it again takes it back", () => {
    const onChange = vi.fn();
    const { rerender } = render(<DoneToggle done={false} onChange={onChange} />);
    const button = screen.getByTestId("done-toggle");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.textContent).toBe("Mark as done");
    fireEvent.click(button);
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<DoneToggle done onChange={onChange} />);
    const same = screen.getByTestId("done-toggle");
    expect(same.getAttribute("aria-pressed")).toBe("true");
    expect(same.textContent).toBe("Done");
    // The same pill, the same shape: only its colour and words change.
    expect(same.className).toContain("min-h-touch");
    fireEvent.click(same);
    expect(onChange).toHaveBeenLastCalledWith(false);
  });
});

describe("a flow's table", () => {
  it("keeps every column, each value under its column's name, so nothing is hidden off its edge", () => {
    render(<Blocks blocks={[{ kind: "table", header: ["Kind", "Badge", "Goes to"], rows: [["Verdict", "Verdict waiting", "/ideas"], ["Hire", "Hire proposed", "/hires"]] }]} />);
    const table = screen.getByTestId("flow-table");
    expect(table.className).toContain("tbl-frame");
    expect(screen.getAllByRole("row")).toHaveLength(3);
    // The first column titles each card; every other value carries its column's name for the card form.
    const firstRow = screen.getAllByRole("row")[1] as HTMLElement;
    expect(firstRow.querySelectorAll(".tbl-cell-label")).toHaveLength(2);
    expect(firstRow.textContent).toContain("Goes to/ideas");
  });
});

describe("a badge", () => {
  it("is drawn the same size earned or not, with its own emblem, and an arc of how far there is to go", () => {
    render(<><Medal earned emblem="flows-10" label="Ten flows: earned" /><Medal earned={false} emblem="flows-10" progress={0.4} label="Ten flows: not yet" /><Medal earned={false} emblem="flows-25" label="Twenty-five flows: not yet" /></>);
    const earned = screen.getByRole("img", { name: "Ten flows: earned" });
    const locked = screen.getByRole("img", { name: "Ten flows: not yet" });
    const box = (el: HTMLElement) => el.className.split(" ").filter((c) => /^(h|w)-/.test(c)).sort().join(" ");
    expect(box(earned)).toBe(box(locked));
    // The same emblem, earned or locked; another milestone's is another drawing.
    const glyph = (el: HTMLElement) => el.querySelectorAll("svg")[1]?.querySelector("path")?.getAttribute("d");
    expect(glyph(earned)).toBe(glyph(locked));
    expect(glyph(screen.getByRole("img", { name: "Twenty-five flows: not yet" }))).not.toBe(glyph(earned));
    // The locked badge draws its arc: 40 of 100.
    expect(locked.querySelector("circle[stroke-dasharray]")?.getAttribute("stroke-dasharray")).toBe("40 100");
  });
});
