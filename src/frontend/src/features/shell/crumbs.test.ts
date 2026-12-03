import { describe, expect, it, vi } from "vitest";
import { conversationTrail, normaliseCrumbs, placeLine, scopeTrail, trailFromScope, trailPlaces } from "./crumbs";

describe("normaliseCrumbs", () => {
  const org = { label: "Northwind", href: "/" };

  it("puts the organisation, linked, in front of a trail that starts lower", () => {
    expect(normaliseCrumbs([{ label: "Account" }], org)).toEqual([org, { label: "Account" }]);
  });

  it("links the organisation where a page names it without a link, so it is never the one grey ancestor (console-desktop 4 #18)", () => {
    expect(normaliseCrumbs([{ label: "Northwind" }, { label: "Whole organisation" }], org, true)).toEqual([{ label: "Northwind", href: "/" }, { label: "Whole organisation" }]);
    // The phone's header keeps it as given: on the org chart there is no way "up".
    expect(normaliseCrumbs([{ label: "Northwind" }, { label: "Whole organisation" }], org)).toEqual([{ label: "Northwind" }, { label: "Whole organisation" }]);
  });

  it("keeps a page's own way back to the organisation, and the organisation alone as the current place", () => {
    const select = () => undefined;
    expect(normaliseCrumbs([{ label: "Northwind", onSelect: select }, { label: "Learning" }], org)[0]).toEqual({ label: "Northwind", onSelect: select });
    expect(normaliseCrumbs([{ label: "Northwind" }], org)).toEqual([{ label: "Northwind" }]);
  });
});

describe("the trail from a scope (console-desktop 6 #9, #19, #28)", () => {
  const tree = {
    organisation: { id: "o", slug: "northwind", name: "Northwind" },
    divisions: [{ slug: "operations", name: "Operations", projects: [{ slug: "gift-cards", name: "Gift Cards", apps: [{ slug: "web", name: "Gift Cards web" }] }] }],
  } as never;
  const href = (p: string) => `/tree?scope=${p}`;
  const org = { label: "Northwind", href: "/" };

  it("names every level down to the scope, each linked to its page", () => {
    expect(scopeTrail(tree, "northwind/operations/gift-cards", href)).toEqual([
      { label: "Operations", href: "/tree?scope=northwind/operations", place: "northwind/operations" },
      { label: "Gift Cards", href: "/tree?scope=northwind/operations/gift-cards", place: "northwind/operations/gift-cards" },
    ]);
  });

  it("sends each level to its own page: an app to its page by id, the others where the caller says (console-desktop 8 #13)", () => {
    const withIds = {
      organisation: { id: "o", slug: "northwind", name: "Northwind" },
      divisions: [{ slug: "tech", name: "Technologies", projects: [{ slug: "court", name: "Court booking", apps: [{ id: "a1", slug: "web", name: "Court booking" }] }] }],
    } as never;
    const pick = vi.fn();
    const trail = scopeTrail(withIds, "northwind/tech/court/web", (_, place) => (place.level === "app" ? `/apps/${place.appId}` : { onSelect: () => pick(place) }));
    expect(trail.map((c) => c.label)).toEqual(["Technologies", "Court booking", "Court booking"]);
    expect(trail[2]?.href).toBe("/apps/a1");
    trail[0]?.onSelect?.();
    expect(pick).toHaveBeenCalledWith({ path: "northwind/tech", level: "division", names: ["Northwind", "Technologies"] });
    // The line beside the trail (the pane's context) names the same levels with the same separator, the app said once.
    expect(placeLine(withIds, "northwind/tech/court/web")).toBe("Northwind / Technologies / Court booking");
    expect(placeLine(withIds, "northwind")).toBe("Northwind");
  });

  it("shows no address names while the tree is read", () => {
    expect(scopeTrail(undefined, "northwind/operations/gift-cards", href)).toEqual([]);
  });

  it("puts what the page adds under the places, and drops ancestors the page still passes itself", () => {
    const places = scopeTrail(tree, "northwind/operations/gift-cards", href);
    const trail = trailFromScope(org, places, [{ label: "Northwind", href: "/" }, { label: "Build: a gift card page" }]);
    expect(trail.map((c) => c.label)).toEqual(["Northwind", "Operations", "Gift Cards", "Build: a gift card page"]);
  });
});

describe("the trail while the conversation fills the page (console-desktop #36)", () => {
  it("names the conversation after the place it is about, which leads back to the page", () => {
    const back = vi.fn();
    const trail = conversationTrail([{ label: "Acme", href: "/" }, { label: "Whole organisation" }], back);
    expect(trail.map((c) => c.label)).toEqual(["Acme", "Whole organisation", "Conversation"]);
    trail[1]?.onSelect?.();
    expect(back).toHaveBeenCalledOnce();
    // A place that already links somewhere keeps its link; an empty trail stays empty.
    expect(conversationTrail([{ label: "Acme", href: "/" }, { label: "Bookings", href: "/runs/r1" }], back)[1]?.href).toBe("/runs/r1");
    expect(conversationTrail([], back)).toEqual([]);
  });
});

describe("trailPlaces (final review T1)", () => {
  const tree = {
    organisation: { slug: "acme", name: "Acme" },
    divisions: [{ slug: "tech", name: "Technologies", projects: [{ slug: "court", name: "Court booking", apps: [{ id: "a1", slug: "court", name: "Court booking" }] }] }],
  } as never;

  it("knows which steps of a trail are places, walking down by name, and which are pages", () => {
    expect(trailPlaces(tree, [{ label: "Acme", href: "/" }, { label: "Technologies" }, { label: "Hiring" }], null)).toEqual(["acme", "acme/tech", null]);
    // A step after a page is a page too, whatever it is called.
    expect(trailPlaces(tree, [{ label: "Acme" }, { label: "Hiring" }, { label: "Technologies" }], null)).toEqual(["acme", null, null]);
  });

  it("takes a step's own place when it says, and the page's own place for its last step", () => {
    expect(trailPlaces(tree, [{ label: "Acme" }, { label: "Technologies", place: "acme/tech" }, { label: "Court booking" }], "acme/tech/court/court")).toEqual(["acme", "acme/tech", "acme/tech/court/court"]);
  });

  it("knows an app's step by its link", () => {
    expect(trailPlaces(tree, [{ label: "Acme" }, { label: "Technologies" }, { label: "Court booking" }, { label: "Court booking", href: "/apps/a1" }, { label: "A run" }], null)).toEqual(["acme", "acme/tech", "acme/tech/court", "acme/tech/court/court", null]);
  });
});
