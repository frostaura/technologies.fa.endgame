/**
 * Holds the PDFs to what a reader sees (round seven, academy 34–37: blurry pictures, crops that cut
 * words, the same picture under several steps, half-empty pages — found by eye three rounds running,
 * each fixed by an instance). `tools/render-pdf.ts` measures the printed layout — every block that
 * must not split, where the printer put it, and the pictures in it — and refuses a PDF this finds
 * anything in:
 *
 * - a picture printed at under `MIN_DPI` pixels to the inch;
 * - a picture whose edge runs through a line of words (`cuts`, read off the screen as pictured by
 *   `make academy-shots`);
 * - one picture printed twice, for two steps;
 * - a page under `MIN_FILL` full while the flow on it runs on to the next page — a page may end short
 *   only where a flow, or a path, truly ends.
 */

export const MIN_DPI = 200;
export const MIN_FILL = 0.6;

export interface PrintedPicture {
  src: string;
  /** The step it pictures, `<FLOW-ID>/<n>` or `<FLOW-ID>/v<n>`. */
  step: string;
  /** Its pixels across, and its width as printed in CSS pixels (96 to the inch). */
  pixels: number;
  width: number;
  cuts: number;
}

export interface CheckedBlock {
  /** The page it starts on (1-based) and its top and height there, in CSS pixels from the page's top edge. */
  page: number;
  top: number;
  height: number;
  /** The flow it belongs to; none for the cover, the contents and a path's own heading. */
  flow?: string;
  pictures: PrintedPicture[];
}

export interface PageBox {
  top: number;
  bottom: number;
}

export const dpiOf = (p: Pick<PrintedPicture, "pixels" | "width">) => (p.width > 0 ? p.pixels / (p.width / 96) : Infinity);

/** How full each page is: the foot of its lowest block, as a share of the page's content height. */
export function pageFill(blocks: CheckedBlock[], box: PageBox): Map<number, number> {
  const out = new Map<number, number>();
  const span = box.bottom - box.top;
  for (const b of blocks) {
    if (b.page < 1) continue;
    const foot = Math.min(box.bottom, b.top + b.height);
    out.set(b.page, Math.max(out.get(b.page) ?? 0, (foot - box.top) / span));
  }
  return out;
}

export function checkPrint(blocks: CheckedBlock[], box: PageBox, opts: { minDpi?: number; minFill?: number } = {}): string[] {
  const minDpi = opts.minDpi ?? MIN_DPI;
  const minFill = opts.minFill ?? MIN_FILL;
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const b of blocks) {
    for (const p of b.pictures) {
      const dpi = dpiOf(p);
      if (dpi < minDpi) problems.push(`${p.step} (page ${b.page}): its picture prints at ${Math.round(dpi)} dpi, under ${minDpi}`);
      if (p.cuts > 0) problems.push(`${p.step} (page ${b.page}): its picture's edge cuts ${p.cuts} line${p.cuts === 1 ? "" : "s"} of words`);
      const first = seen.get(p.src);
      if (first && first !== p.step) problems.push(`${p.step} (page ${b.page}): prints the picture ${first} already printed`);
      else seen.set(p.src, p.step);
    }
  }
  const fill = pageFill(blocks, box);
  const byPage = new Map<number, CheckedBlock[]>();
  for (const b of blocks) if (b.page > 0) byPage.set(b.page, [...(byPage.get(b.page) ?? []), b]);
  for (const [page, share] of fill) {
    if (share >= minFill) continue;
    const here = byPage.get(page) ?? [];
    const last = here.reduce<CheckedBlock | undefined>((x, b) => (!x || b.top + b.height > x.top + x.height ? b : x), undefined);
    const next = (byPage.get(page + 1) ?? []).reduce<CheckedBlock | undefined>((x, b) => (!x || b.top < x.top ? b : x), undefined);
    // A page that ends short where its flow ends is the flow's true end; one whose flow runs on is a hole.
    if (last?.flow && next?.flow === last.flow) problems.push(`page ${page} is ${Math.round(share * 100)}% full in the middle of ${last.flow}`);
  }
  return problems;
}
