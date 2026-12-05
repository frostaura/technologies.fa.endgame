# ARCH-009 — The demo: the real console on an in-browser control plane

| Field | Value |
| --- | --- |
| **ID** | ARCH-009 |
| **Title** | The demo: the real console on an in-browser control plane |
| **Status** | Current |
| **Covers** | `src/frontend/src/demo/**`, the transport seam in `src/frontend/src/store/api.ts`, hash routing in `src/frontend/src/lib/router.ts`, `src/frontend/vite.config.ts` (demo mode), the `demo-*` Makefile targets |

## Context

Endgame is shown to clients, and taught by the academy (ARCH-010), without a stack behind it. The
demo is **the same React console**, not a replica: built with `VITE_DEMO=1`, it answers every
request from an in-browser fake of the control plane and plays runs from scripts, so research,
builds, approvals and conversations move as they do live. It is published as static files at
`https://frostaura.github.io/technologies.fa.endgame/demo/`, works from any sub-path and from
`file://`, and makes no network request at all.

## Components and boundaries

| Component | Where | Owns | Never |
| --- | --- | --- | --- |
| Transport seam | `store/api.ts` (`installTransport`, `apiFetch`, `platformOrigin`) | Where requests go: by default the browser's own `fetch` against this origin, unchanged; and the platform's address the console prints (an assistant's MCP addresses, an app's, a new organisation's host), by default this page's origin and in the demo `https://endgame.example`, the story world's host. | Knows the demo exists. The product build tree-shakes `installTransport` away. |
| Hash routing | `lib/router.ts` (`routeByHash`) | Console addresses after `#`, so a static host needs no rewrites. An address naming the page itself (its path and query, as code that reads `window.location` to come back later writes it) is the console's root. | Changes the product, which stays on the History API. |
| Entry | `demo/main.tsx` | Boot order: hash routing, the host, the device, the bridge, the first route. | Is imported by `src/main.tsx` — the product entry never imports `src/demo`. |
| Host | `demo/host.ts` | The world, the clock's 100 ms tick, sessionStorage, telling the console's cache what changed (`api.util.invalidateTags`), persona and scenario switches. | Holds console state: a reset makes a new Redux store. |
| Fake control plane | `demo/server/**` | One file per control-plane endpoint file in `routes/`, the same role rules (`access.ts`) and the same refusal words (`http.ts` problem bodies), and a fake `EventSource` for run logs. | Answers an address it has no handler for: that is a loud console error naming it, and a failing unit test. |
| Run engine | `demo/server/engine.ts`, `scripts.ts` | Scripts for research, build, conversation, memory review and suggestions; a clock (play, pause, speed, seek); approvals that stop a run until answered. | Saves scripts: a run saves only its script name, parameters and position, and its steps are rebuilt from them. |
| Story world | `demo/world/default.ts`, `story.ts`, `scenarios.ts` | Northwind and two more organisations, all invented, every address on `.example`. Scenarios and personas. | Names a real company or person. |
| Device | `demo/device.ts` | `navigator.credentials` answered by an in-page "your device" sheet (approve or cancel). Embedded, it never answers on a timer: it waits for the lesson — a step that chooses on the sheet (it is not demo chrome, so a step can ring and click it), or a step's `wait`, during which the person approves. Standalone with `device=auto`, it approves itself after 0.7 s. | Is real WebAuthn. The development sign-in is never offered (`auth/options` says so, `auth/development` is 404) — except in the two scenarios that play a development deployment (`s1-development-sign-in`, `s1-development-apps`), for the Developer track. |
| Hosted apps | `demo/hosted/**` | The Edge's own pages, copied from `Endgame.Edge/Pages/*.cs` and `Access/*.cs` with their wording and CSS, the access gate's decisions, and a small reading-list app behind them, at both addresses. | Runs the Edge's scripts: their passkey ceremonies and control-plane calls are answered by the demo. |
| Bridge | `demo/bridge.ts`, `overlay.ts`, `placement.ts` | The academy's postMessage protocol and `window.endgameDemo`; the spotlight ring with the step's number and the soft cursor, also on an Edge page drawn in its frame (it shares the origin). | Blocks a click: every overlay is `pointer-events: none`. Writes words over the console: a step's caption is the academy's, under its frame. |

A link that leaves the console (`https://…`) is caught before the browser follows it: a hosted
app's address opens its pages inside the demo; anything else shows a small notice. An in-page link
(`#main`, "Skip to the content") moves the focus there instead of changing the console's route.

A hosted app is opened at `#/__app/<appId>/path/<rest>` or `#/__app/<appId>/subdomain/<rest>` (in a
script, `/__app/{app}/path/`). Who the visitor is follows the persona: signed in to the console, a
member with a role there or without one; `end-user`, the app's first registered end user (signed
out, with their passkey still on the device, when the app is no longer shared with them);
`invited`, an address it was shared with. Signed out, "Sign in with a passkey" signs in the first
console account on the device with a role on the app. A member signing out at an app on the
platform's host ends the console session too. An app id Edge does not know shows "There is no app
at this address" (the Edge's 404 for an app-shaped address that is no app's on an organisation's host), whose "Go to Endgame" opens the
console; a link on any Edge page to the console's own host does the same.

## Interfaces

### Build and run

| Command | What it does |
| --- | --- |
| `npm run build:demo` (in `src/frontend`) | `VITE_DEMO=1 vite build`: one self-contained `dist-demo/index.html` (script, styles, fonts and the icon sprite inlined, IIFE so `file://` runs it) plus `brand/`. About 1.4 MB, 0.56 MB gzipped. |
| `make demo-build` | The above, copied to `src/demo/dist/` (where the academy's `make site` looks); prints that path last. |
| `make demo-test` | Vitest for `src/demo`: the rules and refusals, live work, and endpoint coverage. |
| `make demo-e2e` | Playwright against the built demo from a static server under `/technologies.fa.endgame/demo/` and from `file://`, asserting no request leaves the page and no console error; the bridge driven from a parent frame; every academy step script (`src/academy/scripts/*.json`) played against the demo (below); and the controls sweep (`tests-demo/controls.spec.ts`): at a phone, a phone on its side, a tablet (all by touch) and two desktops, every enabled control on every screen — as the Owner of `default`, as each other persona, and at every scenario's own start — pressed from a fresh world and required to do something a person sees; no list of places offers one twice or only where you are; every disabled control says why. `PW_PORT` stays in 5500–5599; `DEMO_WORKERS=3` runs it on three workers (the sweep is a few hours on one). |
| `make demo-check` | Builds the product and fails if any demo string reached `dist/`. |

### Address

`index.html?persona=<persona>&scenario=<scenario>[&embed=1][&device=auto]#/<console route>`

- `embed=1`: no demo chrome inside the frame, and the device approves itself. Standalone, a slim
  "Demo — mock data" strip carries persona and scenario switchers, play/pause, speed and "Reset
  the demo": one row from 1,024 px; below that one 44 px bar (the persona, and "Change", which opens
  the same controls in a sheet). It scrolls away with the page, and beside a phone on its side it
  starts after the rail.
- With no `#…`, the scenario's own route opens.

### Personas

| Persona | Who | Aliases |
| --- | --- | --- |
| `owner` | Mara Ellison, Owner of Northwind | `assistant`, `host-admin` |
| `admin` | Ada Lovelace, Admin | |
| `builder` | Lena Fischer, Builder | |
| `viewer` | Priya Shah, Viewer | |
| `division-admin` | Ines Duarte, Admin of Technologies only | |
| `operator` | Nell Avery, FrostAura operator (God mode), Owner of the organisation FrostAura, where top-up requests reach her | |
| `invited` | Tobi Adeyemi, invited with code `LARK-7Q4M-2PXD`, not yet registered (signed out) | |
| `end-user` | Signed out of the console; a registered end user of a shared app | |
| `signed-out` | Nobody | |
| `first-run` | Kit Marlow, signed in on a fresh install with no organisation | |
| `two-organisations` | Kai Moreno, a Builder at Northwind and an Admin at Quayside Bakery (the organisation switcher) | `two-orgs` |
| `no-role` | Sol Hart, signed in with a passkey, no role in any organisation once organisations exist | |

A persona switch keeps the world; a scenario switch builds a new one.

### Scenarios

One function each, editing the default world; `+` composes them left to right
(`?scenario=build-running+low-credits`). Each may name its route, a moment to jump to, a persona,
and what `{idea}`, `{run}`, `{app}`, `{employee}` and `{hire}` in a route stand for.

| Scenario | What | Aliases |
| --- | --- | --- |
| `default` | Northwind, busy: research on the tide board and the reading list's build playing live | `established` |
| `quiet` | Northwind with nothing running | |
| `fresh-install` | Nobody has registered | |
| `empty-organisation` | An organisation with nothing in it | `first-idea` |
| `research-running`, `research-verdict` | Research live; research at its verdict | `researching` |
| `verdict-build`, `verdict-change`, `verdict-do-not-build`, `verdict-red-line` | A verdict of each kind | |
| `build-running`, `build-plan`, `build-sent-back`, `build-security-finding`, `build-published` | A build live, or at a named moment | `building` |
| `build-waiting-on-plan` | A build stopped for the plan's sign-off | |
| `build-failed` | A build that did not succeed | |
| `app-busy`, `app-asleep`, `app-paused`, `app-crashed`, `app-never-measured` | Apps in every state | `app-live` |
| `employee-memory`, `hire-pending` | An employee with history; a hire waiting | |
| `low-credits`, `at-overdraft-limit`, `budget-spent` | Credits nearly gone; the overdraft limit reached; a division's budget spent | |
| `god-mode` | Every organisation, as an operator | |
| `manage-tree` | Manage: the archived division Events (with history, so it cannot be deleted) and the empty project Gift Cards (which can) | `archived-division` |
| `messy-tree` | Real data's mess on the chart and Manage: a division with a long name and twelve projects, some named in whole sentences | |
| `account` | Your account: passkeys and roles | |
| `employee-released` | An employee who was let go, memory archived | `employee-let-go` |
| `two-organisations` | A person in two organisations | |
| `screening-offline` | God mode with no model to screen a new organisation (it needs the operator's own decision) | |
| `operator-no-organisation` | A FrostAura operator who holds no role in any organisation: home is the God-mode panel | |
| `tree-unreachable`, `tree-refresh-fails` | Home cannot reach the control plane until the person clicks (its own 15 s polling keeps failing; "Try again" works); or it loads, then every refresh fails | |
| `ontology-unreachable` | The organisation graph cannot be read once | |
| `notifications-unreachable`, `notifications-refresh-fails` | The feed cannot be read until you press Try again; or it loads, then every refresh fails | |
| `status-unhealthy`, `status-no-services`, `status-unreachable`, `status-refresh-fails` | System status with the Runner not answering; with no services at all; unreadable once; read once, then failing | |
| `session-unreachable` | The session check cannot reach the control plane once | |
| `s1-app-public`, `s1-app-private`, `s1-app-not-published` | Tutor Match, as a visitor meets it: public, private, or with no published version yet | |
| `s1-app-unshared`, `s1-app-made-private` | Court booking after an Admin stopped sharing it, or made it private (for the `end-user` persona) | |
| `s1-session-check-fails` | The first session check gets a bare 503, as from a gateway with no control plane behind it | |
| `s1-keys-at-limit` | Mara already holds 50 live assistant keys | |
| `s1-development-sign-in`, `s1-development-apps` | A development deployment (`ENDGAME_DEV_LOGIN=true`): on a fresh install, and with Northwind's apps | |
| `s4-hiring`, `s4-hires-all-decided`, `s4-hire-manager-gone` | Technologies' hiring with Lark waiting, Sol hired by auto-mode and Bea declined; every proposal decided; Lark drafted to report to Tomas, since let go | |
| `s4-contractor-working`, `s4-contractor-finishes` | Odile's data contractor at work; and finishing inside a playing run (`s4:contractor-finished`): its lesson to Odile, its role raised and hired | |
| `s4-employee-record`, `s4-employee-working`, `s4-employee-team`, `s4-employee-at-cap` | Kasper with his tasks; at work on a live run; with Mina reporting to him; at his monthly cap, told so | |
| `s4-employee-long-record` | Kasper after a long season: sixty things remembered and forty pieces of work in every state, with long titles (the real stack's busiest record) | |
| `s4-idle-sweep`, `s4-released-with-memory`, `s4-memory-to-tidy` | Ruth idle under checkpoints and Ivo let go by the sweep; Tomas let go with his memory; Kasper's memory with a note learned twice and one removed | |
| `s4-never-topped-up`, `s4-credits-at-zero`, `s4-below-zero`, `s4-top-ups-waiting` | Northwind never topped up (no top-up on record, nothing to spend: CRED-01 step 1's note), the balance at 0, at −120, and five top-up requests already waiting | |
| `s4-operator-log`, `s4-operator-log-empty` | Northwind's operator log with every kind of entry, and with none | |
| `app-private`, `app-public`, `app-shared-empty` | Court booking private, public, or shared with nobody yet (`scenarios.s5.ts`) | |
| `app-long-history`, `app-not-published` | Court booking with more versions than a page shows; Tutor Match with nothing published, nothing run (so it can be deleted) | |
| `app-restore-fails`, `app-rebuild-fails` | Bringing a version back, or "Rebuild and restart", cannot start the app | |
| `app-wake-slow`, `app-wake-busy`, `app-unreachable`, `wake-failures` | A wake the Edge cannot finish: over 30 seconds, no room, unreachable; `wake-failures` puts one of each (and an unpublished app) side by side | |
| `outage` | The host cannot be reached: Cloudflare's outage page at Court booking's address | |
| `ask-unavailable`, `dashboard-full`, `dashboard-question-broken` | No model route, so nothing about an app can be asked; Court booking's dashboard at its 30 questions; Court booking's dashboard keeping a question that no longer runs (only there, so no other lesson shows a failure it does not teach) | |
| `no-secrets` | No secret set anywhere in Northwind | |
| `s3-research-failed`, `s3-research-cancelled` | The tide board's research ends with no verdict, or was cancelled: "Try again" on the idea and the run (`scenarios.s3.ts`) | |
| `s3-checkpoints`, `s3-start-checkpoint` | Northwind in checkpoints mode, so a verdict waits for you; Learning asking "Start this work?" before research begins | |
| `s3-waiting-for-budget`, `s3-checkpoints-waiting-for-budget`, `s3-build-waiting-for-budget`, `s3-budget-runs-out` | Learning with 5 credits left, so research waits for budget; the same in checkpoints mode, which waits too; 30 left with the reading list's build starting at 20 and its plan re-estimated at 60, so it waits for budget after its re-estimate (BLD-05); 1.4 left with the reading list's build estimated within it, so it starts and stops part-way for budget | |
| `s3-change-running`, `s3-change-failed` | A change to Court booking playing from its estimate; one whose check of what worked before still fails after its repairs | |
| `verdict-dropped`, `verdict-overruled`, `verdict-decided`, `verdict-researching` | A verdict you dropped; one you overruled; one you chose to build; an idea still being researched — on its own page (`scenarios.verdicts.ts`) | |
| `verdict-long`, `verdict-long-red-line`, `suggestions-long` | Real-sized research: a 200-character idea, a two-line headline, a summary in paragraphs, 21 products, 41 sources with very long addresses, 14 signals and four earlier overrules; the same over a red line, its reasoning written three times; five long suggestions, one reusing a thing twice, three taken or set aside | |
| `verdict-no-search` | The vans verdict as research writes it with no web search at all: products named from what it knew, no addresses, every strand at 0 searches and 0 sources, low confidence (`scenarios.verdicts.ts`) | |
| `s3-stage-rules` | Learning's build stage asks before `docs/app.md` changes and refuses `docs/decisions.md` | |
| `s3-suggestions`, `s3-employee-paused` | Two open ideas from the portfolio, one taken, one set aside; Kasper paused, so Court booking takes no new work | |
| `run-long` | A long build that did not succeed, shaped like the longest real run: about 2,000 events and 430 actions, a request cut at a word at 120 characters, a part sent back three times, its tasks held by roles while the hires wait (`world/longRun.ts`; the run page is designed and measured against it). Decided from an idea, so it can be tried again — from its page, or from the conversation on home, with its card | |
| `talk-rich-replies`, `talk-rich-replies-app`, `talk-rich-replies-employee` | The conversation's rich replies on home, on Court booking's page and on Kasper's: a table of what each app cost, a long answer under headings with lists, fenced YAML, bold, chips to apps, people, work and ideas by their real ids, and a long path in inline code that must wrap (`world/scenarios.talk.ts`; the same questions bring them in every scenario) | |
| `talk-web-search-approval` | Research the conversation started, waiting inside its card on a web search Northwind's research rules ask about first | |
| `talk-plan-approval`, `talk-plan-approval-app`, `talk-plan-approval-employee` | A change the conversation started, stopped at its plan for your sign-off (checkpoints, plan checkpoint on), from home, Court booking's page and Kasper's page | |
| `talk-card-failed`, `talk-card-cancelled` | A change the conversation started that failed (Try again on its card), or that was cancelled part-way | |
| `talk-part-states` | Two changes from the conversation: one whose last part did not pass, one stopped because a part's check needs a look | |
| `talk-over-estimate` | A change estimated at about 10, re-estimated after planning at about 15 with why, that cost more than that | |
| `talk-many-parts` | A change planned in six parts, under way | |
| `talk-text-only-employee` | Kasper thinking on `build-t2`, whose only model reads text only, so a picture attached in his conversation is refused before sending while Endgame's own assistant takes one (TALK-19's variation) | |
| `talk-retry-carried` | The reading list's failed build tried again from the conversation, the parts built before carried over, finished | |
| `talk-not-sent` | The first message cannot be sent (one 503), then can | |
| `talk-budget-stopped` | Northwind's own budget spent: the conversation's budget notice already in the thread, and on every new message | |
| `talk-long-history` | 32 turns over five days, two finished cards, a declined approval with its note and an approved one, replies with tables | |
| `talk-reply-interrupted` | The last turn ended failed with no reply (`endedWithoutReply`) | |
| `talk-midreply` | A long reply still being written; the clock plays it, about twenty seconds, so a reload part-way shows it resuming | |

Scenarios are kept one file per flow file, `world/scenarios.s<n>.ts` (the conversation's in
`world/scenarios.talk.ts`), each registered by one side-effect import in `host.ts`. Not in `scenarios.ts`: a scenario file calls its `defineScenario`,
so importing it there is a cycle whose `const` map is not yet initialised.

The academy's organisation, tree, notification and system flows use `world/scenarios.s2.ts`. A
failed read there is `World.outages`: a request by method and route pattern, answered normally
`skip` times, then failing `times` times (always, when unset) — as a problem body with `status`, or,
with none, as a control plane that cannot be reached (the fetch rejects, so the console says "could
not be reached"). System status follows `World.systemStatus` (services unhealthy in their probe's
own words, or none), with the server's eight services in `StatusOptions.Probes` order.

### Named moments (`clock { seek }`)

`research:screened`, `research:started`, `research:strand-existing|gap|demand`, `research:judging`, `research:verdict`,
`research:decided`, `research:finished`, `research:failed`, `research:budget-stopped`,
`research:waiting-for-budget`, `research:waiting-to-start`; `build:placed`, `build:hired`,
`build:plan`, `build:waiting-on-plan`, `build:waiting-for-budget`, `build:carried`, `build:part-1…n`,
`build:sent-back`, `build:repaired`, `build:budget-stopped`, `build:security-review`,
`build:security-finding`, `build:security-passed`, `build:published`, `build:finished`,
`build:failed`; the same for a change of a built app as `change:…`, with `change:screened` and
`change:red-line`; `conversation:thinking` (its steps taken, before the reply), `conversation:approval`,
`conversation:replied`, `conversation:budget-stopped`.
A budget, a checkpoint or a stage rule is read when its step is reached (an `effect` or an `ask`
step), so a setting changed while a run plays changes what it does next. A number instead moves every live
run forward by that many script milliseconds (approvals on the way stop it). Seeking to a name
approves any approval on the way.

### The academy bridge

Envelope, both ways: `{ source: "endgame-academy" | "endgame-demo", id: string, op: string, args?: object }`.
The demo accepts only `source: "endgame-academy"` and, embedded, only from its parent window. Every
reply echoes the request's `id`. An `act` is acknowledged at once (`op: "act"`) and finished by
`{ op: "step-done", args: { id } }`; any failure is `{ op: "error", id, args: { message } }`.
Unprompted, the demo emits `{ op: "ready", args: { embed, viewport } }` once and `{ op: "route", args: { route } }`
on every change of address. The same operations are `window.endgameDemo.goto | highlight | act |
clock | layout | reset` for tests, with `state()`, `inspect(target)` and `ring()` (whether the ring is
drawn, its box, the part of it in view and the area it is cut to) for the academy's checks, and
`catalogue(routes?)` — every scenario in the registry with its own start route and persona, the
personas, and the world's things (ids and names) — for the controls sweep
(`tests-demo/controls.spec.ts`), which walks every scenario and presses every control. The strip's
play button and speed read the clock as it is (`server/engine.ts` `setClock` / `onClock`), whoever
changed it: a reset, the bridge's `clock`, or the strip.

| op | args | Does |
| --- | --- | --- |
| `goto` | `{ route?, persona?, scenario? }` | Switches persona and/or scenario (a new scenario is a new world), then opens the route (default: the scenario's). |
| `highlight` | `{ selector? \| testId? \| text? \| label?, marker?, region?, none? }`; `{}` clears | Clears the ring already shown, waits (up to 4 s) until nothing on screen is still loading — no skeleton, no busy region — then finds the target (up to 5 s), scrolls what it shows into view and rings it with `marker` (the step's number) on its corner, and answers once the scroll has come to rest. `region: true` rings the target as it is (a region showing a state); `none: "<why>"` says the step has nothing to ring, and only clears. A `note` is accepted and never drawn. |
| `act` | `{ actions: Action[], instant?, marker? }` | Clears the step before's ring; with `marker`, rings where the actions play (the smallest box holding what they press or type into), looked for again every 100 ms until it is on screen and brought into view — so a step's first ring comes with the page, not after its actions; then performs the actions with a soft cursor and typed text; `instant` performs them with no motion. Each waits up to 6 s for its target. `press: "Tab"` moves the focus to the next control, as the browser does; `hover` rests the pointer on a target, so what the page shows on hover appears; `attach: { files: [{ name, text? \| base64? }] }` adds files to the open conversation's composer, as a person picking them would (ARCH-012). A `wait` approves an open (or opening) device sheet; a `wait` for a time then lasts until the control plane has answered what the step started, played or instant alike. |
| `clock` | `{ play?, pause?, speed?, seek?, hold?, release? }` | Plays, pauses, sets the speed, or jumps (a moment's name or milliseconds). `hold` holds every answer from the control plane (`host.ts` `holdAnswers`), so a passing state a step teaches — "Starting research…", "Waiting for your device…", a skeleton — stays on screen, and a highlight then rings it without waiting for it to settle; `release`, the next `act`, a `goto`, a `reset` or a cleared highlight (`{}`, as "Try it yourself" sends) let them go, answered in order. |
| `layout` | `{}` | Replies `{ op: "layout", args: { viewport, width, height, breakpoints, top, bottom } }`: the layout the console draws in this frame (`phone`, `tablet` or `desktop`), the frame's size, the widths it changes at (`lib/tokens.ts` `breakpoints`), and how much of the frame its own header takes at the top and its bottom bar at the foot, so an overlay drawn outside the frame can keep clear of them. Asking never changes anything. |
| `reset` | `{}` | Rebuilds the scenario's world from scratch and opens its route, as a first visit: every key the console keeps in the tab's storage (all named `endgame.…` — the mode, the organisation chosen, the one entered, the address kept across a sign-in) is removed, and so is what the demo holds for the page's life (an open device sheet, a half-way passkey ceremony, the hosted apps' device and reading lists) — `demo/pristine.ts`. A `goto` to another scenario does the same. |

A highlight that finds nothing replies `{ op: "highlight", args: { found: false } }` and draws
nothing, so a lesson never breaks in front of a learner; an action whose target is missing is an
`error`. Drift is caught at build instead: `tests-demo/academy-scripts.spec.ts` plays every academy
step script, and every variation from its own start as its own persona and scenario, against the
built demo on both consoles the academy frames — 1280 × 800 and 390 × 640 (a `device: "phone"`
script on the phone's only) — and fails, naming flow, step and size, when a step: has an action
that errors or a highlight that finds nothing; ends, on the phone, at another address than on the
laptop; draws no ring, or a ring that is cut or runs outside the console (unless its highlight is
`none`); draws a caption bubble; or rings what the step before rang with the same caption. A demo step with no highlight at all fails the run too: it says what
it is about, or `none` and why. An entry in `tests-demo/academy-allowlist.json`
(`{ flow, step, reason, variation?, size? }`) excuses a step, and an allow-listed step that passes
again fails, so the list stays true. Each test records what it checked as its `steps` annotation.
`ACADEMY_FLOWS=ID,PPL` plays only the scripts whose flow id starts with one of those prefixes.

A step is one moment however it is reached. For the identity flows (`SAME_MOMENT`), the check plays
the script a second time on the laptop's console, catching up step by step as a link straight to a step does, and fails
when a step's state (`endgameDemo.state()`: the address, who is signed in, the device sheet, the
heading, once the control plane has answered) differs from the state the step-by-step play left.

**At phone width.** The console's layout depends only on the width (and, on its side, the height)
of its own viewport. The academy's frame always draws it at one of two fixed sizes (ARCH-010): a
laptop's 1280 × 800, or a phone's 390 × 640, which is the phone layout with its bottom bar — so a
lesson plays on the layout its script was written for, and the scripts are checked at both. On a
phone a step can name something the page holds but does not show: a section folded to its row
(`[data-fold-body]`), a folded division, or the conversation in its closed sheet
(`[data-talk-target]`). `highlight` and `act` take what the words name outright and shown first;
else they ask the place that holds it to show itself (an `endgame:reveal` event, which the fold and
the shell answer by opening) and find it once shown — before taking a control that merely mentions
the words (a folded row whose summary lists "Hiring" is not the "Hiring" link inside it). A field
is found in a fold by its placeholder or label. So a lesson written at desktop size needs no phone
variant. The ring and the cursor are fixed to the frame's viewport above every sheet and the bottom
bar (`z-50`).

**How the marks look** (`overlay.ts`, `placement.ts`). The ring goes round the card or tile a
step's heading, label or figure sits in (`chooseSubject`: the nearest ancestor drawn as a card —
a border, a shadow, a ground of its own, a list item — that takes at most 62 % of the view's
height, holds every line of what was named and is at most 16 times its size — a panel fifty times
the size of one figure in it is not its card), not round one line of words; a control is ringed as
itself, and a speck (a 6 px dot) grows to what is around it. A box drawn as `display: contents`
has none to ring and is passed over. Words standing so close that the ring's line would cross them
(the eyebrow over a title, the hint under it, a label drawn partly over a field) are taken into
what is ringed, 64 px at most each way (`absorbNeighbours`), so a stacked header is ringed as one
block. A step about another thing inside a card an earlier step of the same lesson
rang rings that thing, not the card again. The ring stands 10 px off what it surrounds, closing to
the middle of a gap where a neighbour's words come nearer, never under 4 px. It is cut where the
scroll area it sits in ends (a pane, a sheet, under the sticky header, above the bottom bar) — a
line ended with an ellipsis or clamped is not a scroll area — kept 8 px inside the frame's edge
where its subject leaves room, and not drawn at all while what it marks is out of view or under a
dialog or sheet, even one over only part of it (a highlight closes such a sheet by its own
"Close: …" first, and a sheet opened to act in is closed again even when the act drew it anew).
The step's number hangs at a corner of the ring, by one rule (`markerPlaces`, `markerAt`): over the
top-left corner, else beside it, else on the corner itself (half outside the line, over the ring's
own padding), then the same three at the top-right, bottom-left and bottom-right corners — the first
with 6 px of clear ground round it (off words, controls and the console's edge), then the first with
a hair's room; where none outside is clear, the ring's own corner on empty ground, kept to the ringed row's own edge in a
list of rows set edge to edge (a phone's pages for a level), then over or under a corner slid out to the frame's edge (a
phone's cost line under the composer's tools); only then the one it covers least. It never goes inside the ring and never wanders along
an edge; it is bounded by the screen the console shows (the window less its bars), not by a card that
clips its own overflow. Round a tab of the phone's bottom bar it only ever hangs outside the ring, over the
page above the bar (a card's bare ground counts as ground there), coming down at most onto the tab's bare top,
never beside the tab's own icon or count, where it read as a count (final review A6). A control is ringed as
itself: a neighbouring control is never taken into its ring. A ring is first drawn once what it marks has held
still for 140 ms (at most 900 ms), after the scroll that brings it into view has come to rest, so it is laid out
once rather than chased (A9). Ring and number are placed in the same frame and neither is eased, so they
move as one while the console scrolls (visual review 8, frame #2, #3, #5); a ring cut to a sliver
is not drawn, nor its number (`data-demo-marker`). Words in an Edge page's frame that the demo's own
page draws over (the device's prompt and its scrim) are not a ring's neighbours. A subject
that is the whole screen — taller than the view, or more than 60 % of it, judged against the window
less the console's bars, never a card that clips its own overflow (`wholeView`) — is ringed by
nothing when the step names a region: a ring a few pixels inside the frame reads as a second bezel.
Named as a thing rather than a region, it is ringed by its first meaningful part (`partOf`): going
down toward what was named — or, where that is the subject itself, its first part with words in it,
a header row or the first card — the first element at most 62 % of the view's height and 60 % of its
area, never a ring cut by the view's edge through its rows. A step whose control a dialog, a sheet
or the device's own prompt still stands over (after any "Close: …" has been pressed) rings that
dialog, above its scrim, never the page behind it; the ring and its number are drawn in the demo's
top layer, over the scrim. Before it is drawn, what it surrounds is scrolled so it
shows whole (`snapScroll`): left where it is when it already does, with room around it; else its
top is snapped 20 px under the top of the view it scrolls in (under a sticky header), so a card is
never sliced and an approval shows with its Approve and Decline; one taller than the view keeps the
named element in view. Embedded, the scrollbar corner takes the page's ground. Embedded, the demo
never scrolls the page it sits in: every scroll — a step's own, and the console's (`scrollIntoView`,
a focus without `preventScroll`, which the bridge replaces with `scrollWithin` as a rule, not per
call) — moves the demo's scroll areas and its own window only, so the lesson page never moves under
the learner. The cursor is a
small arrow: its tip rests just inside the lower edge of the control it presses (`approach` in
`bridge.ts`), and it fades out after the press. It carries `data-demo-cursor`, so a capture can
leave it out.

A target is a CSS `selector`, a `testId`, or visible `text` / accessible `label`, matched in that
order of preference: buttons, links and other controls by accessible name (exact, then prefix,
then contained, whole words before part of a word, and a control that deletes or ends something
last), form fields by label, placeholder or aria-label, then the smallest element whose text holds
it. A spotlight prefers what the page calls the thing — a heading or label, or words that are
exactly it — over a control that merely mentions it, and never lands on a destructive control
unless the step names it outright. `tests-demo/academy-scripts.spec.ts` asks the demo
(`endgameDemo.inspect`) what each text spotlight landed on and fails a step that took a destructive
control it did not name, or matched only part of a word ("Mon" inside "month").

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://frostaura.github.io/technologies.fa.endgame/demo/bridge.schema.json",
  "title": "Endgame demo bridge message",
  "type": "object",
  "required": ["source", "id", "op"],
  "properties": {
    "source": { "enum": ["endgame-academy", "endgame-demo"] },
    "id": { "type": "string" },
    "op": { "enum": ["goto", "highlight", "act", "clock", "layout", "reset", "ready", "route", "step-done", "error"] },
    "args": { "type": "object" }
  },
  "allOf": [
    { "if": { "properties": { "op": { "const": "goto" } } }, "then": { "properties": { "args": { "type": "object", "properties": { "route": { "type": "string" }, "persona": { "type": "string" }, "scenario": { "type": "string" } }, "additionalProperties": false } } } },
    { "if": { "properties": { "op": { "const": "highlight" } } }, "then": { "properties": { "args": { "$ref": "#/$defs/targetWithNote" } } } },
    { "if": { "properties": { "op": { "const": "act" } } }, "then": { "properties": { "args": { "type": "object", "required": ["actions"], "properties": { "actions": { "type": "array", "items": { "$ref": "#/$defs/action" } }, "instant": { "type": "boolean" } } } } } },
    { "if": { "properties": { "op": { "const": "clock" } } }, "then": { "properties": { "args": { "$ref": "#/$defs/clock" } } } },
    { "if": { "properties": { "op": { "const": "step-done" } } }, "then": { "properties": { "args": { "type": "object", "required": ["id"], "properties": { "id": { "type": "string" } } } } } },
    { "if": { "properties": { "op": { "const": "ready" } } }, "then": { "properties": { "args": { "type": "object", "properties": { "embed": { "type": "boolean" }, "viewport": { "enum": ["phone", "tablet", "desktop"] } } } } } },
    { "if": { "properties": { "op": { "const": "layout" } } }, "then": { "properties": { "args": { "type": "object", "properties": { "viewport": { "enum": ["phone", "tablet", "desktop"] }, "width": { "type": "number" }, "height": { "type": "number" }, "breakpoints": { "type": "object" }, "top": { "type": "number" }, "bottom": { "type": "number" } } } } } },
    { "if": { "properties": { "op": { "const": "route" } } }, "then": { "properties": { "args": { "type": "object", "required": ["route"], "properties": { "route": { "type": "string" } } } } } },
    { "if": { "properties": { "op": { "const": "error" } } }, "then": { "properties": { "args": { "type": "object", "required": ["message"], "properties": { "message": { "type": "string" } } } } } }
  ],
  "$defs": {
    "target": {
      "oneOf": [
        { "type": "string" },
        { "type": "object", "properties": { "selector": { "type": "string" }, "testId": { "type": "string" }, "text": { "type": "string" }, "label": { "type": "string" } }, "minProperties": 1 }
      ]
    },
    "targetWithNote": { "type": "object", "properties": { "selector": { "type": "string" }, "testId": { "type": "string" }, "text": { "type": "string" }, "label": { "type": "string" }, "note": { "type": "string" } } },
    "clock": { "type": "object", "properties": { "play": { "type": "boolean" }, "pause": { "type": "boolean" }, "speed": { "type": "number", "exclusiveMinimum": 0 }, "seek": { "type": ["string", "number"] }, "hold": { "type": "boolean" }, "release": { "type": "boolean" } } },
    "action": {
      "oneOf": [
        { "type": "object", "required": ["click"], "properties": { "click": { "$ref": "#/$defs/target" } }, "additionalProperties": false },
        { "type": "object", "required": ["hover"], "properties": { "hover": { "$ref": "#/$defs/target" } }, "additionalProperties": false },
        { "type": "object", "required": ["type"], "properties": { "type": { "type": "object", "required": ["into", "text"], "properties": { "into": { "$ref": "#/$defs/target" }, "text": { "type": "string" } } } }, "additionalProperties": false },
        { "type": "object", "required": ["select"], "properties": { "select": { "type": "object", "required": ["into", "value"], "properties": { "into": { "$ref": "#/$defs/target" }, "value": { "type": "string" } } } }, "additionalProperties": false },
        { "type": "object", "required": ["press"], "properties": { "press": { "oneOf": [{ "type": "string" }, { "type": "object", "required": ["key"], "properties": { "key": { "type": "string" } } }] } }, "additionalProperties": false },
        { "type": "object", "required": ["wait"], "properties": { "wait": { "oneOf": [{ "type": "number", "minimum": 0 }, { "$ref": "#/$defs/target" }] } }, "additionalProperties": false },
        { "type": "object", "required": ["clock"], "properties": { "clock": { "$ref": "#/$defs/clock" } }, "additionalProperties": false },
        { "type": "object", "required": ["attach"], "properties": { "attach": { "type": "object", "required": ["files"], "properties": { "files": { "type": "array", "items": { "type": "object", "required": ["name"], "properties": { "name": { "type": "string" }, "text": { "type": "string" }, "base64": { "type": "string" } } } } } } }, "additionalProperties": false }
      ]
    }
  }
}
```

### Adding a handler

A console endpoint with no handler fails `make demo-test` ("endpoint coverage", which reads
`store/api.ts` and `store/sensitive.ts`) and logs `[endgame demo] No handler for METHOD /api/path`
in the page. Add it to the route file named after its control-plane endpoint file:

```ts
// src/demo/server/routes/work.ts — inside area("WorkEndpoints", { … })
"POST apps/{id}/restart": (req, { world }) => {
  const a = world.apps.find((x) => x.id === req.params.id);
  if (!a) throw notFound("The app");            // 404 "The app was not found, or you cannot see it."
  requireRole(world, a.path, "builder");          // the control plane's own 403/404 words
  a.running = "awake";
  world.changed.push("App", "Tree");             // RTK Query tags to refresh on screen
  return ok(appView(world, a));
},
```

Copy refusal words from the control plane; `notFound`, `forbidden`, `conflict`, `invalid` and
`problem(status, code, title, detail)` write its ProblemDetails bodies.

A handler that changes something also gets its plain title in `server/operatorLog.ts`: an operator's
change inside an entered organisation is written to that organisation's operator log as
`admin.<METHOD-path>` with that title (`OperatorActionLog.cs`), and an untitled one reads "Changed
something as an Admin".

The cascade (`GET/PUT/DELETE /api/cascade`, `GET /api/cascade/below`) is `server/cascade.ts`: one
adapter per kind over the world's own stores — a budget is the same cap the credits page reads, a
secret the same name the secrets page lists, an app's idle minutes the app's own — so a value set on
one screen is the value every other screen shows. A new kind or key with no store of its own lands
in `world.settings` or `world.context`.

The coverage test reads `store/api.ts` (every endpoint block, `injectEndpoints` too) with
`server/consoleEndpoints.ts`, which resolves literals, nested templates, ternaries and lookups in
a constant map (`PLURAL[level]`) to every address they can make; it fails, naming the endpoint, only
when an address truly cannot be read.

### Adding a scenario

```ts
// src/demo/world/scenarios.ts
defineScenario({
  name: "court-booking-shared",
  title: "Court booking shared with a new address",
  apply: (w) => w.shares.push({ appId: IDS.tableBookings, email: "new@northwind.example", invitedAt: new Date().toISOString(), registered: false, code: "TB-NEW1" }),
  route: "/apps/{app}",
  featured: { app: IDS.tableBookings },
}, "an-alias");
```

A run that should play is a `DemoRun` with `playback: { script, params, elapsed: 0, cursor: 0 }`;
a new kind of work is a `defineScript(name, (world, run) => steps)` in `server/scripts.ts`, built
with `Script` (`wait`, `event`, `effect`, `approval`, `ask` — an approval decided from the world when
its step is reached — and `mark`).

## Data

The world (`server/world.ts`) is plain JSON — users, organisations, the tree's nodes, memberships,
apps, ideas, runs with their event logs and playback positions, approvals, the workforce with
memory and track records, hires, tasks, spending, budgets, overdrafts, secrets (names only),
shares, dashboard questions, versions, notifications, suggestions, tokens, settings, rule sets,
top-ups and requests, the operator log and prices. It lives in the page, is saved to
`sessionStorage` under `endgame-demo:world` while the tab is open (a blocked storage only means a
reload forgets), and is rebuilt by "Reset the demo" or the bridge's `reset`.

Asking about an app is played by keywords in the question (`routes/breadth.ts`), so each answer the
console can draw has a question that brings it: a number, bars, a line, a table cut short or empty, a
question the app does not record, one that still fails after the free repair, and one that times out.
The export is a real gzipped tar built in the page (`server/archive.ts`): `manifest.json` in the
control plane's shape, `code.bundle` (a git bundle of the app's versions that `git clone` reads) and
`platform.json`; the demo has no database to dump, and its manifest says so.

The run scripts were modelled on two real run logs read from a development stack (a research run
of 40 events and a build run of 1,457): the same event types, payload fields, milestones and
sentences. Every name, id and address in them was replaced; none of the captured data is in the
repository.

The conversation's files (ARCH-012) are checked by their bytes as the control plane checks them
(`server/conversationKit.ts`: the same limits, refusals and words); a file of 512 KB or less is kept
with the world as a data URL, so it still opens after a reload, and a larger one is held only by the
page. "What it can use here" is read from the world as the control plane reads it: the answerer's
tier (`chat` can look at pictures and cannot search; `research` can do both; `build-t2` reads text only), the stage rule sets for
`web_search`, the apps and stopped work beneath the scope, the secrets on its chain and the
organisation's keys. Approving work a conversation asked for appends `work.started` to the
conversation's run, and its history lists each turn's run with its tool count, that work, and
whether it has its reply (`replied`), ended without one (`endedWithoutReply`) and the sentence
that says so (`interruption`, `ReadModels.Interrupted`'s words).

The conversation's approvals read as the Runner's do (`ApprovalWording`, `AgentLoop.Question`): the
act and the app or stopped work by its own name, then the owner's own words of the turn in
typographic quotes, cut at a word (`server/http.ts` `clampWords`, `Words.Clamp`), with no "?" after
a quote; the detail says what approving does; the scripted rephrasing is in `technical`. Run titles
are cut at a word with "…". `approval.answered` carries `by` (the person's id) and `byName`. The
sentence after an answer is decided when it is reached, from what approving did
(`DemoApproval.outcome`): the work it started, or the control plane's refusal of it, which the
conversation then says — an answer is never refused because the act was. Once a turn has named
the stopped work it asks to try again, it keeps naming it, so its steps rebuild the same way. A try
again carries on from the earlier attempt's placement, agreed plan and passed parts
(`BuildWorkflow.CarryOverAsync`). Every `task.claimed` names a `holder` with `holderKind`
(`employee`, or `role` while nobody is hired); a plan's re-estimate carries `reason` and
`previousCredits`; `read_organisation 'contents'` returns each division, project and app with its id.
Replies are Markdown where it helps (`richAnswer` in `server/scripts.ts`): the questions that bring
each kind are in `scenarios.talk.ts` (`RICH_QUESTIONS`). A stage's rules are checked for every tool
call made under a stage, reading ones too, so research's web searches can ask first.

## Invariants

- The product build contains no demo code — `src/main.tsx` never imports `src/demo`; checked by
  `make demo-check`.
- No request leaves the demo page — asserted by the demo e2e, from a sub-path and from a file.
- No address the console prints names the page's own origin: the demo's is `endgame.example` — the demo e2e.
- A reset leaves nothing of the lesson before it — `demo/pristine.test.ts` (every console storage key is in the `endgame.` namespace it clears) and the demo e2e.
- Every endpoint in `store/api.ts` and `store/sensitive.ts` has a handler — the coverage test.
- A secret's value is never kept — the handler drops it; a unit test checks the world.
- The demo's refusals are the control plane's words — unit tests pin the key ones.

## Decisions

| Decision | Why | Alternatives rejected |
| --- | --- | --- |
| The real console with a fake behind a transport seam | It is the product a client buys; a replica drifts the day a screen changes. | A recorded click-through; a separate demo app. |
| One inlined IIFE page | A module script cannot load from `file://`, and a single file needs no host configuration. | ES modules with chunks (break `file://`). |
| Scripts rebuilt from name and parameters | The world stays JSON for sessionStorage, and a run's steps can be inspected by the academy. | Saving closures; replaying raw captured logs (real names, 1.9 MB). |
| `EventSource` and `navigator.credentials` replaced inside the demo only | The console's run stream and passkey code call the browser globals directly; the replacement is installed by the demo entry, never by product code. | Editing feature screens to take a transport (owned by other lanes). |
| Hash routing behind a runtime switch | A static host has no rewrites; the product keeps real addresses. | A 404.html redirect trick. |
