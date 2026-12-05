import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Markdown } from "@/components/Markdown";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { plainWords, splitTables } from "./replyModel";

/**
 * A reply's words (ARCH-012): its markdown, with every table in it drawn as the house `Table` (ARCH-011) rather than a
 * grid that is clipped in a narrow pane (conversation 22). The table switches on its own width: in the docked pane and on
 * a phone each row is a card — its first cell the title, every other cell under it with its column's name — and from
 * 36 rem (full width, a wide drawer) it is a table again, so no column is ever cut off or scrolled out of sight.
 */
export function ReplyText({ text: said, className }: { text: string; className?: string }) {
  // Places said by their names, code broken only at its joins (real-stack 13, conversation 18).
  const tree = useActiveTree().data;
  const text = useMemo(() => plainWords(said, tree), [said, tree]);
  const chunks = splitTables(text);
  const box = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  useChipTitles(box, probe, text);
  if (chunks.length === 1 && chunks[0]?.kind === "text")
    return (
      <>
        <Markdown text={text} className={cn(INLINE, className)} />
        {/* Marks the words above for the chips' tooltips, adding no box of its own around them. */}
        <span ref={probe} hidden />
      </>
    );
  return (
    <div ref={box} className={cn("flex min-w-0 flex-col gap-2.5", className)}>
      {chunks.map((c, i) => (c.kind === "text" ? <Markdown key={i} text={c.text} className={INLINE} /> : <ReplyTable key={i} head={c.head} rows={c.rows} figures={c.figures} />))}
    </div>
  );
}

/**
 * A chip too long for a whole line of the reply (conversation #19): it already stands alone on its line, so it takes the
 * designed two-line form (`data-chip-wrap`) rather than being cut to a fragment on one; past two lines it is cut with an
 * ellipsis. A chip that fits a line keeps the one-line form and never wraps. Whatever is still cut keeps its whole name in
 * its tooltip with the kind it is ("Idea"); a chip shown whole says only its kind (conversation 22). Read again whenever
 * the reply's width changes: a wider pane gives a two-line chip back its one line.
 */
function useChipTitles(box: RefObject<HTMLDivElement | null>, probe: RefObject<HTMLSpanElement | null>, text: string) {
  useLayoutEffect(() => {
    const el = box.current ?? probe.current?.previousElementSibling;
    if (!el) return;
    const name = () => {
      const chips = [...el.querySelectorAll<HTMLAnchorElement>("a[data-chip]")];
      // Every chip measured in its one-line form first, then the ones that do not fit given two lines: all reads, then all writes.
      for (const a of chips) delete a.dataset.chipWrap;
      const long = chips.filter((a) => wordsWidth(a) > roomFor(a) + 1);
      for (const a of long) a.dataset.chipWrap = "";
      for (const a of chips) {
        const kind = a.dataset.chipKind ?? a.title;
        a.dataset.chipKind = kind;
        const whole = (a.textContent ?? "").trim();
        // Two lines and still more: cut, so its tooltip says the whole of it.
        const cut = a.dataset.chipWrap !== undefined ? a.scrollHeight > a.clientHeight + 1 : wordsWidth(a) > roomFor(a) + 1;
        a.title = cut ? `${kind}: ${whole}` : kind;
      }
    };
    name();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(name);
    watch.observe(el);
    return () => watch.disconnect();
  }, [box, probe, text]);
}

/**
 * A chip's words at their one-line width, laid out rather than clipped. Read from the words themselves: an inline chip's
 * `scrollWidth` counts its end padding again past the words, so it read every chip as 10 px too long (conversation #19).
 */
function wordsWidth(a: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(a);
  return typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect().width : a.scrollWidth;
}

/** The room inside a chip for its words: its width less its padding. */
function roomFor(a: HTMLElement): number {
  const style = getComputedStyle(a);
  return a.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
}

/**
 * How a reply sets what sits inside its sentences: a code span is one quiet run with no box drawn round each line it
 * breaks onto (conversation 23, real-stack 57), and a linked chip keeps no gap before the comma or full stop after it,
 * which never wraps away from it (conversation 23, 29, #18). A chip is exactly the line's height — its edge an inset ring,
 * no padding above or below — and sits on the line's top, so a line with a chip is as tall as one without and a list's
 * bullet stays level with its words (conversation #18). A chip is never wider than the reply (conversation 22): one too
 * long for a line takes two (`data-chip-wrap`, conversation #19), cut with an ellipsis only past them. The one-line cut is
 * an overflow CLIP with a margin, never `overflow: hidden`, so the chip's invisible touch target (`CHIP_HIT`, 44 px tall)
 * is not cut to the chip; on touch the lines of a list stand apart so two chips' targets never overlap (conversation 23).
 */
const CHIP_LINE =
  "[&_a[data-chip]]:inline-block [&_a[data-chip]]:max-w-full [&_a[data-chip]]:text-ellipsis [&_a[data-chip]]:overflow-clip [&_a[data-chip]]:[overflow-clip-margin:0.75rem] [&_a[data-chip]]:align-top [&_a[data-chip]]:ml-0 [&_a[data-chip]]:mr-0 [&_a[data-chip]]:border-0 [&_a[data-chip]]:py-0 [&_a[data-chip]]:leading-5 [&_a[data-chip]]:ring-1 [&_a[data-chip]]:ring-inset [&_a[data-chip]]:ring-primary-line";
/** The two-line chip: the same face and fill, a softer corner, its words wrapping between them and clamped at two lines. */
const CHIP_TWO_LINES = "[&_a[data-chip][data-chip-wrap]]:line-clamp-2 [&_a[data-chip][data-chip-wrap]]:w-fit [&_a[data-chip][data-chip-wrap]]:whitespace-normal [&_a[data-chip][data-chip-wrap]]:rounded-md [&_a[data-chip][data-chip-wrap]]:py-0.5";
const INLINE = `[&_pre]:whitespace-pre [&_pre]:overflow-x-auto [&_pre]:[overflow-wrap:normal] ${CHIP_LINE} ${CHIP_TWO_LINES} touch:[&_li+li]:mt-2.5 [&_p_code]:border-0 [&_p_code]:bg-quiet [&_p_code]:px-0.5 [&_p_code]:py-0 [&_p_code]:box-decoration-slice [&_li_code]:border-0 [&_li_code]:bg-quiet [&_li_code]:px-0.5 [&_li_code]:py-0`;

/** In a row drawn as a card, each figure ends at one right edge in tabular numerals, so a card's figures form a column (conversation 18). */
const FIGURES = "[&_.tbl-cell[data-kind=figure]]:tabular-nums [&_.tbl-cell[data-kind=figure]>*:last-child]:text-right";

function ReplyTable({ head, rows, figures }: { head: string[]; rows: string[][]; figures: boolean[] }) {
  // The first column names the row; a right-aligned column is a figure; the rest are text.
  // A name column beside figures only takes a share like theirs, so no figure header wraps beside a half-empty name (conversation 19).
  const allFigures = figures.slice(1).every(Boolean);
  const columns: Column[] = head.map((h, c) => ({ key: `c${c}`, header: h, kind: c === 0 ? (allFigures ? "text" : "grow") : figures[c] ? "figure" : "text" }));
  return (
    <Table label={head.join(", ")} columns={columns} at="narrow" className={cn("shadow-none [&_.tbl-head]:px-3 [&_li]:px-3 [&_li]:py-2.5", FIGURES)} testId="reply-table">
      {rows.map((row, r) => (
        <TableRow key={r} data-reply-row="">
          {row.map((cell, c) => (
            <Cell key={c} col={`c${c}`} primary={c === 0}>
              <Markdown text={cell} className={cn("text-sm", INLINE, c === 0 && "font-semibold text-ink")} />
            </Cell>
          ))}
        </TableRow>
      ))}
    </Table>
  );
}
