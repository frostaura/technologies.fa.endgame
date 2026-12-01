import { href } from "../lib/router.ts";
import { Page } from "../components/Shell.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PathLinks } from "../components/PathLinks.tsx";
import { ui } from "../components/ui.ts";

/**
 * An address with no page: what happened on the left, and the four paths to go on from as cards that
 * take the rest of the width. Search is the header's own box; the page adds no second one.
 */
export function NotFound() {
  return (
    <Page>
      <div className="grid gap-10 lg:grid-cols-about lg:items-start lg:gap-16">
        <PageHeader eyebrow="Not found" title="There is no page here" lede="The address may be from an older version of the academy. Search for what you were after from the header, or start from a path.">
          <a href={href("/")} className={`${ui.primary} mt-8 px-6`}>Back to the cover</a>
        </PageHeader>
        {/* Its heading on the eyebrow's line, so the two columns start together. */}
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-ink">Start from a path</h2>
          <PathLinks className="mt-4" />
        </div>
      </div>
    </Page>
  );
}
