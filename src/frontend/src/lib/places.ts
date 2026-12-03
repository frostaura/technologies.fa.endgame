import type { Tree } from "@/store/types";

/** What a place in the tree is. */
export type PlaceKind = "organisation" | "division" | "project" | "app";

/** The word for each kind of place, as a person reads it in a list of places. */
export const PLACE_KIND: Record<PlaceKind, string> = { organisation: "organisation", division: "division", project: "project", app: "app" };

export interface PlaceOption {
  /** The place's path of slugs: `org/division/project/app`. */
  scope: string;
  /** Its own name, as the tree gives it. */
  name: string;
  kind: PlaceKind;
  /** 0 for the organisation, 1 a division, 2 a project, 3 an app. */
  depth: number;
  /**
   * What a list of places shows for it: its name AND what it is — "Court booking (project)", "Court booking (app)" — so no
   * two choices ever read the same, even in a native picker that shows no indent (an iPhone's, an iPad's), where an app
   * named for its project was two identical lines (final review T3).
   */
  label: string;
  /** For a select's option: the label after a quiet indent by depth (a desktop's picker shows it; a phone's drops it). */
  option: string;
  /** An app's id, for its page. */
  appId?: string;
}

/** A place named with what it is: "Court booking (app)". The one rule for every list of places. */
export function placeLabel(name: string, kind: PlaceKind): string {
  return `${name} (${PLACE_KIND[kind]})`;
}

/**
 * Every place of the organisation in tree order — the organisation, each division, project and app — each named with what
 * it is ({@link placeLabel}). The ONE builder of every list of places a person chooses from (People's "Show people at",
 * an invitation's "Where", Credits' "Which part", Autonomy's "Level", the phone's "Where you are"): a list of places is
 * never built anywhere else, so none can drift back to two lines that read the same.
 *
 * `within`: only that place and what lies beneath it. `below`: leave the place itself (`within`, or the organisation) out.
 */
export function placeOptions(tree: Tree | undefined | null, { within, below = false }: { within?: string; below?: boolean } = {}): PlaceOption[] {
  const org = tree?.organisation;
  if (!tree || !org) return [];
  const all: Omit<PlaceOption, "label" | "option">[] = [{ scope: org.slug, name: org.name, kind: "organisation", depth: 0 }];
  for (const d of tree.divisions) {
    const dScope = `${org.slug}/${d.slug}`;
    all.push({ scope: dScope, name: d.name, kind: "division", depth: 1 });
    for (const p of d.projects) {
      const pScope = `${dScope}/${p.slug}`;
      all.push({ scope: pScope, name: p.name, kind: "project", depth: 2 });
      for (const a of p.apps) all.push({ scope: `${pScope}/${a.slug}`, name: a.name, kind: "app", depth: 3, appId: a.id });
    }
  }
  const root = within ?? org.slug;
  const top = root.split("/").length - 1;
  return all
    .filter((p) => (p.scope === root ? !below : p.scope.startsWith(`${root}/`)))
    .map((p) => {
      const label = placeLabel(p.name, p.kind);
      const indent = Math.max(0, p.depth - top - (below ? 1 : 0));
      return { ...p, label, option: `${"   ".repeat(indent)}${label}` };
    });
}

/** The place a scope names, or null when the tree does not hold it. */
export function placeAt(tree: Tree | undefined | null, scope: string): PlaceOption | null {
  return placeOptions(tree).find((p) => p.scope === scope) ?? null;
}

/**
 * A place's name for a heading or a sentence: its own name, unless another place of the organisation shares it — an app
 * named for its project — when it says which: "the Court booking app", "the Court booking project" (final review T3: both
 * Court booking choices gave an identical "People in Court booking"). Unknown scopes read as their last slug.
 */
export function placeName(tree: Tree | undefined | null, scope: string): string {
  const all = placeOptions(tree);
  const place = all.find((p) => p.scope === scope);
  if (!place) return scope.split("/").pop() ?? scope;
  const shared = all.some((p) => p !== place && p.name === place.name);
  return shared && place.kind !== "organisation" ? `the ${place.name} ${PLACE_KIND[place.kind]}` : place.name;
}
