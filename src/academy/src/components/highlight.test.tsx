import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { highlight } from "./highlight.tsx";
import { Inline } from "./Inline.tsx";

afterEach(cleanup);

describe("search highlighting", () => {
  it("marks every match of a term, whatever its case, and leaves the rest as text", () => {
    const { container } = render(<p>{highlight("Add a Passkey, then another passkey", ["passkey"])}</p>);
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Passkey", "passkey"]);
    expect(container.textContent).toBe("Add a Passkey, then another passkey");
  });

  it("marks whole words only: a search for “mode” never marks the start of “model”", () => {
    const { container } = render(<p>{highlight("God mode, God-mode, a model", ["mode"])}</p>);
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["mode", "mode"]);
  });

  it("ignores terms too short to mean anything, and characters a pattern would read as syntax", () => {
    const { container } = render(<p>{highlight("a (b) in c", ["in", "(b)"])}</p>);
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["(b)"]);
  });

  it("marks inside a flow's inline markup, and a placeholder reads as words, not a token", () => {
    const { container } = render(<p><Inline text={"**Sign in** as {Org} with a passkey"} mark={["passkey"]} /></p>);
    expect(container.querySelector("mark")?.textContent).toBe("passkey");
    const v = container.querySelector("var");
    // Round five: italic with a dotted underline read as a link ("Leave name" in print read as nonsense).
    expect(v?.textContent).toBe("‹your organisation’s name›");
    expect(v?.className.split(" ")).not.toEqual(expect.arrayContaining(["underline"]));
    expect(v?.className.split(" ")).not.toEqual(expect.arrayContaining(["italic"]));
    expect(v?.className).not.toMatch(/primary/);
    expect(v?.className.split(" ").filter((c) => c === "border" || c.startsWith("bg-") || c.startsWith("rounded"))).toEqual([]);
  });
});
