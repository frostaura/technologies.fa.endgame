import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { CLIENT_LEVELS, type Flow, type Step } from "../content/types.ts";
import { area as areaById, flow as flowById, isOperator, scripts, shotFor, track } from "../lib/data.ts";
import { ROLE_LABEL } from "../lib/labels.ts";
import { go, href } from "../lib/router.ts";
import { catalogue, progressStore, useProgress } from "../lib/progress.ts";
import { resumeStep, type FlowProgress } from "../progress/model.ts";
import { milestones, nextInPath, trackStats, type Milestone } from "../progress/derive.ts";
import { useReducedMotion } from "../lib/motion.ts";
import { useMedia, useSplit } from "../lib/media.ts";
import { LAPTOP_QUERY, SHORT_QUERY, type ConsoleSize } from "../theme/tokens.ts";
import { useSwipe } from "../lib/swipe.ts";
import { StepPager, type StageActions } from "../components/StepPager.tsx";
import { StepRail, type RailStep } from "../components/StepRail.tsx";
import { useDeskPlan } from "../stage/useDeskPlan.ts";
import { Crumbs } from "../components/PageHeader.tsx";
import { ui } from "../components/ui.ts";
import { INLINE_STYLE } from "../components/inlineStyle.ts";
import { Blocks } from "../components/Blocks.tsx";
import { Inline } from "../components/Inline.tsx";
import { ReachChip } from "../components/Chips.tsx";
import { sentence } from "../content/text.ts";
import { variationScript } from "../content/scripts.ts";
import { stepOf } from "../bridge/player.ts";
import { Stage, type PlayerMode, type StageStatus } from "../stage/Stage.tsx";
import { interruptConsoles } from "../bridge/bridge.ts";
import { DESK_MOST, fitFrame, PHONE_MOST, PLAYER } from "../stage/geometry.ts";
import type { StepScript } from "../content/scripts.ts";
import { Sheet } from "../components/Sheet.tsx";
import { DoneTick, DoneToggle } from "../components/DoneToggle.tsx";
import { Medal } from "../components/ProgressMarks.tsx";
import { mediaOf, whyOff, type Media } from "../stage/media.ts";
import { NotFound } from "./NotFound.tsx";

/** A flow id shown as words (not a link): the one id style (`INLINE_STYLE.id`), without the link's underline. */
const ID_WORDS = "whitespace-nowrap font-mono text-xs font-semibold text-primary-link";

/** How long a step must be on screen to count as seen: long enough to read that it is there, not a flick past. */
const SEEN_AFTER_MS = 800;
/** The caption strip under a phone's console beside the steps column, and its gap (`h-caption-sm`, `gap-2.5`). */
const PHONE_STRIP = 70;
/** The height of the controls fixed to the foot of a phone or tablet held upright (a 44 px row, its padding and edge). */
const PHONE_BAR = 64;

const MEDIA_LABEL: Record<Media, string> = {
  demo: "Live",
  terminal: "Terminal",
  request: "Request",
  email: "E-mail",
  image: "Screenshot",
  code: "Code",
  facts: "",
};

export function FlowPage({ id, step }: { id: string; step: number | null }) {
  const f = flowById(id);
  if (!f) return <NotFound />;
  // A grouped entry answers to each id inside it; show it under its own.
  return <FlowView key={f.id} flow={f} initialStep={step} />;
}

function FlowView({ flow: f, initialStep }: { flow: Flow; initialStep: number | null }) {
  const script = scripts[f.id];
  const total = f.steps.length;
  // The address is the one source of truth for the step: the highlighted card, "Step n of m", the
  // console and its caption all read it. Choosing a step, the arrow keys, scrolling the steps, Back
  // and Forward, and a pasted link all move the step by moving the address.
  // Opened with no step named: where the learner left it, if they began it and did not finish.
  const [resumedFrom] = useState(() => (initialStep === null ? resumeStep(progressStore.get().progress, f.id) : null));
  const active = Math.min(Math.max(initialStep ?? resumedFrom ?? 1, 1), Math.max(total, 1));
  const [resumeShown, setResumeShown] = useState(resumedFrom !== null);
  const split = useSplit();
  const short = useMedia(SHORT_QUERY);
  const narrow = useMedia("(max-width: 639px)");
  const wide = useMedia("(min-width: 1024px)");
  // A desktop or laptop window (1,100 px and wider) always gets the laptop's console, as large as the
  // window's height allows under the site's header, with the flow's title and its steps in the column
  // its width leaves beside it (`desk`) — one page at every laptop width (visual review 6, academy #4);
  // only a window about as wide as the frame puts the title over it and the steps under it (`stack`).
  const laptopWindow = useMedia(LAPTOP_QUERY);
  // One fixed console per device: a laptop's for a laptop window, a phone's for a phone either way
  // up and a tablet (narrower than 1,100) — and a phone's at every size for a flow about the phone itself.
  const device: ConsoleSize = script?.device ?? (laptopWindow ? "desk" : "phone");
  const plan = useDeskPlan();
  const mode: PlayerMode = short && !wide ? "landscape" : laptopWindow && device === "desk" ? (plan?.beside === false ? "stack" : "desk") : split ? "desk" : narrow ? "phone" : "tablet";
  const [stepsOpen, setStepsOpen] = useState(false);
  /** The column beside a laptop's console: where it is narrow (a 1,280 or 1,440 window), its words a size smaller. */
  const column = mode === "desk" && device === "desk" ? plan?.column ?? 0 : 0;
  const compact = column > 0 && column < 340;
  // A short laptop window (1,280 × 800): the console drawn at 0.8 or more with no address bar, and
  // beside it a rail with the title and the step being read, whole; every step a press away in "Steps"
  // (visual review 8, frame #16: at 0.67 beside a 320 px column the console's words were 8 px).
  const rail = column > 0 && !!plan?.rail;
  const tight = column > 0 && !!plan?.fit.bare;
  // The larger console (a phone): the stage over the whole screen, with a visible close.
  const [big, setBig] = useState(false);
  const [status, setStatus] = useState<StageStatus>({ frame: "loading", live: false, replayable: false });
  // "Done" is celebrated once the learner finishes here (or had finished before), never on arrival.
  const [doneAtOpen] = useState(() => !!progressStore.get().progress.flows[f.id]?.done);
  const [finishedHere, setFinishedHere] = useState(false);
  const pagerRef = useRef<HTMLDivElement>(null);
  const finishRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  /** The side column, which scrolls on its own beside the console on a wide screen. */
  const colRef = useRef<HTMLDivElement>(null);
  const [pagerH, setPagerH] = useState(0);
  /** The side column has been scrolled: its top then fades, so a card is never cut by a hard line. */
  const [scrolled, setScrolled] = useState(false);
  /** The side column has more below what it shows: "More below" says so over its foot. */
  const [colMore, setColMore] = useState(false);
  const measureMore = useCallback(() => {
    const col = colRef.current;
    setColMore(!!col && col.scrollTop + col.clientHeight < col.scrollHeight - 24);
  }, []);
  /**
   * On a wide screen the console's column is exactly as wide as the frame its height allows, from
   * the title's left edge, and the steps column takes the rest: no dead strip either side of the
   * frame, at any window size.
   */
  const [frameW, setFrameW] = useState<number | null>(null);
  const [run, setRun] = useState(0);
  // "Try it yourself" hands the console over on one step; any other step takes it back.
  const [interactiveAt, setInteractiveAt] = useState<number | null>(null);
  const interactive = interactiveAt === active;
  // A branch from "What else can happen" playing in the stage: which one, and its step.
  const [branch, setBranch] = useState<{ index: number; step: number } | null>(null);
  const branchRef = useRef<{ index: number; step: number; total: number } | null>(null);
  /** A branch's step, moved to: the step before's ring comes off before its caption changes (none when it stays). */
  const branchTo = useCallback((index: number, step: number) => {
    const b = branchRef.current;
    if (!b || b.index !== index || b.step !== step) interruptConsoles();
    setBranch({ index, step });
  }, []);
  useEffect(() => {
    branchRef.current = branch ? { ...branch, total: script?.variations?.[branch.index]?.steps.length ?? 1 } : null;
  }, [branch, script]);
  // Another step of a branch takes the console back, as another step of the flow does.
  const branchStep = branch ? `${branch.index}:${branch.step}` : null;
  const [triedIn, setTriedIn] = useState(branchStep);
  if (triedIn !== branchStep) {
    setTriedIn(branchStep);
    if (branchStep) setInteractiveAt(null);
  }
  useEffect(() => {
    const col = colRef.current;
    if (!col || typeof ResizeObserver === "undefined") return;
    measureMore();
    const ro = new ResizeObserver(measureMore);
    ro.observe(col);
    for (const child of col.children) ro.observe(child);
    return () => ro.disconnect();
  }, [measureMore, mode, total, active, branch]);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  const reduced = useReducedMotion();
  const progress = useProgress();
  /** Set while the column scrolls itself (to a chosen step): the reading line then moves nothing. */
  const scrolling = useRef(false);
  /** The step the reader scrolled to: already in place, so the column does not scroll to it again. */
  const scrolledTo = useRef<number | null>(null);
  const landed = useRef(false);
  const operator = isOperator(f);
  const desk = mode === "desk";

  const stepAddress = useCallback((n: number) => `/flow/${f.id}/step/${n}`, [f.id]);

  /**
   * Where the page rests while a lesson plays: its top, at every size. The player never scrolls the
   * window to make room (visual review 5, frame #2: the header vanished, then was sliced): the
   * layout fits the title, the frame and its bar under the site's header instead (`stackPlan`).
   */
  const playTop = useCallback(() => 0, []);

  // An address with no step names the first; it is written out, so the step can be linked to.
  useEffect(() => {
    if (total && initialStep !== active) go(stepAddress(active), { replace: true });
  }, [active, initialStep, stepAddress, total]);

  // A step shown for a moment is seen (and the last step makes the flow done); a step flicked past is not.
  useEffect(() => {
    if (!total) return;
    const t = window.setTimeout(() => progressStore.view(f.id, active, total), SEEN_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [active, f.id, total]);

  // The offer to start again stands until the learner moves off the step they came back to.
  if (resumeShown && resumedFrom !== null && active !== resumedFrom) setResumeShown(false);

  // The pager's height, so the larger console stops above it at any text size.
  useEffect(() => {
    const el = pagerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setPagerH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, total]);

  // On a phone or tablet the controls are fixed to the bottom edge: the room for them is the footer's own (`--pager-room`,
  // read by the Shell's footer), so the page ends on the grey footer, never on a white band under it (academy 8 #27).
  useEffect(() => {
    if (mode !== "phone" && mode !== "tablet") return;
    const root = document.documentElement;
    root.style.setProperty("--pager-room", `${pagerH}px`);
    return () => {
      root.style.removeProperty("--pager-room");
    };
  }, [mode, pagerH]);

  /** Where, inside the side column, a step sits to be "the one being read". */
  const readingLine = useCallback(() => Math.round((colRef.current?.clientHeight ?? window.innerHeight) * 0.3), []);

  const scrollToStep = useCallback(
    (n: number, smooth: boolean) => {
      const el = refs.current[n - 1];
      const col = colRef.current;
      if (!el) return;
      if (desk && col) {
        // Landed on a step's edge, never a half line (frame #22): from the column's top while the step
        // shows whole there, else with the step before it whole above it, else from its own top.
        const at = (x: Element) => col.scrollTop + x.getBoundingClientRect().top - col.getBoundingClientRect().top;
        const end = at(el) + el.getBoundingClientRect().height;
        const before = el.previousElementSibling;
        const top = end <= col.clientHeight - 24 ? 0 : before && end - at(before) <= col.clientHeight - 24 ? at(before) - 8 : at(el) - 8;
        col.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
      }
      // On a phone the console is on top of the page and the steps under it: the step's words ride in the bar, so nothing scrolls.
    },
    [desk],
  );

  // The step the address names is the one in view: unless the reader scrolled it there, the column
  // brings it to the reading line — at once when the page opens on it, smoothly after.
  useEffect(() => {
    if (!total) return;
    if (scrolledTo.current === active) {
      scrolledTo.current = null;
      return;
    }
    scrolledTo.current = null;
    const first = !landed.current;
    landed.current = true;
    scrolling.current = true;
    const col = colRef.current;
    // A flow opened from a page left scrolled starts at the top; one already there is not moved.
    if (first && window.scrollY !== 0) window.scrollTo({ top: playTop(), behavior: "auto" });
    if (first && active <= 1) col?.scrollTo({ top: 0, behavior: "auto" });
    else scrollToStep(active, !first && !reduced);
    // Web fonts can reflow the steps after the first scroll; land again once they are in.
    if (first && active > 1) void document.fonts?.ready.then(() => scrollToStep(active, false));
    // The reading line moves nothing until the column has come to rest on the step: a smooth
    // scroll takes as long as it takes, so rest is measured, not timed.
    const at = () => col?.scrollTop ?? window.scrollY;
    let last = at();
    let still = 0;
    const started = Date.now();
    const watch = window.setInterval(() => {
      if (at() === last) still += 1;
      else {
        last = at();
        still = 0;
      }
      if ((still >= 3 && Date.now() - started > 300) || Date.now() - started > 6000) {
        window.clearInterval(watch);
        scrolling.current = false;
      }
    }, 80);
    return () => {
      window.clearInterval(watch);
      scrolling.current = false;
    };
  }, [active, total, reduced, scrollToStep, playTop]);

  // Scrolling the side column moves the step: the first step crossing its reading line is the one in the address.
  useEffect(() => {
    const col = colRef.current;
    if (!total || !desk || !col || typeof IntersectionObserver === "undefined") return;
    let io: IntersectionObserver | null = null;
    const crossing = new Set<number>();
    const observe = () => {
      io?.disconnect();
      crossing.clear();
      const line = readingLine();
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            const n = Number((e.target as HTMLElement).dataset.step);
            if (e.isIntersecting) crossing.add(n);
            else crossing.delete(n);
          }
          if (scrolling.current || !crossing.size) return;
          const n = Math.min(...crossing);
          if (window.location.hash === href(stepAddress(n))) return;
          scrolledTo.current = n;
          interruptConsoles();
          go(stepAddress(n), { replace: true });
        },
        { root: col, rootMargin: `-${line}px 0px -${Math.max(0, col.clientHeight - line - 48)}px 0px` },
      );
      refs.current.forEach((el) => el && io?.observe(el));
    };
    observe();
    window.addEventListener("resize", observe);
    return () => {
      window.removeEventListener("resize", observe);
      io?.disconnect();
    };
  }, [total, desk, readingLine, stepAddress]);

  // The step asked for last: the address changes a moment after it is set, and a second key
  // press in that moment moves on from the step asked for, not the one still showing.
  const asked = useRef(active);
  useEffect(() => {
    asked.current = active;
  }, [active]);

  const goTo = useCallback(
    (n: number) => {
      const target = Math.min(Math.max(n, 1), total);
      setBranch(null);
      if (target === asked.current) {
        scrollToStep(target, !reduced);
      } else {
        asked.current = target;
        // The step before's ring comes off before the address (and so the caption) changes.
        interruptConsoles();
        go(stepAddress(target));
      }
      refs.current[target - 1]?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    },
    [total, reduced, scrollToStep, stepAddress],
  );

  /** One step on or back: the branch's, while one plays (a key, a swipe), else the flow's. */
  const walk = useCallback(
    (by: number) => {
      const b = branchRef.current;
      if (b) branchTo(b.index, Math.min(Math.max(b.step + by, 1), b.total));
      else goTo(asked.current + by);
    },
    [goTo, branchTo],
  );
  const prevStep = useCallback(() => walk(-1), [walk]);
  const nextStep = useCallback(() => walk(1), [walk]);

  // Back from a branch, the column lands on the step the learner left, not on the column's top.
  const hadBranch = useRef(false);
  useEffect(() => {
    if (branch) {
      hadBranch.current = true;
      return;
    }
    if (!hadBranch.current) return;
    hadBranch.current = false;
    scrolling.current = true;
    scrollToStep(active, false);
    const t = window.setTimeout(() => (scrolling.current = false), 300);
    return () => window.clearTimeout(t);
  }, [branch, active, scrollToStep]);

  // Arrow keys (and j / k) walk the steps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const by = e.key === "ArrowRight" || e.key === "j" ? 1 : e.key === "ArrowLeft" || e.key === "k" ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      walk(by);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [walk]);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!desk || !grid || !total) {
      setFrameW(null);
      return;
    }
    // The laptop's console: the frame the window gives it (`deskPlan`, read where it is drawn).
    if (device === "desk") return;
    const measure = () => {
      const frameColumn = grid.querySelector<HTMLElement>('[data-testid="frame-column"]');
      const h = (frameColumn?.getBoundingClientRect().height ?? 0) - PLAYER.bar - PLAYER.barGap;
      if (h <= 0) return;
      // A phone's console beside the steps (a window under 1,100 px, a flow about the phone): the
      // column is the phone and its caption card, and the steps column takes the rest — never a
      // wide empty middle with the caption floating at its top (frame #3).
      // A phone's console beside the steps (a window under 1,100 px, a flow about the phone): the column
      // is the phone with its caption strip under it, and the steps column takes the rest — never a
      // caption card beside it over an empty middle column (frame #3, #16).
      if (device === "phone") setFrameW(fitFrame({ width: 100_000, height: h - PHONE_STRIP }, "phone", PHONE_MOST).width);
      else setFrameW(fitFrame({ width: 100_000, height: h }, device, DESK_MOST).width);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(grid);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [desk, device, total]);

  // A sideways swipe over the stage or the steps walks them, as the arrow keys do.
  useSwipe(gridRef, { onLeft: nextStep, onRight: prevStep, enabled: total > 1 && !interactive });

  const toTop = () => window.scrollTo({ top: playTop(), behavior: reduced ? "auto" : "smooth" });

  // "Finish" on the last step is what makes a flow done (seeing its last step is not: ARCH-010).
  const toFinish = () => {
    progressStore.setDone(f.id, true);
    setFinishedHere(true);
    const el = finishRef.current;
    if (!el) return;
    // Beside the console the column is brought to the celebration once it is drawn (below); elsewhere the page is.
    if (!desk) {
      scrolling.current = true;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 80), behavior: reduced ? "auto" : "smooth" });
      window.setTimeout(() => (scrolling.current = false), reduced ? 50 : 900);
    }
    el.focus({ preventScroll: true });
  };

  const variation = branch && script ? script.variations?.[branch.index] : undefined;
  const branchScript = branch && script ? variationScript(script, branch.index) : undefined;
  const showBranch = (index: number) => {
    branchTo(index, 1);
    setInteractiveAt(null);
    // The console sits beside the steps on a wide screen, and the branch's steps head its column; elsewhere it is at the top of the page.
    if (desk) colRef.current?.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    else toTop();
  };
  // While a branch plays, every list of steps is the branch's (its own numbers, the one playing
  // outlined), never the flow's with a step of the flow still outlined (visual review 5, frame #15).
  const branchSteps: RailStep[] | null = variation ? variation.steps.map((st, i) => ({ n: i + 1, text: noteOf(st) ?? variation.title })) : null;
  // Every list of the steps carries each step whole — its lists and tables too, never its first sentence alone (academy #3).
  const listSteps: RailStep[] = branchSteps ?? f.steps.map((s) => ({ n: s.n, text: s.text, blocks: s.children }));
  const listActive = branch && branchSteps ? branch.step : active;
  const listSelect = (n: number) => (branch && branchSteps ? branchTo(branch.index, n) : goTo(n));
  const listBranch = branch && variation ? { title: variation.title, onClose: () => setBranch(null) } : undefined;

  /** Marks the flow done (or not) from its one toggle: finishing here is celebrated, and the way on takes the focus. */
  const nextRef = useRef<HTMLAnchorElement>(null);
  const setDone = (done: boolean) => {
    progressStore.setDone(f.id, done);
    if (!done) return;
    setFinishedHere(true);
    // Beside the console the celebration is in the column's finish card: the column is brought to it once it is drawn (below).
    window.setTimeout(() => nextRef.current?.focus({ preventScroll: true }), 0);
  };
  // Finished here, beside the console: once "Done" and any milestone are drawn, the column is brought to them — the whole
  // card where it fits above the fade at the column's foot, else the celebration itself, from its top. Scrolled to as
  // "Finish" was pressed, before the card had grown by them, the milestone was left half under "More below" (academy #15).
  const celebrating = desk && finishedHere && !!progress.flows[f.id]?.done;
  useEffect(() => {
    const col = colRef.current;
    const card = finishRef.current;
    if (!celebrating || !col || !card) return;
    const frame = requestAnimationFrame(() => {
      const done = card.querySelector<HTMLElement>('[data-testid="flow-done"]') ?? card;
      const c = col.getBoundingClientRect();
      // The column's foot is faded over its last 32 px (`side-more-gutter`): what must be read ends above it.
      const view = c.height - 32 - 24;
      const k = card.getBoundingClientRect();
      const shown = k.height <= view ? k : done.getBoundingClientRect();
      scrolling.current = true;
      col.scrollTo({ top: Math.max(0, col.scrollTop + shown.top - c.top - 16), behavior: reduced ? "auto" : "smooth" });
      window.setTimeout(() => (scrolling.current = false), reduced ? 50 : 900);
    });
    return () => cancelAnimationFrame(frame);
  }, [celebrating, reduced]);
  const prereqs = f.learnFirst.flatMap((p) => flowById(p) ?? []);
  const mine = progress.flows[f.id];
  // Done is said wherever the flow is done; the milestone moment is for finishing it on this visit.
  const celebrate = !!mine?.done;
  const fresh = celebrate && (!doneAtOpen || finishedHere);
  const furthest = Math.max(mine?.furthest ?? 0, active);
  const pathTitle = f.level ? track(f.level)?.title ?? f.level : null;
  // The next flow is always another flow: never the one being read, done or not.
  const next = nextInPath(progress, f.level ? track(f.level) : undefined, catalogue, f.id);

  const endClass = `${ui.primary} w-full min-w-0 !px-3`;
  // The last step's button says the same at every size: "Finish" (which brings in "You know it
  // worked when"), then — once pressed — "Next flow", which names the flow in its accessible name.
  const end = finishedHere && next ? (
    <a href={href(`/flow/${next.flow.id}`)} className={endClass} aria-label={`Next flow: ${next.flow.id} ${next.flow.title}`}>
      <span className="truncate">Next flow</span>
    </a>
  ) : finishedHere ? (
    <a href={href("/progress")} className={endClass}><span className="truncate">Your progress</span></a>
  ) : (
    <button type="button" onClick={toFinish} className={endClass}>Finish</button>
  );
  const stepText = <Inline text={f.steps[active - 1]?.text ?? ""} self={f.id} />;
  // What the step's ring is about, in the script's words: beside the frame of a phone on its side.
  const played = stepOf(branchScript ?? script, branch && branchScript ? branch.step : active);
  const stepNote = played?.note ?? (played?.kind === "demo" ? played.highlight?.note : undefined);
  // What the flow's steps show (a kind is named under a step only where a flow shows its steps more than one way).
  const kinds = new Set(f.steps.map((s) => mediaOf(f, script, s.n)));
  const actions: StageActions = {
    onTry: () => setInteractiveAt(active),
    canTry: status.live && status.frame === "ready",
    trying: interactive,
    onReplay: () => {
      setInteractiveAt(null);
      setRun((r) => r + 1);
    },
    // While the learner drives, "Show me again" is a way back too: it takes the console back and plays the step (frame #26).
    canReplay: status.replayable,
    tryWhy: whyOff("try", mediaOf(f, branchScript ?? script, branch && branchScript ? branch.step : active), status.live && status.frame === "ready"),
    replayWhy: whyOff("replay", mediaOf(f, branchScript ?? script, branch && branchScript ? branch.step : active), status.live),
    // A flow whose steps are all requests or terminals has no console to try; one of requests alone, nothing to play again.
    hasTry: kinds.has("demo"),
    hasReplay: kinds.has("demo") ? !!script : kinds.has("terminal") || kinds.has("code"),
  };
  const resumedStep = resumeShown && resumedFrom !== null ? resumedFrom : null;
  // Beside the side column and under a laptop's console the bar has no room for it: the offer stands over the steps instead.
  const resumeLine = resumedStep !== null && (mode === "desk" || mode === "stack") ? (
    <p className="mb-4 flex flex-wrap items-center justify-between gap-x-3 rounded-md bg-primary-tint px-4 py-1 text-sm text-ink-body" data-print="hide">
      <span>Picked up where you left off, at step {resumedStep}.</span>
      <button type="button" onClick={() => goTo(1)} className={`inline-flex min-h-touch items-center ${ui.textLink}`}>Start from the beginning</button>
    </p>
  ) : null;
  // Playing a branch, the one row of controls walks the branch's own steps — its own count, its own
  // Previous and Next, and on its last step the way back to the flow's steps — and never moves (or
  // marks as seen) a step of the flow itself.
  const branchTotal = variation?.steps.length ?? 0;
  const pager = (variant: "bar" | "inline" | "side", labels = false) =>
    branch && variation ? (
      <StepPager
        variant={variant}
        active={branch.step}
        total={branchTotal}
        furthest={branch.step}
        onPrev={() => branchTo(branch.index, Math.max(1, branch.step - 1))}
        onNext={() => branchTo(branch.index, Math.min(branchTotal, branch.step + 1))}
        end={<button type="button" onClick={() => setBranch(null)} className={endClass} aria-label="Done: back to the steps">Done</button>}
        // The same row as the flow's own: Try and Show me again keep their places while a branch plays (frame #24).
        actions={actions}
        labels={labels}
      />
    ) : total > 0 ? (
      <StepPager
        variant={variant}
        active={active}
        total={total}
        furthest={furthest}
        onPrev={prevStep}
        onNext={nextStep}
        end={end}
        actions={actions}
        resumed={resumedStep !== null ? { step: resumedStep, onRestart: () => goTo(1) } : undefined}
        labels={labels}
      />
    ) : null;

  const areaInfo = areaById(f.area);
  const crumbs = [
    f.level && pathTitle ? { label: pathTitle, to: operator ? "/operator" : `/path/${f.level}` } : { label: "Browse", to: "/browse" },
    { label: areaInfo?.title ?? `Area ${f.area}`, to: `${operator ? "/operator" : ""}/area/${f.area}` },
  ];
  // The one flow-id style (`INLINE_STYLE.id`, set as the academy lane's `ui.id`), here as words rather than a link: no underline (academy #18).
  const idChip = <span className={`shrink-0 ${ID_WORDS}`}>{f.id}</span>;
  const chips = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-muted">
      {mode !== "phone" && mode !== "tablet" && mode !== "desk" && <span data-print="hide"><Crumbs items={[...crumbs, { label: f.id }]} /></span>}
      {f.aliases.length > 0 && <span className={ui.chip}>also {f.aliases[f.aliases.length - 1]}</span>}
      {f.reach !== "screen" && <ReachChip reach={f.reach} />}
      {prereqs.length > 0 && (
        // Ids far enough apart that their tap areas (10 px either side, from `INLINE_STYLE.id`) never overlap: a press just
        // right of one id is that id's, not its neighbour's.
        <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span>Learn first:</span>
          {prereqs.map((p) => (
            // A thumb's height on touch: a flow id is a link to press, not a word to aim at (academy #14).
            <a key={p.id} href={href(`/flow/${p.id}`)} className={INLINE_STYLE.id} aria-label={`Learn first: ${p.id} ${p.title}`}>{p.id}</a>
          ))}
        </span>
      )}
    </div>
  );
  const lead = f.whatYouLearn ? <Inline text={sentence(f.whatYouLearn)} self={f.id} /> : null;

  const steps = total > 0 && (
    <section aria-labelledby="steps-h">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="steps-h" className={`${ui.eyebrow} text-ink-muted`}>{total === 1 ? "1 step" : `${total} steps`}</h2>
        <p className="hidden items-center gap-1.5 text-xs text-ink-muted mouse:flex" data-print="hide">
          Move with <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-xs border px-1.5 font-sans text-sm leading-none text-ink">←</kbd>
          <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-xs border px-1.5 font-sans text-sm leading-none text-ink">→</kbd>
        </p>
      </div>
      <ol className="mt-3 space-y-2" aria-label="Steps">
        {f.steps.map((s, i) => (
          <StepCard
            key={s.n}
            step={s}
            flow={f}
            media={mediaOf(f, script, s.n)}
            labelKind={kinds.size > 1}
            scripted={!!script?.steps.some((x) => x.step === s.n)}
            active={s.n === active}
            seen={s.n <= (mine?.furthest ?? 0)}
            showSection={!!s.section && s.section !== f.steps[i - 1]?.section}
            compact={compact}
            onSelect={() => {
              goTo(s.n);
              // The console is at the top of a phone's page: choosing a step goes back up to watch it.
              if (!desk) toTop();
            }}
            refCb={(el) => {
              refs.current[i] = el;
            }}
          />
        ))}
      </ol>
    </section>
  );
  const branchList = branchSteps && listBranch ? (
    <BranchSteps self={f.id} title={listBranch.title} steps={branchSteps} active={listActive} onSelect={listSelect} onClose={listBranch.onClose} compact={compact} />
  ) : null;
  const about = <AboutFlow flow={f} />;
  const toggle = <DoneToggle done={!!mine?.done} onChange={setDone} />;
  const nextLink = next ? (
    <a ref={nextRef} href={href(`/flow/${next.flow.id}`)} className={`${ui.textLink} min-w-0 py-2 text-base`} data-testid="next-flow">
      Next: <span className="font-mono text-sm font-semibold">{next.flow.id}</span> {next.flow.title} <span aria-hidden="true">→</span>
    </a>
  ) : null;
  // On a wide screen the toggle and the way on are pinned under the steps column; elsewhere they close the flow's last card.
  const finish = total > 0 ? <Finish flow={f} entry={mine} celebrate={celebrate} fresh={fresh} next={next} sectionRef={finishRef} controls={desk ? undefined : <>{nextLink}{toggle}</>} small={compact} /> : null;
  const noSteps = total === 0 && (
    <div className="rounded-lg border bg-surface p-6">
      <p className="text-eyebrow font-semibold uppercase text-ink-muted">What the product does today</p>
      <div className="mt-2 text-ink-body">{f.stepsNote ? <Inline text={f.stepsNote} self={f.id} /> : <Blocks blocks={f.intro} self={f.id} />}</div>
    </div>
  );
  const variations = <Variations flow={f} branches={script?.variations?.map((v) => v.title) ?? []} playing={branch?.index ?? null} onShow={total > 0 ? showBranch : undefined} />;
  const stage = total > 0 && (
    <Stage
      flow={f}
      script={branchScript ?? script}
      active={branch && branchScript ? branch.step : active}
      mode={mode}
      device={device}
      branch={
        variation && branch
          ? { title: variation.title, step: branch.step, total: variation.steps.length, onStep: (n) => branchTo(branch.index, n), onClose: () => setBranch(null) }
          : undefined
      }
      captured={(n) => (branch && variation ? (n === variation.steps.length ? shotFor(f.id, `v${branch.index + 1}`) : undefined) : shotFor(f.id, n))}
      run={run}
      nav={mode === "desk" || mode === "stack" ? (labels) => pager("inline", labels) : big ? () => pager("side") : undefined}
      extra={mode === "stack" ? (
        <button type="button" onClick={() => setStepsOpen(true)} aria-haspopup="dialog" className={`${ui.small} shrink-0 px-4`} data-testid="steps-button">
          <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden="true"><path d="M6 4h7M6 8h7M6 12h7M3 4h.01M3 8h.01M3 12h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          Steps
        </button>
      ) : undefined}
      aside={mode === "tablet" && total > 1 && !(branch && branchTotal < 2) ? <StepRail steps={listSteps} self={f.id} active={listActive} furthest={branch ? listActive : mine?.furthest ?? 0} onSelect={listSelect} branch={listBranch} /> : undefined}
      big={big}
      onBig={mode === "phone" ? setBig : undefined}
      stepText={stepText}
      onStatus={setStatus}
      // The controls' own height, fixed: an offer that rides above them for a moment ("Picked up where
      // you left off") never changes the frame's size or where it sits (it jumped at 768 wide).
      reserve={mode === "phone" || mode === "tablet" ? PHONE_BAR : 0}
      interactive={interactive}
      onTry={() => setInteractiveAt(active)}
      onBack={() => {
        setInteractiveAt(null);
        setRun((r) => r + 1);
      }}
    />
  );
  const title = (size: string) => (
    <h1 className={`min-w-0 wrap-balance break-words font-display font-bold text-ink ${size}`}>
      {/* Done: the one tick, set in the title's first line, so it reads before the words. */}
      {mine?.done && <DoneTick className={`mr-2.5 -translate-y-0.5 align-middle ${mode === "tablet" ? "size-8" : mode === "phone" || mode === "landscape" ? "size-5" : "size-7"}`} label="Done" />}
      {f.title}
    </h1>
  );

  const stepsSheet = (
  <Sheet open={stepsOpen} onClose={() => setStepsOpen(false)} title={listBranch ? listBranch.title : total === 1 ? "1 step" : `${total} steps`}>
    {stepsOpen && <ol className="mt-4 space-y-1" aria-label="Steps" data-testid="steps-sheet">
      {listSteps.map((s) => (
        <li key={s.n}>
          <button
            type="button"
            onClick={() => {
              setStepsOpen(false);
              listSelect(s.n);
            }}
            aria-current={s.n === listActive ? "step" : undefined}
            className={`flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left text-sm leading-snug ${s.n === listActive ? "bg-primary-tint text-ink" : "text-ink-body hover:bg-ground"}`}
          >
            <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${s.n === listActive ? "bg-primary text-primary-ink" : "bg-quiet text-quiet-text"}`}>{s.n}</span>
            {/* The sheet is there to read the steps: each in full, its lists and tables too. */}
            <span className="min-w-0 flex-1 pt-0.5"><Inline text={s.text} self={f.id} />{s.blocks && s.blocks.length > 0 && <Blocks blocks={s.blocks} self={f.id} />}</span>
          </button>
        </li>
      ))}
    </ol>}
  </Sheet>
  );
  // Beside a short laptop window's console: the step being read, whole (or the branch's), and every step a press away.
  const railStep = rail && total > 0 ? (
    <section aria-labelledby="rail-step-h" data-testid="rail-step">
      <h2 id="rail-step-h" className={`${ui.eyebrow} text-ink-muted`}>{variation ? "What else can happen" : `Step ${active} of ${total}`}</h2>
      {variation && listBranch && (
        <>
          <p className="mt-1 font-display text-base font-semibold leading-snug text-ink">{variation.title}</p>
          <button type="button" onClick={listBranch.onClose} className={`${ui.textLink} inline-flex min-h-touch items-center text-sm`}>Back to the steps</button>
          <p className={`mt-1 ${ui.eyebrow} text-ink-muted`}>Step {listActive} of {branchTotal}</p>
        </>
      )}
      <div className="mt-2 text-sm leading-relaxed text-ink [&_code]:break-all [&_strong]:font-medium" data-testid="rail-step-words">
        {variation ? <Inline text={branchSteps?.[listActive - 1]?.text ?? variation.title} self={f.id} /> : (
          <>
            <Inline text={f.steps[active - 1]?.text ?? ""} self={f.id} />
            {(f.steps[active - 1]?.children.length ?? 0) > 0 && <Blocks blocks={f.steps[active - 1]?.children ?? []} self={f.id} />}
          </>
        )}
      </div>
      <button type="button" onClick={() => setStepsOpen(true)} aria-haspopup="dialog" className={`${ui.small} mt-4 w-full`} data-testid="steps-button">
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0" aria-hidden="true"><path d="M6 4h7M6 8h7M6 12h7M3 4h.01M3 8h.01M3 12h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        {variation ? `All ${branchTotal} steps` : `All ${total} steps`}
      </button>
    </section>
  ) : null;

  if ((desk || mode === "stack") && total === 0) {
    // A flow with no steps to play (reached by no screen): what the product does today beside what
    // else can happen and where it comes from — two columns that use the width, not one card over an empty page.
    return (
      <article className={`${ui.container} pb-12`} data-testid="player" data-mode="desk">
        <header className="py-3 xl:py-4">
          {/* Where it sits, as every flow page says it: the id and the trail back (academy #10). */}
          {desk && <div className="mb-1.5" data-print="hide"><Crumbs items={[...crumbs, { label: f.id }]} /></div>}
          {chips}
          <div className="mt-1.5">{title("max-w-5xl text-player-title")}</div>
          {lead && <p className="mt-1 max-w-5xl text-pretty text-base text-ink-body">{lead}</p>}
        </header>
        <div className="mt-4 grid items-start gap-6 lg:grid-cols-2 xl:gap-8">
          <div className="min-w-0">{noSteps}</div>
          <div className="min-w-0 space-y-6">{variations}{about}</div>
        </div>
      </article>
    );
  }

  if (desk) {
    // The column beside the console scrolls on its own: where more of it is below, it says so, so a
    // card cut by the fade at its foot reads as more to read, not as clipped (academy #6).
    const moreCue = colMore && !reduced ? "smooth" : "auto";
    // The laptop's console: the frame the window gives it (`deskPlan`), the column taking the rest; a phone's, as measured.
    const columnW = device === "desk" ? plan?.fit.width ?? null : frameW;
    return (
      // A laptop window: everything under the header, in one view — the console as the hero with its
      // caption and controls under it, and beside it one column headed by where the flow sits and its
      // title, then its steps in full, how it ends and its details. The same page at every laptop width
      // (visual review 6, academy #4): nothing over the console but the site's header, so it keeps the height.
      <article className={`${tight ? "mx-auto w-full max-w-site px-4 pb-1 pt-1" : `${ui.container} pb-2 pt-2`} flex h-player flex-col`} data-testid="player" data-mode="desk" data-column={rail ? "rail" : compact ? "narrow" : undefined}>
        <div ref={gridRef} className={`grid min-h-0 flex-1 ${tight ? "gap-4" : "gap-5"}`} style={total > 0 && columnW ? ({ gridTemplateColumns: `minmax(0, ${columnW}px) minmax(0, 1fr)` } as CSSProperties) : undefined} data-testid="player-grid">
          {stage && <div className="flex min-h-0 min-w-0 flex-col" data-print="hide" data-testid="frame-column">{stage}</div>}
          <div className="relative flex min-h-0 min-w-0 flex-col">
            {/* Where the flow sits and its title: pinned at the head of the column, beside the console, so the page is named whatever step the column shows (academy #4). */}
            {/* A hairline under it once the column has scrolled: what slides up goes under an edge, never into the title (academy #3). */}
            <header className={`shrink-0 border-b pb-3 transition-colors ${scrolled ? "border-border" : "border-transparent"}`} data-testid="title-row">
              {/* Set as running words, so a long area name wraps as a sentence does, its separator never left alone at a line's start. */}
              <nav aria-label="Breadcrumb" className="min-w-0 text-sm leading-relaxed text-ink-muted" data-print="hide" data-testid="desk-crumbs">
                <span className="mr-2 inline-block align-middle">{idChip}</span>
                {crumbs.map((c, i) => (
                  <span key={c.to}>
                    {i > 0 && <span aria-hidden="true">{" "}›{" "}</span>}
                    <a href={href(c.to)} className="font-medium hover:text-primary-link">{c.label}</a>
                  </span>
                ))}
              </nav>
              <div className="mt-1.5">{title(`${rail ? "line-clamp-4 text-lg leading-snug" : `line-clamp-3 ${compact ? "text-player-title-sm" : "text-player-title"}`}`)}</div>
            </header>
            <div ref={colRef} onScroll={(e) => { setScrolled(e.currentTarget.scrollTop > 4); measureMore(); }} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6 pr-1" data-testid="side-column">
              {/* The column scrolls on its own under its pinned head: its ends fade, so no card is cut hard at the top or the foot. */}
              <span className={`pointer-events-none sticky top-0 z-10 -mb-6 block h-6 bg-gradient-to-b from-surface to-surface/0 transition-opacity ${scrolled ? "opacity-100" : "opacity-0"}`} aria-hidden="true" data-testid="side-fade-top" />
              {(f.aliases.length > 0 || f.reach !== "screen" || prereqs.length > 0 || lead) && (
                <div className="pb-5 pt-1">
                  {(f.aliases.length > 0 || f.reach !== "screen" || prereqs.length > 0) && <div className="mb-3">{chips}</div>}
                  {/* The lede under the title, so nothing stands over the console and it keeps the height. */}
                  {lead && <p className={`text-pretty text-ink-body ${compact ? "text-sm" : "text-base"}`}>{lead}</p>}
                </div>
              )}
              {resumeLine}
              {noSteps}
              {railStep ?? branchList ?? steps}
              {finish}
              <div className="mt-8 space-y-6">
                {variations}
                {about}
              </div>
            </div>
            {total > 0 && (
              // "More below" has a gutter of its own between the column and its foot, always kept: it is
              // never laid over the words it says are below (visual review 7, academy #2), and the column
              // never changes height as it comes and goes.
              <div className="relative flex h-8 shrink-0 items-end justify-center" data-print="hide" data-testid="side-more-gutter">
                <span className={`pointer-events-none absolute inset-x-0 bottom-full h-8 bg-gradient-to-t from-surface to-surface/0 transition-opacity ${colMore ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
                {colMore && (
                  <button type="button" onClick={() => colRef.current?.scrollBy({ top: Math.round((colRef.current?.clientHeight ?? 400) * 0.7), behavior: moreCue })} className="inline-flex h-8 items-center gap-1 whitespace-nowrap px-2 text-sm font-medium text-primary-link" data-testid="side-more">
                    More below
                    <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                )}
              </div>
            )}
            {total > 0 && (
              <div className="relative shrink-0 border-t bg-surface pt-3" data-print="hide" data-testid="side-footer">
                {/* Pinned: whether this flow is done, and the way on, always in view beside the console — on two rows where the column is narrow, the way on whole on up to two lines (academy #7). */}
                <div className={`flex gap-x-3 gap-y-1 ${compact ? "flex-col items-stretch" : "items-center"}`}>
                  {toggle}
                  {next ? (
                    // "Next" over the flow it names, left-aligned, the title whole on up to three lines and ended with "…" past them (academy #16).
                    <a ref={nextRef} href={href(`/flow/${next.flow.id}`)} className="group flex min-h-touch min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-sm text-ink-muted hover:text-primary-link" data-testid="next-flow" aria-label={`Next flow: ${next.flow.id} ${next.flow.title}`}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-xs">Next</span>
                        <span className="line-clamp-3 min-w-0 font-medium leading-snug text-ink group-hover:text-primary-link"><span className="font-mono text-xs font-semibold text-primary-link">{next.flow.id}</span> {next.flow.title}</span>
                      </span>
                      <span aria-hidden="true" className="shrink-0 text-primary-link transition-transform group-hover:translate-x-0.5">→</span>
                    </a>
                  ) : (
                    <a href={href("/progress")} className="ml-auto inline-flex min-h-touch items-center text-sm font-medium text-primary-link">Your progress →</a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        {rail && stepsSheet}
      </article>
    );
  }

  if (mode === "stack") {
    return (
      // A laptop window about as wide as the frame (1,100–1,200 px): the console from the page's left
      // edge under the site's header (the page is never scrolled to make room), the flow's id and title
      // a one-line row over it, its caption-and-controls bar under it, and "Steps" in the bar opening
      // them. The steps in full, the way the flow ends and its details follow under the player.
      <article className="w-full" data-testid="player" data-mode="stack" data-title="over">
        <div className="px-10 pt-2">
          <div className="mb-2 flex h-title-row min-w-0 items-center gap-3" data-testid="title-row">
            {idChip}
            {title("truncate text-player-title-sm")}
          </div>
          <div className="min-w-0" data-testid="frame-column">{stage}</div>
        </div>
        <div className="w-full max-w-site px-10 pb-10 pt-10">
          <header className="pb-6">
            {chips}
            {lead && <p className="mt-3 max-w-read text-pretty text-lead-sm text-ink-body">{lead}</p>}
          </header>
          {resumeLine}
          <div className="grid gap-10 lg:grid-cols-2">
            <div className="min-w-0">{noSteps}{branchList ?? steps}{finish}</div>
            <div className="min-w-0 space-y-6">{variations}{about}</div>
          </div>
        </div>
        {stepsSheet}
      </article>
    );
  }

  if (mode === "landscape") {
    return (
      // A phone on its side: the frame takes the whole height (the site's header steps aside), and a
      // slim strip beside it carries the way back, the title, the step's words and the controls.
      <article className="w-full" data-testid="player" data-mode="landscape">
        <div ref={gridRef} className="flex h-screen-d justify-center gap-5 py-2 pl-safe-l pr-safe-r">
          <div className="w-phone-side shrink-0 pl-2">{stage}</div>
          <aside className="flex min-w-0 max-w-xl flex-1 flex-col gap-2 py-1 pr-3" aria-label="This step">
            <a href={href(operator ? "/operator" : f.level ? `/path/${f.level}` : "/learn")} className={`${ui.textLink} inline-flex min-h-touch items-center text-sm`}>← {pathTitle ?? "Academy"}</a>
            {title("line-clamp-2 text-base leading-snug")}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-md border bg-surface p-3 text-sm text-ink" data-testid="caption-strip">
              <p className="flex items-start gap-2" aria-live="polite" data-testid="caption">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-ink" aria-hidden="true">{branch ? branch.step : active}</span>
                <span className="min-w-0">{branch && variation ? <Inline text={stepNote ?? variation.title} self={f.id} /> : stepText}</span>
              </p>
              {!branch && stepNote && <p className="mt-2 text-ink-muted"><Inline text={stepNote} self={f.id} /></p>}
            </div>
            {pager("side")}
          </aside>
        </div>
        <div className={`${ui.container} pb-10 pt-6`}>
          {chips}
          {lead && <p className="mt-3 max-w-read text-lead-sm text-ink-body">{lead}</p>}
          <div className="mt-6 grid gap-10 lg:grid-cols-2">
            <div className="min-w-0">{noSteps}{steps}{finish}</div>
            <div className="min-w-0 space-y-6">{variations}{about}</div>
          </div>
        </div>
      </article>
    );
  }

  // A phone or a tablet held upright: the title in full, the frame as the hero, its caption under
  // it, then the steps; the controls fixed to the bottom edge, in reach of a thumb.
  return (
    <article className="w-full" data-testid="player" data-mode={mode}>
      <div ref={gridRef} className={`${ui.container} pt-3`}>
        {/* One line over the title on a phone and a tablet alike, so what is above the console never changes its size. */}
        {(mode === "phone" || mode === "tablet") && (
          // One line above the title: the flow's id, then where it sits, cut short rather than broken over lines.
          <nav aria-label="Breadcrumb" className="-mt-1 flex min-w-0 items-center gap-2 whitespace-nowrap text-sm text-ink-muted" data-testid="phone-crumbs">
            <span className={`shrink-0 ${ID_WORDS}`}>{f.id}</span>
            {/* On a phone the path alone (a word or two), with the area too only where the row has room for
                it whole on a tablet: an area name cut mid-word ("The organisation, home a…") read as broken (academy #13). */}
            {crumbs.slice(0, mode === "tablet" ? crumbs.length : 1).map((c, i) => (
              <span key={c.to} className={`flex items-center gap-2 ${i ? "min-w-0" : "shrink-0"}`}>
                {i > 0 && <span aria-hidden="true">›</span>}
                <a href={href(c.to)} className={`inline-flex min-h-touch items-center whitespace-nowrap font-medium hover:text-primary-link ${i ? "min-w-0" : ""}`}><span className="truncate">{c.label}</span></a>
              </span>
            ))}
          </nav>
        )}
        {/* On a phone the title keeps two lines' room whatever its length, so the console is one size on every flow; a
            one-line title sits at the foot of that room, on the frame, so the room is under the path and never a band
            between the title and the console (frame F23). */}
        <div className={`mb-3 flex items-end ${mode === "tablet" ? "h-title-tablet" : "h-title-phone"}`}>{title(mode === "tablet" ? "line-clamp-2 w-full text-title-sm" : `line-clamp-2 w-full leading-snug ${f.title.length > 56 ? "text-lg" : "text-xl"}`)}</div>
        {stage}
      </div>
      <div className={`${ui.container} pb-10`}>
        {(mode === "phone" || mode === "tablet") && (
          <header className="pb-4 pt-6">
            {chips}
            {lead && <p className="mt-3 max-w-read text-pretty text-lead-sm text-ink-body">{lead}</p>}
          </header>
        )}
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="min-w-0">
            {noSteps}
            {/* Beside a tablet's console the rail under its caption lists the steps whole: they are not set out again here (academy #3). */}
            {mode === "tablet" && status.beside ? null : branchList ?? steps}
            {finish}
          </div>
          <div className="min-w-0 space-y-6">
            {variations}
            {about}
          </div>
        </div>
      </div>
      {pager("bar") && !big && (
        <div ref={pagerRef} className="fixed inset-x-0 bottom-0 z-30">{pager("bar", mode === "tablet")}</div>
      )}
    </article>
  );
}

/** What a branch's step says: its own note, or its spotlight's. */
function noteOf(st: StepScript["steps"][number]): string | undefined {
  return st.note ?? (st.kind === "demo" ? st.highlight?.note : undefined);
}

/**
 * A branch from "What else can happen" playing in the stage: its steps, in place of the flow's, the
 * one playing outlined, with the way back to the flow's own steps.
 */
function BranchSteps({ self, title, steps, active, onSelect, onClose, compact = false }: { self: string; title: string; steps: RailStep[]; active: number; onSelect: (n: number) => void; onClose: () => void; compact?: boolean }) {
  return (
    <section aria-labelledby="branch-h" data-testid="branch-steps">
      {/* The eyebrow on a line of its own; the branch's title beside the way back on the row under it (academy #10). */}
      <p className={`${ui.eyebrow} text-ink-muted`}>What else can happen</p>
      <div className={`mt-0.5 flex gap-x-3 ${compact ? "flex-col items-start" : "items-start justify-between"}`}>
        <h2 id="branch-h" className={`min-w-0 font-display font-semibold leading-snug text-ink ${compact ? "text-base" : "text-lg"}`}>{title}</h2>
        <button type="button" onClick={onClose} className={`${ui.textLink} inline-flex min-h-touch shrink-0 items-center text-sm`}>Back to the steps</button>
      </div>
      <ol className="mt-3 space-y-2" aria-label={`Steps of ${title}`}>
        {steps.map((s) => (
          <li key={s.n}>
            <button type="button" onClick={() => onSelect(s.n)} aria-current={s.n === active ? "step" : undefined} className={`flex w-full items-start rounded-md border-2 bg-surface text-left ${compact ? "gap-2.5 px-2.5 py-2" : "gap-3 px-4 py-3"} ${s.n === active ? "border-primary shadow-card" : "border-transparent hover:border-border"}`}>
              <span className={`flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums ${compact ? "size-6 text-xs" : "h-7 w-7 text-sm"} ${s.n === active ? "bg-primary text-primary-ink" : "bg-quiet text-quiet-text"}`}>{s.n}</span>
              <span className={`min-w-0 flex-1 pt-0.5 text-ink ${compact ? "text-sm leading-snug" : "text-base leading-relaxed"}`}><Inline text={s.text} self={self} /></span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Who can do it, where it starts, what it needs, the flow's own introduction, and where it comes from. */
function AboutFlow({ flow: f }: { flow: Flow }) {
  const rows: [string, ReactNode][] = [];
  // A flow with nothing to say about itself here (no who, no start, no introduction) shows no empty card.
  const empty = !f.who && !f.startsAt && !f.needs && !f.whatYouLearn && f.intro.length === 0 && !f.where;
  // Who can do it, said once: the roles it names, or — where it names none ("any visitor allowed in") — its own words (academy #13).
  if (f.who) rows.push(["Who can do it", f.roles.length > 0 ? <span className="flex flex-wrap gap-1.5">{f.roles.map((r) => <span key={r} className={ui.chip}>{ROLE_LABEL[r]}</span>)}</span> : <Inline text={f.who} self={f.id} />]);
  if (f.startsAt) rows.push(["Starts at", <Inline text={f.startsAt} self={f.id} />]);
  if (f.needs) rows.push(["Needs", <Inline text={f.needs} self={f.id} />]);
  if (empty) return null;
  return (
    <section aria-labelledby="about-flow" className="rounded-lg border bg-surface p-5">
      <h2 id="about-flow" className="font-display text-lg font-semibold text-ink">About this flow</h2>
      {f.whatYouLearn && <p className="mt-2 text-sm text-ink-body"><Inline text={sentence(f.whatYouLearn)} self={f.id} /></p>}
      {rows.length > 0 && (
        <dl className="mt-4 space-y-3 text-sm">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className={`${ui.eyebrow} text-ink-muted`}>{k}</dt>
              <dd className="mt-0.5 text-ink-body">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {f.intro.length > 0 && <div className="mt-4 text-sm"><Blocks blocks={f.intro} self={f.id} /></div>}
      <div className="mt-4 border-t pt-4 text-xs text-ink-muted" data-print="hide">
        This page is built from the flow documents, which were read from the code.
        {f.where && <> Where in the code: <Inline text={f.where} self={f.id} /></>}
      </div>
    </section>
  );
}

function StepCard({ step, flow, media, labelKind, scripted, active, seen, showSection, onSelect, refCb, compact = false }: {
  step: Step;
  flow: Flow;
  media: Media;
  labelKind: boolean;
  scripted: boolean;
  active: boolean;
  seen: boolean;
  showSection: boolean;
  onSelect: () => void;
  refCb: (el: HTMLLIElement | null) => void;
  /** In a narrow column (a 1,280 window): the words a size smaller and the card's room tighter, so a step is not thirty lines of four words (academy #5). */
  compact?: boolean;
}) {
  return (
    <li ref={refCb} data-step={step.n} id={`step-${step.n}`}>
      {showSection && <p className="mb-3 mt-6 text-eyebrow font-semibold uppercase text-ink-muted">{step.section}</p>}
      {/* The step being read has the card's outline; the keyboard's focus is a separate ring set off the card, so the two never look alike. */}
      <div data-testid="step-card" className={`rounded-md border-2 bg-surface transition-colors ${active ? "border-primary shadow-card" : "border-transparent hover:border-border"}`}>
        <button type="button" onClick={onSelect} aria-current={active ? "step" : undefined} className={`flex w-full items-start rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary focus-visible:ring-offset-0 ${compact ? "gap-2.5 px-2.5 pt-2" : "gap-3 px-4 pt-3"}`}>
          <span className={`flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums transition-colors ${compact ? "size-6 text-xs" : "h-7 w-7 text-sm"} ${active ? "bg-primary text-primary-ink" : seen ? "bg-primary-tint text-primary-link" : "bg-quiet text-quiet-text"}`}>
            {step.n}
            {seen && !active && <span className="sr-only">, seen</span>}
          </span>
          <span className={`min-w-0 flex-1 pt-0.5 text-ink [&_strong]:font-medium ${compact ? "text-sm leading-snug" : "text-base leading-relaxed"}`}>
            <Inline text={step.text} self={flow.id} />
          </span>
        </button>
        <div className={`min-w-0 text-sm [&_code]:break-all ${compact ? "pb-2 pl-11 pr-2.5" : "pb-3 pl-4 pr-4 sm:pl-14"}`}>
          {step.children.length > 0 && <Blocks blocks={step.children} self={flow.id} />}
          {/* A kind is named only where a flow shows its steps more than one way. */}
          {labelKind && scripted && media !== "demo" && MEDIA_LABEL[media] && (
            <p className={`mt-3 ${ui.chip}`} data-print="hide">{MEDIA_LABEL[media]}</p>
          )}
        </div>
      </div>
    </li>
  );
}

/** The way on from a flow: the next in the path's order, and any "Learn first" it still lacks. */
type WayOn = { flow: Flow; missing?: Flow };

/**
 * The end of a flow: how to know it worked, then — once the learner has finished it here, or had
 * before — the moment that says so, what it added up to (a milestone earned is shown as its badge),
 * and the next flow one tap away. A light card with the one accent, as every card in the academy.
 * `controls` is the done toggle and the way on, where they are not pinned under the steps column.
 */
function Finish({ flow: f, entry, celebrate, fresh, next, sectionRef, controls, small = false }: { flow: Flow; entry: FlowProgress | undefined; celebrate: boolean; fresh: boolean; next: WayOn | undefined; sectionRef: RefObject<HTMLElement | null>; controls?: ReactNode; small?: boolean }) {
  const progress = useProgress();
  const t = f.level ? track(f.level) : undefined;
  const stats = t ? trackStats(progress, t) : undefined;
  const earnedNow: Milestone[] = fresh && entry?.doneAt
    ? milestones(progress, catalogue, CLIENT_LEVELS).filter((m) => m.earned && m.at === entry.doneAt && !isOperator(f))
    : [];
  const summary = stats ? `${stats.done} of ${stats.total} on ${t?.title ?? f.level}${stats.complete ? ": path complete" : ""}` : "";
  return (
    <section ref={sectionRef} tabIndex={-1} aria-labelledby="worked" className={`relative mt-6 rounded-lg border bg-surface shadow-card focus:outline-none ${small ? "p-4" : "p-6"}`} data-testid="worked">
      <p className="text-eyebrow font-semibold uppercase text-primary-link">You know it worked when</p>
      {/* At the steps' own size: the label and the card carry its weight, so it never reads louder than the steps (academy #8). */}
      <p id="worked" className={`mt-2 leading-relaxed text-ink ${small ? "text-sm" : "text-base"}`}>{f.workedWhen ? <Inline text={f.workedWhen} self={f.id} plainIds /> : "The last step above is what you see."}</p>
      <p role="status" className="sr-only">{celebrate ? `Flow done. ${summary}.${earnedNow.map((m) => ` Milestone earned: ${m.title}.`).join("")}` : ""}</p>
      {celebrate && (
        <div className="mt-6 border-t pt-6" data-print="hide" data-testid="flow-done">
          <div className="flex items-center gap-4">
            <DoneTick className={`size-12 ${fresh ? "animate-sheet" : ""}`} />
            <div className="min-w-0">
              <p className="font-display text-2xl font-semibold text-ink">Done</p>
              {summary && <p className="mt-0.5 text-sm tabular-nums text-ink-muted">{summary}</p>}
              {stats && stats.total > 0 && (
                <div className="mt-2 h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-quiet" aria-hidden="true">
                  <div className="h-full rounded-full bg-success" style={{ width: `${Math.max(4, (100 * stats.done) / stats.total)}%` }} />
                </div>
              )}
            </div>
          </div>
          {earnedNow.length > 0 && (
            // A milestone is a real moment: its own badge, rising in, with what it took.
            <ul className="mt-5 space-y-2" aria-label="Milestones earned" data-testid="milestone-earned">
              {earnedNow.map((m) => (
                <li key={m.id} className={`flex animate-rise rounded-md border border-success bg-success-tint p-3 ${small ? "flex-col items-start gap-2" : "items-center gap-4"}`}>
                  <Medal earned emblem={m.id} label={`${m.title}: earned`} />
                  <span className="min-w-0">
                    <span className={`block ${ui.eyebrow} text-success-text`}>Milestone earned</span>
                    <span className="block font-display text-lg font-semibold text-ink">{m.title}</span>
                    <span className="block text-sm text-ink-body">{m.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {earnedNow.length > 0 && <MilestoneToast key={earnedNow.map((m) => m.id).join()} marks={earnedNow} card={sectionRef} />}
      {(controls || (!next && f.level)) && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3" data-print="hide">
          {controls}
          {!next && f.level && <a href={href("/progress")} className={ui.quiet}>{stats?.complete ? "Path complete: your progress" : "Your progress"}</a>}
        </div>
      )}
      {next?.missing && <MissingFirst next={next} className="mt-3" />}
    </section>
  );
}

/**
 * A milestone earned this moment, wherever the page is scrolled: its badge rising in at the foot of
 * the window for a few seconds, then gone. The Finish card keeps the record; this is the moment.
 */
function MilestoneToast({ marks, card }: { marks: Milestone[]; card: RefObject<HTMLElement | null> }) {
  // One celebration: where the finish card — which shows the milestone itself — is in view as it is
  // earned ("Finish" scrolls to it), the toast does not rise over the frame or the caption as well.
  // Judged once "Finish" has brought the card in (it scrolls there), then gone after a few seconds.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = window.setTimeout(() => setOpen(!inView(card.current)), 900);
    const hide = window.setTimeout(() => setOpen(false), 7900);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [card]);
  const first = marks[0];
  if (!open || !first) return null;
  return (
    <div className="fixed inset-x-4 bottom-24 z-40 flex justify-center sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-24" data-print="hide" data-testid="milestone-toast">
      <div className="flex w-full max-w-sm animate-sheet items-center gap-4 rounded-lg border bg-surface p-4 shadow-raised">
        <Medal earned emblem={first.id} label={`${first.title}: earned`} />
        <span className="min-w-0 flex-1">
          <span className={`block ${ui.eyebrow} text-success-text`}>Milestone earned</span>
          <span className="block font-display text-lg font-semibold text-ink">{marks.map((m) => m.title).join(" · ")}</span>
          <a href={href("/progress")} className="text-sm font-medium text-primary-link">See your badges →</a>
        </span>
        <button type="button" onClick={() => setOpen(false)} className={`${ui.icon} -mr-2 -mt-6 self-start`} aria-label="Close">
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>
    </div>
  );
}

/** Whether most of an element is on screen now, inside any box that scrolls it. */
function inView(el: HTMLElement | null): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  let top = 0;
  let bottom = window.innerHeight;
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) {
      const b = p.getBoundingClientRect();
      top = Math.max(top, b.top);
      bottom = Math.min(bottom, b.bottom);
    }
  }
  const shown = Math.min(r.bottom, bottom) - Math.max(r.top, top);
  return shown >= Math.min(r.height, bottom - top) * 0.4;
}

/** Said beside the way on, quieter than it: a "Learn first" of the next flow that is not done yet. */
function MissingFirst({ next, className = "" }: { next: WayOn; className?: string }) {
  if (!next.missing) return null;
  return (
    <p className={`text-sm text-ink-muted ${className}`} data-print="hide">
      {/* Said of the next flow, by name, so it is never read as a need of this one (frame #22). */}
      The next flow, {next.flow.id}, needs{" "}
      <a href={href(`/flow/${next.missing.id}`)} className={ui.textLink}><span className="font-mono text-xs font-semibold">{next.missing.id}</span> {next.missing.title}</a>
      {" "}first — not done yet.
    </p>
  );
}

function Variations({ flow: f, branches, playing, onShow }: { flow: Flow; branches: string[]; playing: number | null; onShow?: (index: number) => void }) {
  if (!f.variations.length && !f.extras.length && !branches.length) return null;
  return (
    <section>
      <details className="group rounded-lg border bg-surface" open={f.steps.length === 0}>
        <summary className="flex min-h-touch cursor-pointer list-none flex-col justify-center gap-0.5 rounded-lg px-5 py-3 focus-visible:outline-offset-0">
          <span className="font-display text-lg font-semibold text-ink">What else can happen</span>
          <span className="text-sm text-ink-muted group-open:hidden">Refusals, limits and other branches</span>
        </summary>
        <div className="border-t px-5 pb-5 pt-2 text-sm">
          {branches.length > 0 && onShow && (
            <div className="mb-4 mt-3" data-print="hide">
              <p className="text-eyebrow font-semibold uppercase text-ink-muted">Watch it in the live console</p>
              {/* One full-width row per branch, its words on as many lines as they need: never a pill wrapped to three lines (academy #6). */}
              <ul aria-label="Branches you can watch" className="mt-2 divide-y rounded-md border">
                {branches.map((title, i) => (
                  <li key={title}>
                    <button
                      type="button"
                      onClick={() => onShow(i)}
                      aria-pressed={playing === i}
                      className={`flex min-h-touch w-full items-start gap-2.5 px-3 py-2.5 text-left text-sm font-medium first:rounded-t-md last:rounded-b-md ${playing === i ? "bg-primary-tint text-primary-link" : "text-ink hover:bg-ground"}`}
                    >
                      <svg viewBox="0 0 16 16" className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true"><path d="M5 3.5v9l7-4.5z" fill="currentColor" /></svg>
                      <span className="min-w-0 flex-1">{title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* Its first words begin a sentence, whatever the flow document's line starts with ("the same refusals…": academy #26). */}
          <Blocks blocks={f.variations.map((b, i) => (i === 0 && b.kind === "para" ? { ...b, text: sentence(b.text) } : b))} self={f.id} />
          {f.extras.map((x) => (
            <div key={x.label} className="mt-4 rounded-md bg-attention-wash p-4">
              <p className="text-eyebrow font-semibold uppercase text-attention-text">{x.label}</p>
              <p className="mt-1 text-sm text-ink-body"><Inline text={x.text} self={f.id} /></p>
              {x.blocks.length > 0 && <Blocks blocks={x.blocks} self={f.id} />}
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
