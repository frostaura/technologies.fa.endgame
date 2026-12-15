import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Search } from "./Search.tsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the header's search", () => {
  it("a blur's pending close is cancelled when the box is used again before it runs", () => {
    vi.useFakeTimers();
    render(<Search />);
    const box = screen.getByRole("combobox", { name: "Search the academy" });
    // A result opened blurs the box; within 150 ms the learner is back in it and typing (site.spec, the arrows).
    fireEvent.focus(box);
    fireEvent.blur(box);
    act(() => vi.advanceTimersByTime(50));
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "passkey" } });
    act(() => vi.advanceTimersByTime(500));
    expect(box.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("option").length).toBeGreaterThan(0);
  });

  it("still closes after a blur that is not followed by focus", () => {
    vi.useFakeTimers();
    render(<Search />);
    const box = screen.getByRole("combobox", { name: "Search the academy" });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "passkey" } });
    expect(box.getAttribute("aria-expanded")).toBe("true");
    fireEvent.blur(box);
    act(() => vi.advanceTimersByTime(200));
    expect(box.getAttribute("aria-expanded")).toBe("false");
  });
});
