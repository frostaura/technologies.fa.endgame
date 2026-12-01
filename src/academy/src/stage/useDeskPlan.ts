import { useEffect, useState } from "react";
import { deskPlan, type DeskPlan } from "./geometry.ts";

const read = (): DeskPlan | null => (typeof window === "undefined" ? null : deskPlan({ width: document.documentElement.clientWidth, height: window.innerHeight }));

/**
 * The player's layout in a laptop window (`deskPlan`): the frame's size and the column beside it.
 * Read from the window alone, and again as it is resized — never from a flow, a step or a branch, so
 * the page keeps one shape for the life of the window.
 */
export function useDeskPlan(): DeskPlan | null {
  const [plan, setPlan] = useState(read);
  useEffect(() => {
    const update = () => setPlan(read());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return plan;
}
