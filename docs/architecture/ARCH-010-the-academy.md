# ARCH-010 — The Endgame Academy

| Field | Value |
| --- | --- |
| **ID** | ARCH-010 |
| **Title** | The Endgame Academy: documentation and step-by-step training, beside a live console |
| **Status** | Current |
| **Covers** | `src/academy/`, `.github/workflows/pages.yml`, the `academy-*` and `site` Makefile targets |

## Context

The academy is the product's documentation and training: every flow in `docs/flows/` taught step by
step, with a live, interactive copy of the console beside the steps that moves to each step's state.
Clients learn the product from it; FrostAura's operators learn God mode and running the platform
from its separate operator handbook. It is a static site on GitHub Pages at
`https://frostaura.github.io/technologies.fa.endgame/`, and it must also work from `file://` and as
a PDF.

Constraints: the markdown in `docs/flows/` is the single source of truth (nothing is hand-copied);
the site makes no network call except to its own static files; one token layer, shared with the
console; zero warnings; no placeholder copy.

## Components and boundaries

```
docs/flows/0*.md + README.md ─▶ tools/parse-flows.ts ─┐
src/academy/scripts/<ID>.json ─▶ tools/validate-scripts.ts ─┼─▶ src/generated/ (git-ignored)
                                 SITE_URL ─▶ QR code ─┘        content · scripts · search index · site
                                                                        │
                                              Vite + React + Tailwind ◀─┘   (console preset imported)
                                                        │
                       make site ─▶ site/ ── academy at the root, demo under demo/, 404.html, PDFs
                                                        │
                                   pages.yml ─▶ upload-pages-artifact ─▶ deploy-pages
```

- **The content pipeline** (`tools/build-content.ts`, `npm run content`) parses the five area files
  and the README's academy path into typed JSON (`src/content/types.ts`): id, title, area and
  section, who (and roles derived from it), starts at (and a console route found in it), needs,
  level, learn-first resolved to flow ids, what you learn, numbered steps with nested lists and
  tables, you know it worked when, variations and refusals, where, reachable from (normalised to
  screen / api / cli / automatic / none, taking the README's own classification where it has one),
  and tests. It is strict and loud: every flow it could not read in full shape is printed with its
  file and line, and a flow with no steps fails the build unless the README lists it under "Not
  placed in a track". A learn-first cycle is reported and broken where it closes.
- **The paths** are the README's tracks (Foundation → Core → Advanced → Developer, and the separate
  Operator handbook), each reordered so every learn-first comes ahead of the flow that needs it.
- **Step scripts** (`src/academy/scripts/<FLOW-ID>.json`) say what each step shows (and its variations, below). Schema:
  `schema/step-script.schema.json`; TypeScript twin: `src/content/scripts.ts`; a unit test holds the
  enums of the two together. Validated at build against the schema and the parsed flows (flow
  exists, step exists, no step twice, images on disk). Coverage is printed by the build and shown on
  the "About this academy" page.
- **Variations** (`variations: [{ title, persona, scenario, start, steps }]` in a script) are the
  branches under "What else can happen" — a refusal, a validation message, an empty state, a limit —
  each played in the live console from its own start, as its own persona and world. Their steps are
  numbered 1, 2, … within the variation and each carries a `note` (there is no flow text beside
  them). The flow page lists them as "Watch it in the live console"; choosing one plays it in the
  stage, and while it plays every list of steps (the side column, the rail, the sheet, a phone's
  list) is the branch's own, its playing step outlined, with "Back to the steps". Nothing is added over or around the frame (it keeps its size and place): the caption names
  the branch before the step's words, with a close ("Back to the steps") beside it, and the one row
  of controls walks the branch — its own "Step n of m", Previous and Next (and the arrow keys and a
  swipe), and on its last step "Back to the steps" in Next's place. A branch never moves, or marks as
  seen, a step of the flow itself; leaving it returns to the step the learner left.
- **A hand-over** (`persona` on a demo step, with its `goto`): from that step on someone else is
  signed in to the same world — an operator tops up or enters an organisation, then its Owner reads
  the operator log. The player keeps it for every later step (`personaAt`); a jump replays it.
- **Another world** (`scenario` on a demo step, with its `goto`): from that step on the lesson plays
  in that scenario, built fresh (`scenarioAt`) — a state the flow's own world cannot reach, such as
  TALK-11's long history with its work cards.
- **The site** (`src/academy/src/`) is React with hash routing and relative URLs, built as two
  classic deferred scripts so it runs from `file://`: the code (iife, no code splitting) and, loaded
  first, its content — flows, step scripts, the prebuilt search index, shot and print rows — as
  `assets/academy-data-<hash>.js`, which sets `window.__academyData` (`vite.config.ts`
  `academyData`; the code's bundle stays under its 2,400 kB limit). Progress lives on the device (see **Progress** below).
- **The step is the address.** `#/flow/<ID>/step/<n>` is the one source of truth for the step being
  read: the highlighted card, "Step n of m", the console and its caption all follow it. Choosing a
  step and the arrow keys push an address (so Back and Forward walk the steps); scrolling the steps
  column replaces it with the step crossing its reading line; an address changed by hand moves the
  step.
- **The console's two sizes** (`theme/tokens.ts` `CONSOLE`, `stage/geometry.ts`). The framed console
  is always drawn at a fixed size and scaled to fit its frame, so a lesson plays on the layout its
  script was written for and nothing in it reflows from step to step: a laptop's 1280 × 800 (the
  conversation pane docked, every desktop control there) for every desktop and laptop window, and a
  phone's 390 × 640 — its bottom tab bar — in a phone-shaped frame for phones and tablets. A script
  with `device: "phone"` (SHL-07, "Use the console on a phone") is taught on the phone's at every
  size. The frame's size depends only on the window, never on the step or the flow: a terminal,
  request, e-mail, code or picture step fills the same frame from the top and says when it scrolls
  ("More below").
- **Which console, and the page's shape** (`LAPTOP_QUERY`; `geometry.ts` `deskPlan`, held to the
  window's arithmetic by a unit test). The rule is that a desktop learner always gets the laptop's
  console, as large as the window allows, and one page around it — never another console:
  - **1,100 px wide and more: the laptop's console, always, on one page** (`desk`), chosen from the
    window alone (`stage/useDeskPlan.ts`), so a window has one frame geometry for every lesson and
    through every branch. The player never scrolls the window: the site's header stays, and under it
    the frame (from the header's own 40 px edge) is as tall as the window allows over its bar — the
    header (72), an 8 px gap, the frame, an 8 px gap, the bar (64) and an 8 px foot — up to
    `DESK_MOST` (1.25), never under `FLOOR_SCALE` (0.66). Nothing stands over the frame. The width it
    leaves (at least 320 px) is **the column beside it**: the flow's id and where it sits (its trail,
    set as running words), its title, its "Learn first", the lede, then the steps — each whole, its
    lists and tables too — "You know it worked when", what else can happen and the flow's details,
    scrolling on its own and fading at both ends, "More below" over its foot while more is below, and
    its foot pinned with the done toggle and the way on (on two rows where the column is narrow, the
    way on whole on up to three lines). Where that column would be under 320 px the frame gives up
    width down to 0.66: a 215 px column ran a step four words a line and a milestone one word a
    line (visual review 7, academy #1). Where the console still reads beside it (`READ_SCALE`, 0.8),
    the column takes 360 px rather than 320 (academy #20). "More below" has a gutter of its own between
    the column and its foot, never over the words.
    **A short laptop window** (`rail`, `tight`): where that layout would draw the console under about
    0.8 — its 14 px words at 8 px, which teach nothing (visual review 8, frame #16) — the frame drops
    its address bar (`FrameFit.bare`), the gaps round it tighten (16 px gutters, 4 px under the header
    and over the foot) and the console takes the height; the width left is the column where it holds
    320 px, else **a rail**: the flow's id and title, the lede, the step being read — whole, its lists
    too — and "All n steps" opening every step, whole, as a sheet; then how it ends, what else can
    happen and the details, with the done toggle and the way on pinned at its foot. Measured: 0.81 at
    1280 × 800 (a 197 px rail), 0.77 at 1366 × 768 (a 334 px column), 0.80 at 1440 × 900, 0.82 at
    1512 × 900 (a 360 px column), 1.10 at 1920 × 1080, 1.25 at 2560 × 1300 (the page held to
    `max-w-site`, the header's own edge). The bar under the frame
    takes the height the frame leaves, so the frame-and-bar and the column end on one line, and its
    caption shows as many lines as that height holds.
  - **A window about as wide as the frame (1,100–1,260 px): the title over it** (`stack`). No column
    fits beside the frame, so the flow's id and title are a one-line row over it, "Steps" in the bar
    opens the step list, in full, as a sheet, and the steps in full, "You know it worked when", what
    else can happen and the flow's details follow under the player; the bar is held at the window's
    foot while the player is in view (`sticky`, never `fixed`).
  - **Under 1,100 wide: the phone's console.** A phone held upright (the phone frame as the hero), a
    tablet held upright (768 × 1024: the phone's at its own size, never enlarged, beside its caption, and under the caption a rail of
    the steps, each whole, so the column is never an empty strip — and the steps are then set out
    nowhere else on the page) and a tablet or narrow window on its side (1024 × 768: the phone's
    beside its caption card, the steps in their own column taking the rest). Beside or under its
    caption is chosen from the stage's own width and the window's height, never the frame's slot
    (measuring the slot flipped the layout by lesson and on every branch).
  When the console drawn changes (a window resized past 1,100, full screen) the lesson is replayed on
  it from its start. A step whose subject only the laptop's console has (its highlight finds nothing,
  or an action cannot be done, on the phone's) says "On a laptop" in its caption on a phone or
  tablet, where it is true, rather than leave a picture with nothing ringed.
- **The player's layouts** (`pages/FlowPage.tsx`, `stage/Stage.tsx`). In a laptop window (`desk`), the
  player is one view under the header (`h-player`): the frame as the hero beside the column headed by
  the flow's title (above), and under the frame, as wide as it and following its bottom edge, the
  bar. Every list of the steps — the column, a tablet's rail, the steps sheet — carries each step
  whole and is the only one on the page; a list of steps lands on a step's edge, the step before it
  whole above it, never on half a line. With the title over the frame (`stack`), as above. On a phone held upright and a tablet held upright
  a one-line row (the flow's id, then where it sits) and the title — two lines held whatever the
  title (`h-title-phone`, `h-title-tablet`), so the console is one size on every flow — are above
  the frame; the chips and lede follow it; the controls are fixed to the bottom edge and the page
  keeps their height free. On a phone on its side (`phone-side:`) the site's header steps aside and
  a strip beside the frame carries the way back, the title, the step's words and the controls in one
  row; the phone's console would be drawn at 0.54 there, so the frame asks to be turned upright
  ("Show it here anyway" shows it).
- **One caption, never over the console.** A step's caption starts with the step's number — the
  number the ring in the console carries on its corner (ARCH-009) — and is the highlight's note (or
  the step's own `note`). Under a laptop's console it is the bar: the caption on two balanced lines
  (16 px from 2,000 px wide) beside the step controls, and "More" where two lines cut it, opening it
  in full. Under a phone's console it is a fixed-height
  strip of two lines across its width, a slim chevron named "Read step" opening the step's own words
  (never "More": the phone's console has a "More" tab of its own just above), a branch's step tagged
  "What else" rather than prefixed with words (frame #18); beside a phone's console, a card in the
  column next to it. The academy sends a spotlight its number and never its words. The frame is
  named with `aria-label`, never `title`. A hosted app draws its own address bar (with its way back
  to Endgame), so the frame's own bar then names no second address.
- **One row of controls.** Previous · where you are · Try it yourself · Show me again · Next, each in
  a fixed place (`components/StepPager.tsx`), grouped as one: an action that does not apply to a step
  is disabled in its place, never removed, and says why (its tooltip and its description: "Nothing to play
  again: this step is a request and its answer, shown whole."), so nothing in the row moves — except in a flow where it
  applies to no step (a flow of requests has no console to try), where it is not drawn at all. Try
  and Show me again carry their words wherever the row has the room (the bar from about 1,100 px of
  frame, a tablet's bar) and are icons with a word under each wherever it has not ("Try", "Again": a phone's bar, the bar under a 1,280 window's console, the larger console's foot), and keep their places while a branch plays.
  A pane of code or JSON wider than its card scrolls sideways inside it and says so — a fade at its
  right edge and "Scroll →" while more is to the right (`stage/SideScroll.tsx`), as a taller one says
  "More below" (`ScrollPane`). A flow id is set one way everywhere (`INLINE_STYLE.id`; as words, not a
  link, without its underline), and "Learn first" ids keep a 44 px hit area on touch.
  While the learner watches, the console's frame takes no Tab of its own (`tabIndex` −1, the frame's
  shield still one stop), so the keyboard reaches the step controls next; handed over, it does. The last step's Next
  reads "Finish", which brings in "You know it worked when", then "Next flow", at every size. "Try it
  yourself" clears the ring, gives the frame an accent edge and the caption "You're driving" with an
  outlined "Back to the lesson" (Next stays the one primary), and "Show me again" stays a way back; the frame offers it on hover and focus, as a small pill at its foot with no veil over the console. "Full
  screen" (in the bar or the strip, or a labelled button under a caption beside the frame) puts the
  stage — frame, caption and controls — in the browser's full screen, the frame drawn without its
  address bar and with the least gutter so the console takes all the height its shape allows; Escape
  leaves it. The frame is drawn on its own compositing layer (`transform-gpu`): resized as the stage
  entered full screen, its rounded foot corners were left unpainted, a black wedge (frame #14). On a phone,
  "Larger console" is a full-screen sheet with Close and the controls; Escape closes it too. Either
  sizes the frame to the sheet's content box — its gutters and its row with Close taken off — so the
  frame never runs past the window's edge.
- **Held moments.** A step about a passing state — "Starting research…", "Signing in…", "Waiting for
  your device…", "Rebuilding…", a skeleton while a page loads — holds the control plane's answers
  (`act: [{ clock: { hold: true } }, …]`, ARCH-009) so the state stays on screen and is ringed; the
  next step's `act` (or `clock: { release: true }`) lets them go. Steps that still end with no ring
  say why in their `highlight.none`.
- **Progress** (`src/progress/`) is plain data and pure functions (`model.ts`: seen, done, resume,
  clamp, merge, the streak, the export code; `derive.ts`: per-path counts, next up, milestones), a
  store over `localStorage` (`store.ts`), and one instance wired to the content (`lib/progress.ts`).
  A step is *seen* once it has been on screen for 800 ms; a flow is *done* only when the learner
  says so — "Finish" on its last step, or its one done toggle ("Mark as done": pinned under the
  steps column beside the console, closing the flow's last card elsewhere). Seeing the last step is
  not finishing: a flow of one step shows its last step the moment it opens, and a branch played
  from "What else can happen" never touches the flow's own steps. A done flow carries one tick by its title, and
  a milestone earned on this visit rises in as its badge in the finish card — "Mark as done" beside
  the console brings that card into view — and as a toast at the window's edge only where the card
  is out of view as it is earned: one celebration, never the same badge twice on one screen. It is read synchronously before the first paint, so nothing that
  shows progress moves the page when it appears. Details under **Data**.
- **Small screens.** Below the `split:` query (`theme/tokens.ts`: 1024 px wide, or a phone or small
  tablet on its side) a sideways swipe over the stage or the steps walks them (`lib/swipe.ts`; a
  mostly vertical stroke, a short one, or one that starts in a field or something that scrolls
  sideways is left alone). Choosing a step in the list goes back up to the frame. On a phone the
  header is the mark, the way back to where the learner left off, search and a menu; the rest opens
  as a sheet from the bottom edge (`components/Sheet.tsx`, the browser's `<dialog>`). Heights use
  `svh` (the stage never jumps as the address bar collapses), the full-screen demo `dvh`;
  `viewport-fit=cover` with safe-area padding keeps content off the notch and the home indicator.
  Every control is at least 44 px.
- **The demo at phone width.** The phone frame draws the real console at 390 × 640, which is its
  phone layout with the bottom bar; its ring and cursor are drawn inside the frame (fixed to the
  frame's viewport, and `reveal` scrolls only the demo's own page), so they stay on screen with it.
- **Placeholders** in the flow text (`{Org}`, `{credits}`, `{reason}`) are set as a small variable
  token of what they stand for ("your organisation's name", "number of credits"; otherwise the word
  in the braces, de-camel-cased — `src/content/placeholders.ts`), on the site and in the PDFs. The
  flow files keep their braces; code spans are left as written.
- **Inline styles on a dark panel** (`Inline tone="dark"`, the "You know it worked when" panel) have
  their own colours; `components/inlineStyle.test.ts` holds every inline style to WCAG AA on the
  ground it is drawn on.
- **The stage** beside a flow's steps shows, per step: the live console (`demo`), a terminal that
  types the command and prints its output (`terminal`), a request and its response (`request`), the
  e-mail as it arrives (`email`), code a hosted app runs, set like the terminal with what it returns
  (`code`: `language`, `code`, optional `output`), or a captured screenshot (`image`). When the live
  console cannot load, a demo step shows the image `make academy-shots` captured for it — in a frame of the laptop's shape only; in the phone's frame (the pictures are the laptop's) it shows the flow's facts. An unscripted screen flow opens
  the live console on the route named in its "Starts at". With nothing to play, the stage shows the
  flow's facts (worked-when, where in the code, the tests that prove it).
- **The bridge** (`src/bridge/`) is the only way the academy touches the demo. The demo is lane D's
  build of the real console on mock data, served at `./demo/index.html?embed=1`. The academy never
  reaches into the frame's DOM.
- **The test double** (`test-double/demo/`) implements the demo side of the bridge and shows what it
  was asked to do. `vite dev` serves it at `/demo/`; the browser test routes `./demo/**` to it. It is
  never built or published.
- **Alternatives** (`#/alternatives`, `pages/Alternatives.tsx`, `src/alternatives/`) — other ways
  the console could look, offered for comparison before any of them reaches the product (founder
  direction, 2026-12-15). Each concept is a working React interface played inside the academy page
  on one made-up business (`alternatives/world.ts`), in the browser, spending nothing and calling
  nothing: "Just ask" (one conversation, answers as pressable cards), "Today" (the decisions that
  wait on you, one at a time), "The street" (each division a building, each app a window, the
  cascade shown as "what applies here") and "One step at a time" (a guided road from a name to a
  public app). Each page carries the concept's idea, what it leaves out, what Endgame would need
  that it does not do today, and questions to judge it by; the index compares them side by side.
  They are **not the product and not flows**: they have no entry in `docs/flows/`, no step script
  and no demo state, rule 14 does not bind them, and the console is unchanged by them. When one is
  chosen it is built into the console properly — flows, scripts and all — and this section is
  removed. They keep the academy's rules: tokens only, normal-mode copy (no infrastructure named —
  `alternatives/alternatives.test.tsx` greps it), nothing wider than a phone
  (`tests-e2e/alternatives.spec.ts`). "Alternatives" is the fifth place in the client header
  (the nav pills tighten below `lg` so five fit beside "Resume" at 768 px).

## Interfaces

### The bridge (postMessage)

Envelope, both directions: `{ source, id, op, args? }`. The academy sends with
`source: "endgame-academy"`, target origin `"*"` (a `file://` page has origin `null`); it accepts a
message only when `event.source` is the frame's own window and `source` is `"endgame-demo"`.

| Academy → demo | Args | Answered by |
| --- | --- | --- |
| `goto` | `{ route, persona, scenario }` | an echo of `id` |
| `highlight` | `{ selector? , testId? , text?, marker?, region?, none? }` — `{}` clears | an echo of `id`, with `found` |
| `act` | `{ actions: Action[], instant?: true }` | `step-done { id }` once every action has played (an echo before it is an acknowledgement) |
| `clock` | `{ play: true }` · `{ pause: true }` · `{ seek: ms \| moment }` | an echo of `id` |
| `reset` | `{}` | an echo of `id` |
| `interrupt` | `{}` | an echo of `id`; sent at once, outside the queue, whenever the learner moves to another step: the ring and number come off, an act still playing finishes with no motion, a highlight still searching gives up |

`Action` is one of `{ click: Target }`, `{ hover: Target }`, `{ type: { into: Target, text } }`,
`{ select: { into: Target, value } }`, `{ press: key }`, `{ wait: ms | Target }`, `{ clock: … }`,
`{ attach: { files: [{ name, text? | base64? }] } }` (files into the open conversation's composer); a `Target`
is `{ selector? | testId? | text? }`, where `text` is the visible label of a control, quoted exactly
as the flow quotes it. `instant: true` asks for the end state without the motion (catching up).

| Demo → academy | Args |
| --- | --- |
| `ready` | sent once when the demo can take ops |
| `route` | `{ route }` whenever the console's address changes |
| `step-done` | `{ id }` of the `act` that finished |
| `error` | `{ message }`; as the echo of a request it fails that request |

Timeouts: no `ready` within 8 s marks the console unavailable for that page; an op unanswered in
10 s (an `act` in 30 s) is dropped and the next one plays. The academy then says once, plainly,
that the live console could not be loaded, and every step still shows its text and facts.

**Playback** (`src/bridge/player.ts`). Ops for a step go in the order goto, clock, act, highlight.
A step's own ring is up within about 0.6 s of Next where it acts on what is on screen, and once the
control plane has answered where it waits on it (a sign-in: about 1.4 s); no ring numbered for
another step ever shows under a caption (`interrupt`; visual review 7, frame #1). Typing is paced to
a fixed budget, and a `wait` for a time runs the clock faster rather than standing still. A step
whose actions could not be done on the laptop's console is replayed once from the lesson's start.
A caption is a whole sentence: never one beginning or ending in "…" (`src/bridge/captions.test.ts`).
Moving on by one step plays only that step; a step the script leaves out, or one shown another way,
sends only `highlight {}`, so no step shows the ring of another. Jumping, going back, or "Show me
again" sends `reset`,
`goto` the script's start, replays every earlier step's `goto`/`clock`/`act` with `instant: true`
and no spotlight, then plays the target step in full. Requests play strictly in order; one
superseded by a newer step still plays, instantly and without its spotlight, so the console never
skips a state. A step with no spotlight of its own sends `highlight {}`, and the demo clears the
ring and note as a step's actions start, so the step before's caption never stands over the new
state.

**One moment per step.** A step's live play, a link straight to it, and its captured picture show
the same moment: the end of that step's actions and spotlight. Nothing in the demo moves on a timer
of its own that a step relies on — the device sheet waits for a step to choose on it or to `wait`
(ARCH-009) — and `make academy-shots` plays each step's actions as the learner's console does (not
instantly), so a busy moment a step teaches ("Inviting…") is what its picture shows.

### Personas and scenarios

`persona` and `scenario` are the demo's own (ARCH-009); the schema lists the ones scripts use
(`properties.persona.enum`, `properties.scenario.enum`, held to `src/content/scripts.ts` by a unit
test), and a name is added there when a script first needs it. Routes may name the scenario's records as `{idea}`,
`{run}`, `{app}`, `{employee}`, `{hire}`; the demo resolves them. The scripts written so far assume
the `established` world is the organisation **Northwind**, with the division **Technologies**, its
project **Court booking**, and the Admin **Ada Lovelace**.

### Commands

| Command | What it does |
| --- | --- |
| `make academy-install` | installs the academy, and the console's packages if missing (the preset needs them) |
| `make academy-content` | the content pipeline alone, with its report |
| `make academy-readme` | rewrites the counted parts of `docs/flows/README.md` (totals, the track tables, "What has no screen") from the five flow files; `make academy-lint` fails when they differ, so a flow added to a file cannot be left off its path |
| `make academy-dev` | Vite on :5470 with the test double at `/demo/` |
| `make academy-lint` / `academy-test` | ESLint (zero warnings) and tsc; Vitest |
| `make academy-build` | the site into `src/academy/dist/` (`SITE_URL` sets the QR code) |
| `make academy-assemble` | runs `make demo-build` when that target exists, then assembles `site/` |
| `make academy-pdf` | `site/academy.pdf` and `site/operator-handbook.pdf`, headless Chromium |
| `make academy-e2e` | Playwright against `site/` served under `/technologies.fa.endgame/` |
| `make academy-shots` | plays every step script against the built demo (fixed clock and viewport, reduced motion, each act played as the academy plays the step and awaited) and saves one WebP per demo step and per variation's last step under `public/shots/<FLOW-ID>/`, with `index.json`; a picture identical to the step before is named, not saved again, and unchanged files are not rewritten. `ACADEMY_FLOWS` limits it; `SHOTS_PORT` (default 5691) moves its server |
| `make site` | shots, build, assemble, PDFs — the print version sets each step's picture under its text: the one element the step rings, pictured alone (never its neighbours) with even padding round it and its whole ring (`tools/print-crop.ts`), or the whole screen; never the cursor or the step's number. Each picture is printed at 202 dpi and at most 96 mm tall; a picture that would have to cut a line of words is taken again rather than cut — the screen read afresh and the element re-cropped each time (up to three), because a live screen (a run still posting its steps) can grow between the crop's reading and its picture, and a retry with the old crop cuts the same new row. A branch's end prints as words, never a picture. A step whose picture shows nothing new — the previous step's rectangle or inside it, the same once the bands round each ring are left out — reuses the previous picture and prints none of its own. Then the content build reads every print copy's pixels (`tools/print-pictures.ts`, `choosePrints`): a copy that shows almost nothing (an empty bar, a skeleton, a frame round one short line), or whose smallest words would print under 7 pt, is left out and its step prints its words alone; a copy that an earlier picture of its flow already shows — inside it at the same scale, the ring's line aside, with no word or control changed and more than a detail of it — prints its caption under its words and no picture. The caption line sits in its picture's unbreakable block; a block the printer pushes to the next page is drawn smaller to stay (to 85%, or 75% where the hole would pass a third of a page). A step's words stay whole unless they run long — a list, a table, or a paragraph past `LONG_WORDS` (1,500 characters, about a third of a page) — which may continue on the next page with three lines at least each side, rather than move on whole and leave the page before it half empty (RUN-01's fourth step, one 3,000-character paragraph, left a page 45% full). A block of code that fits a page moves whole; a longer one, or one that would leave a hole of more than a quarter page, may run on across the page, saying "Runs on to the next page" in its head only where the printer did cut it, and starting the next page instead where fewer than six of its lines would end a page. "You know it worked when" travels in one block with the step or branch before it. Each picture is a PNG reduced to a 20-colour palette and kept as a palette in the PDF, named by its bytes so it is printed once however many steps share it, and the PDF holds itself to a 15 MB budget; `tools/print-check.ts` refuses a picture under 200 dpi, a cut line, a reused picture printed twice, a picture that shows almost nothing, one whose words print under 7 pt, one an earlier picture of its flow already shows, a block of code whose cue says other than what the printer did or that leaves fewer than six lines before a cut, and a page less than 60% full in the middle of a flow; the PDFs carry an outline of every path and flow. Each PDF page between the covers has a running header and its number, drawn in the page's own margin boxes (`@page` in `src/index.css`; the front and back covers are a named page with neither, set on the whole sheet), and the contents give each flow's page (`tools/render-pdf.ts` renders three times: placed, filled from where the printer put each block, then filled with the contents' page numbers, reading positions from each pass's named destinations). The print version uses fixed-weight copies of the fonts (`tools/print-fonts.py`, `src/theme/print-fonts/`) so the PDF carries real text, the build fails on any picture (Type 3) font, and `tools/pdf-pack.ts` compresses the PDF's structure |
| `npm run script:new -- <FLOW-ID>` | scaffolds `scripts/<FLOW-ID>.json` from the parsed flow |

`DEMO_DIST` (default `src/demo/dist`) names the demo build that `site/demo/` is copied from.

## Data

Nothing is stored server-side, and there are no accounts (assumption 50): progress is per device.
The browser keeps `endgame-academy:progress:v2` in `localStorage`:

```
{ v: 2,
  flows: { "<FLOW-ID>": { step, furthest, done, started, seen, doneAt } },   // epoch ms; 0 = unknown
  last:  { flow, step, at } | null,                                          // "pick up where you left off"
  days:  ["2026-11-26", …] }                                                 // local days with a step shown, ≤ 400
```

- **Keyed by flow id, read against today's content**: an alias is filed under its flow, a step past
  a flow's new end is clamped to it, and a flow that is gone (or has no steps) is dropped without a
  word. The first version (`…:v1`, seen/done only) is carried forward once and removed.
- **Unavailable storage** (a private window, blocked site data, a full quota) is probed once; the
  store then keeps progress in memory for the visit and the progress page says so quietly. Another
  tab's change arrives through the `storage` event.
- **Pick up where you left off**: the cover, the Learn page and the progress page carry a card with
  the flow, "Step n of m" and its segments; the header carries a "Resume" pill (or "Next up", once
  that flow is finished). Opening a flow begun and not finished, with no step in the address, lands
  on its step, and the pager offers "Start from the beginning".
- **The headline figures** (`lib/data.ts` `figures`): "flows" is every client flow, what Browse lists, so the
  cover's figure is the sum of Browse's areas; progress is counted against the flows the paths teach
  (`pathFlows`), which About names beside the reference entries outside every path.
- **Derived, never stored**: per-path counts (the operator handbook apart from the client paths),
  *next up* (the next flow not done in the path's order — after the one just finished, then from the
  top — with any missing "Learn first" put ahead of it, however deep), the badge per finished path,
  the milestones (first, 10, 25, 50, 100 flows where the academy has that many; a whole path; every
  path, each dated from `doneAt`), and the streak (days in a row ending today or yesterday). So a
  reset, an import or a content change can never leave a badge the record does not prove.
- **The end of a flow**: Next on the last step is "Finish", which brings in "You know it worked
  when" and — once the flow is done — "Done — next: …", the path's count, any milestone it earned,
  and the next flow one tap away (in the panel and in the pager). A polite live region says it.
- **"Your progress"** (`#/progress`): the overall figure, the paths and their badges, milestones,
  the operator handbook apart, and the controls: export as a file or an `EGA2.` code (base64url of
  a compact JSON), import by pasting or choosing a file (merged: the furthest step of each flow, the
  earliest start, the newest place, every day), and reset after a confirmation. One line says it
  stays on the device.
- Progress is never drawn on paper: the print route renders no shell, so the PDFs carry none of it.

## Invariants

- The markdown is the only source of flow text; `src/generated/` is never committed
  (`src/academy/.gitignore`).
- A flow with no steps fails the build unless the README lists it as not placed —
  `tools/parse-flows.ts`, proved by `tools/parse-flows.test.ts`.
- Every script validates against the schema and the flows, or the build fails —
  `tools/validate-scripts.ts` and its test.
- No colour literal in the academy's source; every colour, radius, shadow, font and motion is the
  console's, through its Tailwind preset — `src/theme/tokens.test.ts`, and ESLint refuses arbitrary
  Tailwind values.
- Client navigation (paths, browse, search) never mixes an operator-handbook flow into the client's
  results; the search page lists the handbook's hits apart, under their own heading, each marked as
  the handbook's —
  `tests-e2e/academy.spec.ts`.
- The site requests nothing but its own files; the QR code is generated at build.
- The Pages workflow runs on push to `main` and manual dispatch only, never on a schedule.
- Nothing on a phone scrolls sideways: every page type is checked at 390 × 844 with touch
  (`document.documentElement.scrollWidth <= clientWidth`) — `tests-e2e/academy.spec.ts`.
- Progress never leaves the device, and the model's rules (seen, done, resume, clamp, merge, reset,
  import and export, storage unavailable) are held by `src/progress/*.test.ts`.
- Every step of every script, on both consoles, rings what it names whole: the ring holds it, its
  line runs through no words or controls, no bar of the console stands over it, it is not parked at
  the foot of its view with more below, and its number hangs on it on clear ground (measured on the
  page: on no words and no control) and never shows without it; every phrase its caption quotes is
  on the console's screen; and a step's ring never names words that the flow's step before or after
  quotes while its own does not (a caption off by one); a ring round a control holds no other control, a ring
round a whole form never stands for a caption about one of its fields, a passing state a step rings ("Inviting…")
is still on screen when the ring is read, and round a bottom-bar tab the number hangs outside the ring; and the
first ring of HIRE-02, EMP-04 and TALK-06 comes within a second of the console settling, laid out in at most
two places — `src/frontend/tests-demo/academy-scripts.spec.ts`.
- The player never scrolls the window by itself, at any size — nor does the console in its frame (its
  own `scrollIntoView` and focus are kept inside the demo's page, ARCH-009), held at 375 and 768 on
  every step of ONT-02, ONT-04 and ORG-19 with the real console; the steps are set out once at every
  width, each whole; at 768 the frame's place and size are
  the same on every lesson and through a branch; while a branch plays the outlined step in view is
  the branch's — `tests-e2e/academy.spec.ts`.

## Decisions

| Decision | Why | Alternatives rejected |
| --- | --- | --- |
| Hash routing, classic iife scripts (the code, and its content beside it) | Works under any sub-path, on Pages without rewrites, and from `file://`, where module scripts and `fetch` are refused | History routing (needs rewrites); fetching JSON at runtime (fails from `file://`) |
| The README's track tables decide each flow's path and how it is reached | They are the documented academy path; the per-flow "Level" agrees with them | Deriving paths from the Level field alone |
| A prebuilt MiniSearch index with ids and hyphenated words kept whole | Typing a flow id or a message seen on screen must find the flow | A runtime-built index; a hosted search service (a network call) |
| Enter in the search box opens a flow only when the learner picked its row with the arrows or the pointer, or when the query names one flow beyond doubt (`namedBy` in `lib/data.ts`): its id or an alias, its title word for word, or a sentence of five words or more that only that flow's screen shows (a refusal pasted from the console); anything else opens the results page. The row marked in the list is always the one Enter opens — none until one is picked or named — so the first arrow down picks the first row | A person who pastes "Endgame is invite-only. Sign in, or register with the invitation code" or types a flow's title expects that flow; one who types a few words ("passkey invitation") or a button several flows press ("Sign in with a passkey") is browsing, and Enter jumping into the first lesson misled them (round eight, academy 11). A first row shown as chosen that Enter would not open told sighted and screen-reader users alike something untrue | Enter always opening the first row (round eight's defect); Enter only ever opening the results page, even for an exact title or a pasted refusal; a fuzzy "best score wins" threshold, which no learner can predict |
| The bridge is postMessage with an envelope and echoed ids | The demo is a separate build by another lane; a message contract can be diffed and tested from both sides | Reaching into the iframe's DOM (couples the academy to the console's markup) |
| Spotlights by visible text, quoted exactly as the flow quotes it | The console carries almost no `data-testid`s, and the flows already name every control's words | CSS selectors into the console's markup |
| PDFs rendered from the site's own print route | One source; the print version is a page like any other | A second, PDF-only template |
| Progress per device, in `localStorage`, moved between devices by a file or a code | The site is static with no server, and makes no request beyond its own files; accounts would add a service and personal data for a learning aid | Accounts and a sync service; a URL that carries the progress (it would leak into history and shared links) |
| On a wide screen the player is one view with the steps in a column that scrolls beside the console, rather than a long page with a sticky console | The console, the title and every control are in view on arrival at any size, the console never slides under the header, and on a 2560 screen the console gets the width | A long page with the console sticky beside the steps (controls fell below the fold; the console was capped at about 850 px) |
| A laptop window always gets the laptop's console as large as the window's height allows under the site's header, beside one column headed by the flow's title, at every laptop width — never a title band over the frame, never the page scrolled to make room (0.66 at the least; a short window gets the rail, below) | A band over the frame cost the console 0.05–0.06 of scale at 1280 and 1512, and two page shapes (title above at 1920, in a rail at 1512) read as two products (visual review 6, academy #4). At 0.575 its text was 6.9–8 px: a lesson nobody can read teaches nothing. A desktop learner learns the desktop's console: the docked pane, the wider controls and every lesson about them | Drawing the phone's console on a laptop (rejected on sight: a phone beside an empty column, and a lesson about the docked pane showing a full-screen sheet); a third, smaller laptop console (1024 × 640: every script re-checked at it); letting the frame overflow the window (the controls fall below the fold) |
| A short laptop window (1,280 × 800) draws the console at 0.8 or more, with no address bar, beside a rail with the step being read and "All n steps" — not at 0.67 beside a 320 px column | At 0.67 the console's words were 8 px and the frame reviewer called it worse than 0.75 (visual review 8, frame #16); the console is the lesson, and the step's own words read whole in the rail, every step a press away | A caption strip over or under the console (the height it costs takes the console back under 0.8); keeping 0.67 for the column (an unreadable console); a smaller site header on the player alone (one header across the site) |
| The console is drawn at one fixed size per device — a laptop's 1280 × 800, a phone's 390 × 640 — and scaled to a frame whose size depends only on the window | Every lesson plays on the layout its script was written and checked against, at every window size; the console never reflows, rewraps or changes zoom between steps; a phone learner sees the phone's real console, bottom bar and all | Drawing the console at whatever width the frame had (774–982 px on a laptop: the conversation stacked, desktop controls missing; a 341 × 449 phone frame showed the rail layout no phone shows) |
| One caption strip under the frame, and the step's number on the ring | A caption never covers what it explains, never jumps between inside and outside the frame, and never changes the frame's height | A bubble placed beside the ring inside the console (it covered neighbouring content, drifted from its ring, and resized the frame when it moved out) |
| `svh` for the stage, `dvh` only for the full-screen demo | The stage must not resize as the address bar collapses mid-scroll (the frame would reflow under the learner) | `vh` (too tall with the bar shown on iOS); `dvh` (jumps) |
| Alternative interfaces are tried in the academy, as working concepts on sample data, not built into the console behind a switch | The founder wants to browse them before the product changes; the academy is already published on every push, and a concept there cannot touch a tenant's data or the console's tests | Mock-up pictures (they cannot be tried); a feature flag in the console (it changes the product before a choice is made) |
| Captured images are generated, not committed (`public/shots/*/` is git-ignored); the Pages workflow makes them | They are reproducible from the scripts and the demo, and committing hundreds of binaries would churn the repository on every screen change | Committing them (repository growth, stale pictures) |

## Not built yet

- Lane D's demo console. Until it ships, `site/` has no `demo/`, and every live step degrades as
  described above.
- Scripts for any flow still without one; the build prints how many are scripted, and the About
  page shows it.
- A variation for every refusal in "What else can happen": scripts carry them flow by flow.

## Links

`docs/flows/README.md` (the fields and the academy path) · `src/academy/schema/step-script.schema.json`
· `src/academy/tests-e2e/academy.spec.ts`
