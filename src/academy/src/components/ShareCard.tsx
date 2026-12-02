import { useState, type ReactNode } from "react";
import { site } from "../lib/data.ts";
import { Qr } from "./Qr.tsx";
import { ui } from "./ui.ts";

/**
 * The academy's address to hand on: on a computer, a card with its QR code to scan with a phone and a
 * button to copy the link; on a touch screen — already the phone — the QR is meaningless, so the card
 * offers the device's own Share (or copying the link) instead.
 */
export function ShareCard({ className = "", size = "sm" }: { className?: string; size?: "sm" | "md" }) {
  const [copied, setCopied] = useState(false);
  const url = site.siteUrl;
  const copy = () =>
    void navigator.clipboard?.writeText(url).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  const share = () => {
    if (typeof navigator.share === "function") void navigator.share({ title: "The Endgame Academy", url }).catch(() => undefined);
    else copy();
  };
  // The address breaks, if it must, only after the host: never inside a word or mid-path.
  const shown = url.replace(/^https?:\/\//, "");
  const cut = shown.indexOf("/") + 1;
  const [host, rest] = cut > 0 ? [shown.slice(0, cut), shown.slice(cut)] : [shown, ""];
  return (
    <section aria-label="Share the academy" className={`${ui.card} min-w-0 p-5 sm:p-6 ${className}`} data-testid="share-card">
      <div className="flex flex-wrap items-center gap-5">
        <Qr size={size} className="hidden mouse:flex" />
        <div className="min-w-0 flex-1 basis-56">
          <p className={`${ui.eyebrow} text-primary`}>Share it</p>
          <p className="mt-1.5 wrap-balance font-display text-lg font-semibold text-ink"><span className="hidden mouse:inline">Scan to follow along on your phone</span><span className="mouse:hidden">Send the academy to someone</span></p>
          {/* Small enough on a phone that the address keeps to one line (round seven, academy 23). */}
          <p className="mt-2 font-mono text-address text-ink-muted sm:text-xs"><span className="whitespace-nowrap">{host}</span>{rest && <wbr />}<span className="whitespace-nowrap">{rest.replace(/\/$/, "")}</span></p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={share} className={`${ui.quiet} mouse:hidden`}>Share</button>
            <button type="button" onClick={copy} className={ui.quiet} aria-live="polite">{copied ? "Link copied" : "Copy link"}</button>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * The academy to hand on and to keep, as a band across the page: the share card and, beside it from a
 * laptop up, the downloads in a card of their own taking the rest of the row — two cards that each hold
 * what they show (the downloads' words and links side by side once there is room), never one
 * (`stackWide`: one over the other on a very wide screen, for a page that sets the band beside its header)
 * wide card with a dead band between its parts (round seven, academy 20 and 32).
 */
export function ShareBand({ children, size = "sm", className = "", stackWide = false }: { children?: ReactNode; size?: "sm" | "md"; className?: string; stackWide?: boolean }) {
  if (!children) return <ShareCard size={size} className={className} />;
  return (
    <div className={`grid gap-4 lg:grid-cols-share ${stackWide ? "2xl:grid-cols-1" : ""} ${className}`} data-testid="share-band">
      <ShareCard size={size} />
      <section aria-label="Read it offline" className={`${ui.card} flex min-w-0 flex-col justify-center p-5 sm:p-6`}>{children}</section>
    </div>
  );
}
