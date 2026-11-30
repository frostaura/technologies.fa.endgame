import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A picture sent in the conversation, seen large (real-stack 13): laid over the conversation pane itself — never over the
 * page beside it — on a dimmed ground, the picture whole at its own shape, its name above it, a way to open it in a new
 * tab and one close. Escape, a press on the ground or the close shuts it; Escape goes no further, so the drawer or
 * the sheet the pane is in stays open. The focus is on the close while it is open and goes back to the picture after.
 */
export function Lightbox({ url, name, from, onClose }: { url: string; name: string; from: HTMLElement | null; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const done = useRef(onClose);
  useEffect(() => {
    done.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus();
    // Caught before anything else hears it: Escape closes the picture and nothing under it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      done.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus();
    };
  }, []);
  const host = from?.closest<HTMLElement>("section[aria-label='Conversation']") ?? document.body;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={name} data-lightbox="" className={cn("inset-0 z-40 flex flex-col bg-ink/80 motion-safe:animate-fade", host === document.body ? "fixed" : "absolute")} onClick={onClose}>
      <div className="flex shrink-0 items-center gap-2 bg-surface px-4 py-2" onClick={(e) => e.stopPropagation()}>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink" title={name}>
          {name}
        </p>
        <a href={url} target="_blank" rel="noopener" className={buttonVariants({ variant: "quiet", size: "sm" })}>
          Open in a new tab
          <ArrowUpRight aria-hidden className="size-4" />
        </a>
        <Button ref={close} variant="secondary" size="icon" onClick={onClose} aria-label="Close the picture" title="Close the picture">
          <X aria-hidden className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <img src={url} alt={name} className="max-h-full max-w-full rounded-xs bg-surface object-contain shadow-raised" onClick={(e) => e.stopPropagation()} />
      </div>
    </div>,
    host,
  );
}
