/**
 * How each inline style is set on the page. `inlineStyle.test.ts` holds every one to WCAG AA
 * contrast against the ground it is drawn on. (Every card is light: there is no dark panel to set
 * them on.)
 */
export const INLINE_STYLE: { strong: string; code: string; link: string; id: string; variable: string; bracket: string } = {
  strong: "font-semibold text-ink",
  code: "rounded-xxs bg-quiet px-1 py-px font-mono text-xs text-ink [overflow-wrap:anywhere]",
  link: "font-medium text-primary-link underline decoration-primary-line underline-offset-2 hover:decoration-primary",
  /**
   * A flow id in running text: the one id style (`ui.id`), underlined as the link it is. On a touch
   * screen its hit area reaches 44 px each way past the words (an invisible box round it: 14 px above and below, 10 px
   * either side, as the console's links in running text), so an id of five characters is still a comfortable tap, and the
   * line it sits in does not move.
   */
  id: "relative whitespace-nowrap font-mono text-xs font-semibold text-primary-link underline decoration-primary-line underline-offset-2 hover:decoration-primary touch:before:absolute touch:before:-inset-x-2.5 touch:before:-inset-y-3.5",
  /**
   * A placeholder is a token, plainly not a word of the sentence and never like a link (no
   * underline, no link colour) nor like code (code has no edge): monospace on the page's tinted
   * ground inside a hairline, upright, in the body ink, between thin angle brackets — "Leave ‹name›" — on the page and
   * on paper alike. A long one ("‹number of credits›") wraps between its words where its column is narrower than it (a
   * step's table card beside the console), each line keeping the token's edge, rather than running past its box.
   */
  variable: "box-decoration-clone rounded-xxs border bg-ground px-1 font-mono text-xs not-italic font-medium text-ink-body",
  /** The angle brackets round a placeholder: quieter than its words. */
  bracket: "font-normal text-ink-muted",
};
