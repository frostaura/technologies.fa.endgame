import { matchRoute, paths } from "@/lib/router";

/**
 * Whether a field on the page is being typed into (a text box, a text area, a select, something editable): the phone's
 * bar and header step aside for the keyboard — on a phone the keyboard takes half the screen, and with the header, the
 * bar and a page's action bar all kept, one line of the field was left (console-small 3, FUNCTIONAL). The root carries
 * `data-typing` (the bar hides on it) and `--nav-safe` drops to the safe area, so a page's sticky action bar docks to the
 * keyboard. A sheet's own field (the conversation) is the sheet's to place, so a field inside a dialog does not count.
 */
export function isTypingField(el: Element | null): boolean {
  if (!(el instanceof HTMLElement) || el.closest("[role='dialog']")) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  return el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image", "hidden"].includes(el.type);
}

/**
 * Which tab of the bar a page belongs to, so the bar always shows where you are (console-small 1): the org chart and
 * what hangs off it — an app, an idea, a run, an employee, a new idea — are Home's; the pages listed under More (and
 * your account) are More's; Alerts and Credits are their own.
 */
export function phoneTab(pathname: string): "home" | "alerts" | "credits" | "more" | null {
  // An address that is nowhere belongs to no tab (console-small 6 #2): marking Home there says you are somewhere you are not.
  if (matchRoute(pathname).name === "not-found") return null;
  if (pathname === paths.notifications()) return "alerts";
  if (pathname === paths.credits()) return "credits";
  const first = pathname.split("/")[1] ?? "";
  if (["tree", "hires", "autonomy", "suggestions", "people", "secrets", "assistants", "operator-access", "operator", "system", "account"].includes(first)) return "more";
  return "home";
}


/**
 * A page that ends in an action bar of its own and is worked to its end before anything else (a new idea): on a phone the
 * bottom bar steps aside for it, as it does for the keyboard, so the page's bar is never stacked on the tab bar and the
 * form keeps the height (console-small #40). The header's way back up stays; a phone on its side keeps its rail.
 */
export function barless(pathname: string): boolean {
  return pathname === paths.start();
}
