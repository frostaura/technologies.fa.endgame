import type { CSSProperties } from "react";
import type { Block } from "../content/types.ts";
import { Inline } from "./Inline.tsx";

/** A flow's nested content: lists, paragraphs and tables, in the site's type. */
export function Blocks({ blocks, self, tone = "body" }: { blocks: Block[]; self?: string; tone?: "body" | "muted" }) {
  const text = tone === "muted" ? "text-ink-muted" : "text-ink-body";
  return (
    <>
      {blocks.map((b, i) => {
        if (b.kind === "para") return <p key={i} className={`mt-2 ${text}`}><Inline text={b.text} self={self} /></p>;
        if (b.kind === "table")
          // The console's one table: a card per row, each value under its column's name, in a narrow
          // box (a step beside the console, a phone); a table once its own box has the room (paper,
          // a wide column). Measured on the box itself, so no column is ever hidden off its edge.
          return (
            <div key={i} role="table" data-at="narrow" style={{ "--table-cols": `repeat(${b.header.length}, minmax(0, 1fr))` } as CSSProperties} className="tbl-frame mt-3 overflow-hidden rounded-xs border" data-testid="flow-table">
              <div role="row" className="tbl-head gap-x-3 bg-ground px-3 py-2">
                {b.header.map((h, j) => <span key={j} role="columnheader" className="min-w-0 font-semibold text-ink"><Inline text={h} self={self} /></span>)}
              </div>
              {b.rows.map((r, j) => (
                <div key={j} role="row" className={`tbl-row items-start gap-x-3 px-3 py-2.5 ${j ? "border-t" : ""}`}>
                  {r.map((c, n) => (
                    // The first column names the row: the card's title; every other value is set under its column's name.
                    <div key={n} role="cell" data-primary={n === 0 || undefined} className={`tbl-cell min-w-0 ${n === 0 ? "font-semibold text-ink" : text}`}>
                      {n > 0 && <span className="tbl-cell-label font-medium text-ink-muted" aria-hidden="true"><Inline text={b.header[n] ?? ""} self={self} /></span>}
                      <span className="min-w-0 break-words"><Inline text={c} self={self} /></span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          );
        const List = b.ordered ? "ol" : "ul";
        return (
          <List key={i} className={`mt-2 space-y-1.5 pl-5 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-primary-soft ${text}`}>
            {b.items.map((item, j) => (
              <li key={j} className="pl-1">
                <Inline text={item.text} self={self} />
                {item.children.length > 0 && <Blocks blocks={item.children} self={self} tone={tone} />}
              </li>
            ))}
          </List>
        );
      })}
    </>
  );
}
