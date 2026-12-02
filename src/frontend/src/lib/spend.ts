import { roundShown, sumShown } from "./format";
import type { Tree } from "@/store/types";

/**
 * ONE rule for a month's spending wherever a level shows it (ARCH-011, `formatNumber`): a level's figure is its own
 * direct spending rounded by the one rule, plus its child levels' figures AS SHOWN — so the parts on a screen always add
 * up to the line above them, and two screens that show one level show one figure. Home's "spent this month" and the
 * Credits page's hero and budget tree both read it (console-desktop 7 #37: 777 on home, 776 on Credits).
 *
 * `raw` is a level's spending including everything beneath it, as the server sends it; `children` its child levels.
 */
export function shownSpend<N>(node: N, children: (n: N) => N[], raw: (n: N) => number, memo: Map<N, number> = new Map()): number {
  const known = memo.get(node);
  if (known !== undefined) return known;
  const kids = children(node);
  const direct = raw(node) - kids.reduce((n, c) => n + raw(c), 0);
  const rounded = kids.length ? sumShown(Math.max(0, direct), ...kids.map((k) => shownSpend(k, children, raw, memo))) : roundShown(raw(node));
  // Spending too small to round to a hundredth is still spending: it stays itself, so it reads "<0.01", never "0".
  const total = rounded === 0 && raw(node) > 0 ? raw(node) : rounded;
  memo.set(node, total);
  return total;
}

type Level = { spend: { monthCredits: number } };

/** An organisation tree's levels, each with its spending as shown (see {@link shownSpend}): what home draws. */
export function treeSpendShown(tree: Pick<Tree, "organisation" | "divisions">): { organisation: number | null; of: (level: Level) => number } {
  const memo = new Map<Level, number>();
  const children = (n: Level): Level[] => {
    if (n === tree.organisation) return tree.divisions;
    const d = tree.divisions.find((x) => x === n);
    if (d) return d.projects;
    for (const div of tree.divisions) {
      const p = div.projects.find((x) => x === n);
      if (p) return p.apps;
    }
    return [];
  };
  const raw = (n: Level) => n.spend.monthCredits;
  const of = (level: Level) => shownSpend(level, children, raw, memo);
  return { organisation: tree.organisation ? of(tree.organisation) : null, of };
}
