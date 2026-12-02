/** The answer bar's height before it is first measured: one row of `sm` buttons with its padding. */
export const PIN_HEIGHT = 56;

/** The thread's fading foot (`fade-y`, 1 rem): what is drawn in it is not yet read as seen. */
export const PIN_FADE = 16;

/** The most of the thread's room the bar may take. */
export const PIN_MOST = 0.4;

/**
 * Whether a card's answer bar is shown, and whether it says the question (conversation 1, 2, round eight). The bar is
 * docked at the thread's foot, OUTSIDE the thread — the thread ends above it, so nothing is ever drawn under it — and
 * exactly ONE pair of Approve and Decline is in sight at a time: the bar shows while the card's own Approve and Decline
 * are not in sight, and gives way the moment they would be. It says the question only while the card's own question is
 * out of sight too, so the question is never shown twice; with the question in sight it holds the two buttons alone.
 *
 * Every line is measured from where the thread ends WITHOUT the bar (`bottom`: the thread's foot, plus the bar's drawn
 * height while it shows), less one bar: the same line whether the bar shows or not, so showing it (which shortens the
 * thread) never makes it give way, and hiding it never brings it back.
 */
export function pinFits(at: { areaTop: number; bottom: number; actionsBottom: number; questionTop: number }): { shown: boolean; question: boolean } {
  const room = at.bottom - at.areaTop;
  if (room <= 0 || PIN_HEIGHT > room * PIN_MOST) return { shown: false, question: false };
  const line = at.bottom - PIN_HEIGHT - PIN_FADE;
  const shown = at.actionsBottom > line;
  return { shown, question: shown && at.questionTop >= line };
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
