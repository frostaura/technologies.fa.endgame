import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Link } from "./Link";

afterEach(cleanup);

describe("Link", () => {
  it("says it is where you are when it only goes to the screen already shown (the controls sweep)", () => {
    window.history.replaceState(null, "", "/secrets?scope=acme");
    render(
      <>
        <Link href="/secrets?scope=acme">Acme</Link>
        <Link href="/secrets?scope=acme%2Ftools">Tools</Link>
        <Link href="/secrets?scope=acme" onClick={() => undefined}>
          Choose
        </Link>
        <Link href="/secrets?scope=acme" aria-current={undefined}>
          Its own say
        </Link>
      </>,
    );
    expect(screen.getByRole("link", { name: "Acme" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Tools" }).getAttribute("aria-current")).toBeNull();
    // A link with a press of its own may still choose something here; one that says otherwise keeps its word.
    expect(screen.getByRole("link", { name: "Choose" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: "Its own say" }).getAttribute("aria-current")).toBeNull();
  });
});
