import { shortTitle } from "@/lib/plain";
import type { Crumb } from "./AppShell";

/**
 * The trail as every page shows it: from the organisation, down, with the current place last. A page
 * that starts lower (Account, System, Not found) has the organisation put in front; a place named the
 * same as the level above it (an app named for its project) is shown once, as the deeper of the two.
 */
export function normaliseCrumbs(crumbs: Crumb[], org: Crumb | null, linkOrganisation = false): Crumb[] {
  // `linkOrganisation` (the tablet's and desktop's trail): the organisation leads every trail as a link, on every page —
  // a page that names it without one (the org chart's "<Org> / Whole organisation") is given the organisation's own, so
  // it is never the one grey ancestor (console-desktop 4 #18, twice still there). The phone's header leaves it as the
  // page gave it: there a link above the current place is the way "up", and the org chart has none.
  const first = crumbs[0];
  const own = linkOrganisation && org && first && first.label === org.label && !first.href && !first.onSelect && crumbs.length > 1 ? [{ ...first, href: org.href }, ...crumbs.slice(1)] : crumbs;
  const withOrg = org && own.length > 0 && own[0]?.label !== org.label ? [org, ...own] : own;
  return withOrg.filter((crumb, i) => withOrg[i + 1]?.label !== crumb.label);
}

/**
 * A place's short name, for the header and the trail: the crumb's own `short` when the page gives one,
 * otherwise its label cut at a word to 32 characters. The page's heading carries the name in full.
 */
export function crumbShort(crumb: Crumb, max = 32): string {
  return crumb.short ?? shortTitle(crumb.label, max);
}
