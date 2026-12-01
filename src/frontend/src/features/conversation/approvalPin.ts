/** The one-row answer bar held at a thread's foot (conversation 1): its height, as drawn (`h-14`). */
export const PIN_HEIGHT = 56;

/** How far above the thread's foot it is held (`bottom-4`): clear of the thread's fading edge (`fade-y`, 1 rem). */
export const PIN_INSET = 16;

/** The most of a thread's height anything pinned in it may take. */
export const PIN_MOST = 0.4;

/**
 * Whether a card's answer bar is shown, from where things are drawn: only while the card's own answer is below what
 * can be seen, the card's head is wholly above where the bar would sit (never covered by it), the card has begun above
 * that line, and the bar is at most {@link PIN_MOST} of the thread's height.
 */
export function pinFits(at: { areaTop: number; areaBottom: number; actionsBottom: number; headBottom: number; cardTop: number }): boolean {
  const height = at.areaBottom - at.areaTop;
  if (height <= 0 || PIN_HEIGHT > height * PIN_MOST) return false;
  const barTop = at.areaBottom - PIN_INSET - PIN_HEIGHT;
  if (at.actionsBottom <= at.areaBottom - PIN_INSET) return false;
  return at.headBottom <= barTop && at.cardTop < barTop;
}
