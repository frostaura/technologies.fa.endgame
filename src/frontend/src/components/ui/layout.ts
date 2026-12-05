/**
 * Shared layout classes, so a pattern is written once.
 *
 * `SCROLL_ROW`: a row of chips or links that wraps on a tablet or a desktop and, on a phone, stays
 * one line that scrolls sideways to the screen's edges (momentum, no bar, nothing jacked).
 */
export const SCROLL_ROW = "no-scrollbar flex flex-wrap gap-2 max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4";

/**
 * The ONE link look (ARCH-011), and nothing else: the link colour, medium weight, underlined (so it is told apart by more
 * than colour), darker on hover — on every link and every pressable piece of words that reads as one ("Show all of it",
 * "Read the full reasoning", "Manage secrets", "See credits"), never underlined on one and bare on the next (console-small
 * 25). Two names, for where it stands, never for how it looks:
 *
 * - `LINK`, a link IN A SENTENCE. Drawn by `Link` among a sentence's words, its tap area grows by an invisible `::after`
 *   (`data-in-text`), never by its own height, so it never pulls apart the lines of the sentence it sits in.
 * - `ACTION_LINK` (also `LINK_ALONE`), a link STANDING ON ITS OWN — "See all", "Show all 11", "Open the app", "Manage",
 *   a card's way on: the same look, and a thumb's height wherever it is worked by touch. Put into a sentence by mistake,
 *   `Link` notices and draws it inline (`data-in-text`), so it still never tears the line spacing.
 *
 * A breadcrumb's steps and a nav's rows are navigation, not links in text, and keep their own look; a `quiet` button is a
 * button (its own padding and hover fill), not a link.
 */
export const LINK = "font-medium text-primary-link underline decoration-primary-link/40 underline-offset-2 hover:text-primary-hover hover:decoration-current";

/** A link standing on its own: the one look ({@link LINK}), a thumb's height on touch. */
export const ACTION_LINK = `${LINK} touch:inline-flex touch:min-h-touch touch:items-center`;

/** The same as {@link ACTION_LINK}: the older name. */
export const LINK_ALONE = ACTION_LINK;

/**
 * The one menu and popover look (ARCH-011): a defined edge, a clear lift, inner padding, 8px off its trigger,
 * at most `max-h-popover` tall and scrolling inside — its items are whole rows, so it never ends half-way
 * through one. Items are `MENU_ITEM`.
 */
export const MENU = "z-40 mt-2 flex [&[hidden]]:hidden max-h-popover min-w-48 flex-col overflow-y-auto overscroll-contain rounded-md border border-border-strong bg-surface p-1.5 shadow-menu";
export const MENU_ITEM = "flex min-h-10 w-full shrink-0 items-center gap-2 rounded-xs px-3 text-left text-sm text-ink hover:bg-ground touch:min-h-touch";
