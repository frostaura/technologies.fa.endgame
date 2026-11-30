import { useLayoutEffect, useRef, type RefObject } from "react";
import { Markdown } from "@/components/Markdown";
import { Cell, Table, TableRow, type Column } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { splitTables } from "./replyModel";

/**
 * A reply's words (ARCH-012): its markdown, with every table in it drawn as the house `Table` (ARCH-011) rather than a
 * grid that is clipped in a narrow pane (conversation 22). The table switches on its own width: in the docked pane and on
 * a phone each row is a card — its first cell the title, every other cell under it with its column's name — and from
 * 36 rem (full width, a wide drawer) it is a table again, so no column is ever cut off or scrolled out of sight.
 */
export function ReplyText({ text, className }: { text: string; className?: string }) {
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
 * past the bubble or the screen (conversation 22).
 */
const INLINE = "[&_pre]:whitespace-pre-wrap [&_pre]:break-words [&_a[data-chip]]:inline-block [&_a[data-chip]]:max-w-full [&_a[data-chip]]:truncate [&_a[data-chip]]:align-bottom [&_a[data-chip]]:ml-0 [&_p_code]:border-0 [&_p_code]:bg-quiet [&_p_code]:px-1 [&_p_code]:py-0 [&_p_code]:box-decoration-slice [&_li_code]:border-0 [&_li_code]:bg-quiet [&_li_code]:px-1 [&_li_code]:py-0 [&_a[data-chip]]:mr-0";

function ReplyTable({ head, rows, figures }: { head: string[]; rows: string[][]; figures: boolean[] }) {
  // The first column names the row; a right-aligned column is a figure; the rest are text.
  const columns: Column[] = head.map((h, c) => ({ key: `c${c}`, header: h, kind: c === 0 ? "grow" : figures[c] ? "figure" : "text" }));
  return (
    <Table label={head.join(", ")} columns={columns} at="narrow" className="shadow-none [&_.tbl-head]:px-3 [&_li]:px-3 [&_li]:py-2.5" testId="reply-table">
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
