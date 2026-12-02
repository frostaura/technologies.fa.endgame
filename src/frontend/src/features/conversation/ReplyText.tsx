import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { Markdown } from "@/components/Markdown";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { useActiveTree } from "@/lib/useActiveOrganisation";
import { cn } from "@/lib/utils";
import { placeNames, readableReply, splitTables } from "./replyModel";

/**
 * A reply's words (ARCH-012): its markdown, with every table in it drawn as the house `Table` (ARCH-011) rather than a
 * grid that is clipped in a narrow pane (conversation 22). The table switches on its own width: in the docked pane and on
 * a phone each row is a card — its first cell the title, every other cell under it with its column's name — and from
 * 36 rem (full width, a wide drawer) it is a table again, so no column is ever cut off or scrolled out of sight.
 */
export function ReplyText({ text: said, className }: { text: string; className?: string }) {
  // Places said by their names, code broken only at its joins (real-stack 13, conversation 18).
  const tree = useActiveTree().data;
  const names = useMemo(() => placeNames(tree), [tree]);
  const text = useMemo(() => readableReply(said, names), [said, names]);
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
 * A chip cut to the reply's width keeps its whole name in its tooltip (conversation 22): the kind it is ("Idea") and,
 * where the name does not fit, the name itself.
 */
function useChipTitles(box: RefObject<HTMLDivElement | null>, probe: RefObject<HTMLSpanElement | null>, text: string) {
  useLayoutEffect(() => {
    const el = box.current ?? probe.current?.previousElementSibling;
    if (!el) return;
    const name = () => {
      for (const a of el.querySelectorAll<HTMLAnchorElement>("a[data-chip]")) {
        const kind = a.dataset.chipKind ?? a.title;
        a.dataset.chipKind = kind;
        const whole = (a.textContent ?? "").trim();
        a.title = a.scrollWidth > a.clientWidth + 1 ? `${kind}: ${whole}` : kind;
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
 * How a reply sets what sits inside its sentences: a code span is one quiet run with no box drawn round each line it
 * breaks onto (conversation 23, real-stack 57), a linked chip keeps no gap before the comma or full stop after it
 * (conversation 23, 29), and a chip is never wider than the reply: a long idea's name is cut with an ellipsis, never run
 * past the bubble or the screen (conversation 22). The cut is an overflow CLIP with a margin, never `overflow: hidden`, so
 * the chip's invisible touch target (`CHIP_HIT`, 44 px tall) is not cut to the 26 px chip; on touch the lines of a list
 * stand apart so two chips' targets never overlap (conversation 23).
 */
const INLINE = "[&_pre]:whitespace-pre-wrap [&_pre]:break-words [&_a[data-chip]]:inline-block [&_a[data-chip]]:max-w-full [&_a[data-chip]]:text-ellipsis [&_a[data-chip]]:overflow-clip [&_a[data-chip]]:[overflow-clip-margin:0.75rem] [&_a[data-chip]]:align-bottom touch:[&_li+li]:mt-2.5 [&_a[data-chip]]:ml-0 [&_p_code]:border-0 [&_p_code]:bg-quiet [&_p_code]:px-0.5 [&_p_code]:py-0 [&_p_code]:box-decoration-slice [&_li_code]:border-0 [&_li_code]:bg-quiet [&_li_code]:px-0.5 [&_li_code]:py-0 [&_a[data-chip]]:mr-0";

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
