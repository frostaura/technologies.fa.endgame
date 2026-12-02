import { describe, expect, it } from "vitest";
import { clock, onClock, setClock } from "./engine";

describe("the demo clock", () => {
  it("tells whatever shows it of every change, whoever made it (the strip's play button after a reset; the controls sweep)", () => {
    const seen: string[] = [];
    const off = onClock(() => seen.push(`${clock.playing}|${clock.speed}`));
    setClock({ playing: false });
    setClock({ speed: 4 });
    setClock({ playing: true, speed: 1 });
    off();
    setClock({ playing: false });
    expect(seen).toEqual(["false|1", "false|4", "true|1"]);
    setClock({ playing: true, speed: 1 });
  });
});
