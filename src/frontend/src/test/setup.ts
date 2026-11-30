/**
 * What jsdom leaves out, filled in once for every unit test (vitest.config.ts `setupFiles`), so a component that
 * scrolls does not print jsdom's "Not implemented: Window's scrollTo() method" — any stray output from the suite is
 * a warning, and a warning is a failure.
 *
 * `window.scrollTo` and `scrollBy` are a real stub, not a silenced call: they move the window's scroll position (what
 * `scrollX`/`scrollY` read) and fire `scroll`, as a browser would, so code that scrolls and then reads where it is, or
 * listens for the scroll, behaves in a test as it does on a page.
 */
type ScrollArgs = [ScrollToOptions?] | [number, number];

function target(args: ScrollArgs, from: { x: number; y: number }, relative: boolean): { x: number; y: number } {
  const [a, b] = args;
  const options: ScrollToOptions = typeof a === "number" ? { left: a, top: b } : (a ?? {});
  const x = options.left ?? (relative ? 0 : from.x);
  const y = options.top ?? (relative ? 0 : from.y);
  return relative ? { x: from.x + x, y: from.y + y } : { x, y };
}

function move(to: { x: number; y: number }) {
  const x = Math.max(0, to.x);
  const y = Math.max(0, to.y);
  for (const [key, value] of [
    ["scrollX", x],
    ["pageXOffset", x],
    ["scrollY", y],
    ["pageYOffset", y],
  ] as const)
    Object.defineProperty(window, key, { value, configurable: true, writable: true });
  document.documentElement.scrollTop = y;
  document.documentElement.scrollLeft = x;
  window.dispatchEvent(new Event("scroll"));
}

if (typeof window !== "undefined") {
  window.scrollTo = ((...args: ScrollArgs) => move(target(args, { x: window.scrollX, y: window.scrollY }, false))) as typeof window.scrollTo;
  window.scrollBy = ((...args: ScrollArgs) => move(target(args, { x: window.scrollX, y: window.scrollY }, true))) as typeof window.scrollBy;
}
