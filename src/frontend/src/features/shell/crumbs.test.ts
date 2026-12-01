import { describe, expect, it } from "vitest";
import { normaliseCrumbs } from "./crumbs";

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
