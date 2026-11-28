import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Chip } from "./treeModel";

/** The gap between two tags (6 px), and the room kept for "+n" when any are folded. */
const GAP = 6;
const MORE = 40;

/**
 * An app's or a project's tags on ONE line that never wraps (console-desktop 2, real-stack 13): as many as fit, in order,
 * and the rest folded into a "+n" tag whose tooltip, and whose screen-reader text, names them. Each tag is measured
 * while it is drawn and its width kept, so the line never flickers between one length and another.
 */
export function ChipLine({ chips, className }: { chips: Chip[]; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  // Each tag's own width, kept from when it was last drawn: a folded tag is not drawn, and its width does not change.
  const widths = useRef(new Map<string, number>());
  const [fit, setFit] = useState(chips.length);
  const signature = chips.map((c) => c.label).join("|");

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    for (const c of el.querySelectorAll<HTMLElement>("[data-chip]")) if (c.offsetWidth > 0) widths.current.set(c.dataset.chip ?? "", c.offsetWidth);
    const room = el.clientWidth;
    const all = chips.map((c) => widths.current.get(c.label) ?? 0);
    if (room <= 0 || all.some((w) => w === 0)) return setFit(chips.length);
    const total = all.reduce((sum, w, i) => sum + w + (i > 0 ? GAP : 0), 0);
    if (total <= room) return setFit(all.length);
    let used = 0;
    let n = 0;
    for (const w of all) {
      const next = used + (n > 0 ? GAP : 0) + w;
      if (next + GAP + MORE > room) break;
      used = next;
      n += 1;
    }
    // Always at least the first: what state it is in is never folded away.
    setFit(Math.max(1, n));
  }, [chips]);

  useLayoutEffect(() => {
    measure();
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    void document.fonts?.ready.then(measure);
    return () => ro.disconnect();
    // The tags' words are what matter, not the array's identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const folded = chips.slice(fit);
  return (
    <div ref={box} data-chip-line="" className={cn("flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden", className)}>
      {chips.map((c, i) => (
        <Badge key={c.label} data-chip={c.label} tone={c.tone} className={cn("shrink-0", i >= fit && "hidden")}>
          {c.label}
        </Badge>
      ))}
      {folded.length > 0 && (
        <Badge tone="neutral" className="shrink-0" title={folded.map((c) => c.label).join(", ")}>
          <span aria-hidden>+{folded.length}</span>
          <span className="sr-only">{`, and ${folded.map((c) => c.label).join(", ")}`}</span>
        </Badge>
      )}
    </div>
  );
}
