import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Sheet } from "@/components/Sheet";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { useDeviceRequest } from "./device";
import { getSession, getStore, getWorld, goto, onHostChange, reset } from "./host";
import { clock, onClock, setClock } from "./server/engine";
import { PERSONAS, SCENARIOS } from "./world/scenarios";
import { INVITATION_CODE } from "./world/default";

/**
 * The demo's own chrome. Standalone, a slim strip says it is a demo on mock data and lets the
 * person switch persona and scenario or reset; embedded in the academy, there is none. The
 * device sheet is the one exception: it stands in for the person's phone or laptop, so it is
 * shown either way.
 */

function useHost() {
  const [, bump] = useState(0);
  useEffect(() => onHostChange(() => bump((n) => n + 1)), []);
  return getSession();
}

/**
 * How much of the strip is on the screen, as `--demo-strip` on the page: the docked conversation's height subtracts it
 * (`h-dock`), so its composer is on the first screen while the strip shows and the pane fills the window once it has
 * scrolled away (conversation 8).
 */
function useStripInView() {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const root = document.documentElement;
    let frame = 0;
    const measure = () => {
      frame = 0;
      root.style.setProperty("--demo-strip", `${Math.max(0, Math.round(el.getBoundingClientRect().bottom))}px`);
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later);
    ro?.observe(el);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      ro?.disconnect();
      root.style.removeProperty("--demo-strip");
    };
  }, []);
  return strip;
}

/**
 * The clock as it is now, whoever changed it: a copy kept by the strip said "Pause the work" after a reset had set it
 * playing again (or the bridge had paused it), so its first press seemed to do nothing (the controls sweep).
 */
function useClock() {
  const key = useSyncExternalStore(onClock, () => `${clock.playing}|${clock.speed}`);
  const [playing, speed] = key.split("|");
  return { playing: playing === "true", speed: Number(speed) };
}

export function DemoStrip() {
  const strip = useStripInView();
  const session = useHost();
  // Whoever is signed in now: they may have signed in, or out, since the persona was chosen.
  const signedIn = getWorld().sessionUserId;
  const shown = [...PERSONAS.values()].find((p) => p.userId !== null && p.userId === signedIn)?.name ?? (signedIn ? session.persona : PERSONAS.get(session.persona)?.userId ? "signed-out" : session.persona);
  const { playing, speed } = useClock();
  const [sheet, setSheet] = useState(false);
  // A fresh world (a reset, from here or the academy's bridge; a new scenario or persona) closes the sheet: what it stood
  // over is gone, and a sheet left open over the new world held every press on the page (the controls sweep).
  const world = getStore();
  const [shownFor, setShownFor] = useState(world);
  if (shownFor !== world) {
    setShownFor(world);
    if (sheet) setSheet(false);
  }
  const togglePlay = () => setClock({ playing: !clock.playing });
  const nextSpeed = () => setClock({ speed: speed >= 8 ? 1 : speed * 2 });
  const persona = PERSONAS.get(shown)?.title ?? shown;
  const personaOptions = [...PERSONAS.values()].map((p) => (
    <option key={p.name} value={p.name}>
      {p.title}
    </option>
  ));
  const scenarioOptions = (
    <>
      {[...SCENARIOS.values()].map((s) => (
        <option key={s.name} value={s.name}>
          {s.title}
        </option>
      ))}
      {!SCENARIOS.has(session.scenario) && <option value={session.scenario}>{session.scenario}</option>}
    </>
  );
  const quiet = "min-h-touch shrink-0 whitespace-nowrap rounded-xs px-2 font-semibold underline underline-offset-2";
  const dark = "min-h-touch min-w-0 truncate rounded-xs bg-surface px-2 text-ink";
  return (
    // Not sticky: it scrolls away with the page, so it never sits over the console's own header. Beside a phone on its side
    // it starts after the rail, which runs the screen's full height.
    <div ref={strip} data-demo-chrome="" role="region" aria-label="Demo controls" className="border-b bg-ink text-sm text-surface rail:ml-rail">
      {/* A phone, a tablet and a phone on its side: one 44 px bar; the controls open in a sheet. */}
      <div className="flex min-h-touch items-center gap-3 pl-4 pr-1 lg:hidden">
        {/* On a phone "Demo" alone, so the person signed in reads whole rather than "Mara Ellison · …" (console-small 7). */}
        <strong className="shrink-0 font-semibold">
          Demo<span className="phone:hidden"> — mock data</span>
        </strong>
        <span className="min-w-0 flex-1 truncate text-surface/70">{persona}</span>
        <button type="button" aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(true)} className={cn(quiet, "flex items-center gap-1.5")}>
          <SlidersHorizontal aria-hidden className="size-4" />
          Change
        </button>
      </div>
      {/* A desktop: one row that never wraps; the selects give way first. */}
      <div className="hidden min-h-touch flex-nowrap items-center gap-4 px-4 py-1.5 lg:flex">
        <strong className="shrink-0 font-semibold">Demo — mock data</strong>
        <label className="flex min-w-0 shrink items-center gap-2">
          <span className="shrink-0 text-surface/70">Signed in as</span>
          <select value={shown} onChange={(e) => goto({ persona: e.target.value })} className={cn(dark, "max-w-64")}>
            {personaOptions}
          </select>
        </label>
        <label className="flex min-w-0 shrink items-center gap-2">
          <span className="shrink-0 text-surface/70">Scenario</span>
          <select value={session.scenario} onChange={(e) => goto({ scenario: e.target.value })} className={cn(dark, "max-w-80")}>
            {scenarioOptions}
          </select>
        </label>
        <span className="flex shrink-0 items-center gap-1">
          <button type="button" className={quiet} onClick={togglePlay}>
            {playing ? "Pause the work" : "Play the work"}
          </button>
          <button type="button" className={cn(quiet, "min-w-touch")} aria-label={`Speed: ${speed} times`} onClick={nextSpeed}>
            {speed}×
          </button>
        </span>
        {session.persona === "invited" && <span className="shrink-0 text-surface/70">Invitation code: {INVITATION_CODE}</span>}
        <button type="button" onClick={() => reset()} className={cn(quiet, "ml-auto")}>
          Reset the demo
        </button>
      </div>
      <Sheet open={sheet} onClose={() => setSheet(false)} title="Demo controls" description="Mock data: nothing here is real.">
        <div data-demo-chrome="" className="flex flex-col gap-4">
          <Field id="demo-persona" label="Signed in as">
            <Select id="demo-persona" value={shown} onChange={(e) => goto({ persona: e.target.value })}>
              {personaOptions}
            </Select>
          </Field>
          <Field id="demo-scenario" label="Scenario">
            <Select id="demo-scenario" value={session.scenario} onChange={(e) => goto({ scenario: e.target.value })}>
              {scenarioOptions}
            </Select>
          </Field>
          {session.persona === "invited" && <p className="text-sm text-ink-body">Invitation code: {INVITATION_CODE}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={togglePlay}>
              {playing ? "Pause the work" : "Play the work"}
            </Button>
            <Button variant="secondary" aria-label={`Speed: ${speed} times`} onClick={nextSpeed}>
              {`Speed ${speed}×`}
            </Button>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setSheet(false);
              reset();
            }}
          >
            Reset the demo
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

export function DeviceSheet() {
  const req = useDeviceRequest();
  if (!req) return null;
  const registering = req.action === "register";
  return (
    // Not demo chrome: "your device" is part of every passkey lesson, so a step can point at it and choose on it.
    <div data-demo-device="" className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="demo-device-title" className="flex w-full max-w-form flex-col gap-4 rounded-md bg-surface p-6 text-ink shadow-raised">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Your device</p>
        <h2 id="demo-device-title" className="text-xl font-semibold">
          {registering ? "Create a passkey for endgame.example?" : "Sign in to endgame.example with a passkey?"}
        </h2>
        <p className="text-ink-body">
          {registering ? `A passkey for ${req.account ?? "this account"} will be saved on this device.` : "Choose the passkey to use. This stands in for your phone or laptop's own prompt."}
        </p>
        {registering ? (
          <Button onClick={() => req.resolve(req.choices[0]?.id ?? "ok")}>Save the passkey</Button>
        ) : req.choices.length === 0 ? (
          <p className="rounded-xs bg-attention-tint px-3 py-2 text-sm text-attention-text">This device holds no passkey for Endgame.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {req.choices.map((c) => (
              <li key={c.id}>
                <Button variant="secondary" className="w-full justify-start" onClick={() => req.resolve(c.id)}>
                  {c.label}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="quiet" onClick={() => req.resolve(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
