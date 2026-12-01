/**
 * How each inline style is set on the page. `inlineStyle.test.ts` holds every one to WCAG AA
 * contrast against the ground it is drawn on. (Every card is light: there is no dark panel to set
 * them on.)
 */
export const INLINE_STYLE: { strong: string; code: string; link: string; id: string; variable: string; bracket: string } = {
  strong: "font-semibold text-ink",
  code: "rounded-xxs bg-quiet px-1 py-px font-mono text-xs text-ink [overflow-wrap:anywhere]",
  link: "font-medium text-primary-link underline decoration-primary-line underline-offset-2 hover:decoration-primary",
  id: "whitespace-nowrap font-mono text-xs font-semibold text-primary-link underline decoration-primary-line underline-offset-2 hover:decoration-primary",
  /**
   * A placeholder reads as words inside the sentence, plainly set apart from them and never like a
   * link (no underline, no link colour): upright, in the body ink, between thin angle brackets —
   * "Leave ‹name›" — on the page and on paper alike.
   */
  variable: "whitespace-nowrap font-sans not-italic font-medium text-ink-body",
  /** The angle brackets round a placeholder: quieter than its words. */
  bracket: "font-normal text-ink-muted",
};
