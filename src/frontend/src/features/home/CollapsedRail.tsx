import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { useAppSelector } from "@/store";
import type { Selection } from "@/store/uiSlice";
import { answerWaiting } from "../conversation/useWaitingAbove";

/**
 * The pane collapsed to its rail: one press anywhere on it opens the conversation. It runs the window's height flush, under
 * one border (conversation 4): who it is, a chat mark, its name read up the rail, typing dots while a reply is written,
 * the number at work here as a badge under the name, and a marker when a reply arrived while it was closed.
 */
export function CollapsedRail({ selection, name, live, busy, runIds, onOpen }: { selection: Selection; name: string; live: boolean; busy: number; runIds: string[]; onOpen: () => void }) {
  const [unread, setUnread] = useState(false);
  const waiting = useAppSelector((s) => answerWaiting(s.runs, runIds));
  const was = useRef(live);
  useEffect(() => {
    // A reply that finished while the pane was closed is news.
    if (was.current && !live) setUnread(true);
    was.current = live;
  }, [live]);
  return (
    <section aria-label="Conversation" data-variant="collapsed" className="flex h-full flex-col">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open the conversation with ${name}${waiting ? ": an answer is waiting for you" : unread ? ": a new reply" : ""}${busy > 0 ? `, ${busy} at work here` : ""}`}
        title={`Talk to ${name}`}
        // Pressable all over: a hover tint that reads against the white rail, as the thread's suggestion rows do (conversation 32).
        className="flex h-full w-full flex-col items-center gap-3 py-4 text-ink-muted transition-colors hover:bg-primary-tint hover:text-ink motion-reduce:transition-none"
      >
        <span className="relative">
          <Avatar name={name} seed={selection.employeeId ?? selection.scope} size="sm" shape={selection.kind === "employee" ? "round" : "square"} />
          {unread && <span data-unread="" className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-surface bg-primary" />}
        </span>
        <MessageCircle aria-hidden className="size-5 text-primary" />
        {waiting && (
          // An answer waits: said on the rail in the waiting tone, read up it like the name (conversation 5).
          <span data-rail-waiting="" title="An answer is waiting for you" className="flex flex-col items-center gap-1.5 text-warn-text">
            <span aria-hidden className="size-2 rounded-full bg-warn" />
            <span className="text-vertical whitespace-nowrap text-xs font-semibold">Needs you</span>
          </span>
        )}
        <span className="text-vertical max-h-64 truncate text-sm font-semibold text-ink">Talk to {name}</span>
        {live && (
          <span className="flex flex-col items-center gap-1 text-xs" role="img" aria-label="A reply is being written">
            <TypingDots />
          </span>
        )}
        {busy > 0 && (
          // The work under way, said as such: a live dot, the count and "at work" under it — never a bare digit (conversation 8).
          // Read up the rail like the name, clear of both its edges (conversation 4, console-desktop 12).
          <span data-rail-busy="" title={`${busy} at work here`} className="flex flex-col items-center gap-1.5 text-primary-hover">
            <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
            <span className="text-vertical whitespace-nowrap text-xs font-semibold tabular-nums">{busy} at work</span>
          </span>
        )}
      </button>
    </section>
  );
}

export function TypingDots({ label }: { label?: string }) {
  return (
    <span aria-hidden={label ? undefined : true} role={label ? "status" : undefined} aria-label={label} className="flex gap-1">
      <span className="size-1.5 animate-bob rounded-full bg-primary motion-reduce:animate-none" />
      <span className="size-1.5 animate-bob rounded-full bg-primary animate-delay-1 motion-reduce:animate-none" />
      <span className="size-1.5 animate-bob rounded-full bg-primary animate-delay-2 motion-reduce:animate-none" />
    </span>
  );
}
