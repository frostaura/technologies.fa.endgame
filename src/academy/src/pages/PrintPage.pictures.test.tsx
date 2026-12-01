import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

// Pictures exist only after `make academy-shots`, which a clean checkout (CI's unit tests) has not run:
// every step is given a print picture here so the layout rule is tested on its own.
vi.mock("../lib/data.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/data.ts")>();
  return {
    ...real,
    shotFor: () => "shots/fixture.jpg",
    printFor: () => ({ file: "print/fixture.jpg", whole: false, width: 600, height: 300, font: 14 }),
  };
});

const { PrintPage } = await import("./PrintPage.tsx");

afterEach(cleanup);

describe("the print version's pictures (round five: 42, 43)", () => {
  it("keeps a picture's caption in the same unbreakable block as the picture, and a block of code whole where it fits a page (42, 43)", () => {
    const { container } = render(<PrintPage operator={false} />);
    const shots = [...container.querySelectorAll("article img")];
    expect(shots.length).toBeGreaterThan(0);
    for (const img of shots) expect(img.closest(".break-inside-avoid")).not.toBeNull();
    const captioned = shots.filter((img) => img.closest(".break-inside-avoid")?.querySelector("p.text-xs"));
    expect(captioned.length).toBeGreaterThan(0);
    for (const pre of container.querySelectorAll("pre[data-pack=code]")) expect(pre.className).toContain("break-inside-avoid");
  });

});
