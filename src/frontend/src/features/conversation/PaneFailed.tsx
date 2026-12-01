import { MessageCircle, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The conversation pane when what it needs — the organisation's tree — could not be read (console-desktop 6): the pane
 * says so in its own column with the way to try again, rather than leaving its loading placeholders there for good. It is
 * a status of the pane, not an alert of the page: a page that failed too says so itself, once.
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
      <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto p-4">
        <div role="status" data-state="failed" className="flex gap-2.5 rounded-md border border-attention-line bg-attention-wash px-3.5 py-3 text-sm text-ink-body">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-attention-text" />
          <div className="flex min-w-0 flex-col items-start gap-2.5 break-words">
            <p>
              <span className="font-semibold text-attention-text">The conversation could not be opened.</span> {reason}
            </p>
            {onRetry && (
              <Button size="sm" onClick={onRetry}>
                Open the conversation again
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
