import { href } from "../lib/router.ts";
import { Page } from "../components/Shell.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { ShareCard } from "../components/ShareCard.tsx";
import { PathLinks } from "../components/PathLinks.tsx";
import { Downloads } from "./Cover.tsx";
import { ui } from "../components/ui.ts";
import { PDFS } from "../lib/site.ts";

/**
 * The closing page, from the top of the page like every other: what to do next on the left, and the
 * academy to hand on — its QR code at full size, its address, a link to copy and both PDFs — in one
 * card on the right, the downloads beside the code where the card is wide. Under both, the four paths
 * to carry on with, so the page ends on what comes next rather than on empty ground.
 */
export function Finish() {
  return (
    <Page>
      {/* Both columns start on one line: the eyebrow and the card's top edge. */}
      <div className="grid gap-10 lg:grid-cols-about lg:items-start lg:gap-16">
        <PageHeader eyebrow="Thank you" title="Take Endgame with you" lede="Share the academy with the people in your organisation. Everything here is built from the product's own flow documents, so it changes when the product does.">
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={href("/learn")} className={`${ui.primary} px-6 text-base`}>Choose another path</a>
            <a href={href("/demo")} className={`${ui.outline} px-6 text-base`}>Open the live demo</a>
          </div>
        </PageHeader>
        <ShareCard size="md" side>{PDFS ? <Downloads /> : null}</ShareCard>
      </div>
      <section aria-labelledby="keep-learning" className="mt-14 border-t pt-8">
        <h2 id="keep-learning" className="font-display text-xl font-semibold text-ink">Keep learning</h2>
        <PathLinks className="mt-4" cols="sm:grid-cols-2 xl:grid-cols-4" />
      </section>
    </Page>
  );
}
