import { useMemo } from "react";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { busyHere, CollapsedRail } from "../home/ConversationDock";

/**
 * The collapsed conversation rail for a page with no conversation of its own (Manage, Credits, People, the settings
 * pages): the SAME rail as every other page's collapsed pane — the organisation's avatar, the chat mark, "Talk to
 * {organisation}" and "{n} at work" read up the rail (console-desktop #32) — never a bare "Talk". Pressed, `onOpen`
 * (the shell goes home and opens the org chart's conversation there).
 */
export function OrganisationRail({ onOpen }: { onOpen: () => void }) {
  const tree = useActiveTree().data;
  const org = tree?.organisation ?? null;
  const busy = useMemo(() => (tree && org ? busyHere(tree, { scope: org.slug, kind: "organisation", trail: [org.name] }).length : 0), [tree, org]);
  if (!org) return null;
  return <CollapsedRail selection={{ scope: org.slug, kind: "organisation", trail: [org.name] }} name={org.name} live={false} busy={busy} runIds={[]} onOpen={onOpen} />;
}
