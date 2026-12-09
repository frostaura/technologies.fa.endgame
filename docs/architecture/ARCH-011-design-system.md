# ARCH-011 — The console's design system

| Field | Value |
| --- | --- |
| **ID** | ARCH-011 |
| **Title** | The console's design system: tiers, primitives, status vocabulary, palette |
| **Status** | Current |
| **Covers** | `src/frontend/src/lib/tokens.ts` (including `pageAt`, the page column's thresholds), `src/frontend/src/lib/format.ts`, `src/frontend/src/lib/estimates.ts`, `tailwind.config.ts`, `src/frontend/src/components/ui/**`, `src/frontend/src/components/{Fold,Sheet,BottomNav,states}.tsx`, `src/frontend/src/features/shell/**`, `src/frontend/src/design.test.ts`, `src/frontend/tests-demo/{phone,shared-layer}.spec.ts` |

## Context

Three blind visual reviews of the console (desktop, the real stack, the console inside the academy's
frame) and a fourth at phone and tablet sizes found about 240 problems. Most were the same few
missing pieces seen on many screens: a side panel drawn as a full-height white slab, sentences set
in big-number slots, chips that wrap, five tints and three gradient heroes on one screen, dashed
boxes that read as placeholders, four confirmation styles, a header that wraps at 768 px, and a
phone on its side drawn as a stretched portrait. This document is the shared layer that replaces
them. Every feature lane builds on it; none re-draws it.

The house look is **black on white with one accent** (`primary`, blue). Status colour lives only in
small tags and meters. `docs/design/canvas/` remains the reference for layout, copy tone and motion;
where it shows a gradient band or hue-coded icons, this document wins.

## Layout tiers

Widths are the console's own viewport (inside the academy's frame, the frame's width).

| Tier | Width | What the shell does |
| --- | --- | --- |
| phone | < 640 (any height, upright or not) | One column; the compact header, which is pinned and slides away on scroll down and back on scroll up, naming the PARENT until the page's title scrolls under it and then this place's short name (one name, never the title twice); the bottom bar (one equal slot per item, so a bar of three leaves no hole; every tab is its icon over its word, so no tab changes shape between personas — the balance is the Credits tab's word under its icon, never a mark over it, never a "0" for an organisation never topped up; every page marks its tab: the org chart and everything in its tree are Home's — an app, a run, an employee, a hire, and a Manage, People, Hiring, Secrets or Autonomy page about a place below the organisation — while a page that exists only in the More list (the organisation-wide ones, AI assistants, System, your account) is More's; Alerts and Credits are top levels, with no way "up"); sheets. While a field outside a sheet is typed into, the bar steps aside and the header tucks (`data-typing` on the root), and `--nav-safe` drops to the safe area so a page's action bar docks to the keyboard. A short upright window — a phone with its keyboard open, 375×450 — stays this layout. |
| **rail** (`rail:`) | height < 500, **wider than it is tall**, width 560–1023 — a phone on its side | The bar becomes a 4.5 rem rail at the left edge; the header is one line; the page is ONE full-width column beside the rail, its side cards under it two across; bottom sheets are a panel at the right sized to what they hold. Never applied to an upright window: content is never crushed beside a rail. |
| tablet | 640–1023 | The header on ONE row that never wraps: the mark, the organisation switcher, the Credits chip, Talk (on every page: it opens the conversation's drawer from the right, ARCH-012), the bell and the account menu, which holds the mode switch, System and Sign out below `hd`; where you are on a row of its own. The side panel's cards under the page, two across. |
| desktop | ≥ 1024 | The page beside the side panel (22 rem). A page with no conversation of its own keeps the pane's collapsed rail ("Talk", opening the org chart's), so the page column is one width between pages. The header sticks on every page from a tablet up, with or without the docked pane; its height is `--shell-chrome` and the page's scroll padding, and the side panel sticks under it. |
| `hd` | ≥ 1100 | The mode switch, System status (a link of its own, never inside the switch, in both modes; its word from `xl`) and Sign out sit in the header row. Below `hd` the account menu holds them. |
| `xl` | ≥ 1280 | Sign out shows its word. |
| `2xl` | ≥ 1536 | The trail moves into the header row (below it, the trail has a row of its own under the bar, at the window's width, so the mode switch and the controls never squeeze it). |
| `3xl` | ≥ 1600 | `ContentGrid` sets independent sections two across; the side panel widens to 26 rem. |
| `4xl` | ≥ 2000 | Nothing is capped: the page column (page and panel) runs the window's width at the header's gutters, as the header does on every page, with the docked conversation or without it, so the mark, the controls and the page's left edge never move sideways between pages (ARCH-012). A page holds its words at a readable measure itself and uses the room with its own columns; it never draws a centred column in a wide window. |

### The page column

The tiers above are the WINDOW's. A page that changes its own layout — sections side by side, tiles three across, a
column beside its main one — asks the room it really has: the shell's page column (`main`, the named container `page`,
class `page-column`), which beside the docked conversation and the side panel is far narrower than the window (a 1920
window leaves it about 900 px with the pane open, about 1,380 with the pane collapsed to its rail). Its thresholds are
`pageAt` in the token layer, used through three variants that are container queries on `main`:

| Variant | Page column | Use it for |
| --- | --- | --- |
| `page-medium:` | ≥ 48 rem | Two of something small side by side (a dashboard's tiles two across); an app page's two fixed columns of sections, so beside the docked conversation at 1280 the page is never one long column |
| `page-wide:` | ≥ 60 rem | Two independent sections side by side; small tiles three across |
| `page-split:` | ≥ 73.75 rem (1,180 px) | A main column with a 32 rem one beside it (`grid-cols-run-wide`): a run's steps, and its figures and plan |

A `page-*:` class outranks a window class (`lg:`, `xl:`) on the same property — the room the page has is the last word.
A page never measures its own width in script to choose a layout, never switches its sections on the `4xl` window tier,
and writes no arbitrary container query: a new threshold is a named entry in `pageAt`, exactly as the table's are in
`tableAt`.

Text runs at a readable measure (`max-w-prose`) wherever it is a paragraph. `touch:` marks any screen
worked by touch (a coarse pointer, or the phone layouts): every control there is at least 44 px, on a
tablet as on a phone (the demo suite walks every main screen at 375, 768, 834 and 1024 with touch).

The header's balance is a neutral chip — "Credits", the figure, a small dot: green with room to spend, amber when at
the last 30 days' pace it runs out within the month, red at or below zero, grey for an organisation never topped up
(`balanceState`, `lib/balance.ts` — the one rule the dot and the Credits hero's figure both read). Never a coloured pill. God mode is one slim bar (32 px; 44 where worked by touch) — "God mode",
the way out, and a chevron that expands what it means.

## Primitives

| Primitive | File | Use it for | Rules |
| --- | --- | --- | --- |
| `AppShell` | `features/shell/AppShell.tsx` | Every page's frame | Pages pass `crumbs`, `aside` or `talk`, and children. Never draw a page's own outer columns. |
| Side panel | `AppShell` (`SidePanel`) | Whatever a page passes as `aside` | Each top-level block is drawn as a card that ends with its content. The column sticks while it fits the screen and scrolls with the page when it does not. |
| `SideCard` | `components/ui/page.tsx` | A titled card in the side panel | — |
| `useShowAll(items, n)` | `components/ui/page.tsx` | Any list that can outgrow a screen (a run's tasks, an employee's memory) | Shows the first `n` and "Show all N". |
| `PageHeader`, `TITLE`, `SECTION`, `SIDE_TITLE` | `components/ui/page.tsx` | The page's h1 (one size: 3xl, 2xl on a phone) and a section's h2; a card's own title (`SideCard`, a fold, any card's h2) | Every heading is in the display face — one face per heading level. **A page's title is words only, on every page** — never an icon beside it. A page is told apart by its title and the trail above it; icons stay where they are consistent: the navigation, side-card and section headings, folds, empty states. A page whose h1 is drawn by hand uses `TITLE`. |
| `ContentGrid` | `components/ui/page.tsx` | Independent sections | One column, two from 1600. Sections of very different heights that flow down columns are a measured masonry instead — `useMasonry` + `stack` (+ `evenTwoColumns` for two columns that end together) in `features/home/masonry`, as the verdict's evidence and an app's sections use — never CSS column balancing, which leaves holes. `equal`: like cards in one row are one height (pin what ends a card with `mt-auto`). |
| `Welcome` | `components/ui/page.tsx` | A page that is one message: a first run, a person with no role | A centred composition: a card at the `welcome` width in the middle of the page column, its mark (any mark drawn in one 56 px tile), a balanced title (`text-balance` only balances: the token layer has no size of that name), the words and the one thing to do — never a full-width card with its words in the left 800 px. |
| `Updated` | `components/ui/page.tsx` | When something was last read | "Updated just now", "Updated 3 minutes ago", kept current, muted, the exact time in its tooltip — never a bare clock ("Generated 13:18:34."). |
| `Popover` | `components/ui/popover.tsx` | **Every menu or popover a control opens in place** (the account menu, a row's "More", a quick-links overflow) | Drawn in the top layer (a portal), so no card, sticky header or bar is ever painted over it; below its trigger, 8 px off, flipping upward when there is no room below and more above, and then ending under the sticky header, never over it; never taller than its room, scrolling inside; follows its trigger; closed by a press outside or Escape (the focus back on the trigger); opened by a lesson's `endgame:reveal` (`onReveal`). It wears `MENU`. |
| `Checkbox`, `Radio`, `CheckRow` | `components/ui/check.tsx` | A choice made in a form and saved with it | The house's own box (circle), never the browser's: the field's 3:1 edge, the accent fill with a white tick (dot), the house focus ring; in a `CheckRow` the whole row is pressed, a thumb's height on touch. A setting that takes effect at once is a switch. |
| `filled` | `components/ui/field.tsx` | Whether a form's primary may be pressed | ONE rule: a form's primary is disabled until every field it needs holds something (spaces are nothing), then enabled, with what is wrong said beside the field when sent; a form that may be sent empty never disables it. A form never checks emptiness by hand (a guard). Secrets is no exception: its Save waits for the name and the value both (console-small 8 #34). A disabled primary says what is missing: `stillNeeded(["a name", name])` gives "Add a name first." (or null), drawn by `StillNeeded` beside the button, which names it with `aria-describedby` (final review T6). |
| `placeOptions`, `placeName`, `placeLabel` | `lib/places.ts` | **Every list of places** a person chooses from (People, an invitation's "Where", Credits' "Which part", Autonomy's "Level", the phone's "Where you are") | ONE builder: the organisation, its divisions, projects and apps in tree order, each named with what it is — "Court booking (project)", "Court booking (app)" — so no two choices read the same in a picker that shows no indent; a heading about a place two share says which ("the Court booking app") (final review T3). |
| `MenuLink` | `components/MenuLink.tsx` | **Every row of a menu or a sheet of pages** (More, a tablet's Menu, the account menu) | A link to its page; on that page (`sameRoute`, the scope a page with none shows counted), where you are: `aria-current`, a check, and not a link — never a tap that only closes the menu (final review T4). |
| `Button`, `buttonVariants` | `components/ui/button.tsx` | **Every button**, and a link that looks like one | At most as wide as its column, measured with its own margins (`max-w-column`: `stretch`, 100% where the keyword is unknown), so a quiet button pulled to its column's edge by a negative margin keeps its words; only a label really wider than its column is cut, whole in the tooltip. TWO heights, each with a role: `md` 40 (default) for every action on a page, in a card, a form, a decision or a confirmation; `sm` 32 only inside a dense row (a table row, a toolbar, a row of chips or links); each at least 44 where worked by touch (`lg` is retired and draws as `md`); `icon` a square of 40 (44). A text box and a select are 40 too (44 on touch), so a field and the button beside it are always one height. ONE radius (`rounded-xs`). One label size (`text-sm`). Variants: `primary`, `secondary` (outlined), `quiet` (words in the link colour), `danger` (only inside `ConfirmCard`), `danger-outline` (THE one look of every control that asks to remove, delete, let go, revoke or stop sharing — never a plain or a red link; `sm` in a table row; a guard reads every control's face). It is quiet — an outline and body-coloured words, red only under the pointer or the focus — so rows of them never stack into a column of red; red belongs to the confirmation it opens (round nine, console-desktop 8 #19). One disabled look for every variant: no fill, a faint outline (`border-strong`) and muted words — clearly lighter than any enabled button, never a grey fill (a filled grey box reads as a tag) and never a faded colour. A page passes only layout classes. Pills are chips, never buttons. A raw `<button>` is for what is not a button visually (a pressable row or card, a tab, a switch, a chevron row). |
| `Stat`, `StatRow`, `NO_VALUE` | `components/ui/stat.tsx` | **Every label and number** | Two looks only: boxed, and `plain` (in a hero or a card already drawn). The value is short: a number, a few characters ("73%", "53% under") or one word ("Healthy"); it is NEVER ellipsised — when its slot is too narrow its type steps down until it fits. The label wraps rather than being cut, only between words — a word too long for its slot steps the label's type down — and tiles side by side keep their labels one height, so their values stand on one line, at ONE size: the smallest any of them stepped down to. The caption is one line from `sm` up (cut, whole in the tooltip); on a phone it wraps and is never cut. It sits directly under the figure (never parked at the tile's foot to line up with a neighbour's meter); the meter is the tile's last slot, held to its foot, so a caption that wraps moves no tile's top, value or meter; an explanation goes in the text or `Alert` beside it. A meter (and the shared `Bar`) is drawn at its real width from the first frame and eases to a new width on change — never a grow-in from zero, which a page seen or captured in its first frames shows as empty. Tabular body figures. A `StatRow` has a fixed number of equal slots; nothing is reserved for a meter in a tile without one — captions align because they come straight after the figures, and meters because they sit at their tiles' feet; an odd number of tiles on two columns is laid out 3 + 2 (five on three columns, 3 + 2), never one tile alone on a line, unless the page sets its own columns; a note under the tiles (`col-span-full`) is not counted as a tile. |
| `formatNumber`, `formatCredits`, `signedNumber` | `lib/format.ts` | **Every number of credits**, on every page and in every run, part and step | ONE precision rule: from 10, whole and grouped ("1,840"); under 10, up to two decimals, trailing zeros dropped ("7.47", "0.2", "1.5"); under a hundredth, "<0.01"; a half rounded up, as the control plane's `CreditText` rounds it (read through twelve significant digits, so binary noise never makes 1.645 read 1.64 on one screen and 1.65 in a sentence); a debt with a true minus tight to its digits ("−120"); a change "+3,000"; "1 credit" singular only when what shows is exactly 1. The only exception is `approxCredits`, a usual cost said in a sentence, which reads "less than 0.1 credits" below a tenth. No `toFixed` or hand-written sign anywhere else. |
| `spentAgainst`, `ESTIMATE_FLOOR` | `lib/estimates.ts` | **Every "spent" against an estimate** | Finished work says "Spent", with no bar; work under way "Spent so far", with a bar. Against an estimate under 1 credit there is no percentage and no red: finished within 10% of it (`withinTolerance`), "Under 1 credit, as estimated"; finished further from it, the real pair, "Estimated 0.03, cost 0.05" (`smallEstimate`, the same words in a step and the cost card) — never "as estimated" beside a cost 67% over; under way, "Estimated 0.03". Above it, the true percentage, the bar red only past 100%. |
| `Table`, `TableRow`, `Cell` | `components/ui/table.tsx` | **Every list with columns** (People, Recent work, hiring, credits budgets, autonomy rules, the operator log, an answer's rows) | One header style (sentence case, small, muted, on the ground band; it wraps, never cuts). Columns sized by kind, never by content: `grow` (the name), `text`, `figure` (right-aligned, tabular, everything in the cell — a bar, a note — ending at one right edge), `status`, `date`, `action`. An empty cell (`null`) shows the one empty mark "—", muted, read out as "None". A word in a cell wraps whole, hyphenated at a syllable if it must. Below its threshold (`at`: narrow 36 rem, medium 48, wide 60) — measured on the TABLE'S OWN BOX by a container query, so it switches beside a side panel or a pane as well as on a small screen — every row is a card: the primary cell as its title, each other cell with its column's name beside it. A row's confirmation or form is its `after`. |
| `StatusTag`, `Tag` (the status tag, over `Badge`) | `components/ui/status.tsx` (`badge.tsx` draws it) | A status or a plain fact | Only from a `Tag` the vocabulary made (below); five tones only. One line; cut with a tooltip. `Badge` is never used by a page. |
| `Chip`, `PersonChip`, `ChipRow` | `components/ui/chip.tsx` | A name, a count, a person; a row of them | One line, never wraps, solid. A person's avatar colour comes from their stable id, and every fill holds its white initial (in the body face) at 4.5:1; `place` ("Theo · Dive Trip Ready") tells two people of one name apart by more than colour, given wherever a name is shared (`sharedNames`); a person's state (`status`, a tag or two) sits BESIDE the chip, never inside it. A `ChipRow` wraps its chips inline — side by side, never one per line — and folds what is over its `limit` into one "+N"; `line` keeps them on ONE line, as many as fit, the rest a "+N" named in its tooltip and to a screen reader (an app's tags). |
| `ConfirmCard` | `components/ui/confirm.tsx` | **Every confirmation** — drop, cancel, decline, delete, remove, revoke, stop sharing, let go, bring back — and **every short in-place form** (`destructive={false}` + `onSubmit`: change a budget, reassign, correct a memory, set a cap, top up) | One layout and ONE width everywhere: its column's. It is IN THE FLOW directly after the row or cell that holds its trigger (a `TableRow`'s `after`), so it pushes what follows down and never covers the next row — and, being its column's width, it never leaves the card or column it belongs to, never runs under the docked pane or the rail, and never opens a band of white beside itself: the band it opens is the card (round nine, console-desktop 8 #1–#3). Its own box is a container (`confirm-box`, thresholds `confirmAt`): from `row` (36 rem) the question and detail sit on the left and the two choices on the right of one slim band; narrower, the choices come under the question — side by side from `pair` (18 rem, and from `sm`), each hugging its words above one least width, else stacked, each the card's full width (a phone, a narrow side column). The confirm (destructive-styled when it removes) always comes first, the outlined safe choice second. A pointer in its top edge stands over the middle of the control that was pressed. `also`: a rarer way out of the same form ("Remove the cap") on a line of its own under the two choices, never between a field and its save. The trigger stays in place while it asks. Escape cancels. It scrolls itself fully into view above a phone's bottom bar. `flat`: inside a card already drawn (Manage's add forms), part of that card — no edge, lift or fill of its own. |
| `Alert`, `STATES` | `components/ui/alert.tsx` | A state panel (icon, title, explanation, the one action) and the states pages get wrong | A page names the state; tone and icon come from `STATES` (below), its tones from the status vocabulary. |
| `Failed` | `components/states.tsx` | A read that failed | An error icon (never the shield). A 401/403/404 on a whole page is the `NotFoundPage`. |
| `NotFoundPage` | `components/states.tsx` | Nothing at this address, not yours to see | Fills the frame: what happened, then the places to go. |
| `Empty` | `components/states.tsx` | A read that worked and found nothing | Quiet text and one action. No box. |
| `Working`, `Spinner` | `components/states.tsx` | Something being worked out | A spinner beside the words; `Spinner inherit` inside a busy button. |
| `Fold`, `Disclosure` | `components/Fold.tsx` | A section a phone folds away; a disclosure on every layout | ONE fold: always a card that fills its column, with one header row open or closed (title, the line about it while closed, a chevron at the right); what it holds opens inside the same card under a rule, and a card it holds is flattened — never a card in a card, never a fold in a fold, never the browser's own triangle. `tile`: a disclosure that is a row among the org chart's division rows ("Archived (n)") takes their tile slot, padding and trailing chevron column on a phone, and its chevron sits beside its title where the row is wide — never a screen's width from its words. |
| `Sheet` | `components/Sheet.tsx` | Every sheet: More, Needs you, Where you are, the conversation (the conversation lane uses it too) | One family: a grab handle, at most 85% of the visible height, a cue at its foot while there is more to scroll, its close at one inset. On a phone on its side a bottom sheet is a panel at the right sized to its content. A drawer from the side (a tablet's conversation) starts under the header, as the docked pane does from 1,024; on a desktop a page that holds a conversation has the pane's column, with a skeleton, from its first paint. |
| `Chip`, `Badge`, `Select`, `LINK`, `MENU` | `components/ui/{chip,badge,field,layout}.ts(x)` | A name; a status; a choice; a text link; a menu or popover | One chip height (32; 44 when pressed by touch) and one tone. One tag height (24), sentence case. The house select: the browser's control underneath (a phone opens its own picker), the house edge and chevron on top. ONE link look — the link colour, medium, underlined, darker on hover — on every link and every pressable piece of words that reads as one ("Show all of it", "Read the full reasoning", "See credits"), never underlined on one and bare on the next (console-small 25); no file draws the link colour on words by hand. Two names for where it stands: `LINK`, a link in a sentence (`Link` marks it `data-in-text` and grows its tap area by an invisible `::after`, so it never tears the sentence's line spacing), and `ACTION_LINK` (`LINK_ALONE`), a link standing on its own ("See all", "Open the app": the same look, a thumb's height on touch). One menu look: a defined edge and lift, inner padding, 8 px off its trigger, scrolling inside so it ends on a whole item — opened through `Popover`. |
| Trail | `features/shell/crumbs.ts` | The breadcrumb, desktop and phone | Always from the organisation; ONE hierarchy on every page — the organisation, its division, project and app, then the page (Manage, Hiring, a run) — and each level opens its own page: a division or a project the org chart with it chosen, an app its page (round nine, console-desktop 8 #13); ancestors linked; the current place in ink; one separator (`TRAIL_SEPARATOR`); a place named like its parent shown once. Any line that names a place's levels beside the trail (the conversation pane's context) is `placeLine`: the same levels, the same separator. `crumbShort` (a crumb's `short`, or its label cut at 32) is the header's and the trail's name; the h1 carries the full title. |

## The status vocabulary

One vocabulary across runs, apps and hires — and every other status tag the console draws (employees, verdicts,
notifications, requests, keys, System status). Founder decision, v17: the same state is the same word and the same
colour on every page. It lives in ONE module, `components/ui/status.tsx`, beside the tag it draws: eight states, each
with its one colour and a closed list of words, and one mapping function per domain (`runStatus`, `partStatus`,
`taskStatus`, `workStatus`, `planStatus`, `approvalStatus`, `appStatus`, `appHealth`, `stageStatus`, `employeeStatus`,
`hireStatus`, `hireBudget`, `researchStatus`, `needStatus`, `noticeStatus`, `topUpStatus`, `standingStatus`,
`tokenStatus`, `suggestionStatus`, `systemStatus`, `nodeStatus`, `shareStatus`, `versionStatus`). A page calls its
domain's mapping and draws the result with `StatusTag`; it never spells a status word and never picks a tag's colour.

| State | Colour (tone) | Words | Used by |
| --- | --- | --- | --- |
| Waiting for you | amber (`warn`) | **Waiting for you**; Needs a look; Over budget; At zero; Below zero | a run, part or plan waiting on an answer, an approval, a verdict, a proposed hire, a notification still open; a part whose check needs a look, a struggling app, a whole system partly down, an employee idle too long; a hire over its budget; an organisation at or below zero |
| Paused | amber (`warn`) | **Paused**; Paused by its budget; Stopped by its budget; Waiting for budget | a paused run, app, employee or project; work or research its budget stopped; work paused before it began because its estimate does not fit what is left (a top-up or a budget raise restarts it) |
| Working | blue (`info`) | **Working**; Starting; Being fixed (· round n); Researching, Planning, Building, Checking, Security review, Publishing | a running run, task, part or employee; a waking app; a part sent back for repair; research under way; a project's factory step; an app being built |
| Done | green (`good`) | **Done**; Hired; Agreed; Registered; Built | finished work, a passed part, a finished contractor, an answered notice, a taken suggestion, a fulfilled top-up; an accepted hire; an agreed plan; a person an app is shared with who signed up; the build a "build it" decision started, once it has finished (`buildDecisionStatus`, which says Starting, Building, Waiting for you, Waiting for budget, Paused, Did not pass or Stopped before then) |
| Live | green (`good`) | **Live**; Active; In credit | a published app serving, the serving version, a recovered app's notice, a healthy part of Endgame; a working access key, a node in use; an organisation in credit |
| Did not pass | red (`bad`) | **Did not pass**; Down; Refused; At its limit | failed work, part, task or research; an app or part of Endgame down; a red-line refusal; an organisation at its overdraft limit |
| Stopped | grey (`neutral`) | **Stopped**; Declined by you; Not reached; Let go; Expired | cancelled or withdrawn work, hires, top-ups, research, a build stopped before it published; anything the owner declined; parts the work ended before; an employee let go; an approval closed unanswered, a revoked or expired key |
| Idle | grey (`neutral`) | **Not started**; Asleep; Nothing to do; Not built yet; Not published; Waiting for FrostAura; Archived; Idea; Invited (· when) | queued work and tasks not begun; an asleep app; an employee with nothing to do; an app never built or not published; a top-up waiting on the operator; an archived node; a project still an idea; a share invited, not yet signed up |

Rules the module holds, and `status.test.ts` proves:

- **One word per state across domains.** Work that ended well is "Done" everywhere (never "Finished", "Passed its check");
  a failure is "Did not pass" (never "Did not succeed"); under way is "Working" (never "In progress"); everything that waits
  on a person is "Waiting for you" (never "Verdict waiting", "Approval needed", "Hire proposed", "Needs you").
- **Neutral is never red or green.** "Declined by you", "Not published", a cancel, a withdrawal, an expiry are grey. A
  budget stop is amber, never red. An app's health and whether it is awake are one tag ("Asleep", "Live"), never
  "Healthy" beside "Awake".
- **Facts are not statuses.** Where a setting was made ("Set here", "Said here", "From …"), who can open an app
  ("Public", "Private", "Shared with N"), "Always on", a person's standing ("FrostAura operator", "Working in it now"),
  "Current version", "Fits the budget", "Update available" (in the accent: an app built on an older shared-service version, rebuilt only on request), a notification's kind, and what the owner decided on a verdict ("Researched again", "Overruled", "Dropped" — a
  build is said as the build stands, a status) are `fact` tags: grey or the accent, never green, amber or red. A verdict's
  kind on its hero (build `good`, change `info`, do not build `bad`) is the one documented exception.
- **The guard.** `status.test.ts` fails if any file outside the module (and the hosted demo apps, whose tags are an app's
  own content) imports or draws `Badge`, gives `StatusTag` words as children, builds a tag object by hand, or writes a
  `{ label: "…", tone: "…" }` pair.

In code, `STATES` (`components/ui/alert.tsx`) gives the panels their tone from the same vocabulary, so a page names the
state and cannot pick the colour: **paused by its budget** is amber (a pause icon) with the action that fixes it — raise
the budget — never the red crashed panel and never "Rebuild and restart"; **an approval asked** is amber (it waits on
you) and **answered** grey, both with a hand, never the red danger shield (no state draws a shield); **cancelled,
withdrawn, declined** are grey everywhere; a withdrawn, declined or accepted hire shows no budget warning; **failed** and
**crashed** are red.

## Palette

`tokens.ts` roles, and where each may appear:

- `ink`, `ink-body`, `ink-muted` — text. `surface` (white) — cards and heroes. `ground` — the page.
- `primary` — the one accent: buttons, links, the selected state, meters.
- `quiet`, `success`, `warn`, `attention` — status tags and meters only; `attention` also for the
  error alert and the danger button. Never a card's fill or a hero.
- `border`, `border-strong`; `border-field` (≥ 3:1 on both surfaces) for every text box, select and check box.
- `violet`, `teal` — retired from the look. Kept only for chart series and avatar fills;
  `design.test.ts` allows their per-file counts to fall, never rise. The org chart draws every
  division's letter in ink, and the two organisation views ("Who works on what", "How data flows")
  tell their relations apart by the shape of a mark — an arrow out in the accent, an arrow in
  outlined in ink, a hollow ring, the rule a report is indented on — each named in a key that shows
  exactly the marks drawn; neither file may use them at all.
- No gradient band, no drifting aura, no `bg-night`.
- The live dot (work under way, a run playing live, the dock's working line) breathes its own opacity (`animate-pulse`,
  one keyframe); it never spreads a ring. Every animation stops under reduced motion.
- The token layer holds nothing dead: every grid track, animation, keyframe, colour role, width and height it names is
  drawn somewhere in the console or the academy. A token whose last use goes is deleted in the same change.

## Do and don't (from the reviews)

- Don't put "Not measured yet" in a figure slot (console-desktop 33). Do: value "—", caption "Not measured yet".
- Don't let "Ruth · Software engineer" wrap inside its pill (console-desktop 9). Do: `PersonChip`, cut with a tooltip.
- Don't draw "3 contractors · researching" with a dashed outline (console-desktop 13). Do: a solid `Chip` with a spinner.
- Don't stretch a side card to the page's height (real-stack 20, the 6,292 px notifications panel). Do: cards that end with their content, sticky while they fit.
- Don't show 60 memory cards beside a short page (real-stack 50). Do: `useShowAll`.
- Don't use a pink pill for "Drop this idea?" and a full card for "Let Kasper go?" (console-desktop 22). Do: `ConfirmCard` for both.
- Don't open a confirmation 600 px from the Remove that asked for it (round two, console-desktop 38). Do: the card in the flow under the row, anchored to the trigger.
- Don't let a balance read "1…" (round two, console-small 22). Do: a `Stat` whose type steps down to fit.
- Don't show "217%" in red against an estimate of 0.05 credits (round two, real-stack 26). Do: `spentAgainst`, "Estimated 0.05, cost 0.11" — and "Under 1 credit, as estimated" only within 10% (round eight, real-stack 9).
- Don't draw a budget pause as the red crashed panel (round two, console-desktop 28). Do: `Alert state="paused-by-budget"` with "Raise the budget".
- Don't take the rail for a portrait window with its keyboard open (round two, console-small 1). Do: the rail only wider than tall and at least 560 px wide.
- Don't mark a never-published app "Healthy" (console-desktop 34). Do: "—" with "Not published yet".
- Don't use a shield with a tick for a failure (console-desktop 61). Do: `Failed`'s error icon.
- Don't stretch the portrait layout across a phone on its side (console-small 4). Do: the rail tier.

## Guards

`src/frontend/src/design.test.ts` (Vitest, part of `make test-frontend`), each rule with a cheap check:

- no figure-sized text outside `Stat`; a `Stat` value is never `truncate`d;
- no `toFixed`/`toLocaleString` for a figure outside `lib/format.ts`;
- `border-dashed` only in the drop-zone allowlist; chips and tags never wrap (the one exception: a chip inside a conversation reply too long for a whole line takes a designed two-line form, `data-chip-wrap`, ARCH-012 conversation #19); tags never `uppercase`;
- the status tones are exactly the five; the budget pause, approvals and cancellations are never `bad`; no shield;
- every status tag comes from the one status vocabulary (`components/ui/status.test.ts`): no page draws `Badge`, gives
  `StatusTag` words, or hand-builds a `{ label, tone }` pair;
- violet and teal may only fall; no gradient or aura; field edges at 3:1 and every tag at 4.5:1;
- captions cut only from `sm` up; meters and bars never grow in from zero; the live dot animates opacity only, and
  every looping animation stops under reduced motion;
- page titles: `PageHeader` takes no icon, no `h1` anywhere draws an `Icon` or a lucide icon, and no console `h1` sets its
  size by a hand-written class (it is `TITLE` or `PageHeader`);
- the page column is the container `page` with thresholds from `pageAt` only; no `4xl:` column switch in a feature; no
  arbitrary container query;
- the token layer holds no dead track, animation, keyframe, colour role, width or height (console and academy read);
- buttons: capped by `max-w-column`, never `max-w-full`; no raw `<button>` drawing a radius with a fill or edge outside a per-file allowlist that may only
  fall; no shape class passed to a `Button`; the five variants, three heights, one radius, one disabled look;
  the retired variant names only in the conversation lane's files;
- a `danger` button only inside `ConfirmCard`, which anchors itself and lays its choices out one way;
- no hand-built table of three or more columns (`*:grid-cols-[a_b_c]`): it is the `Table`; the table's card form
  is a container query;
- no raw `<select>`; no native `<details>` outside its allowlist;
- the rail needs `orientation: landscape` and `railMin`; the mode switch never holds System; the balance chip
  is never a tinted pill; a bottom sheet is at most 85% tall;
- round four: two button heights (`lg` draws as `md`) and a text box the default button's height; every menu through
  `Popover` (an allowlist of files still drawing `MENU` in place, which may only shrink); `LINK` never sets a height,
  `ACTION_LINK` is `LINK` with a thumb's height on touch, and no file but the token layer draws the link colour on words, and `a[data-in-text]` drawn inline; the header never capped; the bottom bar one slot
  per item and no badge; every avatar fill 4.5:1 under its white initial;
- the adoption pass: every menu through `Popover` (no file draws `MENU` in place, and the menu's lift `shadow-menu` is the
  token layer's alone); every Remove / Delete / Let go / Revoke / Stop sharing is `danger-outline`; no form checks
  emptiness by hand (`filled`); no native check box or radio outside `check.tsx`; no `size="lg"`; every card's h2 has a
  face; the avatar's initial in the body face; `text-balance` never a size.

`tokens.test.ts` keeps every colour in the token file. In the built demo (`make demo-e2e`):
`tests-demo/phone.spec.ts` holds 44 px targets on a phone and on touch tablets at 768, 834 and 1024, a one-row
tablet header with two organisations in both modes, and the rail layout on a phone on its side;
`tests-demo/shared-layer.spec.ts` opens every confirmation in the demo and holds it within reach of its trigger
(under it, and beside it on the page), and holds a short upright window (375×450, 390×480) to the phone layout
with its field and primary action usable above the bar; it also holds the header to one box on pages with and without
the pane at 2560, the account menu above the docked pane, the phone's More (pages first, a 44 px Mode), the tabs'
pages with no way up, the balance inside its slot on a bar and a rail, tiles' figures on one line, the header's
return on scrolling up, a first run's even bar, and the demo strip as one bar that the rail never covers.

## Risks and open questions

- The apps an Endgame app factory builds are on this system through the app kit (`@endgame/appkit/ui`): the same tokens
  (the 3:1 `border-field`, the five status tones), one `AppHeader`, and page layouts (`PageHeader`, `PageLayout`,
  `CardGrid`, `FormCard` + `FormActions`, `Checklist`, `NotFoundState`) that a list, a form and a record are built from. On a phone the
  kit's `AppHeader` is two compact rows (the name beside an avatar that opens the person's name and "Sign out"; then the
  places, scrolling sideways, never wrapping), and a form's field errors live in the kit's `useFormErrors`, which clears a
  field's error as soon as it is changed and focuses the first wrong field on a failed submit. The
  template's `AGENTS.md` ("What good looks like") is the builder's checklist; `pageShapes.test.tsx` (the kit's
  `expectPageShape`) and ESLint's `endgame/use-kit-fields` fail an app below it. The demo's reading list
  (`src/demo/hosted/kit.tsx`) carries the same class strings.
