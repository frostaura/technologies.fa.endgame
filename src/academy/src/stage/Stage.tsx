import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Flow } from "../content/types.ts";
import type { ScriptStep, StepScript } from "../content/scripts.ts";
import type { BridgeState } from "../bridge/bridge.ts";
import { plan, planExplore, stepOf } from "../bridge/player.ts";
import { codeAddress, mediaOf } from "./media.ts";
import { DemoFrame, FrameChrome, type FrameRequest } from "./DemoFrame.tsx";
import { Terminal } from "./Terminal.tsx";
import { RequestPanel } from "./RequestPanel.tsx";
import { EmailCard } from "./EmailCard.tsx";
import { CodePanel } from "./CodePanel.tsx";
import { Facts } from "./Facts.tsx";
import { chooseConsole, deskPlan, DESK_MOST, fitFrame, PHONE_MOST, PLAYER, TABLET_MOST, type Arrangement, type FrameFit } from "./geometry.ts";
import { Inline } from "../components/Inline.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { shotFor } from "../lib/data.ts";
import { ui } from "../components/ui.ts";
import type { ConsoleSize } from "../theme/tokens.ts";

/** Said once a visit, the first time the live console cannot be reached. */
let toldUnavailable = false;
/** A phone on its side: the learner chose to see the small console anyway, for this visit. */
let shownSideways = false;

/** A branch from "What else can happen" being played instead of the flow's own steps. */
export interface Branch {
  title: string;
  step: number;
  total: number;
  onStep: (n: number) => void;
  onClose: () => void;
}

/**
 * How the player is laid out: `desk`, the frame beside a side column with everything in view;
 * `stack`, a laptop window too small for that at 0.8 — the laptop's console across the page, a
 * one-line title over it, the steps under it and the caption and controls in a bar fixed to the
 * window's foot; `tablet`, a tablet held upright, the phone's console beside its caption with the
 * steps under it; `phone`, a phone held upright, the phone frame as the hero; `landscape`, a phone
 * on its side, the frame the whole height with a slim strip of controls beside it.
 */
export type PlayerMode = "desk" | "stack" | "tablet" | "phone" | "landscape";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const EXPAND = "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5";
const CLOSE = "M6 6l12 12M18 6 6 18";
const SHRINK = "M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5";

/** An element's content box: its size less its padding. */
function inside(el: HTMLElement): { width: number; height: number } {
  const s = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  return { width: el.clientWidth - px(s.paddingLeft) - px(s.paddingRight), height: el.clientHeight - px(s.paddingTop) - px(s.paddingBottom) };
}

/** What the stage tells the page about itself: whether the live console is up, and whether this step can be handed over. */
export interface StageStatus {
  frame: BridgeState;
  /** The step is the live console (so "Try it yourself" applies). */
  live: boolean;
  /** The step has something to play again. */
  replayable: boolean;
  /** A phone's console sits beside its caption, with the steps under the caption (`aside`): the page then lists them nowhere else. */
  beside?: boolean;
}

export function Stage({ flow, script, active, run, interactive, onTry, onBack, branch, nav, extra, aside, mode, device, big = false, onBig, stepText, onStatus, reserve = 0, captured = (n) => shotFor(flow.id, n) }: {
  flow: Flow;
  script: StepScript | undefined;
  active: number;
  /** Bumped by "Show me again". */
  run: number;
  interactive: boolean;
  onTry: () => void;
  /** Ends "Try it yourself": the console goes back to the lesson's step. */
  onBack: () => void;
  branch?: Branch;
  /**
   * Previous, the step bar, the actions and Next: beside the caption in the bar under a laptop's
   * console, under the caption beside a phone's on a wide window, in the larger console's foot.
   * `labels` says whether the row has the room for the actions' words.
   */
  nav?: (labels: boolean) => ReactNode;
  /** Another control for the bar under a laptop's console when the steps are under the frame: "Steps". */
  extra?: ReactNode;
  /** Beside a phone's console, under its caption: the steps, so the column by the frame is never an empty strip. */
  aside?: ReactNode;
  mode: PlayerMode;
  /** Which fixed console this flow is taught on. */
  device: ConsoleSize;
  /** The larger console (phone): the stage over the whole screen, with a visible close. */
  big?: boolean;
  onBig?: (on: boolean) => void;
  /** The flow's own words for this step: the caption on a phone, where the steps are not beside the frame. */
  stepText?: ReactNode;
  onStatus?: (s: StageStatus) => void;
  /** On a phone or tablet held upright: the height kept free under the frame for the controls fixed to the bottom edge. */
  reserve?: number;
  /** The image captured for a step (`make academy-shots`), shown when the live console cannot load. */
  captured?: (n: number) => string | undefined;
}) {
  const [frameState, setFrameState] = useState<BridgeState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [notice] = useState(() => !toldUnavailable);
  const [route, setRoute] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  /** The caption under a laptop's console is cut at two lines: where it is, "More" opens it in full. */
  const captionRef = useRef<HTMLParagraphElement>(null);
  const [clipped, setClipped] = useState(false);
  const media = mediaOf(flow, script, active);
  const usesFrame = useMemo(() => flow.steps.some((s) => mediaOf(flow, script, s.n) === "demo"), [flow, script]);
  const played = useRef(0);
  const lastRun = useRef(run);
  // A variation swaps the script being played: the console then starts again from its start.
  const lastScript = useRef(script);
  const [request, setRequest] = useState<FrameRequest | null>(null);
  const step: ScriptStep | undefined = stepOf(script, active);
  const marker = branch ? branch.step : active;

  // A real full screen, at every width that has the controls to go with it (the phone's larger
  // console is the page's own sheet, `big`). Escape leaves either.
  const root = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const canFull = !big && !onBig && !!nav && typeof document !== "undefined" && !!document.fullscreenEnabled;
  useEffect(() => {
    const on = () => setFull(!!root.current && document.fullscreenElement === root.current);
    // The browser leaves full screen on Escape itself; a key sent by a script or an assistive tool is heard here too.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && root.current && document.fullscreenElement === root.current) void document.exitFullscreen();
    };
    document.addEventListener("fullscreenchange", on);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    if (!big || !onBig) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBig(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [big, onBig]);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen().catch(() => undefined);
  }, []);

  // The frame's size and which console it draws: the space the stage is given, measured, and the
  // console that reads in it (`chooseConsole`: the laptop's at 0.8 or more, else the phone's).
  const slot = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const [choice, setChoice] = useState<{ fit: FrameFit; arrangement: Arrangement } | null>(null);
  const fit = choice?.fit ?? null;
  const beside = choice?.arrangement === "beside";
  // The laptop's console is always drawn over one bar: its caption beside the step controls.
  const laptop = device === "desk";
  const fill = mode === "desk" || mode === "landscape" || big || full;
  useLayoutEffect(() => {
    const el = slot.current;
    const box = root.current;
    if (!el || !box) return;
    const measure = () => {
      // A branch from "What else can happen" is named in the caption, never in a band over the frame:
      // the frame keeps its size whatever plays in it.
      const gap = 10;
      if (laptop) {
        // In full screen, the largest console the screen holds over its bar; else the size the window
        // alone gives it (`deskPlan`): under the site's header and over the bar, the page never
        // scrolled to make room, and the same frame on every lesson at this window size.
        const r = inside(box);
        const bar = PLAYER.bar + PLAYER.barGap;
        // Full screen draws it without its address bar, and with the least gutter, so the console takes as
        // much of the screen as its shape allows over the bar (visual review 8, frame #15: it grew 6 % at 1920).
        const next = full
          ? { fit: fitFrame({ width: r.width, height: r.height - bar }, "desk", DESK_MOST, 0.05, true), arrangement: "stacked" as const }
          : mode !== "desk" && mode !== "stack"
          ? chooseConsole({ width: r.width, height: r.height, caption: 0, nav: bar }, "desk")
          : { fit: deskPlan({ width: document.documentElement.clientWidth, height: window.innerHeight }).fit, arrangement: "stacked" as const };
        setChoice((was) => (was && was.fit.width === next.fit.width && was.fit.height === next.fit.height && was.fit.device === next.fit.device ? was : next));
        return;
      }
      const nav = navRef.current ? navRef.current.getBoundingClientRect().height + gap : 0;
      // The caption strip's own height: fixed by its class (`h-caption-sm`, `4xl:h-caption`), so the same whatever the step.
      const caption = mode === "landscape" && !big ? 0 : (mode !== "phone" && window.matchMedia("(min-width: 2000px)").matches ? 76 : 60) + gap;
      let space: { width: number; height: number; caption: number; nav: number };
      if (fill) {
        // The stage's own box less its padding (the larger console's gutters, full screen's) and,
        // over the larger console, its row with the title and Close: the frame never runs past the
        // window's edge.
        const r = inside(box);
        const head = headRef.current ? headRef.current.getBoundingClientRect().height + 8 : 0;
        space = { width: r.width, height: r.height - head, caption, nav };
      } else {
        // On a phone or tablet held upright the frame takes the height the screen leaves it: the
        // window, less what is above it and the controls fixed to the bottom edge. The width is the
        // stage's own, never the frame's slot: the slot is as wide as the frame when it sits beside
        // its caption, and measuring it chose the other layout on the next pass (at 768 the frame
        // flipped between beside and under its caption by lesson and on every branch).
        const r = el.getBoundingClientRect();
        const top = r.top + window.scrollY;
        const height = Math.max((mode === "tablet" ? 360 : 300) + caption, window.innerHeight - top - reserve - 8);
        space = { width: inside(box).width, height, caption, nav: 0 };
      }
      // A phone on its side draws the phone's console, its words in the page's strip beside it.
      // Beside a laptop window's column of steps, a phone's console keeps its caption under it: a card
      // beside it left a dead middle column under the caption (visual review 6, frame #16).
      const next = mode === "landscape" && !big ? { ...chooseConsole({ ...space, caption: 0 }, "phone"), arrangement: "stacked" as const }
        : mode === "desk" && !full ? { fit: fitFrame({ width: space.width, height: space.height - space.caption - space.nav }, "phone", PHONE_MOST), arrangement: "stacked" as const }
          : chooseConsole(space, device, 0.05, mode === "tablet" ? TABLET_MOST : PHONE_MOST);
      setChoice((was) => (was && was.arrangement === next.arrangement && was.fit.width === next.fit.width && was.fit.height === next.fit.height && was.fit.device === next.fit.device ? was : next));
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(box);
    // What is above the frame (a title that wraps once its typeface arrives) moves it without
    // resizing it: the page's own size changing says so.
    ro?.observe(document.body);
    void document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [device, laptop, fill, full, big, mode, reserve]);

  // The console the frame draws now: when it changes (the window grew past the size where the
  // laptop's reads), the lesson is played again on it from the start.
  const drawn = fit?.device;
  const lastDrawn = useRef<string | undefined>(undefined);
  // Whether this step's subject is missing from the phone's console (a laptop's control).
  const [laptopOnly, setLaptopOnly] = useState<string | null>(null);
  const requestKey = useRef("");
  /** The lesson, branch and step the request now playing is for. */
  const requestStep = useRef("");
  const stepId = `${flow.id}/${branch?.title ?? ""}/${active}`;
  /**
   * A step whose actions could not be done on the laptop's console (a branch that stalled on
   * "Adding…", frame #4) is played again from the lesson's start, once: the console recovers to the
   * step's state rather than stand still under its caption.
   */
  const [retry, setRetry] = useState(0);
  const lastRetry = useRef(0);
  const retried = useRef(new Set<string>());

  useEffect(() => {
    if (!usesFrame || !drawn) return;
    // A step drawn over the console (an e-mail, a request): the step before's ring and number come off the console under
    // it, so a "5" never stands registered behind step 6 (frame F22), nor greets the learner who takes the console over.
    if (media !== "demo") {
      if (played.current) setRequest({ key: `clear:${stepId}:${run}`, ops: [{ op: "highlight", args: {}, catchUp: false }] });
      return;
    }
    const redrawn = lastDrawn.current !== undefined && lastDrawn.current !== drawn;
    if (redrawn) played.current = 0;
    lastDrawn.current = drawn;
    const replay = lastRun.current !== run || lastScript.current !== script || redrawn || lastRetry.current !== retry;
    lastRetry.current = retry;
    lastRun.current = run;
    lastScript.current = script;
    const ops = script ? plan(script, played.current, active, replay) : played.current ? [] : planExplore(flow.startRoute ?? "/");
    played.current = active;
    // A spotlight carries the step's number for its ring, and never its words: those are set in the
    // strip under the frame, so nothing is written over the console.
    const spot = (args: Record<string, unknown>) => Object.fromEntries(Object.entries({ ...args, marker }).filter(([k]) => k !== "note"));
    const key = `${stepId}:${run}:${attempt}:${drawn}:${retry}`;
    requestKey.current = key;
    requestStep.current = stepId;
    // The step's own actions carry its number too: the demo rings where they play at once, so the
    // number is on screen from the moment Next is pressed, not only once the motion is over.
    if (ops.length) setRequest({ key, ops: ops.map((o) => (o.op === "highlight" && !o.catchUp ? { ...o, args: spot(o.args) } : o.op === "act" && !o.catchUp ? { ...o, args: { ...o.args, marker } } : o)) });
    // The step's words are read again from their start.
    setExpanded(false);
  }, [active, run, media, usesFrame, script, flow, marker, attempt, drawn, retry, stepId]);

  const onPlayed = useCallback((key: string, r: { found: boolean; failed: boolean }) => {
    if (key !== requestKey.current) return;
    // The step itself, whatever the retries: a step is recovered once, never in a loop.
    const step = requestStep.current;
    if (r.failed && drawn === "desk" && !retried.current.has(step)) {
      retried.current.add(step);
      setRetry((n) => n + 1);
      return;
    }
    setLaptopOnly(!r.found || r.failed ? key : null);
  }, [drawn]);

  const unavailable = frameState === "unavailable";
  useEffect(() => {
    if (unavailable) toldUnavailable = true;
  }, [unavailable]);
  const showFrame = usesFrame && media === "demo" && !unavailable;
  const replayable = media === "terminal" || media === "code" || (media === "demo" && !!script);
  const railed = !!aside && beside && !full;
  useEffect(() => {
    onStatus?.({ frame: frameState, live: showFrame, replayable, beside: railed });
  }, [frameState, showFrame, replayable, onStatus, railed]);

  const highlightNote = step?.kind === "demo" ? step.highlight?.note : undefined;
  const note = step?.note ?? highlightNote;
  const capturedFile = captured(active);
  // A captured picture is the laptop's console: it stands in only in a frame of the laptop's shape.
  // In the phone's frame it would be a slice of a desktop, so the flow's facts stand in instead.
  const shot = step?.kind === "image" ? { file: step.file, alt: step.alt } : step?.kind === "demo" && fit?.device !== "phone" ? (step.shot ?? (capturedFile ? { file: capturedFile, alt: note ?? flow.title } : undefined)) : undefined;

  // One caption, in one strip under the frame at every size, never over the console: the step's
  // number (the same number the ring carries), then what to look at. On a phone the flow's own words
  // for the step lead, since the steps are not beside the frame; the note follows when opened.
  // A phone's console in a strip of two lines: on a phone, and beside a laptop window's column of steps.
  const phoneWords = mode === "phone" || mode === "landscape" || (mode === "desk" && !laptop && !full);
  const lead: ReactNode = unavailable && notice && media === "demo"
    ? "The live console could not be loaded here, so this step shows its picture and its words."
    : interactive
      ? null
      : phoneWords && !branch
        ? (note ? <Inline text={note} self={flow.id} /> : stepText ?? null)
        : note
          ? <Inline text={note} self={flow.id} />
          : showFrame && !script
            ? "This is the screen the flow starts on. Try it yourself to explore."
            : stepText ?? null;
  const more = phoneWords && branch ? <span className="font-semibold text-ink">What else can happen: {branch.title}</span> : phoneWords && note && stepText ? stepText : null;
  // On the phone's console a step can name a laptop's control: the strip says so, rather than leave a picture with nothing ringed.
  const elsewhere = laptopOnly !== null && laptopOnly === request?.key && fit?.device === "phone" && media === "demo" && !interactive && !unavailable;

  // A hosted app draws its own address bar inside the console (with its way back to Endgame): the
  // frame's bar then names no address of its own, so the two never read as two browsers stacked.
  const hosted = media === "demo" && !!route?.startsWith("/__app/");
  const address = hosted ? undefined : media === "demo" ? `endgame${route ?? ""}`
    : step?.kind === "terminal" ? `terminal · ${step.cwd ?? "technologies.fa.endgame"}`
      : step?.kind === "request" ? `request · ${step.method} ${step.path}`
        : step?.kind === "email" ? `inbox · ${step.to}`
          : step?.kind === "code" ? codeAddress(step)
            : step?.kind === "image" ? "picture" : "about this flow";

  // Playing a branch from "What else can happen": the caption names it (in the attention colour,
  // before the step's words), with a way back to the flow's steps beside it. Nothing is added over
  // or around the frame, so the frame keeps its size and place.
  // On a phone the strip has two short lines: the step's words lead, and "More" names the branch.
  // A branch is named in the ink, not the error colour: most branches are not refusals ("Nothing measured yet").
  // On a phone the strip's two lines are short: the branch is named by a word, its title in "Read step" (academy #16).
  // On a phone the branch is a small tag before the step's words, never a run of words that eats the strip's two short lines (frame #18).
  const branchTag = branch && !beside ? (phoneWords ? <span className="mr-1.5 inline-block rounded-xs bg-attention-tint px-1.5 text-xs font-semibold leading-snug text-attention-text">What else</span> : <span className="font-semibold text-ink">{`${branch.title} · `}</span>) : null;
  const leave = branch ? (
    <button type="button" onClick={branch.onClose} className={`${ui.icon} -my-2 shrink-0`} aria-label="Back to the steps" data-testid="branch-close">
      <Icon d={CLOSE} />
    </button>
  ) : null;

  const frame = fit && (
    <FrameChrome fit={fit} address={address} status={media === "demo" ? (interactive ? "You're driving" : "Live") : undefined} busy={busy} on={frameState === "ready"} accent={interactive} align={(mode === "desk" || mode === "stack") && !full ? "start" : "center"}>
      {usesFrame && !unavailable && (
        // Kept drawn at its full size under any other kind of step, so the console never reflows.
        <div className={`absolute inset-0 ${showFrame ? "" : "invisible"}`} aria-hidden={!showFrame || undefined}>
          <DemoFrame key={`${attempt}:${fit.device}`} request={request} interactive={interactive} onState={setFrameState} onTry={onTry} name={`Live demo console: ${flow.title}`} fit={fit} onRoute={setRoute} onBusy={setBusy} onPlayed={onPlayed} />
        </div>
      )}
      {step?.kind === "terminal" && <Terminal key={`${active}-${run}`} step={step} scale={fit.scale} />}
      {step?.kind === "request" && <RequestPanel step={step} wide={fit.device === "desk"} scale={fit.scale} />}
      {step?.kind === "email" && <EmailCard step={step} scale={fit.scale} />}
      {step?.kind === "code" && <CodePanel key={`${active}-${run}`} step={step} scale={fit.scale} />}
      {shot && (media === "image" || (media === "demo" && unavailable)) && (
        <figure className="absolute inset-0 bg-surface">
          <img src={`./shots/${shot.file}`} alt={shot.alt} className="h-full w-full object-cover object-top" />
        </figure>
      )}
      {(media === "facts" || (media === "demo" && unavailable && !shot)) && <Facts flow={flow} />}
      {media === "demo" && unavailable && (
        <button type="button" onClick={() => { setFrameState("loading"); setAttempt((n) => n + 1); played.current = 0; }} className={`${ui.small} absolute bottom-3 right-3 bg-surface shadow-card`}>Try again</button>
      )}
    </FrameChrome>
  );

  const fullButton = (onBig && !big) || canFull ? (
    <button
      type="button"
      onClick={() => (onBig ? onBig(true) : toggleFull())}
      className={`${ui.icon} ${laptop ? "" : "-my-2 -mr-2"} self-center`}
      aria-label={onBig ? "Larger console" : full ? "Leave full screen" : "Full screen"}
    >
      <Icon d={full ? SHRINK : EXPAND} />
    </button>
  ) : null;

  // The step's words in full, from "More": the branch it belongs to, the caption, then — once, and only
  // where the caption is the ring's note rather than the step's own words — the flow's words for the step.
  const captionSheet = (
    <Sheet open={expanded} onClose={() => setExpanded(false)} title={branch ? branch.title : `Step ${marker}`}>
      {expanded && (
        <div className="mt-3 space-y-3 text-base leading-relaxed text-ink" data-testid="caption-more">
          {branch && <p className="text-sm font-semibold text-ink-muted">What else can happen</p>}
          {lead && <p>{lead}</p>}
          {note && stepText && !branch && <p className="border-t pt-3 text-ink-body">{stepText}</p>}
        </div>
      )}
    </Sheet>
  );
  /**
   * Beside the column, the caption under a laptop's console may use the height the frame leaves: as
   * many lines as that holds, never cut at two with room to spare (frame #25, academy #4). The bar is
   * as tall as its words, never stretched round one line (academy #21: 165 px for one line at 2560).
   */
  const barRef = useRef<HTMLDivElement>(null);
  const [captionLines, setCaptionLines] = useState(2);
  useLayoutEffect(() => {
    const el = barRef.current?.parentElement;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const line = parseFloat(getComputedStyle(captionRef.current ?? el).lineHeight) || 20;
      setCaptionLines(Math.max(2, Math.floor((el.clientHeight - 16) / line)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit?.width, mode, full, interactive]);
  useLayoutEffect(() => {
    const el = captionRef.current;
    if (!el) return;
    const measure = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  });

  // Laptop only: the step's subject is a laptop's control the phone's console does not have.
  const laptopChip = elsewhere ? <span className={`${ui.chip} mr-1.5 align-middle`} data-testid="laptop-only">On a laptop</span> : null;
  const markerDot = <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-ink" aria-hidden="true">{marker}</span>;

  // A phone on its side draws the phone's console at about half its size: too small to read. The
  // learner is asked to hold the phone upright, and can still see it here if they choose.
  const [sideways, setSideways] = useState(shownSideways);
  const turnUpright = mode === "landscape" && !big && !sideways && media === "demo" && !unavailable;

  if (laptop && fit) {
    // The laptop's console, over one bar: the step's number and caption on two lines, then the
    // step controls in one group beside it — under the frame and as wide as it, so the caption and
    // the controls always follow the frame's bottom edge. With the steps under the frame (`stack`),
    // the bar is fixed to the window's foot, like a phone's.
    const stacked = mode === "stack" && !full;
    const room = fit.width - (extra ? 96 : 0);
    // Beside the steps column (`desk`), the bar fills the height under the frame; elsewhere it is one row.
    const grows = mode === "desk" && !full;
    const bar = (
      <div
        ref={barRef}
        className={`flex min-w-0 items-center gap-3 rounded-md border bg-surface px-3 ${grows ? "min-h-bar py-2" : "h-bar"} ${interactive ? "border-primary bg-primary-tint" : ""}`}
        data-testid="caption-strip"
        data-arrangement="bar"
        data-print="hide"
      >
        {interactive ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <p className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug text-ink" aria-live="polite" data-testid="caption">
              <span className="font-semibold">You're driving.</span> Nothing you do here is kept.
            </p>
            {/* The one way back, outlined: Next stays the bar's one primary (academy #10). */}
            <button type="button" onClick={onBack} className={`${ui.small} shrink-0 bg-surface`}>Back to the lesson</button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {leave}
            {markerDot}
            <p ref={captionRef} className="min-w-0 flex-1 overflow-hidden text-balance text-sm leading-snug text-ink 4xl:text-base" style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: grows ? captionLines : 2 }} aria-live="polite" data-testid="caption">{branchTag}{lead}</p>
            {/* Cut at two lines: the rest is a press away, never lost (academy review 5, #2). */}
            {clipped && (
              <button type="button" onClick={() => setExpanded(true)} aria-haspopup="dialog" className="-my-2 inline-flex min-h-touch shrink-0 items-center whitespace-nowrap px-1 text-sm font-medium text-primary-link" data-testid="caption-more-button">
                Read step
              </button>
            )}
          </div>
        )}
        {fullButton}
        {extra}
        {nav && (
          <>
            <span className="h-8 w-px shrink-0 bg-border" aria-hidden="true" />
            <div className="shrink-0">{nav(room >= 1100)}</div>
          </>
        )}
        {captionSheet}
      </div>
    );
    // Beside the steps and with the steps under it alike, the frame starts at the page's left edge.
    const left = (mode === "desk" || mode === "stack") && !full;
    return (
      <div
        ref={root}
        className={full ? "flex h-full flex-col items-center justify-center gap-2 bg-surface p-2" : `flex min-h-0 flex-col gap-2 ${mode === "desk" ? "h-full" : ""}`}
        data-testid="stage"
        data-mode={mode}
        data-full={full || undefined}
        data-console="desk"
      >
        <div ref={slot} className={`relative shrink-0 ${left ? "" : "mx-auto"}`} style={{ width: `${fit.width}px`, height: `${fit.height}px`, maxWidth: "100%" }} data-testid="stage-media">
          {frame}
        </div>
        {/* With the steps under the frame, the bar is held at the window's foot while the player is in
            view (a window too short for frame and bar) and goes with the player when it is scrolled
            away, so it never stands over the steps it no longer drives. */}
        <div className={`${grows ? "min-h-0 flex-1" : "shrink-0"} ${left ? "" : "mx-auto"} ${stacked ? "sticky bottom-0 z-30 bg-surface" : ""}`} style={{ width: `${fit.width}px`, maxWidth: "100%" }} data-testid="stage-bar">{bar}</div>
      </div>
    );
  }

  // The caption: under the frame on one fixed height (two lines; three where the frame leaves room
  // at 2000 and wider), its words balanced; or, beside a phone's console, a card in the column next to it.
  // Over the steps listed beside the frame (a tablet), the card is not headed "Step n" as well: the list under it already
  // outlines that step (academy #25). Its number stays on its words, as the ring's does; a branch is still named.
  const headed = !!branch || !railed;
  const stripSize = beside
    ? "w-full"
    : phoneWords
      ? "h-caption-sm w-full"
      : "h-caption-sm 4xl:h-caption";
  const strip = (
    <div
      className={`flex shrink-0 rounded-md border bg-surface ${beside ? "flex-col gap-3 p-5" : "items-center gap-3 px-3 py-2"} ${stripSize} ${interactive ? "border-primary bg-primary-tint" : ""}`}
      style={fit && !phoneWords && !beside ? { width: `${fit.width}px`, maxWidth: "100%" } : undefined}
      data-testid="caption-strip"
      data-arrangement={beside ? "beside" : "under"}
      data-print="hide"
    >
      {interactive ? (
        <div className={`flex min-w-0 flex-1 ${beside ? "flex-col items-start gap-3" : "items-center gap-3"}`}>
          <p className="min-w-0 flex-1 text-sm leading-snug text-ink" aria-live="polite" data-testid="caption">
            <span className="font-semibold">You're driving.</span>{" "}
            {phoneWords ? "Nothing here is kept." : "Click around the console; nothing you do here is kept."}
          </p>
          <button type="button" onClick={onBack} className={`${ui.small} shrink-0 bg-surface ${phoneWords ? "px-3" : ""}`}>Back to the lesson</button>
        </div>
      ) : (
        <>
          {beside && headed && (
            // Beside the frame: the step's number and what is playing on one line, the close at its end, the words under them at the card's full width.
            <div className="flex min-w-0 items-center gap-2.5" data-testid="caption-head">
              {markerDot}
              <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-ink">{branch ? branch.title : `Step ${marker}`}</p>
              {leave}
            </div>
          )}
          <div className={`flex min-w-0 ${beside ? "items-start gap-3" : "flex-1 items-center gap-3"}`}>
            {!beside && leave}
            {(!beside || !headed) && markerDot}
            <div className="min-w-0 flex-1">
              <p
                className={`text-balance leading-snug text-ink ${beside ? "text-base" : "text-sm 4xl:text-base"} ${beside ? "" : phoneWords ? "line-clamp-2" : "line-clamp-2 4xl:line-clamp-3"}`}
                aria-live="polite"
                data-testid="caption"
              >
                {laptopChip}
                {branchTag}
                {lead}
              </p>
              {beside && more && <p className="mt-2 text-sm leading-snug text-ink-muted">{more}</p>}
              {beside && elsewhere && <p className="mt-2 text-sm text-ink-muted">This part of the step is on a laptop's screen; the phone's console shows the rest.</p>}
            </div>
            {/* The strip keeps its two lines: the step's words in full open in a sheet from the bottom edge,
                so nothing grows under the controls or pushes the frame away. On a phone the words take the
                strip's width and the opener is a slim chevron (frame #18: "Read step" left about 25 characters a line). */}
            {phoneWords && (lead || more) && (
              // Named "Read step", not "More": the phone's console has its own "More" tab just above it (academy #17).
              <button type="button" onClick={() => setExpanded(true)} aria-haspopup="dialog" aria-label="Read step" className="-my-2 -mr-1 inline-flex min-h-touch w-8 shrink-0 items-center justify-center text-primary-link" data-testid="caption-more-button">
                <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            )}
            {!beside && fullButton}
          </div>

        </>
      )}
      {phoneWords && captionSheet}
    </div>
  );

  return (
    <div
      ref={root}
      className={
        big
          ? "fixed inset-0 z-50 flex flex-col gap-2 overscroll-contain bg-surface px-3 pb-safe-b pt-safe-t"
          : `flex min-h-0 flex-col gap-2.5 ${fill ? "h-full" : ""} ${full ? "bg-surface p-4" : ""}`
      }
      data-testid="stage"
      data-mode={mode}
      data-big={big || undefined}
      data-full={full || undefined}
      data-console={fit?.device}
      role={big ? "dialog" : undefined}
      aria-modal={big || undefined}
      aria-label={big ? `Larger console: ${flow.title}` : undefined}
    >
      {big && (
        <div ref={headRef} className="flex shrink-0 items-center justify-between gap-3">
          {/* Which flow, and where in it: the larger console covers the page's own count (academy #15). */}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{flow.title}</p>
            <p className="text-xs tabular-nums text-ink-muted" data-testid="big-count">Step {marker} of {branch ? branch.total : flow.steps.length}</p>
          </div>
          <button type="button" onClick={() => onBig?.(false)} className={`${ui.quiet} shrink-0 px-4`} autoFocus>
            <Icon d={CLOSE} />
            Close
          </button>
        </div>
      )}
      <div className={beside ? `flex min-h-0 gap-6 ${fill ? "flex-1" : ""}` : "contents"}>
        {/* The larger console: the frame at its own height with its caption right under it — no band between
            them (academy #15) — and the controls at the foot of the sheet; the height the frame leaves is shared
            above it and above the controls, never one dead band under the caption (frame F20). */}
        <div ref={slot} className={`relative min-w-0 ${beside ? "shrink-0" : ""} ${fill && !beside && !big ? "min-h-0 flex-1" : ""} ${big && !beside ? "mt-auto" : ""}`} style={fit ? (beside ? { width: `${fit.width}px`, height: `${fit.height}px` } : !fill || big ? { height: `${fit.height}px` } : undefined) : undefined} data-testid="stage-media">
          {frame}
          {elsewhere && fit && (
            // A laptop's control the phone's console does not have: the frame says so over the console,
            // rather than show an unrelated screen with nothing ringed (frame #16).
            <div className="absolute inset-0 mx-auto flex flex-col items-center justify-center gap-3 rounded-xl border-4 border-ink bg-surface/95 p-5 text-center" style={{ width: `${fit.width}px` }} data-testid="laptop-only-screen">
              <svg viewBox="0 0 24 24" className="size-8 text-primary" aria-hidden="true"><path d="M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v9H4zM2 18h20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <p className="text-sm font-semibold text-ink">On a laptop's screen</p>
              <p className="text-sm leading-snug text-ink-body">This step shows a part of the console only a laptop's screen has. Open this flow on a laptop to watch it.</p>
            </div>
          )}
          {turnUpright && fit && (
            // Over the small console, in the phone's own frame: hold the phone upright, or see it here anyway.
            <div className="absolute inset-0 mx-auto flex flex-col items-center justify-center gap-3 rounded-xl border-4 border-ink bg-surface p-4 text-center" style={{ width: `${fit.width}px` }} data-testid="turn-upright">
              <svg viewBox="0 0 24 24" className="size-8 text-primary" aria-hidden="true"><path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm3 15h2M3 9a6 6 0 0 1 3-5M21 15a6 6 0 0 1-3 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <p className="text-sm font-semibold text-ink">Turn your phone upright</p>
              <p className="text-xs leading-snug text-ink-muted">The console is a phone's screen: on its side it is too small to read.</p>
              <button type="button" onClick={() => { shownSideways = true; setSideways(true); }} className={`${ui.small} px-3 text-xs`}>Show it here anyway</button>
            </div>
          )}
        </div>
        {/* Beside a phone's console, its caption in the column next to it; else under the frame. A phone on its side gives the frame the whole height: the step's words are in the strip beside it. */}
        {beside ? (
          <div className="flex min-w-0 flex-1 flex-col items-start gap-3" data-testid="beside-column">
            {strip}
            {fullButton && !interactive && (
              <button type="button" onClick={() => (onBig ? onBig(true) : toggleFull())} className={ui.small}>
                <Icon d={full ? SHRINK : EXPAND} />
                {onBig ? "Larger console" : full ? "Leave full screen" : "Full screen"}
              </button>
            )}
            {aside && !full && <div className="flex min-h-0 w-full flex-1 flex-col border-t pt-3">{aside}</div>}
          </div>
        ) : (mode !== "landscape" || big) && <div className={`flex shrink-0 ${mode === "desk" && !full ? "justify-start" : "justify-center"}`}>{strip}</div>}
      </div>
      {/* Under the frame and as wide as it (or as wide as the controls need), so the three line up. */}
      {nav && (
        <div ref={navRef} className={`w-full shrink-0 ${mode === "desk" && !full ? "" : "mx-auto"} ${big ? "mt-auto" : ""}`} style={fit && !big && !beside ? { maxWidth: `${Math.max(fit.width, 720)}px` } : undefined} data-print="hide">
          {nav(!big && (fit?.width ?? 0) >= 640)}
        </div>
      )}
    </div>
  );
}
