import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readDock, useDockState, WIDE_FROM } from "./dockLayout";

afterEach(() => localStorage.clear());

describe("the docked pane's layout (TALK-23)", () => {
  it("remembers width and collapsed per person, never full width", () => {
    const { result, rerender } = renderHook(({ person }) => useDockState(person), { initialProps: { person: "u1" as string | null } });
    act(() => result.current.setWide(true));
    act(() => result.current.setCollapsed(true));
    expect(readDock("u1")).toEqual({ wide: true, collapsed: true });
    act(() => result.current.setFull(true));
    // Full width opens the pane, and is never stored.
    expect(result.current.full).toBe(true);
    expect(result.current.collapsed).toBe(false);
    expect(JSON.parse(localStorage.getItem("endgame.dock.u1") ?? "{}")).toEqual({ wide: true, collapsed: false });
    // Someone else on this tab gets their own layout, not the last person's.
    rerender({ person: "u2" });
    expect(result.current.wide).toBe(window.innerWidth >= WIDE_FROM);
    expect(result.current.collapsed).toBe(false);
  });
});

/** A window of a given width, as matchMedia answers for it. */
function windowOf(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => {
    const min = /min-width: ([\d.]+)px/.exec(query);
    const max = /max-width: ([\d.]+)px/.exec(query);
    const matches = (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
    return { matches, media: query, addEventListener: () => undefined, removeEventListener: () => undefined };
  });
}

describe("the docked pane by the window's width (conversation 1, console-small 1 and 53)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never offers the wide pane where the page has no room for it, and never lays it over the page", () => {
    windowOf(1280);
    localStorage.setItem("endgame.dock.u1", JSON.stringify({ wide: true, collapsed: false }));
    const { result } = renderHook(() => useDockState("u1"));
    expect(result.current.canWiden).toBe(false);
    expect(result.current.wide).toBe(false);
    // Never laid over the page (conversation 1): the layout has no such state at all.
    expect("overlay" in result.current).toBe(false);
    expect(result.current.drawer).toBe(false);
  });

  it("under 1,200 px is the rail on every page, and opens as a drawer that is never stored", () => {
    windowOf(1024);
    const { result } = renderHook(() => useDockState("u1"));
    expect(result.current.drawer).toBe(true);
    expect(result.current.collapsed).toBe(true);
    act(() => result.current.setCollapsed(false));
    expect(result.current.drawerOpen).toBe(true);
    // Still a rail to the shell: the page keeps its width under the drawer.
    expect(result.current.collapsed).toBe(true);
    expect(localStorage.getItem("endgame.dock.u1")).toBeNull();
    act(() => result.current.setCollapsed(true));
    expect(result.current.drawerOpen).toBe(false);
    // Full width still opens the conversation alone.
    act(() => result.current.setFull(true));
    expect(result.current.collapsed).toBe(false);
    expect(result.current.drawerOpen).toBe(false);
  });
});
