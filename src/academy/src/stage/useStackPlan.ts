import { useEffect, useState } from "react";
import { stackPlan, type StackPlan } from "./geometry.ts";

const read = (): StackPlan | null => (typeof window === "undefined" ? null : stackPlan({ width: document.documentElement.clientWidth, height: window.innerHeight }));

/**
 * The steps-under layout for this window (`stackPlan`): where the title goes and how wide the steps
 * rail beside the laptop's console is. Read from the window alone, and again as it is resized —
 * never from a flow, a step or a branch, so the page keeps one shape for the life of the window.
 */
export function useStackPlan(): StackPlan | null {
  const [plan, setPlan] = useState(read);
  useEffect(() => {
    const update = () => setPlan(read());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return plan;
}
