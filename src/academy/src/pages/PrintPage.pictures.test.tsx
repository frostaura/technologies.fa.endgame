import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

// Pictures exist only after `make academy-shots`, which a clean checkout (CI's unit tests) has not run:
// every step is given a print picture here so the layout rule is tested on its own.
vi.mock("../lib/data.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/data.ts")>();
  return {
    ...real,
    shotFor: () => "shots/fixture.webp",
    // A picture of its own for every step but the first, whose picture every flow shares: the print version prints it once.
    printFor: (flow: string, key: number | string) => ({ file: String(key) === "1" ? "print/shared.png" : `print/${flow}-${key}.png`, whole: false, width: 600, height: 300, font: 14, pixels: 1200, cuts: 0 }),
  };
});

const { PrintPage } = await import("./PrintPage.tsx");

// The whole client document, rendered once and read by every test (a render per test ran over the time limit on a busy
// machine) — before the tests, under a limit sized to that work, so the first test never pays for it under load.
let once: HTMLElement | undefined;
const client = () => (once ??= render(<PrintPage operator={false} />).container);
beforeAll(() => {
  client();
}, 60_000);
afterAll(cleanup);

describe("the print version's pictures (round five: 42, 43)", () => {
  it("keeps a picture's caption in the same unbreakable block as the picture, and a block of code whole where it fits a page (42, 43)", () => {
    const container = client();
    const shots = [...container.querySelectorAll("article img")];
    expect(shots.length).toBeGreaterThan(0);
    for (const img of shots) expect(img.closest(".break-inside-avoid")).not.toBeNull();
    const captioned = shots.filter((img) => img.closest(".break-inside-avoid")?.querySelector("p.text-xs"));
    expect(captioned.length).toBeGreaterThan(0);
    for (const pre of container.querySelectorAll("pre[data-pack=code]")) expect(pre.className).toContain("break-inside-avoid");
  });


  it("prints a picture once in the whole document, and each at 200 dpi or more (round seven, academy 34, 36)", async () => {
    const { printFor } = await import("../lib/data.ts");
    const container = client();
    const shots = [...container.querySelectorAll<HTMLImageElement>("article img[data-print-step]")];
    const srcs = shots.map((i) => i.getAttribute("src"));
    expect(new Set(srcs).size).toBe(srcs.length);
    expect(srcs.filter((x) => x?.endsWith("shared.png"))).toHaveLength(1);
    for (const img of shots.slice(0, 50)) {
      const [flow, key] = (img.dataset.printStep ?? "").split("/");
      const p = printFor(flow ?? "", key ?? "");
      const mm = parseFloat(img.style.width);
      expect(p && (p.pixels / (mm / 25.4))).toBeGreaterThanOrEqual(200);
    }
  });
});
