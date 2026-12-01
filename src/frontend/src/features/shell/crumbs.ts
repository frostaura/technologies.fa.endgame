import { shortTitle } from "@/lib/plain";
import type { Crumb } from "./AppShell";
import type { Tree } from "@/store/types";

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

/**
 * The places between the organisation and the page, read from a scope path (console-desktop 6 #9, #19, #28 — a run, a
 * project and a hire each built their own trail and skipped the division, the project or both): every level of
 * `org/division/project/app` below the organisation, by its name in the tree and linked to its own page under Manage.
 * While the tree is still being read the levels are left out rather than shown as their address names (real-stack #16:
 * "Hiring for book-club" flashing before "Club Reading List").
 */
export function scopeTrail(tree: Tree | undefined | null, scope: string | null | undefined, href: (path: string) => string): Crumb[] {
  if (!scope || !tree?.organisation) return [];
  const [orgSlug, divSlug, projSlug, appSlug] = scope.split("/");
  if (orgSlug !== tree.organisation.slug || !divSlug) return [];
  const out: Crumb[] = [];
  const d = tree.divisions.find((x) => x.slug === divSlug);
  if (!d) return [];
  out.push({ label: d.name, href: href(`${orgSlug}/${divSlug}`) });
  if (!projSlug) return out;
  const p = d.projects.find((x) => x.slug === projSlug);
  if (!p) return out;
  out.push({ label: p.name, href: href(`${orgSlug}/${divSlug}/${projSlug}`) });
  if (!appSlug) return out;
  const a = p.apps.find((x) => x.slug === appSlug);
  if (a) out.push({ label: a.name, href: href(`${orgSlug}/${divSlug}/${projSlug}/${appSlug}`) });
  return out;
}

/**
 * A page's whole trail from its scope: the organisation, the places down to the scope (`scopeTrail`), then what the page
 * adds below it (Hiring, a run, a person). Crumbs the page passes that repeat the organisation or a place on the path
 * are dropped, so a page still passing its own ancestors is not shown them twice.
 */
export function trailFromScope(org: Crumb | null, places: Crumb[], tail: Crumb[]): Crumb[] {
  const known = new Set([org?.label, ...places.map((p) => p.label)].filter(Boolean));
  let i = 0;
  while (i < tail.length - 1 && known.has(tail[i]?.label)) i += 1;
  return [...(org ? [org] : []), ...places, ...tail.slice(i)];
}

/**
 * The trail while the conversation fills the page (the docked pane at full width): the page is out of sight, so the trail
 * names what is: the conversation's own place — the page's trail, which is the scope the conversation is about — then
 * "Conversation". The place it is about becomes the way back to its page (console-desktop #36: the trail still read
 * "Whole organisation" as though the org chart were on screen).
 */
export function conversationTrail(trail: Crumb[], back: () => void): Crumb[] {
  if (trail.length === 0) return trail;
  const last = trail[trail.length - 1] as Crumb;
  const place = last.href || last.onSelect ? last : { ...last, onSelect: back };
  return [...trail.slice(0, -1), place, { label: "Conversation" }];
}
