import type { Tree } from "@/store/types";
import type { Selection } from "@/store/uiSlice";
import { contentsOf } from "../conversation/scopeModel";
import { activeWork, activityLine } from "./treeModel";

/** Someone at work at a level, said in one sentence. */
export interface Busy {
  id: string;
  name: string;
  line: string;
  /** Their run waits on a person's yes: an amber, still dot rather than the pulsing one of work under way (conversation #28). */
  waiting: boolean;
}

/** Who is at work at this level, each in a sentence that says what they are doing in the right verb. */
export function busyHere(tree: Tree, selection: Selection): Busy[] {
  const roles = new Map<string, string | null>();
  const visit = (workers: { id: string; standing: string | null }[]) => workers.forEach((w) => roles.set(w.id, w.standing));
  visit(tree.organisation?.workers ?? []);
  for (const d of tree.divisions) {
    visit(d.workers);
    for (const p of d.projects) {
      visit(p.workers);
      for (const a of p.apps) visit(a.workers);
    }
  }
  // Only the work at this level and beneath it: an app's pane never says what someone elsewhere is doing (console-desktop 23).
  const here = new Set(contentsOf(tree, selection.scope).employees.map((e) => e.worker.id));
  return activeWork(tree)
    .filter((w) => (selection.employeeId ? w.id === selection.employeeId : here.has(w.id)))
    .map((w) => {
      // The security reviewer reviews whatever the work is: never "is building" (finding 13).
      const reviewing = roles.get(w.id) === "security-reviewer";
      const subject = w.activity.replace(/^[A-Za-z ]+:\s+/, "");
      return { id: w.id, name: w.name, waiting: w.waiting, line: reviewing && !w.waiting ? `${w.name} is reviewing: ${subject}` : activityLine(w.name, w.activity) };
    });
}
