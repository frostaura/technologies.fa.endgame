import { useEffect, useState } from "react";

/** Less than this between the layout and the visual viewport is a browser's bar settling, not a keyboard. */
const KEYBOARD_FROM = 80;

/**
 * How much of the window's foot an on-screen keyboard covers, in CSS pixels, read from the visual viewport: 0 with no
 * keyboard, on a desktop, or where the browser already shrinks the page for it (Android's `resizes-content`). A sheet
 * that fills the window pads its foot by this much, so its composer stays above the keyboard (console-small 3).
 */
export function keyboardInset(layoutHeight: number, view: { height: number; offsetTop: number } | null): number {
  if (!view) return 0;
  const covered = Math.round(layoutHeight - (view.height + view.offsetTop));
  return covered >= KEYBOARD_FROM ? covered : 0;
}

/** {@link keyboardInset}, kept current as the keyboard opens, closes and the visual viewport scrolls; 0 when `on` is false. */
export function useKeyboardInset(on: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = typeof window === "undefined" ? null : window.visualViewport;
    if (!on || !view) return;
    const read = () => setInset(keyboardInset(window.innerHeight, view));
    read();
    view.addEventListener("resize", read);
    view.addEventListener("scroll", read);
    return () => {
      view.removeEventListener("resize", read);
      view.removeEventListener("scroll", read);
      setInset(0);
    };
  }, [on]);
  return on ? inset : 0;
}
