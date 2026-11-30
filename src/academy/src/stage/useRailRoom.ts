import { useEffect, useState } from "react";
import { railRoom } from "./geometry.ts";

/**
 * Whether the window leaves room for the steps rail beside a laptop's console with the steps under
 * it (`railRoom`): read from the window, and again as it is resized.
 */
const readRoom = () => (typeof window === "undefined" ? 0 : railRoom({ width: document.documentElement.clientWidth, height: window.innerHeight }));

/**
 * Whether the window leaves room for the steps rail beside a laptop's console with the steps under
 * it (`railRoom`): read from the window, and again as it is resized.
 */

export function useRailRoom(on: boolean): boolean {
  const [room, setRoom] = useState(readRoom);
  useEffect(() => {
    const update = () => setRoom(readRoom());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return on && room > 0;
}
