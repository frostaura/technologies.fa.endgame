import { useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { InSheetContext, ShellTalkContext } from "./talkContext";

/** The shell's own: on a phone or a tablet, the page's conversation drawn into the shell's sheet. */
export function TalkInSheet({ children }: { children: ReactNode }) {
  const shell = useContext(ShellTalkContext);
  if (!shell?.compact || !shell.target) return null;
  return createPortal(<InSheetContext.Provider value>{children}</InSheetContext.Provider>, shell.target);
}

/**
 * A page's own button to its conversation, where the page wants one in reach (an app's or an employee's page, under
 * its figures). On a phone or a tablet it opens the shell's sheet; on a desktop the conversation is already docked
 * beside the page, so it draws nothing.
 */
export function TalkLauncher({ className }: { className?: string }) {
  const shell = useContext(ShellTalkContext);
  if (!shell?.compact || !shell.label) return null;
  return (
    <Button variant="secondary" className={cn("w-full justify-start", className)} onClick={shell.open} aria-haspopup="dialog" data-talk-launcher="">
      <MessageCircle aria-hidden className="size-5 text-primary" />
      {shell.label}
    </Button>
  );
}

/**
 * Talk's icon on a tablet's header and a phone's bar: the chat mark, with a small amber dot on its corner while an answer
 * waits in the page's conversation (conversation 12) — inside the icon, as the bell carries its count, never a badge over
 * the tab; the desktop's collapsed rail says it in words.
 */
export function TalkIcon({ waiting }: { waiting: boolean }) {
  return (
    <span className="relative flex">
      <MessageCircle aria-hidden className="size-5" />
      {waiting && <span aria-hidden data-talk-waiting="" className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-warn ring-2 ring-surface" />}
    </span>
  );
}
