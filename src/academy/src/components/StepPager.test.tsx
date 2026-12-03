import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StepPager } from "./StepPager.tsx";
import { whyOff } from "../stage/media.ts";

afterEach(cleanup);

const pager = (canReplay: boolean, replayWhy: string | null) =>
  render(
    <StepPager
      active={2}
      total={3}
      furthest={2}
      onPrev={vi.fn()}
      onNext={vi.fn()}
      end={<span>Finish</span>}
      variant="inline"
      actions={{ onTry: vi.fn(), canTry: true, trying: false, onReplay: vi.fn(), canReplay, replayWhy, hasTry: true, hasReplay: true }}
    />,
  );

describe("the step controls' actions", () => {
  // Final review A7: KIT-12's request and e-mail steps greyed "Show me again" with no reason.
  it("a disabled action says why: as its tooltip and after its name to a screen reader", () => {
    pager(false, whyOff("replay", "request", true));
    const again = screen.getByRole("button", { name: "Show me again" });
    expect(again.hasAttribute("disabled")).toBe(true);
    const reason = document.getElementById(again.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Nothing to play again: this step is a request and its answer, shown whole.");
    expect(again.closest("[title]")?.getAttribute("title")).toBe(reason?.textContent);
  });

  it("an action that is on carries no reason", () => {
    pager(true, null);
    const again = screen.getByRole("button", { name: "Show me again" });
    expect(again.hasAttribute("disabled")).toBe(false);
    expect(again.getAttribute("aria-describedby")).toBeNull();
    expect(again.closest("[title]")).toBeNull();
  });

  it("every kind of step that turns an action off has words for why", () => {
    for (const media of ["request", "email", "image", "facts"] as const) expect(whyOff("replay", media, true)).toMatch(/^Nothing to play again: .+\.$/);
    for (const media of ["demo", "terminal", "code"] as const) expect(whyOff("replay", media, true)).toBeNull();
    expect(whyOff("try", "demo", true)).toBeNull();
    expect(whyOff("try", "demo", false)).toMatch(/still loading/);
    expect(whyOff("try", "email", true)).toMatch(/^Nothing to try here: /);
  });
});
