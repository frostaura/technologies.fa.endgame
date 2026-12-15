---
name: technologies-fa-endgame-watch
description: "Nothing deployed or proven outside this Mac: passkeys in a real browser, HTTPS, the tunnel, real mail are unverified. Margin and hosting rates are placeholders. Factory, console and first-real-run (Life OS) debts listed."
type: watch
last_verified: 2026-12-15
---

# Known debts

**Not verified anywhere yet**
- Passkey ceremonies in a real browser on the real stack — every walk used the development sign-in. The demo's device
  sheet stands in for them in the academy.
- HTTPS, the Cloudflare tunnel, and anything applied to a real Cloudflare account.
- A real SMTP server. Mail only ever reached the local catcher.
- The Portainer redeploy: the job exists and has never run. The published images have never been pulled and started
  anywhere.
- More than a handful of apps on the real stack, and waking after the host restarts.
- Shared apps with invitation codes end to end on the real stack (covered by the acceptance test's replay and by
  tests, not walked by the orchestrator).

**Founder's numbers still owed**
- The credit margin is 1.0 (none); the hosting rates and the 500-credit monthly model cap per app are placeholders
  (assumptions log, entry 15).

**Seen in the real change run of 2026-11-26 — owed**
- An app whose `PROGRESS.md` was written in the builder's own words (built before the factory wrote that file itself)
  has a to-do line read as "a part the app already had", so the regression part of a change is checked against a
  sentence that cannot be shown in a running app. It cost two unbilled repair rounds before passing.
  `BuildWorkflow.EarlierWork`.
- The run timeline says "Someone took on a task" though the task carries who; "Task done" prints twice.
- An employee's "Estimates" card counts builds only; a change run's parts show "No estimate".
- A lesson's title in "What Theo remembers" is a cut-up sentence ("… [17 characters cut] …").
- The change cost 22 credits against 19 estimated, and 15 credits of repair went unbilled: the platform absorbs
  repair, so the margin question above matters.

**Owed after v17 (2026-12-05)**
- Dead space on the real stack's pages ("real #1") has a fix that was only seen in the demo.
- Auto-restart (30 s, 3 an hour) is tested, never seen on a real crash; Dock keeps no restart count.
- BLD-01 phone step 2 failed once under parallel load and passed alone; VERD-01 step 2's fix is inferred from
  BLD-08's, never reproduced.

**Seen on the first real run, Life OS (2026-12-09) — owed**
- A paused build's card keeps counting "Working 2 h 31 min" while nothing runs.
- Auto-mode builds a "build it, changed" verdict without asking; whether that is right is the founder's call. The
  TALK-24 phone step 3 check is allowlisted, cause not found.
- `acceptance.spec.ts` test 2 still builds the old court-booking app, not Life OS.

**Product gaps recorded as flows, by decision or still open**
- Nothing can be moved in the tree (TREE-10, deliberate). The spec's design stage does not exist in the build
  (BLD-12). The smoke test through the edge is command line only (OPS-07).
- Over MCP: `employee_update` cannot set a cap, and there are no tools for sharing, keys, read marks, top-up requests,
  the operator log or the dashboard.
- The ops rehearsal uses a fixed compose project name; the ops container logs "Cannot load library
  libgssapi_krb5.so.2" at start; CI tears down with `make docker-down`.

**Console tests — owed**
- The mock-API console suite (`src/frontend/tests-e2e`, run by hand with `CI=1 PW_PORT=… npx playwright test`; not in
  CI or the Makefile) has 16 failing tests at c43d767 and after the phone lane alike — breadth history, people,
  assistants, ideas; a refused secret; the hire proposal screen; the workforce chart; the employee's pause and budget
  — on both its projects.

**The academy's Pages build was red 2026-12-09 to 2026-12-15 (fixed on `claude/academy-print-cut-*`, PR #2)**
- Cause: a step picture's crop cut a row of a run's live "Step by step" list, which grew between the crop's reading and
  its picture; the retry reused the stale crop. `capture-shots.ts` now re-reads and re-crops on each retry.
- Behind it, never reached while the PDF failed: the header search's blur-close timer shut a list re-opened within
  150 ms (`site.spec.ts`, the arrows), now cancelled on focus (`Search.test.tsx`).
- To run `make site` in a cloud sandbox: hide any system-installed Inter from fontconfig, or the PDF embeds it as a
  Type 3 font and `render-pdf.ts` refuses it (the CI runner has no system Inter).
