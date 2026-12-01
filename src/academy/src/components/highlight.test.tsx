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

  it("marks whole words only: a search for “mode” never marks the start of “model”, nor a part of a hyphenated word", () => {
    const { container } = render(<p>{highlight("God mode, God-mode, a model", ["mode"])}</p>);
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["mode"]);
    // Academy round six (21): "run 13" marked the "run" inside "first-run".
    const runs = render(<p>{highlight("the first-run screen, then run it", ["run"])}</p>);
    expect([...runs.container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["run"]);
    // The hyphenated phrase the search adds for "god mode" marks "God-mode" whole.
    const joined = render(<p>{highlight("God-mode entry", ["god", "mode", "god-mode"])}</p>);
    expect([...joined.container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["God-mode"]);
  });

  it("ignores terms too short to mean anything, and characters a pattern would read as syntax", () => {
    const { container } = render(<p>{highlight("a (b) in c", ["in", "(b)"])}</p>);
    expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["(b)"]);
  });

  it("marks inside a flow's inline markup, and a placeholder is a token, never a link nor code", () => {
    const { container } = render(<p><Inline text={"**Sign in** as {Org} with a passkey"} mark={["passkey"]} /></p>);
    expect(container.querySelector("mark")?.textContent).toBe("passkey");
    const v = container.querySelector("var");
    // Round five: italic with a dotted underline read as a link ("Leave name" in print read as nonsense).
    expect(v?.textContent).toBe("‹your organisation’s name›");
    expect(v?.className.split(" ")).not.toEqual(expect.arrayContaining(["underline"]));
    expect(v?.className.split(" ")).not.toEqual(expect.arrayContaining(["italic"]));
    expect(v?.className).not.toMatch(/primary/);
    // Round six (academy 19): in plain body text "‹number›" read as stray characters. It is a token now: monospace
    // on a tinted ground inside a hairline — a different ground from inline code, which has no edge.
    const classes = v?.className.split(" ") ?? [];
    expect(classes).toEqual(expect.arrayContaining(["font-mono", "border", "bg-ground"]));
    expect(container.querySelector("code")).toBeNull();
  });
});
