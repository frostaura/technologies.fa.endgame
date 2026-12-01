import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StepRail } from "./StepRail.tsx";
import { StepPager } from "./StepPager.tsx";

afterEach(cleanup);
// jsdom draws nothing, so it has no scrolling of its own: the rail's own scroll is a no-op here.
beforeAll(() => {
  Element.prototype.scrollTo = () => {};
});

const steps = [
  { n: 1, text: "Open the app's page." },
  { n: 2, text: "Read `make ops-test-worker` in full." },
];

describe("the steps rail", () => {
  it("outlines the step being read, and goes to a step chosen", () => {
    const onSelect = vi.fn();
    render(<StepRail steps={steps} self="APP-01" active={2} furthest={1} onSelect={onSelect} />);
    expect(screen.getByRole("navigation", { name: "Steps" })).toBeTruthy();
    expect(screen.getByRole("button", { current: "step" }).textContent).toContain("Read");
    fireEvent.click(screen.getByRole("button", { name: /Open the app/ }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("sets each step whole: a step's own list is in the rail, never ended on its colon (visual review 6, academy #3)", () => {
    const withList = [{ n: 1, text: "Each employee appears as a chip, with these badges where they apply:", blocks: [{ kind: "list" as const, ordered: false, items: [{ text: "Paused", children: [] }, { text: "Nothing to do", children: [] }] }] }];
    render(<StepRail steps={withList} self="ORG-11" active={1} furthest={0} onSelect={() => {}} />);
    expect(screen.getByRole("navigation", { name: "Steps" }).textContent).toContain("Nothing to do");
  });

  it("sets every step's words in full: a code span wraps rather than being sliced", () => {
    render(<StepRail steps={steps} self="APP-01" active={1} furthest={0} onSelect={() => {}} />);
    const words = screen.getByText("make ops-test-worker").closest("span.min-w-0");
    expect(words?.className).toContain("[&_code]:whitespace-normal");
    expect(words?.className).not.toContain("line-clamp");
  });

  it("while a branch plays, is the branch's steps with its playing step outlined and the way back (frame #15)", () => {
    const onClose = vi.fn();
    render(<StepRail steps={[{ n: 1, text: "Asked for Credits signed out." }, { n: 2, text: "Signed in, back at Credits." }]} self="ID-02" active={2} furthest={2} onSelect={() => {}} branch={{ title: "Arrive at Credits signed out", onClose }} />);
    expect(screen.getByRole("navigation", { name: "Steps of Arrive at Credits signed out" })).toBeTruthy();
    expect(screen.getByRole("button", { current: "step" }).textContent).toContain("Signed in, back at Credits");
    fireEvent.click(screen.getByRole("button", { name: "Back to the steps" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("the step pager's Next and Try", () => {
  const actions = { onTry: () => {}, canTry: true, trying: false, onReplay: () => {}, canReplay: true };

  it("names Next in words in every variant (academy #10), never a bare chevron", () => {
    for (const variant of ["bar", "inline", "side"] as const) {
      render(<StepPager variant={variant} active={1} total={3} furthest={1} onPrev={() => {}} onNext={() => {}} end={null} actions={actions} />);
      expect(screen.getByRole("button", { name: "Next step" }).textContent).toContain("Next");
      cleanup();
    }
  });

  it("while the learner drives, Try reads as pressed, not switched off, and Next steps back from the primary (frame #26, academy #11)", () => {
    render(<StepPager variant="inline" active={1} total={3} furthest={1} onPrev={() => {}} onNext={() => {}} end={null} actions={{ ...actions, trying: true, canTry: false }} />);
    const tryIt = screen.getByRole("button", { name: "Try it yourself" }) as HTMLButtonElement;
    expect(tryIt.disabled).toBe(false);
    expect(tryIt.getAttribute("aria-pressed")).toBe("true");
    expect(tryIt.className).toContain("bg-primary-tint");
    expect(screen.getByRole("button", { name: "Next step" }).className).not.toContain("bg-primary ");
  });
});
