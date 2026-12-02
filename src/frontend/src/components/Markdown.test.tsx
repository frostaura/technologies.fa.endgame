import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Markdown } from "./Markdown";

afterEach(cleanup);

describe("Markdown", () => {
  it("draws a reply's marks as formatting, never as asterisks or backticks (D9)", () => {
    const { container } = render(<Markdown text={"You run **1 app**: the **Club Reading List** (`book-club/web`).\n\n- one\n- two"} />);
    expect(container.textContent).not.toMatch(/[*`]/);
    expect(screen.getByText("1 app").tagName).toBe("STRONG");
    expect(screen.getByText("book-club/web").tagName).toBe("CODE");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("prints HTML in a reply as the characters it is", () => {
    const { container } = render(<Markdown text={'<img src=x onerror="alert(1)"> <script>bad()</script>'} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>bad()</script>");
  });

  it("opens an outside link in a new tab and keeps a console link in place", () => {
    render(<Markdown text="[Docs](https://example.com) and [Credits](/credits)" />);
    expect(screen.getByRole("link", { name: "Docs" }).getAttribute("target")).toBe("_blank");
    expect(screen.getByRole("link", { name: "Credits" }).getAttribute("target")).toBeNull();
  });

  it("draws a table, and a link to something in the organisation as a chip with its kind (ARCH-012)", () => {
    const { container } = render(<Markdown text={"| App | Credits |\n|---|---:|\n| Court booking | 296 |\n\nAsk [Kasper](/employees/e1) about [Court booking](/apps/a1)."} />);
    expect(screen.getByRole("columnheader", { name: "App" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "296" }).className).toContain("text-right");
    expect(screen.getByRole("link", { name: "Kasper" }).getAttribute("data-chip")).toBe("employee");
    expect(screen.getByRole("link", { name: "Court booking" }).getAttribute("data-chip")).toBe("app");
    expect(container.textContent).not.toContain("/apps/");
  });

  it("gives an inline chip a thumb's hit area on touch, and lets a path break only after a slash with no padding at the break (conversation 5 #16, #46)", () => {
    const { container } = render(<Markdown text={"Ask [Kasper](/employees/e1) about `src/Endgame.Designer.cs`, and the screen."} />);
    expect(screen.getByRole("link", { name: "Kasper" }).className).toContain("touch:after:-inset-y-2.5");
    const code = container.querySelector("code") as HTMLElement;
    expect(code.className).toContain("box-decoration-slice");
    expect(code.querySelectorAll("wbr")).toHaveLength(1);
  });

  it("gives a code block a copy button", () => {
    render(<Markdown text={"```bash\nmake test\n```"} />);
    expect(screen.getByRole("button", { name: "Copy the code" })).toBeTruthy();
    expect(screen.getByText("bash")).toBeTruthy();
  });

  it("says so when the clipboard refuses a copy, never doing nothing (the controls sweep)", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<Markdown text={"```bash\nmake test\n```"} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy the code" }));
    expect(await screen.findByRole("button", { name: "Not copied: select the code to copy it" })).toBeTruthy();
    expect(screen.getByText("Select it to copy")).toBeTruthy();
  });
});
