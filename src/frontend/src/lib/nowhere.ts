/**
 * A page that turned out to be nowhere (an id that is not there: `NotFoundPage`) marks no tab either, though its address
 * matched a route. The page says so while it is shown; the bar reads it.
 */
let nowhere = 0;
const listeners = new Set<() => void>();
export const nowhereStore = {
  enter() {
    nowhere += 1;
    for (const l of listeners) l();
    return () => {
      nowhere -= 1;
      for (const l of listeners) l();
    };
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => nowhere > 0,
};
