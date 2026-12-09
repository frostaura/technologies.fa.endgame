# ARCH-012 — The conversation pane

| Field | Value |
| --- | --- |
| **ID** | ARCH-012 |
| **Title** | The conversation pane: layout, composer, attachments, "what it can use here", and the work card |
| **Status** | Current |
| **Covers** | Console `features/conversation/` (with `AgentPost`, `LevelGlance`, `activityModel`), `features/home/ConversationDock.tsx`, `features/runs/RunNow.tsx`; `GET /api/runs` for the work at a level; the Runner's `activity` messages; control plane `POST/GET /api/conversations*`, `conversation_attachments`; Runner `ConversationWorkflow`; the model gateway's input modalities; the demo's conversation fakes |

## Context

A conversation is how a person talks to the organisation, a division, a project, an app or one
employee (spec §"The conversation"). It answers, and it can start work: an idea's research, a
change to an app, a stopped piece of work tried again, a setting changed. Each of those asks the
person first. Before this design the pane was the shell's side column with a text box in it: on a
wide screen it floated, it showed no attachments or tools, and work it started was a line of text
and a link.

## Layout

The conversation is always one pane, docked at the right, scoped to the page's subject — never a
card inside a page. A page hands it to the shell (`AppShell`'s `talk`, built by
`usePageConversation`); the shell places it by the viewport.

| Page | Scope of its conversation |
| --- | --- |
| Home (`/`) | The level selected on the org chart: organisation, division, project, app or employee |
| An app (`/apps/{id}`) | That app |
| An employee (`/employees/{id}`) | That employee (not a contractor, not someone let go) |
| A piece of work (`/runs/{id}`) | The level the work belongs to (`run.scope`: its app, project or division) |
| A verdict (`/ideas/{id}`) | The level the idea belongs to (`idea.scope`) |
| Every other page (credits, people, secrets, autonomy, hiring, notifications, account, the tree, God mode) | None: a tool page has no subject to talk to; the phone's "Talk" and the tablet header's chat icon (present on every tablet page) go home and open the conversation there. On a desktop such a page keeps the pane's collapsed rail (`data-dock="rail-only"`) — the very rail a collapsed pane draws (`CollapsedRail`): the organisation's avatar, the chat mark, "Talk to {organisation}" and "{n} at work" read up it: the page column is the width it is beside a collapsed pane, so moving between pages never jumps sideways, and the rail, pressed, goes home and opens the org chart's conversation |

| Width | Placement |
| --- | --- |
| Desktop (≥ 1,024 px), every width up to and past 2,560 | Docked to the **window's** right edge, under the sticky header, full remaining height. The page column takes the room the pane leaves, at the header's gutters, never capped and centred; the header bar runs the whole width. Narrow `dock` (26 rem) or `dock-wide` (34 rem, the default from 1,880 px; from the `4xl` tier, 2,000 px, it scales with the window — `dock-xwide`, about 30% of it, never past 720 px — so a 2,560 window's pane is not a strip beside a vast page); "Make the pane wider" is offered only from 1,500 px (`WIDER_FROM`), where it pushes the page aside — below that it is not offered: the wide pane is never laid over the page. The pane's column (or, on a page without a conversation, its rail) is held from the first paint — the console's opening and a screen's code arriving are drawn inside the shell (`App.tsx` `Opening`), and while the person is still being read (`/api/me`) and a conversation page reads what it needs, a skeleton is in it — so the page never reflows narrower as either arrives |
| A desktop window under 1,200 px (`DRAWER_UNTIL`) | The rail on every page, never stored as open; pressed, the pane opens over the page's right edge as a drawer (`dock` wide) with the page dimmed behind it, closed by Escape, a press on the page or its ×, its focus on the message box — so the page keeps all of its width and no word breaks |
| Side cards beside a docked pane | In the page column: beside the page from `3xl` (1,600 px), under it two across from 1,024 to 1,599 px; with the pane collapsed, beside it from `lg`. Real pages (app, employee, run, verdict) pass both `aside` and `talk`; the app page's side cards are only "Running" and "Who can open it"; every verdict has the pane (an idea not placed yet talks to the organisation), so verdicts keep one layout |
| Collapsed | A 3.5 rem rail at the window's edge, the whole rail one press, flush under one border: the avatar, a chat mark, "Talk to {name}" read up the rail, typing dots while a reply is written, the work under way as a live dot and "{n} at work" read up the rail under the name (never a bare digit, clear of both edges), an amber "Needs you" read up it while a question of this conversation waits for an answer, and an unread marker when a reply finished while it was closed |
| Full width | The page is hidden; header, thread and composer share one column with the same edges — `prose`, widening to `4xl` (56 rem) from `xl` and `5xl` from `4xl` (2,000 px), where a column the pane's height at its LEFT lists what was asked in the conversation, each a press to its message, so a 2,560 window is three real columns, never a reading column between two voids — ONE reading column whose right edge the header, the thread's cards (which fill it there), and the composer share (the composer has no gutter of its own: `flush`) — and the work under way is a count in the header below `xl`, never an edge-to-edge strip; from `xl`, always, a panel the pane's whole height at its right edge (`aside`, `aside-wide` from `3xl`, on the ground under a rule) lists who is at work here, the work the conversation started (each a press from its card), the files sent here and things to ask. The page being out of sight, the header's trail names the conversation: the page's own trail — the place the conversation is about — then "Conversation", that place being the way back to the page |
| Tablet (640–1,023 px) | A drawer from the right (`Sheet side="side"`, `dock` wide), opened from the header's chat icon (on a page with no subject the icon goes home and opens the drawer there); the composer is always on screen. Pages may also place `TalkLauncher` |
| Phone (and a phone on its side) | The full-screen sheet, from the bottom bar's "Talk" or the page's launcher. Its header is one compact design at every size: the avatar, the level's line, then "Talking to {name}" on one line with the work under way as a count beside it ("2 at work"), at least 56 px (48 on its side), with one close only — the sheet's; the "also happening" strip is that count. Its foot is padded by what an on-screen keyboard covers, read from the visual viewport (`useKeyboardInset`), so the composer stays above the keyboard |
| A low window (`low:`, under 800 px tall: 1,366×700) | The docked pane's header is one line (the title first, the level's × beside it), the "also happening" strip folds into a count in the header, and the cost line shows while the composer is in use, so a work card can be seen whole. A phone on its side (`short:`): the box and its tools (icons) on one row, the cost line while in use |

The header names who is being talked to and the level. The level is ONE line in every header
(`LevelLine`, `levelWay`): its kind, then the whole way up by the breadcrumb's rule — every level from the organisation,
"/" between them, a place named like its parent shown once — the levels between cut first, the nearest kept, the full way
up in its tooltip; no bare ×. Docked, that line runs across the top with the header's whole width; under it the avatar,
the title and the controls on one row (wider or narrower from 1,500 px — two glyphs, no pressed state — full width,
collapse). An employee talked to away from their own page: their name in the title is the link to their record. The hint
is said under the title while the thread is empty, and is the title's tooltip once it has content, so the thread keeps the
room. The work under way at this level and beneath it is a count under the title ("{n} at work", amber while one of them
waits on a person's approval) — never a band of its own over the thread — opened in the one popover, each row a press to
that person's page, every row with the same dot — the accent for work under way; amber and still for someone whose run
waits on a person's approval, who reads "{Name} is waiting for you" — the security reviewer "reviewing" whatever the work is. The thread fades at both ends
(`fade-y`). It opens at its foot, moved up just far enough that the head of the newest turn — the
newest card (what the work is, its status, its meter) when it is newer than the last question, else that question
and the reply's first lines — is under the header, with no sliver of what comes before it; while the history fills in
it keeps that place. A change of width or full width the person has not scrolled since places it afresh; once they
have scrolled, it keeps what they were reading (`threadOpening.ts`). A question still open above what can be seen is
said at the foot, "An answer is waiting": pressed, the THREAD's own scroll box (never the window) brings the
question's card under its top, holds it there while the turns around it fill in, tints the card's own edge for a moment and focuses the card's heading —
never Approve, which one stray Enter would press (`useWaitingAbove`, `scrollToWaiting`). Every bubble breaks a long link or word anywhere. Width and collapsed are remembered per person (`localStorage`, keyed by user id) — a
per-device convenience, not state.

The **empty state** is centred in the thread (its heading at the top where it is taller than the thread), so it sits at one place at every width; a mark above it, its heading in the pane's title style, and says who answers here and what it can do at this level, then three suggested
prompts as content-sized chips, built from the scope's real data (an organisation with nothing in it yet: what it could build first, how to divide it, what researching costs); never canned filler. Where it is taller than the thread it opens on its heading, never with "Ask about …" scrolled away. The "also happening" strip lists only work at the pane's level and beneath it.

### A turn, in a fixed order

Each message a person sent, then everything its run said and did, always in this order:
the answerer's name and the time it was said (every message and reply carries its time) → one steps row ("*n* steps · what they were ▾", at most TWO lines cut between words, whole in its
tooltip, "See how it got there" right after it (it opens in this tab: no new-tab arrow); a single step is not a fold, more open the list beneath) → the reply (tables as the house `Table`, a card per
row below 36 rem: `ReplyText`; a code span one quiet run, never a box per line) → each approval it asked for — waiting, the question
itself; answered, a **receipt** (what was proposed, Approved/Declined, by whom from
`approval.answered.byName`, when, the note) → what was said after the answer, in a bubble of its
own → Endgame's own notices → the work it started, one card each, after the words that
announce it (`turnModel.ts`: `turnsOf`, `receiptsOf`, `segmentsOf`).

A turn is a run on the control plane, so it is never lost: a history turn whose run has not
ended is followed live again after a reload ("Working on it", then the reply); one that ended
with nothing said (`turns[].endedWithoutReply`, or a failed or cancelled run with no reply and
no notice) says "The reply was interrupted" with its reason and **Try again** — pressed once, it says "Tried again below" and offers no second way. A message the
control plane refused says "Not sent: {why}" under its bubble, ending at its edge, with **Send again**, which sends the same
message again in place (no second copy); these and Endgame's own word are ONE notice (`PaneNotice`: a reply's width, one
edge, mark and padding), and every retry is the work card's one button. After the person's own send the thread stays at its
foot, through pictures that grow as they load, until they scroll (`useFollowOwnSend`); a reply the person stopped ends "Stopped before it finished · Ask again". A day rule
("Thursday 26 November") marks where a long history's day changes; a thread whose whole history is loaded opens with "The
start of the conversation with {name}". "New reply" appears
only when something marked as news (`data-arrival`: a live reply, a card it started) is drawn
below what can be seen — never for an earlier turn filling in as it is scrolled to — and is docked
above the composer, outside the thread.

## Composer

- A text area that grows to 8 lines (fewer in a phone's sheet: `composer-sheet`); Enter sends,
  Shift+Enter is a new line. Its toolbar has **one form for the pane's width**: tools named under
  their icons wherever the composer is 340 px or wider (a phone at 375), icons with tooltips below (and on a window
  under 500 px tall); it never changes while someone types or a reply is written. While a reply is
  being written and the box is empty, Send is **Stop** in the same place and the same accent
  (`POST /api/runs/{id}/control` `cancel`); a disabled Send is an outlined disc. A "/" or "@" a tool put in
  the box is not a message: Send stays off while its menu is open.
- **Attachments** by button, drag-and-drop onto the pane, or paste: a refused file first, a whole row
  with its reason in full, never under anything; then chips in an even grid (two across from 420 px, one
  below, so a phone keeps the names), every one the same height, with name (its stem cut, its extension kept), size
  ("300 B") or "Adding…", remove, and a thumbnail for images; past two rows the rest fold into a "+n more"
  cell; opened, the grid scrolls inside a set height with a fade at its foot, and a rule sets it apart
  from the text. A picture sent in the thread is a framed thumbnail up to 240 px; several are square thumbnails two across in that one
240 px block, the files an even list under them; pressed, it — or a picture still in
  the tray — opens large over the whole window (`Lightbox`), Escape closing only the picture. "+n more" is a quiet link. Uploaded as soon as they are added (`POST /api/conversations/attachments`), sent with
  the message by id. A refused file keeps its chip in its error state, a whole row with its reason in full, so
  several refusals stand together; an image where the answerer reads text only is marked on its
  chip too. A send (Send or Enter) while one uploads is held — "It sends as soon as the files are added…" — and goes the moment they are. So is one sent before the message's cost has been read (the pane just opened): never swallowed.
- **"What it can use here"** (`GET /api/conversations/capabilities`): who answers and how
  strongly it thinks; the tools it may use, in the hire page's plain names; the work it can start
  here; the skills the builders here load; the platform services the apps here have; web search as
  "May / Asks you first / May not" under the autonomy rules; the organisation's AI assistants.
  Two **one-message narrowings** are offered where they apply — "Don't search the web for this
  one", "Answer only: start no work" — sent as `narrow` and enforced by the Runner. Nothing widens.
- **"/" menu**: the actions the conversation can take at this scope (from `capabilities.actions`),
  each with its own icon and a two-line description. **"@" menu**: an employee or an app beneath
  this scope (a role that repeats the name is shown as its kind); choosing one keeps "@{Name}" in the words and says
  "Sending to {Name}" above the box; on send the message goes to that conversation and the PANE follows it there —
  the page never moves. Both stay open with "nothing matches"; one a tool opened, closed without a choice, takes its "/" or "@" out of the box again, and the tool shows pressed only while its menu is open — one pressed look for every tool; hover only darkens its words. Menus open above the composer with a gap, opaque, nothing behind them dimmed; Actions pressed
  opens its menu without typing "/" into the message, and a chosen action's lead goes before the words there; on a phone or a tablet they and "What it can use here" are sheets the
  conversation's full width. **Escape closes only the topmost layer** — a menu, then the panel,
  then the sheet. "What it can use here" is one row pattern in every section: a mark, a name, one line about it; the panel is
  opaque, and only its own list fades at its foot, while more is below.
- The cost line is kept (rule 11), one short line (`messageCostShort`, its ceiling rounded up by `roundCeiling`, left to the tooltip when it is more than 20 times the usual figure; the composer's full width, never cut) the same before and after a
  reload, the full sentence (`messageCostLine`) in its tooltip, and counts the attachments
  (`POST /api/conversations/estimate` with `attachmentIds`): "Files counted."

## The work card

The card leads with what the work is and its status on one line — the card's one status: the plan,
the approval and the tasks carry none of their own — then the work, sentence-cased, in at most three
lines (the whole request behind "Show what was asked"), so the eye lands on the plan. It is never wider than reading width (`max-w-prose`).
Under the title, on its left edge, in ONE order in every state, each on its own row: who is doing it (contractors one chip, their avatars stacked), then **working time and waiting-for-you time apart** (nothing worked yet: the wait alone, never "Working 0 s") (from
`approval.requested`/`approval.answered`), and the credit meter while it runs — the card's whole width, its words under it; the track is the estimate (its end), a tick marking it only once the bar has run past it; what was used one fill (the accent) and red only past the tick, the figures in one precision ("23 of 15 credits · 8
over"); ended work has no bar, its cost in words ("Cost 0.66 · estimate about 9 credits", the overrun in red); an estimate made again from the plan is said on the
card ("Re-estimated after planning: about 15 credits (was about 10)", `estimate.made` `stage: plan`
with `previousCredits` and `reason`). The plan: one equal segment per part it counts, a single part too — "2 of 2 parts done" is two segments, and a part whose
check needs a look is not done ("0 of 1 part done · 1 needs a look", its task and the card's tag "Needs a look" in amber); the security
review is a step of its own in the stepper, not a segment (a part done before pale, with an edge; a part
under way when the work was cancelled "Stopped part-way", grey, never the failure red); each part's name in full with its tag under it
and every chevron in one column; a plan waiting for its answer opens no part, and
a part with nothing in it says it has not started, never an empty box;
nodes joined centre to centre — an empty ring waits, a ring with a moving arc works. Parts a try
again carried over (`plan.carried`) read **"Done before"** and count as done. A task names its
holder (`task.claimed.holder`, a role while nobody is hired, `holderKind`), "Being worked on" when
it is worked with no name, and "Unassigned" only when nobody has it and nothing is done. Researchers
are unboxed rows like the plan's steps (a node and their words; a paused glyph while the card waits for you), side by side, one per row below 400 px, saying in the present tense what each is looking for (still
while the card waits for you), then "Reported · *n* searches". The approval is the card's own section
under the plan (`CardApproval`): the question, three lines of what approving does, "Add a note (optional)" (open, the
same growing box), Approve, Decline, and what declining does, said once — the approval's own "If you decline, …" sentence where
it has one (`declineWords`). The conversation's own checkpoints, standing alone in the thread, are the
same section in a card headed like a work card (its mark, "A question", "Waiting for you"). In a card the section is in the
card's flow, and exactly ONE Approve is in sight at a time, in every pane mode and at every width: while the section's
Approve and Decline are not wholly in sight (below, or scrolled away above), a bar — the question (two lines at most, cut
only at a whole word), "Go to it", Approve, Decline — is docked at the thread's foot OUTSIDE the thread
(`[data-pin-slot]`), which ends above it, so nothing is drawn under it; it gives way the moment the section's own buttons
would be in sight, on one line measured from where the thread ends without it (less the bar's own drawn height), so it
never flickers; the thread's foot keeps a bar's height of padding while an answer is wanted (`approvalPin.ts`). "Go to it"
brings the section, its note box with it, into view. An answer given there brings
the card's head into view and stays on the card as a receipt (Approved or Declined, by you, when, the note). A plan a person
declined ends neutral — the tag "Declined", one plain sentence, the note said once in the receipt, no red callout and no
retry button on the card (the whole run offers it). A finished card folds its plan to the header and track (its
Show/Hide toggle in the same place open or folded), then **one outcome**: the sentence — a failure as a
titled callout naming the part that did not pass (a part whose check needs a look in amber, never as a failure) — then Open {app} / Read the verdict / Try again at
natural width and the link "See the whole run", the same on every card; the cost is the meter's. Other work at the level sits in the "also happening" strip, not in the thread.

Every reply that used tools or started work is drawn as a card driven by the run's event stream
(`useRunStream`, batched every 50 ms); work the conversation started (`message` `kind:
"work.started"`, carrying the started run's id) is followed in the same card. A card in the
history restores from the server: `GET /api/conversations` lists each turn's run with its tool
count and the work it started. Derivation is `features/conversation/workModel.ts`, one pass over
the log, memoised by the log's length.

| Event | What the card shows |
| --- | --- |
| `run.started` / `run.finished` | status chip (Working · Waiting for you · Finished · Stopped), elapsed time, outcome sentence |
| `estimate.made` / `model.replied` (`settledCredits`, billable) | credits spent against the estimate, as a slim meter |
| `plan.proposed` / `plan.accepted` | the plan: a thin summary track, then every part by name in a stepper with its state as a tag, "n of m parts done" |
| `task.created` / `task.claimed` / `task.done` / `task.failed` | the tasks under each part, who holds each, its outcome |
| `tool.requested` (`agent` `builder-<item>-<round>`, `evaluator-<item>-<round>`) | the part's state (working now / being checked) and grouped tool counts ("read 12 files, changed 4, ran the tests 3 times"); each action in technical mode |
| `evaluation.passed` / `evaluation.failed` (`round`, `needsLook`, `final`) | passed · sent back for repair *n* · needs a look · failed |
| `subagent.started` / `subagent.finished` | research: the three researchers side by side, state and searches used |
| `approval.requested` / `approval.answered` | the approval as the card's own section, under the plan it is about |
| `message` `kind: "work.started"` | follow the started run in the same card |
| `message` (no kind) | the reply, rendered as markdown |

## Agents in the conversation

The pane is the one place to follow and steer everything going on at its level (founder, 2026-12-09: "the one place to go
when you don't know where to navigate"). Every piece of work at the level and beneath it — research, a build, a change,
a task, a security review, started from anywhere — is **posted into the thread by whoever does it** (`AgentPost`), in
time order among the turns (`inTimeOrder`: a turn by its owner message's time, a post by its run's `createdAt`, a message
sent from this tab by the time it was sent). Work a turn started stays the card in that turn and is never posted twice.

| Part of a post | Read from |
| --- | --- |
| The poster: avatar, name, role ("Wren · market researcher"), the time the work began | the run's `employeeId`; else the first employee its model calls were charged to (`model.requested`/`model.replied` `employeeId`, `chargedTo`); else who its log names at work; else the work's kind ("Research") |
| "Now": one line, a breathing dot while it moves, still amber while it waits | `nowOf`: the latest of `message` `kind: "activity"` (`doing`), researchers started and not finished ("3 researchers searching the web at the same time"), `plan.proposed`/`plan.accepted`, `agent.start` and `tool.requested` of `builder-`/`evaluator-<part>` ("Building {part}: changing the code"; a path or command only in technical mode), `evaluation.*`, an approval waiting, `run.paused` (by its reason), `run.finished` |
| The card | `WorkCard`, unchanged (researchers, plan, parts, meter, approvals), streamed and updated in place |
| A pause | `pauseOf`: the latest `run.paused` — `estimate_over_budget` (`RunActivity.WaitingForBudget`) with Endgame's sentence, **Top up or raise the budget** and **Try it now**; `employee_paused` or a person's pause with **Resume** (`POST /api/runs/{id}/resume`) |
| A verdict waiting | the tree's `needsYou` verdict for the run's idea: research's message with `VerdictDecisions` (the verdict page's own choices, `onDecided` keeping the person in place) |

Ended work folds to one line (what, its status tag, its cost, **Show the work**); three or more in a row fold into one
("{n} pieces of work ended here"). What waits at the level that no post asks (a hire, someone idle, older work) is listed
under **Waiting for you** at the thread's foot while work runs; with nothing under way the thread ends — and an empty
conversation opens — with **Now at {name}** (`LevelGlance`, `glanceOf`): apps live, work paused or under way, what waits
with its action, and the last thing that happened.

The work is read with `GET /api/runs?scope=&kind=research,build,task,review&limit=30` (an employee's pane adds
`employeeId`), asked again every 8 s while the pane is drawn (`WORK_POLL_MS`), so work started elsewhere appears without a
reload and comes back after one. A post's card follows its run's own stream.

**`message` `kind: "activity"`** (`RunActivity`, `{ kind, agent | subagent, by, doing }`) is written by the Runner where no
other event says what the work is doing: each research strand as it starts searching (the model searches the web itself,
so no tool call names it), the research being weighed before the verdict, and the plan being drawn up. It is bookkeeping:
never a reply, never in the history's messages. The run page's **Now** (`RunNow`, under its title until the work ends) reads
the same `nowOf`, `posterOf` and `latestStep`.

## Attachments

Stored by the control plane in PostgreSQL (`conversation_attachments`, tenant row-level security,
`bytea` content) — nothing on local disk. Scoped like the conversation and checked like it
(Builder to upload, Viewer to read), deleted with its conversation. An unsent upload is its
uploader's alone and is cleared after a day.

| Limit | Value | Constant |
| --- | --- | --- |
| Files per message | 10 | `ConversationAttachments.MaxFiles` |
| Size of one file | 10 MB | `ConversationAttachments.MaxFileBytes` |
| All files of one message | 25 MB | `ConversationAttachments.MaxMessageBytes` |
| Image size | 40 megapixels | `ConversationAttachments.MaxPixels` |
| Text read from one file | 200,000 characters | `ConversationAttachments.MaxTextCharacters` |

Accepted: PNG, JPEG, WebP, GIF (checked by their bytes, not their names); PDF (text extracted with
PdfPig); text-like files (`.txt .md .csv .json` and code) that are valid UTF-8 with no NUL bytes.
Not accepted: SVG, archives, executables, anything whose bytes contradict its name. To the model:
images as `image_url` parts when at least one model on the answering route accepts images
(`ModelEntry.InputModalities`) — the call then goes only to those models (ARCH-003, rule 14) — otherwise refused
before sending; text as fenced blocks. A PDF is read for its text alone, so a picture inside one is never seen, and
the refusal does not offer a PDF as a way round.

## Interfaces

`GET /api/conversations/capabilities?scope=&employeeId=` · `POST /api/conversations/attachments`
(multipart: `scope`, `employeeId`, `file`) · `GET /api/conversations/attachments/{id}/content` ·
`DELETE /api/conversations/attachments/{id}` · `POST /api/conversations` gains `attachmentIds`
and `narrow` · `POST /api/conversations/estimate` gains `attachmentIds` · `GET /api/conversations`
gains `attachments` on owner messages and `turns` (each run's tool count and the work it started) ·
`GET /internal/runs/{id}/attachments` (Runner). `GET /api/runs` takes `kind` as one kind or several, comma-separated
(`kind=research,build,task,review`), for the work the pane posts. `GET /api/conversations` `turns[]` gains
`replied`, `endedWithoutReply`, `interruption`; `approval.answered` gains `byName`; `task.claimed`
gains `holderKind`; `estimate.made` (plan) gains `reason`, `previousCredits`. A turn's run, its
files, its opening message and estimate are written in one transaction. Approval titles from the
conversation name places by their display names (`PlaceNames` reads `/internal/contents`) and quote
the owner's own words, cut at a word; the assistant may answer in Markdown (lists, tables, headings
for long answers, code when asked) and link apps, people, work and ideas as chips.
Shapes: `src/frontend/src/store/types.ts`.

## Decisions

| Decision | Why | Alternatives rejected |
| --- | --- | --- |
| No wide pane over the page; a drawer under 1,200 px | Laid over a 1,280 page with no scrim it cut "New idea" and card titles mid-word; docked at 1,024 it left the page 608 px and broke words (round-3 conversation 1, console-small 1) | A scrim behind the wide overlay (still hides the page for no gain); opening the pane collapsed but docked (squeezes the page as soon as it opens) |
| Blobs in PostgreSQL | No blob store exists; the control plane mounts no volume; backups already cover the database | A file volume (a second thing to back up), an object store (a third service) |
| "Connectors" are the platform's own services, skills, tools and inbound MCP assistants | Endgame has two outside services only (assumptions log, entry 51) | Third-party integrations |
| Narrowing only, per message | The autonomy rules are the owner's; a message may ask for less, never more | A per-message widening |
| One docked pane, scoped to the page, on every page with a subject | A conversation inline in a page sat 1,800 px down, scrolled inside the page's scroll, and differed from home (round-2 review) | Inline cards on app and employee pages; an organisation-level pane on every page (tool pages have no subject, and the pane would narrow every one of them) |
| The pane at the window's edge, the page column capped | At 2,560 a capped frame left the pane 180 px short of the edge | Capping the whole frame |
| Turns rebuilt from the server, followed again while unfinished | A reply in flight lived only in the tab's memory, so a reload lost it | Keeping drafts of replies in browser storage |

## Links

Spec §"The conversation" · ARCH-004 (run log, conversations) · ARCH-006 (the harness) ·
ARCH-009 (demo, the `talk-*` scenarios; `talk-agents-at-work`, `talk-paused-for-budget`, `talk-level-at-rest`) · flows
TALK-01 to TALK-24, RUN-01 ("Now").
