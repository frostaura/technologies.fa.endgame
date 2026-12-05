import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * What a request, an e-mail, code or a terminal shows, drawn as large as the frame has room for: a
 * short exchange is set larger (up to `most`) until it fills the frame's height, never left as a few
 * lines of small type in the middle of an empty frame (academy #17: KIT-12 at 1280 left about 140 px
 * empty above its request and 450 px under its e-mail; ORG-03 at 2560 a 600 × 740 px panel round one
 * line). Content taller than the frame stays at its own size and scrolls (`ScrollPane`).
 *
 * The room is the scroll area's height less every padding between it and this box, measured as drawn.
 */
export function FitZoom({ children, most = 1.5, className = "", watch }: { children: ReactNode; most?: number; className?: string; /** Measured again when it changes: what the content is (a step), not each frame of its typing. */ watch?: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    const pane = el?.closest<HTMLElement>("[data-scroll-pane]");
    if (!el || !pane || typeof ResizeObserver === "undefined") return;
    const px = (v: string) => parseFloat(v) || 0;
    const fit = () => {
      let inset = 0;
      for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        inset += px(s.paddingTop) + px(s.paddingBottom);
        if (p === pane) break;
      }
      const room = pane.clientHeight - inset;
      el.style.zoom = "1";
      const natural = el.getBoundingClientRect().height;
      let z = natural > 0 && natural < room ? Math.min(most, room / natural) : 1;
      // Drawn larger, its lines wrap sooner and it grows taller: brought back until it fits.
      for (let i = 0; i < 5 && z > 1; i++) {
        el.style.zoom = String(z);
        const h = el.getBoundingClientRect().height;
        if (h <= room + 1) break;
        z = Math.max(1, z * (room / h) - 0.01);
      }
      // Never so large that a line it held whole now runs past its pane's edge (a command, a line of code).
      const overflows = () => [...el.querySelectorAll<HTMLElement>("pre, [data-testid='side-scroll']")].some((x) => x.scrollWidth > x.clientWidth + 1);
      if (z > 1) {
        el.style.zoom = "1";
        const already = overflows();
        el.style.zoom = String(z);
        while (!already && z > 1 && overflows()) {
          z = Math.max(1, z - 0.05);
          el.style.zoom = String(z);
        }
      }
      z = Math.floor(z * 100) / 100;
      el.style.zoom = String(z);
      setZoom(z);
    };
    fit();
    const ro = new ResizeObserver(() => fit());
    ro.observe(pane);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [most, watch]);
  return (
    <div ref={ref} className={className} style={{ zoom }} data-zoom={zoom}>
      {children}
    </div>
  );
}
