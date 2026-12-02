import { href } from "../lib/router.ts";
import { Page } from "../components/Shell.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { ShareBand } from "../components/ShareCard.tsx";
import { PathLinks } from "../components/PathLinks.tsx";
import { Downloads } from "./Cover.tsx";
import { ui } from "../components/ui.ts";
import { PDFS } from "../lib/site.ts";

/**
 * The closing page, top to bottom like every other: what it is and the way on, then the academy to
 * hand on and to keep — the share card and the downloads, two cards side by side across the page —
 * then the four paths with how far along each is and its next flow, so the page ends on what comes
 * next (round seven, academy 32: an empty block beside a tall card at 1280, cards with no way on).
 */
export function Finish() {
  return (
    <Page>
      {/* On a very wide screen the header and the band side by side, so neither leaves the other a column of nothing. */}
      <div className="2xl:grid 2xl:grid-cols-2 2xl:items-center 2xl:gap-16">
        <PageHeader eyebrow="Thank you" title="Take Endgame with you" lede="Share the academy with the people in your organisation. Everything here is built from the product's own flow documents, so it changes when the product does.">
          {/* One width for both, on a phone stacked as wide as the column (round seven, academy 33). */}
          <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
            <a href={href("/learn")} className={`${ui.primary} px-6 text-base`}>Choose another path</a>
            <a href={href("/demo")} className={`${ui.outline} px-6 text-base`}>Open the live demo</a>
          </div>
        </PageHeader>
        <ShareBand size="md" className="mt-10 2xl:mt-0" stackWide>{PDFS ? <Downloads /> : null}</ShareBand>
      </div>
      <section aria-labelledby="keep-learning" className="mt-14 border-t pt-8">
        <h2 id="keep-learning" className="font-display text-xl font-semibold text-ink">Keep learning</h2>
        <PathLinks className="mt-4" cols="sm:grid-cols-2 xl:grid-cols-4" progress />
      </section>
    </Page>
  );
}
