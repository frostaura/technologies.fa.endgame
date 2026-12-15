---
name: technologies-fa-endgame-state
description: "Whole product on main; the conversation pane shows all live agent work (2026-12-09). Four alternative console concepts are in the academy for the founder to choose from (2026-12-15). Local stack holds FrostAura as tenant zero, Life OS paused. Nothing deployed, no users."
type: state
last_verified: 2026-12-15
---

# Current state

**Endgame became a project on 2026-11-24** and was built in one autonomous run to 2026-11-26, against
[`../docs/specs/endgame-build-plan.md`](../docs/specs/endgame-build-plan.md).

- **Built:** all six phases of the plan, then the gaps the flow reading found, are merged to `main`. An idea typed
  into the console is researched with live models, given a verdict, built by the factory part by part, and runs as a
  private app in its own container at its own address. An app can be changed in words; the change is built in a
  preview and everything the app did before is checked again.
- **Review rounds to 16 (to 2026-12-03)** closed the final review. **v17 (2026-12-05/06)** then built every backlog
  item and took the eight founder decisions it waited on (assumptions log 67–74): a passkey list (rename, remove,
  never the last), one status vocabulary of eight states, distinct hire names, bounded auto-restart (30 s, 3 an hour),
  hosted-app "Update available" rebuilds on request, one engineer per project with "Share with division", no starter
  credits, no outbound MCP connectors. `docs/backlog.md` now holds only the OpenRouter key.
- **Gates on `228fb83c` (run locally, 2026-12-05/06):** `build lint test-frontend demo-test demo-check academy-lint
  academy-test test-backend` (1,253 + 66 + 57) `e2e-stack site academy-e2e` green; `demo-e2e` 1,233 passed with 8
  failed, all 8 fixed and rerun, then all 527 academy-scripts passed.
- **CI on GitHub:** CI and Academy both green on 228fb83c (2026-12-06), including the fourteen publish jobs and seven
  multi-arch tags: `frostaura/technologies.fa.endgame-<service>` on Docker Hub, `latest` and `sha-<commit>`, amd64 and
  arm64. The Portainer redeploy job is off behind `DEPLOY_ENABLED`. No scheduled workflow exists.
- **The academy is published:** `https://frostaura.github.io/technologies.fa.endgame/` — 300 browsable flows on its
  cover in five tracks from `docs/flows/`, each step either live in a demo build of the real console (an in-browser
  fake control plane on mock data) or pictured, with search, a free-play demo, a QR code and two PDFs (clients;
  operators). The Pages workflow republishes it on every push.
- **Walked by the orchestrator in Chrome (2026-11-25/26):** the real stack at its gateway — home, apps, verdict, runs,
  credits, hiring, people, secrets, autonomy, assistants, notifications, both graphs, the operator log, God mode's
  refusal, "Ask about this app" with a real model, and one real change run — and the academy's player, search, browse
  and live demo.
- **Model spend so far:** about US$11.50 across every spike, benchmark, factory run and check.
- **Repository:** `frostaura/technologies.fa.endgame`, **public** by founder decision (2026-11-24) for free CI
  minutes, with no licence file.
- **Clones:** the FrostAura tree (context files, `.env`) and `~/src/technologies.fa.endgame` (development). Lane
  worktrees lived under `~/src/endgame-wt/`.
- **Deployed:** nothing. The stack has only ever run on this Mac behind port 8095. Cloudflare was built against a
  local fake and never applied to the real account.
- **Users:** none outside this Mac. On 2026-12-09 the local stack was wiped (backup `20261209T182507Z` first) and
  **FrostAura was created as the first real organisation** through the development sign-in, which is now in the local
  `ENDGAME_OPERATORS` so God mode works there. Life OS was researched for about 12 credits (verdict "build only a
  narrow version": crowded field, disputed single score) and placed at FrostAura / Labs / Life OS; Auto-mode started
  its build, which is paused at about 1.25 credits waiting for the founder's call on scope.
- **The conversation pane (2026-12-09, `180b60ad`):** agents post their work there live, run pages lead with "Now", a
  top-up resumes work waiting for budget. Seen in Chrome on the local stack at organisation and app level.

- **Alternative interfaces (2026-12-15, branch `claude/ui-alternatives-academy`):** the academy has an
  "Alternatives" place (`#/alternatives`) with four working concepts of a different console for non-technical owners —
  Just ask, Today, The street, One step at a time — each played on a sample business in the browser, with what it
  needs that Endgame does not do yet. The console itself is unchanged. Unit and browser tests pass; seen in Chromium
  at 1440 and 390 wide. Waiting on the founder's choice (questions, item 10).

**What the market research found** (2026-11-24, five researchers): most of Endgame's parts are already sold; nobody
combines the inheriting cascade, a verdict that stops a build, uniform services under every app, and ideas from one's
own portfolio. Demand is moderate for the operating layer and weak for the "AI employees" framing. The evidence is in
the spec.

**Next gate:** the founder's review of [`../docs/assumptions-log.md`](../docs/assumptions-log.md), then the first
deployment: the Portainer stack and its secrets, the stack on the Mac mini, the operators list, and FrostAura as
tenant zero on it.
