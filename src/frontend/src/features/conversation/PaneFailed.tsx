import { MessageCircle } from "lucide-react";
import { Failed } from "@/components/states";

/**
 * The conversation pane when what it needs — the organisation's tree — could not be read (console-desktop 6): the pane
 * says so in its own column with the way to try again, rather than leaving its loading placeholders there for good.
 */
export function PaneFailed({ reason, onRetry }: { reason: string; onRetry?: () => void }) {
  return (
    <section aria-label="Conversation" data-variant="failed" className="flex h-full min-h-0 flex-col">
      <header data-pane-header="failed" className="flex shrink-0 items-center gap-3 border-b px-4 py-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xs bg-ground text-ink-muted">
          <MessageCircle className="size-5" />
        </span>
        <h2 className="font-sans text-base font-semibold leading-snug tracking-normal">The conversation</h2>
      </header>
      <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto p-4" data-state="failed">
        <Failed title="The conversation could not be opened" reason={reason} onRetry={onRetry} back={false} unknown="What was said here shows again once the organisation can be read." />
      </div>
    </section>
  );
}
