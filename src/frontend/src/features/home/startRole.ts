import { roleInTree, roleRank } from "@/lib/roles";
import type { Tree } from "@/store/types";

/** Whether this person may start work anywhere here: a Builder or above over the organisation or any division. */
export function canStartIdeas(tree: Tree): boolean {
  const org = tree.organisation;
  if (!org) return false;
  const at = (scope: string) => {
    const r = roleInTree(tree, scope);
    return r === undefined ? tree.viewerRole : r;
  };
  return [org.slug, ...tree.divisions.map((d) => `${org.slug}/${d.slug}`)].some((scope) => roleRank(at(scope)) >= roleRank("builder"));
}
