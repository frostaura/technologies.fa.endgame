import { useState, type ReactNode } from "react";
import { site } from "../lib/data.ts";
import { Qr } from "./Qr.tsx";
import { ui } from "./ui.ts";

/**
 * The academy's address to hand on: on a computer, a card with its QR code to scan with a phone and a
 * button to copy the link; on a touch screen — already the phone — the QR is meaningless, so the card
 * offers the device's own Share (or copying the link) instead.
 */
export function ShareCard({ className = "", children, size = "sm", side = false, band = false }: { className?: string; children?: ReactNode; size?: "sm" | "md"; side?: boolean; band?: boolean }) {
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
    // With `side` (a card in a column) what the page adds sits beside the code and the address once the
    // card is wide enough for three columns, from 1536 px; with `band` (a card as wide as the page), from a laptop up. Under them before.
    <section aria-label="Share the academy" className={`${ui.card} min-w-0 p-5 sm:p-6 ${!children ? "" : band ? "lg:grid lg:grid-cols-share lg:gap-8 2xl:grid-cols-share-wide 2xl:gap-12" : side ? "2xl:grid 2xl:grid-cols-share 2xl:gap-8" : ""} ${className}`} data-testid="share-card">
      <div className={`flex flex-wrap items-start gap-5 ${!children ? "" : band ? "lg:contents" : side ? "2xl:contents" : ""}`}>
        <Qr size={size} className="hidden mouse:flex" />
        <div className="min-w-0 flex-1 basis-56">
          <p className={`${ui.eyebrow} text-primary`}>Share it</p>
          <p className="mt-1.5 wrap-balance font-display text-lg font-semibold text-ink"><span className="hidden mouse:inline">Scan to follow along on your phone</span><span className="mouse:hidden">Send the academy to someone</span></p>
          <p className="mt-2 font-mono text-xs text-ink-muted"><span className="whitespace-nowrap">{host}</span>{rest && <wbr />}<span className="whitespace-nowrap">{rest}</span></p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={share} className={`${ui.quiet} mouse:hidden`}>Share</button>
            <button type="button" onClick={copy} className={ui.quiet} aria-live="polite">{copied ? "Link copied" : "Copy link"}</button>
          </div>
        </div>
      </div>
      {/* What the page adds (the downloads) spans the card, under the code and the address, not squeezed beside the code. */}
      {children && (band ? <div className="mt-6 border-t pt-5 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">{children}</div> : side ? <div className="mt-6 border-t pt-5 2xl:mt-0 2xl:border-l 2xl:border-t-0 2xl:pl-8 2xl:pt-0">{children}</div> : children)}
    </section>
  );
}
