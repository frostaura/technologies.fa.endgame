import { useEffect, useMemo } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { shortTitle } from "@/lib/plain";
import { describeError } from "@/lib/queryState";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import type { Selection } from "@/store/uiSlice";
import { ConversationDock } from "../home/ConversationDock";
import { namesFor } from "../home/treeModel";
import type { ShellConversation } from "../shell/AppShell";
import { PaneFailed } from "./PaneFailed";
import { GENERIC_APP } from "./replyModel";
import type { Tree } from "@/store/types";

/** The level a scope path names, by its depth: organisation, division, project, app. */
export function levelOf(scope: string): Exclude<Selection["kind"], "employee"> {
  const depth = scope.split("/").filter(Boolean).length;
  return depth <= 1 ? "organisation" : depth === 2 ? "division" : depth === 3 ? "project" : "app";
}

/**
 * A page's conversation, scoped to the page's subject (ARCH-012), for the shell to dock beside it: an app's page talks
 * to that app, an employee's page to that employee, a piece of work's page and a verdict's page to the level the work
 * or the idea belongs to. Null `subject` (still loading, or a subject nobody talks to) gives the page none.
 */
export function usePageConversation(subject: { scope: string; employeeId?: string; name?: string } | null): ShellConversation | undefined {
  const treeQuery = useActiveTree();
  const tree = treeQuery.data;
  const failed = treeQuery.isError && !tree ? describeError(treeQuery.error as never) : null;
  const refetch = treeQuery.refetch;
  const scope = subject?.scope ?? null;
  const employeeId = subject?.employeeId;
  const name = subject?.name;
  // A subject the tree does not hold yet (an app the factory has just made): the tree is read again once, so the trail
  // and the pane's level line name it, rather than waiting for home to poll.
  const missing = !!tree?.organisation && !!scope && scope.split("/")[0] === tree.organisation.slug && !holds(tree, scope);
  useEffect(() => {
    if (missing) void refetch();
  }, [missing, scope, refetch]);
  return useMemo(() => {
    // The tree could not be read: the pane says so in its own column, never a skeleton left for good (console-desktop 6).
    if (failed) return { label: "Talk", content: <PaneFailed reason={failed} onRetry={() => void refetch()} /> };
    if (!tree?.organisation || !scope) return undefined;
    // A page in another organisation than the tree read (an operator looking in without entering it): there is no
    // conversation of theirs there, and its names are not in this tree — the pane read "Talk to web" (the controls sweep).
    if (scope.split("/")[0] !== tree.organisation.slug) return undefined;
    const names = namesFor(tree, scope);
    // The page knows its subject's own name (an app's page read the app): the pane says it, never a slug the tree has not
    // caught up with — "Talking to web" on a new app's page (the founder's first build) — unless it is only what it is.
    const own = name && !GENERIC_APP.test(name.trim()) ? name : null;
    const selection: Selection = employeeId
      ? { scope, kind: "employee", trail: [...names, name ?? "Employee"], employeeId }
      : { scope, kind: levelOf(scope), trail: own ? [...names.slice(0, -1), own] : names };
    const who = selection.trail[selection.trail.length - 1] ?? tree.organisation.name;
    return {
      label: `Talk to ${shortTitle(who, 32)}`,
      content: (
        <ErrorBoundary name="The conversation" resetKey={scope + (employeeId ?? "")}>
          <ConversationDock tree={tree} selection={selection} />
        </ErrorBoundary>
      ),
    };
  }, [tree, scope, employeeId, name, failed, refetch]);
}

/** Whether the tree holds every level of a scope path. */
function holds(tree: Tree, scope: string): boolean {
  const [, divSlug, projSlug, appSlug] = scope.split("/");
  if (!divSlug) return true;
  const d = tree.divisions.find((x) => x.slug === divSlug);
  if (!d || !projSlug) return !!d;
  const p = d.projects.find((x) => x.slug === projSlug);
  if (!p || !appSlug) return !!p;
  return p.apps.some((a) => a.slug === appSlug);
}
