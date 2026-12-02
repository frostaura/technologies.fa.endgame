/** The answer bar's height before it is first measured: one row of `sm` buttons with its padding. */
export const PIN_HEIGHT = 56;

/** The thread's fading edges (`fade-y`, 1 rem): what is drawn in them is not yet read as seen. */
export const PIN_FADE = 16;

/**
 * Whether a card's answer bar is shown (conversation 1, 2; round eight #1, round nine #6). The bar is docked at the
 * thread's foot, OUTSIDE the thread — the thread ends above it, so nothing is ever drawn under it — and exactly ONE
 * Approve is in sight at a time, in every pane mode and at every width: the bar shows while the card's own Approve and
 * Decline are not wholly in sight (below the thread's foot, or scrolled away above its top), and gives way the moment
 * they would be. It always names the question and offers "Go to it", so the note is never skipped unseen.
 *
 * Every line is measured from where the thread ends WITHOUT the bar (`bottom`: the thread's foot, plus the bar's drawn
 * height while it shows), less the bar's height (`bar`): the same line whether the bar shows or not, so showing it (which
 * shortens the thread) never makes it give way, and hiding it never brings it back. There is no floor of room under which
 * the bar stays away: a short thread with no bar would leave no Approve in sight at all.
 */
export function pinFits(at: { areaTop: number; bottom: number; actionsTop: number; actionsBottom: number; bar?: number }): boolean {
  const line = at.bottom - (at.bar ?? PIN_HEIGHT) - PIN_FADE;
  return at.actionsBottom > line || at.actionsTop < at.areaTop + PIN_FADE;
}

/**
 * The question as the bar says it: whole where it is short; else cut at the last whole word that fits `most` characters,
 * never in the middle of one (conversation 2), the whole of it in the bar's tooltip and one press away.
 */
export function pinQuestion(question: string, most = 72): string {
  const text = question.trim().replace(/\s+/g, " ");
  if (text.length <= most) return text;
  const cut = text.slice(0, most + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > most / 2 ? cut.slice(0, space) : text.slice(0, most)).replace(/[\s,;:—–-]+$/, "")}…`;
}
