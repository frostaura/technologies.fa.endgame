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
 *   only where a flow, or a path, truly ends;
 * - (round eight, academy 29–33) a picture that shows almost nothing (`empty`, read off its pixels by
 *   `tools/print-pictures.ts`), one whose smallest words print under `MIN_POINTS`, and one that shows
 *   nothing an earlier picture of its flow did not (`repeats`);
 * - a block of code that says it runs on to the next page and does not, or runs on and does not say so;
 *   and one that leaves fewer than `MIN_CODE_LINES` of its lines at the foot of the page it starts on.
 */

export const MIN_DPI = 200;
export const MIN_FILL = 0.6;
/** The fewest lines of a block of code a page may end on before the block runs on to the next. */
export const MIN_CODE_LINES = 6;
/** The smallest a picture's smallest words may print, in points (as `tools/print-pictures.ts` chooses them). */
export const MIN_PICTURE_POINTS = 7;

export interface PrintedPicture {
  src: string;
  /** The step it pictures, `<FLOW-ID>/<n>` or `<FLOW-ID>/v<n>`. */
  step: string;
  /** Its pixels across, and its width as printed in CSS pixels (96 to the inch). */
  pixels: number;
  width: number;
  cuts: number;
  /** Its smallest words, in the console's CSS pixels, and the width it pictures in them (0 where unknown). */
  font?: number;
  cssWidth?: number;
  /** Read off its pixels: it shows almost nothing; the size its smallest words print at; the step whose picture already shows all it does. */
  empty?: boolean;
  points?: number;
  repeats?: string;
}

/** A block of code as printed: whether the printer cut it across a page, how many of its lines came before the cut, and whether it says it runs on. */
export interface PrintedCode {
  crosses: boolean;
  linesBefore: number;
  cue: boolean;
}

export interface CheckedBlock {
  /** The page it starts on (1-based) and its top and height there, in CSS pixels from the page's top edge. */
  page: number;
  top: number;
  height: number;
  /** The flow it belongs to; none for the cover, the contents and a path's own heading. */
  flow?: string;
  pictures: PrintedPicture[];
  code?: PrintedCode;
  /** How far below the block before it this one starts in the long column, in CSS pixels: past `RUN_ON_GAP`, words that may break lie between. */
  after?: number;
}

export interface PageBox {
  top: number;
  bottom: number;
}

export const dpiOf = (p: Pick<PrintedPicture, "pixels" | "width">) => (p.width > 0 ? p.pixels / (p.width / 96) : Infinity);

/** A gap in the long column, inside one flow, wider than a block's own margins: something that is not a block (words that may break) lies in it. */
export const RUN_ON_GAP = 48;

/**
 * How full each page is: the foot of the lowest thing printed on it, as a share of the page's content height. That is
 * its lowest block's foot — or lower, where words that may break (a long step, `PrintPage.tsx`) follow that block and run
 * on to the next page: they fill the page to its foot. Read from blocks alone, a page that ended in a long step's words
 * was taken for a hole below the block before them (round nine: RUN-01, "47% full" over a page full of its fourth step).
 */
export function pageFill(blocks: CheckedBlock[], box: PageBox): Map<number, number> {
  const out = new Map<number, number>();
  const span = box.bottom - box.top;
  const reach = (page: number, foot: number) => out.set(page, Math.max(out.get(page) ?? 0, (Math.min(box.bottom, foot) - box.top) / span));
  blocks.forEach((b, i) => {
    if (b.page < 1) return;
    reach(b.page, b.top + b.height);
    const prev = blocks[i - 1];
    // What lay between this block and the one before, less what of it printed above this block on its own page, printed
    // under the block before on its page.
    if (prev && prev.page > 0 && b.page === prev.page + 1 && !!b.flow && b.flow === prev.flow && (b.after ?? 0) > RUN_ON_GAP) {
      const spill = (b.after ?? 0) - Math.max(0, b.top - box.top);
      if (spill > 0) reach(prev.page, prev.top + prev.height + spill);
    }
  });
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
      if (p.empty) problems.push(`${p.step} (page ${b.page}): its picture shows almost nothing`);
      if (p.points !== undefined && p.points < MIN_PICTURE_POINTS) problems.push(`${p.step} (page ${b.page}): its picture's words print at ${p.points.toFixed(1)} pt, under ${MIN_PICTURE_POINTS}`);
      if (p.repeats) problems.push(`${p.step} (page ${b.page}): its picture shows nothing the picture of ${p.repeats} did not`);
      const first = seen.get(p.src);
      if (first && first !== p.step) problems.push(`${p.step} (page ${b.page}): prints the picture ${first} already printed`);
      else seen.set(p.src, p.step);
    }
  }
  for (const b of blocks) {
    const c = b.code;
    if (!c) continue;
    const where = `${b.flow ?? "a block of code"} (page ${b.page})`;
    if (c.cue && !c.crosses) problems.push(`${where}: a block of code says it runs on to the next page, and ends on this one`);
    if (c.crosses && !c.cue) problems.push(`${where}: a block of code runs on to the next page without saying so`);
    if (c.crosses && c.linesBefore < MIN_CODE_LINES) problems.push(`${where}: a block of code leaves ${c.linesBefore} of its lines at the foot of the page, under ${MIN_CODE_LINES}`);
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
