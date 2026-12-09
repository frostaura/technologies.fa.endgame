# The factory — every flow

From an idea to a running app: ideas, research and the verdict, runs, plan, build, check, review, publish, autonomy and rule sets, changing an app.

Read from the code on 2026-11-25, one reader per area; nothing here was taken from the other docs. The fields and how to read them are in [README.md](README.md). A flow marked *API only* or *MCP only* has no screen.

**Shared terms.**
- **Scope:** a path in the tree, e.g. `acme` or `acme/products`.
- **Normal mode** (the default) and **technical mode** come from the console's mode switch.
- **Roles:** Viewer < Builder < Admin < Owner. An operator is FrostAura God mode.
- **On-screen labels** are quoted exactly. In the run log, a plain-language message shows as `<speaker> · <title>`. Speakers: researcher → "Research", runner → "Endgame", builder → "The builder", security-reviewer → "Security review", owner → "You".

## Starting an idea and ideas from the portfolio (IDEA)

### IDEA-01 Name your organisation and describe your first idea
- **Who:** an invited person with no organisation yet (becomes its Owner).
- **Starts at:** the home page `/`. The first-run panel "Name your organisation, then describe your first idea." has a button **"Start"** that opens `/start`.
- **Needs:** signed in; no organisation yet.
- **Level:** Foundation. **Learn first:** signing in (another reader's area).
- **What you learn:** everything you make lives under one organisation, and research comes before anything is built.
- **Steps:**
  1. The page heading reads "What do you want to build?", with the line "Describe it the way you would to a friend. Endgame researches it first, tells you plainly whether it is worth building, then builds and runs it."
  2. Type a name into **"Your organisation"**. The hint underneath reads "Everything you make lives under this name. Its apps appear at {host}/{slug}." (it shows `your-name` until you type).
  3. Type the idea into **"The idea"**. Optionally tap any of the one-tap constraints under **"Anything it must respect? Optional"**: "Members sign in", "Works on a phone", "Sends email", "Uses AI inside the app", "Receives data from a device". Each one toggles on and off. You can also type into **"Anything else, in your own words"**.
  4. Once the idea is at least 12 characters, the **"Research comes first"** panel asks for an estimate after a 0.5-second pause. It shows a spinner with "Working out the estimate…", then "Estimated {credits}" and the line "You are charged for research only now. If the verdict is to build, it is built on its own, inside the budget, with its own estimate first. If the estimate turns out wrong, you see by how much." followed by the basis (a new organisation is in auto-mode until someone sets checkpoints).
  5. Press **"Research this idea"**. While it works the button reads "Starting research…". The organisation is created first (`POST /api/organisations`), then the idea (`POST /api/ideas`).
  6. You are taken to the research run at `/runs/{id}` (RUN-01).
- **You know it worked when:** the run page opens with the title "Research: {first line of the idea}" and the badge "Not started" or "Working". The breadcrumb now names your organisation.
- **Variations and refusals:**
  - A name that slugifies to fewer than 2 letters or digits shows "Use at least two letters or digits." and the button stays disabled.
  - The button stays disabled until an estimate has been shown. A failed estimate shows "The estimate could not be worked out: {reason} Research cannot start until it is shown." (for example `503 estimate_unavailable`).
  - If the request fails: "Research did not start: {reason} Nothing was charged."
  - If the organisation was created but the idea failed, the organisation stays. On the retry the name field is gone, because the session now has an organisation.
  - The idea may be 1 to 20,000 characters, constraints the same; otherwise 400.
  - A reserved FrostAura name is refused (TreeEndpoints, another reader).
  - A new organisation starts with no credits, so beside the estimate the page says "A new organisation starts with no credits, and this needs about {credits}. Research starts, then waits for a top-up before it spends anything."
  - Under the form, **"What happens next"** is a numbered stepper: Research → Verdict → A home for it → Hiring → Build, check, review → Running, privately (one column on a narrow page, three across in two rows where the page has the room). Beside an existing organisation the side panel shows **"What research costs here"** (two figures side by side and the third under both: "This idea", the estimate once shown; "Can be spent here", the room under every cap — "overdraft included" when it counts overdraft room, so it can be more than the balance in the header; and "Estimates here", how estimates have landed, when any were scored) and **"Start from what you run"**: up to three ideas — the organisation's own open suggestions first, then one around each app it runs — that fill "The idea" when pressed, with a link to **"Ideas from your portfolio"** (with "({n} open)" when the portfolio holds open ideas).
  - The fields keep one order at every width: **"The idea"**, "Anything it must respect?", then **"Your organisation"** or **"Where it goes"**, the estimate and **"Research this idea"**. From 1280 px the form fills the page column as two columns — the idea and what it must respect on the left; where it goes and the estimate on the right — so read left then right it is the same order; **"Research this idea"** is under both, at the form's left edge, with "Takes a few minutes. You can leave and come back." beside it. On a phone the bottom bar steps aside on this page, so **"Research this idea"** stays at the foot of the screen, with the estimate beside it, however long the idea is (the header's way back stays; a phone on its side keeps its rail). The way back is the trail; the form has no link of its own back to the org chart.
- **Where:** `features/start/StartView.tsx`. `POST /api/ideas/estimate`, `POST /api/organisations`, `POST /api/ideas` (WorkEndpoints), `IdeaService.CreateAsync`.
- **Reachable from:** UI (also API/MCP, see IDEA-06).
- **Covered by tests:** `StartView.test.tsx` ("names the organisation on first run…"); `tests-e2e/console.spec.ts` ("first run: name the organisation, see the estimate, research…"); `IdeasAndConversationsTests.The_estimate_is_free_and_works_before_an_organisation_exists`.

### IDEA-02 Describe a new idea in an existing organisation
- **Who:** Builder or above at the organisation or at the division it goes to.
- **Starts at:** the home hero's **"New idea"** button, or the empty organisation's **"Describe your first idea"**. Both open `/start`.
- **Needs:** an organisation.
- **Level:** Foundation. **Learn first:** IDEA-01.
- **What you learn:** every idea is researched first, for the place you choose, and its estimate is shown before anything is charged.
- **Steps:**
  1. The breadcrumb shows "{Org} › New idea".
  2. **"Where it goes"** offers "The whole of {Org}" and each active division where you may start work. The hint reads "Endgame suggests a division for it once it is researched." or, for a division, "It is researched for {Division}, and built there if it is built."
  3. Type the idea, pick constraints, and wait for "Estimated {credits}". The estimate is asked for that place, so the figure shown is the figure the run records.
  4. "What happens next" says what will actually happen at that place: in auto-mode "Build, change, or do not build. A build or change verdict goes ahead on its own; a do-not-build waits for you, and you can overrule it." and "The people this needs are hired as they are needed, inside the budget; one that does not fit waits for you."; in checkpoints mode "Nothing is built until you decide; you can overrule it.", plus "It waits for your word once its estimate is known." or "The plan waits for you to agree it first." for each checkpoint that is on. The line under the estimate reads "You are charged for research only now. If the verdict is to build, it is built on its own, inside the budget, with its own estimate first." in auto-mode, and "You are charged for research only. Nothing is built until you have seen the verdict and decided." in checkpoints mode.
  5. Press **"Research this idea"** and the run page opens.
- **You know it worked when:** the run page "Research: …" opens; built, the project appears in the division chosen.
- **Variations and refusals:**
  - Someone below Builder everywhere sees "Only a Builder or above starts an idea" and "You are a {Role} in {Org}, and no division gives you more. An Admin or the Owner can make you a Builder; until then, you can follow everything that is being built." instead of the form.
  - The divisions cannot be read: "The divisions could not be loaded, so for now it can only go to the whole organisation."
  - What happens next cannot be read: "What happens next could not be worked out" with **"Try again"**.
  - "Research did not start: … Nothing was charged." on a refusal.
  - Less to spend here than the estimate (the organisation's balance and overdraft room, less what is held for work in flight, under the tightest cap on the way up): beside the estimate, "You have {room} to spend here, and this needs about {credits}. It starts, then waits for a top-up before it spends anything." with **"See credits"**. An organisation FrostAura has never topped up (`neverToppedUp`) reads instead "This organisation has not been given credits yet: FrostAura adds them when you ask. Until then, work starts and then waits before it spends anything." with **"Ask for a top-up"**, which opens the credits page. The button still works; the run waits for budget (RUN-09).
- **Where:** `StartView.tsx`, `startModel.ts` (`roomFor`, `shortfall`); `POST /api/ideas/estimate {scope}`, `POST /api/ideas {scope}`, `GET /api/autonomy?scope=`, `GET /api/credits?scope=`.
- **Reachable from:** UI.
- **Covered by tests:** `StartView.test.tsx` (including "sends the chosen division with both the estimate and the idea…", "tells someone below Builder why…", "what happens next"); `tests-e2e/manage.spec.ts` ("the estimate and the idea name the division chosen", "a Viewer is told why…"); `IdeasAndConversationsTests.An_idea_queues_research…`.

### IDEA-03 Read the research estimate before starting
- **Who:** anyone, even before an organisation exists (the endpoint allows anonymous calls).
- **Starts at:** `/start`, the **"Research comes first"** panel.
- **Needs:** nothing.
- **Level:** Foundation. **Learn first:** none.
- **What you learn:** an estimate is free, always comes first, and work cannot start without one.
- **Steps:**
  1. Before typing, the panel reads "Describe the idea and the research estimate appears here before anything is charged."
  2. At 12 or more characters a loading bar appears (screen readers hear "Estimating").
  3. The figure appears as "Estimated {n}", with the basis sentence after it.
  4. Editing the text or the constraints throws the old answer away and asks again.
- **You know it worked when:** "Estimated {n}" shows and the **"Research this idea"** button is enabled.
- **Variations and refusals:** a failed estimate shows "The estimate could not be worked out: … Research cannot start until it is shown." The estimate is the most research may cost; the run then holds credits for each model call as it happens.
- **Where:** `StartView.tsx` `EstimatePanel`; `POST /api/ideas/estimate`.
- **Reachable from:** UI; API; MCP `idea_estimate`.
- **Covered by tests:** `StartView.test.tsx` ("shows the estimate loading…", "records a failed estimate…").

### IDEA-04 Start an idea with too few credits
- **Who:** Builder.
- **Starts at:** `/start`.
- **Needs:** a balance or budget headroom below the estimate.
- **Level:** Core. **Learn first:** IDEA-02; credits and overdraft (another reader's area).
- **What you learn:** in every autonomy mode, work whose estimate would break the budget does not begin. It waits, and nothing is lost.
- **Steps:**
  1. Nothing on the start screen checks the balance. "Research this idea" works and the run opens.
  2. Before any work, in auto-mode and checkpoints mode alike, the Runner compares the estimate with the headroom: the tightest monthly cap on the chain, or the balance down to the overdraft limit. If the estimate is larger, the run shows the badge **"Paused"** and the message **"Endgame · Waiting for budget"**: "This work is estimated at {x} credits, more than the {y} left in its budget, so it has not started. A top-up or a budget raise starts it again at once."
  3. A top-up (OP-05) or a budget raised or removed anywhere in the organisation restarts it at once, with nothing to press (`run.resumed` by "credits"): the check runs again, and the run starts, or pauses again with the new figures if the estimate still does not fit. **"Resume"** (RUN-05), or **"Try it now"** in the conversation (TALK-24), runs the check again by hand.
- **You know it worked when:** after the top-up or the raise, the badge changes to "Working" and the step "Work started" appears, without a reload.
- **Variations and refusals:**
  - **In checkpoints mode the budget waits too**: the run pauses with the same message. With the start checkpoint on, "Start this work?" is asked only once the estimate fits, and its card says how much budget is left (RUN-08).
  - An estimate that fits, for work that then costs more, starts; the model gateway's per-call hold stops it when the headroom runs out (RUN-10).
  - Because of the overdraft, a zero balance still leaves headroom down to the limit.
- **Where:** `Endgame.Runner/Execution/RunExecutor.cs` (`GateAsync`); `GET /internal/credits/headroom`.
- **Reachable from:** UI, as the result of any start.
- **Covered by tests:** `EstimateTests.In_every_autonomy_mode_work_whose_estimate_would_break_the_budget_does_not_begin`, `…A_resumed_run_does_not_gate_twice`; `scenarios.s3.test.ts` ("waits for budget in checkpoints mode too").

### IDEA-05 Start an idea by asking the docked conversation
- **Who:** Builder at the selected scope.
- **Starts at:** the conversation docked beside the org chart (placeholder "Ask, or tell it what to change"), with any node selected.
- **Needs:** an organisation.
- **Level:** Core. **Learn first:** IDEA-02; the conversation (another reader's area).
- **What you learn:** the assistant may start research for you, but only after you approve it.
- **Steps:**
  1. Describe the idea in the conversation.
  2. The assistant calls `start_idea`. Its rules mark that call as needing a checkpoint, so the run raises an approval and waits. The dock shows the card **"Start researching an idea: {text}?"** and "Waiting for your answer". The home strip also shows an **"Approval needed"** card.
  3. Press **"Approve"** on the card in the dock (TALK-17), or on the run page (RUN-07).
  4. The idea is created through `POST /internal/ideas`. From a project or app scope it is proposed to the division above.
  5. The assistant's reply arrives in the dock, starting "Research started…".
- **You know it worked when:** a new research run exists: the org chart shows the researcher "researching an idea", and once research ends its verdict waits on the home strip ("Waiting for you").
- **Variations and refusals:** pressing "Decline" refuses the call ("Declined. It was not done; the work continues without it."), and the assistant says it did not start it.
- **Where:** `ConversationWorkflow.cs`, `RunnerTools.cs` `StartIdeaTool`, `AgentFactory.Conversation` (checkpoints `start_idea`, `adjust_setting`); `POST /internal/ideas` (FactoryEndpoints).
- **Reachable from:** UI (conversation) and MCP `conversation_post`.
- **Covered by tests:** `RunnerContractTests…The_conversation_starts_an_idea_and_changes_only_the_settings_an_agent_may` (named in UC-114; I did not open it).

### IDEA-06 Submit an idea to a division by API or MCP
- **Who:** a Builder, or an AI assistant using that person's token.
- **Starts at:** `POST /api/ideas { text, constraints[], scope }` or MCP `idea_submit`.
- **Needs:** a token or session.
- **Level:** Developer. **Learn first:** IDEA-02; assistant tokens (another reader's area).
- **What you learn:** an idea is proposed to the organisation or a division, never deeper.
- **Steps:**
  1. Send the text and the scope.
  2. The response is 201 with the idea and its `runId`.
  3. Follow the run with `run_events` or the event stream.
- **You know it worked when:** the response has `status: "researching"` and a `runId`.
- **Variations and refusals:**
  - A project or app scope is refused with 400 ("An idea is proposed to the organisation or to a division…"). Only `POST /internal/ideas` moves it up to the division.
  - No organisation: 409 `no_organisation`.
  - Below Builder: 403.
- **Where:** WorkEndpoints `CreateIdea`; `Mcp/ControlPlaneTools.cs` `idea_submit`.
- **Reachable from:** API/MCP only for a division scope.
- **Covered by tests:** `McpTests.The_control_plane_tools_do_what_the_console_does…`; `IdeasAndConversationsTests`.

### IDEA-07 Ask for ideas from your portfolio
- **Who:** Builder at the scope (Viewers read only).
- **Starts at:** the home page's **"Ideas from your portfolio"** link, with the organisation or a division selected. It is hidden for a project, app or employee. It opens `/suggestions?scope=…`.
- **Needs:** an organisation.
- **Level:** Core. **Learn first:** IDEA-02.
- **What you learn:** Endgame can propose products from what you already hold, and shows the cost first.
- **Steps:**
  1. The heading reads "Ideas from your portfolio".
  2. Optionally pick the scope under **"Suggest for"**: "The whole of {Org}" or a division. The picker only appears when there is more than one choice.
  3. In the side panel **"Ask for ideas"** ("…suggests up to five products that fill a gap"), press **"See what it costs"** ("Working it out…" while it works).
  4. Read "About {credits}." (what it usually costs) and the basis, which says the most it can ever cost. Press **"Suggest ideas"** ("Starting…") or **"Not now"**.
  5. The panel reads the suggest run itself and says what it is doing: while it works, "The suggestions are being worked out." / "They appear here as soon as they are ready; you can watch the work meanwhile." with **"Watch it work"**, which links to the suggest run. The page checks the run and for new suggestions every 10 seconds.
  6. Cards appear, each with: the title, "Suggested {time ago}", the idea, **"The gap it fills"**, **"Why you are placed to build it"**, and **"What it would reuse"** as badges. A platform service is named as the app page and the "How data flows" matrix name it ("Sign-in", "Email", "Stored data"); technical mode shows what the model wrote.
- **You know it worked when:** suggestion cards appear under the list "Suggested ideas" — one under another, each the page column's width, so cards of different heights leave no holes and a lone card is never half a page; from 1280 px each card is two columns inside (the idea and its actions beside why it is suggested); each card names the idea, "The gap it fills", "Why you are placed to build it" and "What it would reuse" (each thing once), with its actions at its foot. In the run, the message "Research · New ideas for you" appears ("A new idea for you" for one).
- **Variations and refusals:**
  - Below Builder: "Asking for ideas spends credits, so it needs the Builder role here."
  - Estimate refused: "No estimate could be made: … Nothing was started."
  - Start refused: "The suggestions were not started: …"
  - Empty list: "No suggestions waiting" / "Ask for ideas and Endgame looks at what you already hold for gaps worth filling." While working: "The suggestions are being worked out".
  - With the start checkpoint on (RUN-08), the run waits for your word first: the page says "It is waiting for you to approve the start" / "Nothing is worked out until you approve it." with **"Approve it"**, which opens the run. A paused run says "It is paused"; a stopped one "It stopped before any suggestions were made" with **"See what happened"**.
  - No organisation: "There is nothing to suggest from until your organisation is named".
  - A project or app scope is moved up to its division.
  - The run can fail with "No usable suggestion was made: …" or "What the organisation holds could not be read…".
- **Where:** `features/suggestions/SuggestionsView.tsx`; `POST /api/ideas/suggestions/estimate`, `POST /api/ideas/suggestions`, `GET /api/ideas/suggestions` (BreadthEndpoints); `SuggestionService`; `SuggestWorkflow.cs`.
- **Reachable from:** UI; MCP `ideas_suggest_estimate`, `ideas_suggest` and `ideas_suggestions`.
- **Covered by tests:** `SuggestionsView.test.tsx`; `BreadthTests.Ideas_are_suggested_from_the_portfolio…`; `WorkflowTests.A_suggest_run_…` (two tests); `RunnerIntegrationTests.A_suggest_run_queued_by_the_owner…`; `tests-e2e/breadth.spec.ts` ("shows the cost first, then suggestions…").

### IDEA-08 Take a suggested idea into research
- **Who:** Builder.
- **Starts at:** a suggestion card on `/suggestions`.
- **Needs:** an open suggestion.
- **Level:** Core. **Learn first:** IDEA-07.
- **What you learn:** a suggestion becomes an ordinary idea, with its own research estimate first.
- **Steps:**
  1. Press **"Take this idea"** ("Working it out…").
  2. Read "Researching it costs about {credits}." and the basis, which says the most it can ever cost.
  3. Press **"Research this idea"** ("Starting…") or **"Not now"**.
  4. You are taken to the new idea's page `/ideas/{id}`. It shows "Researching" (VERD-02).
- **You know it worked when:** the idea page shows the badge "Researching". On `/suggestions` the card moves under "Taken or set aside" with **"Taken — see its research"**.
- **Variations and refusals:**
  - Refused: "It was not taken: {reason} It is still here." Already taken or dismissed: 409.
  - The idea text is built from title, idea, gap, reasons and reuse. The console always sends no constraints; constraints are API/MCP only.
  - The figure on screen comes from a scope-less estimate, but the recorded estimate uses the organisation's history, so they can differ (as in IDEA-02).
- **Where:** `SuggestionsView.tsx` `SuggestionCard`; `POST /api/ideas/estimate`, `POST /api/ideas/suggestions/{id}/take`.
- **Reachable from:** UI; MCP `suggestion_take`.
- **Covered by tests:** `SuggestionsView.test.tsx` ("prices an idea's research before taking it…"); `BreadthTests…one_becomes_an_idea`.

### IDEA-09 Set a suggestion aside
- **Who:** Builder.
- **Starts at:** a suggestion card, **"Set it aside"**.
- **Needs:** an open suggestion.
- **Level:** Core. **Learn first:** IDEA-07.
- **What you learn:** a dismissed suggestion is kept on record, not deleted.
- **Steps:**
  1. Press **"Set it aside"**.
  2. The card leaves the list at once.
  3. It reappears under "Taken or set aside" with the badge "Set aside".
- **You know it worked when:** the "Taken or set aside ({n})" count goes up.
- **Variations and refusals:** if refused, the card comes back and the page says "“{title}” was not set aside: {reason} It is back in the list." No confirmation step.
- **Where:** `POST /api/ideas/suggestions/{id}/dismiss`.
- **Reachable from:** UI, API and MCP `suggestion_dismiss`.
- **Covered by tests:** `SuggestionsView.test.tsx` ("sets an idea aside at once and brings it back when refused"); `tests-e2e/breadth.spec.ts`.

### IDEA-10 Review suggestions already taken or set aside
- **Who:** Viewer or above.
- **Starts at:** `/suggestions`, the fold-out "Taken or set aside ({n})".
- **Needs:** at least one closed suggestion.
- **Level:** Core. **Learn first:** IDEA-08, IDEA-09.
- **What you learn:** suggestions are traceable to the ideas they became.
- **Steps:**
  1. Open the fold-out.
  2. Each row shows a title and either **"Taken — see its research"** (opens the idea) or the badge "Taken" or "Set aside".
- **You know it worked when:** the row's link opens `/ideas/{id}`.
- **Variations and refusals:** a dismissed suggestion cannot be reopened anywhere.
- **Where:** `SuggestionsView.tsx`.
- **Reachable from:** UI.
- **Covered by tests:** `SuggestionsView.test.tsx` ("…the rest are set apart").

## Research and the verdict (VERD)

### VERD-01 Follow research live
- **Who:** Viewer or above.
- **Starts at:** the run `/runs/{id}` (opened automatically after IDEA-01 or IDEA-02), or **"Watch the research"** on the idea page.
- **Needs:** a research run.
- **Level:** Foundation. **Learn first:** IDEA-01, RUN-01.
- **What you learn:** research argues the case against the idea first, and three researchers work at once.
- **Steps:**
  1. Under "Step by step" you see "Estimated the cost" with its credits, then "Work started".
  2. "Endgame · Hired Iris" (or "Iris is proposed") appears the first time research reaches this scope (BLD-02).
  3. The group "Checked the idea against FrostAura's red lines" runs first: one quick check, with no web search. An idea that plainly crosses a red line stops here (VERD-10); one that is clear, or not plainly either way, is researched in full.
  4. "Research · Research started" says "3 researchers are looking, at the same time… with up to {n} web searches each."
  5. Three contractor groups appear, each with a "Working" badge: "Looked for existing products", "Looked for what they leave undone", "Looked for evidence people will pay". Each can be opened with "Show its {n} steps" and shows search counts and credits. When done, the badge reads "Done" (or "Stopped") with a one-line result, for example "Found 4 existing products, among them …".
  6. The group "Weighed the evidence and wrote the verdict" follows.
  7. "Research · Verdict: build", "Verdict: build it, changed" or "Verdict: do not build" appears.
  8. In auto-mode, "Endgame · Building has started" follows (VERD-11). Otherwise "Endgame · Waiting for your decision".
  9. The run finishes, and the card that says how it ended closes with the line **"The verdict is ready"** and **"Read it"** — or, once the verdict is answered (here auto-mode chose to build it), "Research finished. Auto-mode chose to build it on {date}." with **"The work that followed"** and **"Watch it"**.
- **You know it worked when:** the badge reads "Done" and the card's last line leads to the verdict, or to the work that followed it.
- **Variations and refusals:**
  - If the judge's document is refused once, it is sent back to the judge to fix, in a group named "Asked for the verdict again". If it fails again, the run fails with "The research could not reach a verdict it could record, so none was recorded and nothing will be built. Try again to research it afresh." (VERD-12); what was wrong is in technical mode only.
  - A contractor that returns no usable report is counted as "It did not report back in the agreed form, so its work is not counted."; one whose report was cut off at its length limit (twice: it is asked once more with twice the room, not charged) as "Its report was too long to finish, so its work is not counted."
  - A verdict cut off at its length limit is asked for once more with twice the room, then sent back once to be written more tightly; cut off throughout, the run fails with "The verdict was too long to finish, so none was recorded and nothing will be built. Try again to research it afresh."
  - With no connection to the AI models (no key, a key refused, the provider down), the run stops at once: "Endgame could not reach its AI models, so no research was done and nothing was charged. Try again; if it keeps happening, tell FrostAura." No step is corrected or sent back; a contractor that could not reach a model says "It could not reach Endgame's AI models, so it found nothing."
  - With a rule on web search at the research stage (AUTO-05): "May not" means the researchers are not given web search at all, and each says so; "Asks you first" raises one approval per researcher before its first search, naming who searches and what for: "Let {researcher} search the web to {what for}?" (for example "Let Wren search the web to find what existing products leave undone?"; "the researchers" while none is hired); declined, that researcher works without searching ("You declined: search the web to find what existing products leave undone"). An approval asked for one search names that search: "Let the agent search the web for “{its words}”", so the conversation's approval card says which search it is asking about.
  - Whenever the run ends — finished, failed, cancelled or out of budget — its contractors are finished with it, so none stays "Working".
  - Each contractor is named by its role ("Demand researcher (contractor)"); the step's title ("Looked for evidence people will pay") is what it did.
- **Where:** `RunView.tsx`, `timeline.ts`; `ResearchWorkflow.cs`, `VerdictBuilder.cs`.
- **Reachable from:** UI; MCP `run_events`.
- **Covered by tests:** `WorkflowTests.Research_fans_out_registered_contractors…`, `…The_search_budget_is_sized_from_the_estimate…`, `…A_verdict_the_control_plane_refuses_goes_back_to_the_judge_once…`, `…With_no_model_connection_research_stops_plainly_without_correction_rounds`, `…Under_may_not_the_researchers_are_not_offered_web_search…`, `…Under_asks_you_first_each_step_raises_one_plain_approval…`, `…Contractors_of_a_run_that_ended_part_way_are_closed_with_it`; `RunView.test.tsx` ("links a finished research run to its verdict"); `factory.spec.ts` step 2.

### VERD-02 Open an idea's verdict page
- **Who:** Viewer or above.
- **Starts at:** any of these lead to `/ideas/{id}`:
  - **"Read it"** on a finished research run ("The verdict is ready"); research that stopped offers "See the idea" / "Open it" instead, as there is no verdict to read;
  - once the verdict is answered, the finished research run says what was decided instead ("Research finished. You chose to build it on 1 Dec 2026.") and leads to what followed: **"The work that followed" / "Watch it"** when the decision started work, otherwise **"The verdict and what was decided" / "Open it"**;
  - the home strip's **"Waiting for you"** card for the verdict;
  - a notification;
  - "Taken — see its research".
- **Needs:** an idea.
- **Level:** Foundation. **Learn first:** VERD-01.
- **What you learn:** the verdict is a page of its own and stays there.
- **Steps:**
  1. The page loads (skeleton, "Loading the verdict").
  2. Beside the verdict's tag sits "Research by {Iris} · {spent} credits, estimated {estimate}". In technical mode the idea id, run id, status, scope and red line are added under the summary.
  3. While research runs, the page checks every 5 seconds and shows **"Researching"**, "The verdict is being worked out.", "The case against the idea is argued first. Each step shows below as it happens." and **"Watch the research"**. Under it, **"What research is doing"** lists research's parts as the run writes them — each strand and the judging, done or under way.
- **You know it worked when:** the verdict's white hero shows one tag, "Verdict · build", "Verdict · change" or "Verdict · do not build".
- **Variations and refusals:** a missing idea shows "This idea could not be found" — with "This was not found, or you cannot see it." and "Back to the org chart" in place of "Try again" (a not-found is an answer, so it does not say "Nothing here is known until it loads."). A failed read shows "The verdict could not be loaded" with a retry. An answer in the wrong shape becomes a failed read naming the field.
- **Where:** `features/verdict/VerdictView.tsx`; `GET /api/ideas/{id}`.
- **Reachable from:** UI; MCP `idea_get`.
- **Covered by tests:** `VerdictView.test.tsx` ("shows a skeleton…", "records a failed read", "says research is still running…").

### VERD-03 Read every section of a verdict
- **Who:** Viewer or above.
- **Starts at:** `/ideas/{id}` once there is a verdict.
- **Needs:** a verdict.
- **Level:** Foundation. **Learn first:** VERD-02.
- **What you learn:** the verdict names the products it found and counts missing demand against building.
- **Steps (top to bottom):**
  1. The hero, on white: the tag "Verdict · {outcome}", the headline, and two sentences of the summary. **"Read the full reasoning"** / **"Hide the full reasoning"** opens the whole of it in place of those sentences when the summary is long. Beside it where the page is wide (at least 1,180 px of page column; under it, in a row, narrower), three figures — "Already sold" ("{n} products like it"), "Demand" ("{n} signals found"; "Weak" — "{n} mentions, no demand" when research lists mentions yet says nobody wants it; or "None" — "counts against it") and "Confidence" ("from {n} sources"). When research ran no web search and read no source, there are no figures: the hero says once **"No web search was run"** — "This verdict rests on what research already knew, not on sources it read. Treat it as a first opinion, held with {confidence} confidence." — on every layout, and nothing on the page counts what research knew as evidence it read.
  2. A red-line banner of its own, the page's width, under the hero, when one is breached (VERD-10).
  3. **"The case against, argued first"**. Left out when it is the summary the hero already shows whole. From here the evidence runs as sections each as tall as what it holds, two columns from 1280 px, each column starting at the same top.
  4. **"Who already does this"**: the first 5 products, each with what it does and its source (site name only in normal mode, cut to its card), plus **"Show all {n} products"** / **"Show fewer"**; empty: "Research found nothing already sold that does this." **"What gap is left"**; empty: "Research named no gap." **"Who would want it"**: paragraphs and the first 5 "Signals of demand" with sources, plus **"Show all {n} signals"**; if none were found, "No evidence of demand was found. That counts against building." (only "That counts against building." when research's own words already say none was found). Over a red line, where research looked at no market, these three are one section: **"The market was not researched"**.
  5. **"What to change"**, on a change verdict.
  6. **"What would change the verdict"**.
  7. **"No red line is crossed"**, with the reasoning (or, when research gave none, "Research checked the idea against FrostAura's red lines before anything else, and it crosses none of them."). Then research's record (VERD-04).
  8. The decision (VERD-05 to VERD-09), or the decision already taken (VERD-13): on a desktop in the side card **"Your decision"**, which stays in view as the page scrolls; on a tablet or a phone straight under the hero.
- **You know it worked when:** the evidence sections and the decision buttons are visible.
- **Variations and refusals:** normal mode strips repository names in brackets from product names. Technical mode shows full URLs. On a phone the order changes so the call comes first: the banner, a red line's alert, then the decision controls full width (a confirmation opens in place), then the sections as folded rows held together in two cards, each under a heading with a line that sums it up: **"The evidence"** ("{n} already sold · {n} signs of demand · {confidence} confidence"; "No web search was run"; or "Research stopped at the red line") — "The case against, argued first" open, "Who already does this" ("{n} products"), "What gap is left", "Who would want it" ("{n} signals"), "What to change", "What would change the verdict", "No red line is crossed", "How this was researched" — and **"Research's record"** ("{n} of {total} verdicts here said do not build") with VERD-04's two, each one tap to open. Beside the docked conversation below 1600 px, where the side panel falls under the page, the decision is drawn under the hero as on a tablet, never at the page's foot.
- **Where:** `VerdictView.tsx`, `verdictModel.ts`.
- **Reachable from:** UI; MCP `idea_get` (raw document).
- **Covered by tests:** `VerdictView.test.tsx` (the shape tests and "shows the verdict as research wrote it…").

### VERD-04 Read how often research says no, and how it was researched
- **Who:** Viewer or above.
- **Starts at:** `/ideas/{id}`: "How this was researched" is the side panel's second card on a desktop; "How often research says no" and "When you overruled" are one card under the evidence, **"Research's record"**, side by side from a tablet up (on a phone, two folded rows under that heading); with no overrule yet, the card is the record with one line under it, "You have not overruled research yet."
- **Needs:** an idea.
- **Level:** Core. **Learn first:** VERD-03.
- **What you learn:** a verdict that never says no is treated as a fault, so its record is shown.
- **Steps:**
  1. **"How often research says no"**, with the line "Research that never refuses is worthless, so Endgame shows you its record." Then bars for Build, Change and Do not build ("{n} of {total}"), in the verdict tags' own colours: build green, change the accent, do not build red. For a first verdict: "This is the first verdict for your organisation." After 5 or more verdicts with no "no": "Research has not said no once in {n} verdicts. Treat that as a fault."
  2. **"When you overruled"**: each overruled idea links to its page, by its title starting with a capital and cut at a word's end (never mid-word), with "Research said {x}." and how it turned out; the first 3, then **"Show all {n} overrules"**. Empty: "You have not overruled research yet."
  3. **"How this was researched"**: one line "{n} searches · {n} sources · {confidence} confidence" ("no sources recorded" if none) — the searches the sum of the strands' own when every strand counted them, so the total and the strands agree; when no web search ran, only "{Confidence} confidence", since the hero has said so — then **"See every step"**; the strands, each with its own searches, sources and confidence when there is more than one (just their names when nothing was searched; over a red line, where the market was not researched, no market strand is listed); "Suggested home" over its name (none over a red line); the searches themselves in technical mode; every source listed plainly — in normal mode each site once, under "{n} sources, from {n} sites" ("Every source ({n})" when each is its own site) with "{n} pages" on every row once any site was read more than once, the first 6 then **"Show all {n} sites"**; in technical mode every address; and any rules applied (for example "No evidence of demand was found…").
- **You know it worked when:** the bars and the method line show.
- **Variations and refusals:** the rows "Argued" and "Briefed" and the method summary never appear with today's Runner. `VerdictBuilder.Method` does not write `argued`, `contractors` or `summary`.
- **Where:** `VerdictView.tsx` `Method`, `TrackRecord`; `ReadModels.VerdictRecordAsync`.
- **Reachable from:** UI.
- **Covered by tests:** `VerdictView.test.tsx` ("shows the agreed document… each strand and the method's searches and confidence").

### VERD-05 Build on a "build" verdict
- **Who:** Builder.
- **Starts at:** `/ideas/{id}`, outcome build. Buttons: **"Build it"**, **"Change the idea"**, **"Drop the idea"**.
- **Needs:** verdict build, no red line, not yet decided.
- **Level:** Foundation. **Learn first:** VERD-03.
- **What you learn:** your decision starts the factory, and the build run follows from it.
- **Steps:**
  1. Press **"Build it"**. There is no confirmation.
  2. A build run "Build: {title}" is queued, and you are taken to it (RUN-01, then BLD-01 onwards).
- **You know it worked when:** the build run page opens. On the idea page the panel reads "You chose to build it on {date}." with **"Watch the work that followed"**.
- **Variations and refusals:** if refused, "Your decision was not recorded: {reason}" and the buttons stay. Deciding twice gives 409 ("The idea is building; a decision follows a verdict.").
- **Where:** `VerdictView.tsx` `Decisions`; `POST /api/ideas/{id}/decision {choice:"build"}`; `IdeaService.DecideAsync`.
- **Reachable from:** UI; MCP `idea_decide`.
- **Covered by tests:** `IdeasAndConversationsTests.An_idea_queues_research…`; `VerdictView.test.tsx` (option sets).

### VERD-06 Build a "change" verdict, with or without research's change
- **Who:** Builder.
- **Starts at:** outcome change. Buttons: **"Change the idea"** (primary), **"Build it as described"**, **"Build it with this change"**, **"Drop the idea"**. Under them: "“Build it with this change” builds the idea with research’s change as part of what is asked for; “Build it as described” builds your own words."
- **Needs:** verdict change (**"Build it with this change"** only when research named its change).
- **Level:** Core. **Learn first:** VERD-05.
- **What you learn:** you can accept research's change and have it built in, or keep your own wording.
- **Steps:**
  1. Press **"Build it with this change"** (or **"Build it as described"**). There is no confirmation.
  2. A build run starts and you are taken to it. With the change, the planner is held to the idea **plus** research's change ("Agreed after research, and part of what is built: …"); as described, to the idea plus any change you asked for earlier (VERD-07).
- **You know it worked when:** "You chose to build it on {date}." and the plan's "What you asked for" quotes the change.
- **Variations and refusals:** `applyChange` on any verdict but "change" is 409 ("There is no change from research to apply…").
- **Where:** `VerdictView.tsx` `Decisions`; `POST /api/ideas/{id}/decision {choice:"build", applyChange:true}`; `IdeaService.DecideAsync` (`changes[]`, `appliedChange` on the build's owner message); `BuildWorkflow.WithAgreedChanges`.
- **Reachable from:** UI; MCP `idea_decide` (`applyChange`).
- **Covered by tests:** `TryAgainAndChanges.test.tsx` ("builds a change verdict with research's change applied only when asked to"); `TryAgainAndChangesTests.A_new_verdict_clears_the_decision…`; `WorkflowTests.The_change_agreed_after_research_is_part_of_what_the_planner_is_held_to`.

### VERD-07 Change the idea and have it researched again
- **Who:** Builder.
- **Starts at:** **"Change the idea"**, available on every outcome and on a red line. (The label would read "Change it: {label}" if research gave one, but today's Runner never does.)
- **Needs:** a verdict.
- **Level:** Core. **Learn first:** VERD-03.
- **What you learn:** a change is a new round of research with your note; the new verdict comes back to you, and your change is part of what is built.
- **Steps:**
  1. Press **"Change the idea"** and the form **"What should change?"** opens. It is pre-filled with research's suggested change or with "what would change the verdict".
  2. The hint reads "Research runs again with your change, and you see a new verdict before anything is built."
  3. Press **"Research it again with this change"** (disabled while empty) or **"Not now"**.
  4. The idea goes back to researching and you are taken to the new research run. The note goes to research as "The owner asked for this change after the last verdict: …".
  5. When the new verdict lands it **clears your earlier decision**, so the decision buttons return for it. The earlier decision is kept under **"Earlier decisions"**: "{Name} asked for the idea to be changed after a “{outcome}” verdict on {date}.", your note in quotes, and **"See the research that followed"**.
  6. Whatever you build next, the planner is given the idea's words **plus** every change you asked for.
- **You know it worked when:** a new research run opens; after its verdict, the buttons are back and "Earlier decisions" lists your change.
- **Variations and refusals:** the idea's own text is kept as you first wrote it; the changes travel beside it (`changes[]`).
- **Where:** `VerdictView.tsx` (`Decisions`, `DecisionHistory`); `IdeaService.DecideAsync` (Change), `RecordVerdictAsync` (clears the decision), `OwnerChangesAsync`; `ReadModels.DecisionHistoryAsync`.
- **Reachable from:** UI; API/MCP.
- **Covered by tests:** `VerdictView.test.tsx` ("asks what should change, and sends it as the note"); `TryAgainAndChanges.test.tsx` ("…keeps earlier decisions in the history"); `TryAgainAndChangesTests.A_new_verdict_clears_the_decision_keeps_it_in_the_history_and_the_agreed_changes_reach_the_build`; `IdeasAndConversationsTests.Change_runs_the_research_again_and_drop_ends_it`.

### VERD-08 Overrule a "do not build"
- **Who:** Builder.
- **Starts at:** outcome do-not-build. Buttons: **"Change the idea"** (only if research said what would change it), **"Overrule and build anyway"**, **"Drop the idea"**. The note reads "Overruling is your call. The project will carry a note that research advised against it."
- **Needs:** verdict do-not-build, no red line.
- **Level:** Core. **Learn first:** VERD-03, VERD-04.
- **What you learn:** you can overrule research, and the overrule is recorded and counted.
- **Steps:**
  1. Press **"Overrule and build anyway"**.
  2. A card opens under the row of choices: "Build it against the verdict?" and "This is recorded as an overrule.", with **"Yes, build it"** and an outlined **"Not now"** of the same size. Pressing the button again, "Not now" or Escape closes it.
  3. Press **"Yes, build it"**. A build run starts and you are taken to it.
- **You know it worked when:** the idea page shows a tinted panel "You overruled the verdict and chose to build it on {date}." and "The project carries a note that research advised against it." The idea joins "When you overruled".
- **Variations and refusals:** "build" over a do-not-build gives 409 ("…takes an explicit overrule…"); an overrule of a build verdict gives 409. Auto-mode never overrules.
- **Where:** `VerdictView.tsx`; `DecideAsync` (Overrule).
- **Reachable from:** UI; MCP.
- **Covered by tests:** `VerdictView.test.tsx` ("records an overrule only after it is confirmed", "shows a recorded overrule clearly"); `console.spec.ts` ("…read the verdict, overrule").

### VERD-09 Drop the idea
- **Who:** Builder.
- **Starts at:** **"Drop the idea"** on any verdict.
- **Needs:** a verdict.
- **Level:** Foundation. **Learn first:** VERD-03.
- **What you learn:** dropping ends the idea and keeps its record.
- **Steps:**
  1. Press **"Drop the idea"**, an outlined destructive button in the same row of choices as the others, the same size.
  2. A card opens under the row: "Drop this idea?", with a destructive **"Yes, drop it"** and an outlined **"Keep it"** of the same size.
  3. Press **"Yes, drop it"**. You stay on the page.
- **You know it worked when:** the panel reads "You dropped the idea on {date}."
- **Variations and refusals:** no run follows. A dropped idea cannot be revived.
- **Where:** `DecideAsync` (default branch, status `dropped`).
- **Reachable from:** UI; MCP.
- **Covered by tests:** `IdeasAndConversationsTests.Change_runs_the_research_again_and_drop_ends_it`.

### VERD-10 See research refuse an idea over a red line
- **Who:** anyone who reads the verdict.
- **Starts at:** `/ideas/{id}`, where the verdict's red-line screen is breached.
- **Needs:** an idea that crosses a red line: tobacco, exploitative gambling or predatory finance; weapons against civilians; animal harm and industrial cruelty; surveillance and authoritarian tooling.
- **Level:** Foundation. **Learn first:** VERD-03.
- **What you learn:** a red line is absolute, and no one can overrule it.
- **Steps:**
  1. The verdict is always "do not build", because code forces it. An idea that plainly crosses a line is refused by the first check, before any researcher starts or any search is made: the run says "Research · Verdict: do not build" with "It was refused before any research was done, so no searches were made, and no one can overrule a red line.", and the verdict says it was not researched. An idea that only might cross one is researched in full and judged.
  2. A banner of its own under the hero, the page's width, reads "This idea crosses a red line: {line}", then "FrostAura never builds it, and no one can overrule that — not research, not auto-mode, not you. You can change the idea and have it researched again, or drop it.", then the reasoning.
  3. Only **"Change the idea"** and **"Drop the idea"** are offered, with "Overruling is not offered: no one may build over a red line."
- **You know it worked when:** no build or overrule button is present.
- **Variations and refusals:**
  - Over API/MCP, build or overrule gives 403 `red_line`.
  - In auto-mode the run says "Endgame · It will not be built".
  - The rules list shows "The idea crosses a red line (…), and FrostAura never builds it."
- **Where:** `VerdictView.tsx`, `verdictModel.redLineBreached`; `VerdictBuilder` (red line forces do-not-build); `IdeaService.DecideAsync` (403).
- **Reachable from:** UI; API; MCP.
- **Covered by tests:** `WorkflowTests.A_red_line_is_do_not_build_whatever_the_market_says`, `…An_idea_plainly_over_a_red_line_is_refused_at_once_without_researchers_or_searches`, `…An_idea_the_screen_is_unsure_of_is_researched_in_full`; `VerdictView.test.tsx` ("offers neither build nor overrule…", "over a breached red line offers no overrule…").

### VERD-11 Let auto-mode decide after the verdict
- **Who:** nobody acts; auto-mode decides.
- **Starts at:** the research run, at its end.
- **Needs:** autonomy `auto` at the idea's scope (the default) and a verdict of build or change.
- **Level:** Core. **Learn first:** VERD-01, AUTO-02.
- **What you learn:** in auto-mode a "build" or "change" verdict builds on its own, while a "do not build" always waits for you.
- **Steps:**
  1. The research run calls `POST /internal/ideas/{id}/decision {decision:"build", by:"auto-mode"}`.
  2. "Endgame · Building has started" appears: "Auto-mode is building it now, on that verdict. You can follow the build, pause it or stop it at any time." On a "change" verdict it reads "Auto-mode is building it now, with research's change applied: {change}. You can follow the build, pause it or stop it at any time", and the build is held to that change too.
  3. On the idea page: "Auto-mode chose to build it on {date}." with "Watch the work that followed".
- **You know it worked when:** the idea page shows "Auto-mode chose to build it…".
- **Variations and refusals:**
  - Do-not-build: no call is made; the idea waits for you.
  - Checkpoints mode: 409, whose `detail` names the level ("Checkpoints are on for {level}, so the owner decides on the verdict.") and whose `scope` keeps its path; "Endgame · Waiting for your decision": "The verdict waits for you: build it, change it or drop it. Checkpoints are on for {level}, so the owner decides on the verdict."
  - Red line: "It will not be built".
  - The start screen says what auto-mode will do at the place chosen (IDEA-02).
- **Where:** `ResearchWorkflow.cs`; `FactoryEndpoints` `DecideIdeaAutomatically`; `IdeaService.DecideAutomaticallyAsync`.
- **Reachable from:** internal only (no person calls it).
- **Covered by tests:** `IdeaService.DecideAutomaticallyAsync` applies the change (`applyChange`); `WorkflowTests.With_checkpoints_on_a_build_verdict_waits_for_the_owner`, `…No_evidence_of_demand_turns_a_build_into_do_not_build_which_waits_for_the_owner`.

### VERD-12 See that research did not finish, and research it again
- **Who:** Viewer reads; Builder tries again.
- **Starts at:** `/ideas/{id}` when the latest research run failed or was cancelled.
- **Needs:** a failed or cancelled research run.
- **Level:** Core. **Learn first:** VERD-02.
- **What you learn:** a failed research run records no verdict and nothing is built; it can be started again, its cost shown first.
- **Steps:**
  1. The idea page shows the tag **"Did not pass"** (research cancelled reads a grey "Stopped", research its budget stopped an amber "Stopped by its budget"), "No verdict could be reached.", "Research stopped before it reached a verdict. Where it got to is below." and **"See what happened"**; under it, **"Where research got to"** lists the parts research finished and marks where it stopped ("It stopped here.") — "Writing the verdict" when every part it began had finished. The tag says how it stopped: a failure is drawn in the failure's red (and announced as an alert); research a person cancelled reads a neutral **"Research cancelled"**, and research its budget stopped reads "Research did not finish" in the paused-by-budget colour — neither is drawn as a fault.
  2. Below it the panel says why ("This work stopped before it finished. What was finished is kept.", "This work was cancelled. What was finished is kept." or "The credit budget ran out, so this work stopped…") with **"Try again"** and "It picks up where this stopped; you see what it costs first." — or, for a plan you declined, "It plans it afresh; you see what it costs first.", and its last step reads "Declined: nothing was built", never a red failure.
  3. Press **"Try again"** ("Working it out…"). It reads "Research starts again with the same idea, and you see the verdict before anything is built.", **"Estimated {credits}"** and the basis.
  4. Press **"Start it again"** ("Starting…") or **"Not now"**. You are taken to the new research run (VERD-01), with the same idea, constraints and change.
- **You know it worked when:** the new research run opens; the idea page now follows it, and "Earlier decisions" says "Research that did not finish was started again on {date}."
- **Variations and refusals:** only the idea's latest research can be tried, once (409); refused: "It was not started again: {reason}"; no estimate: "No estimate could be made: {reason} Nothing was started."
- **Where:** `VerdictView.tsx` `NoVerdictYet`; `runs/TryAgain.tsx`; `POST /api/runs/{id}/retry/estimate`, `POST /api/runs/{id}/retry`; `RetryService`, `IdeaService.RetryResearchAsync`.
- **Reachable from:** UI; MCP `run_retry_estimate`, `run_retry`; the conversation (`try_again`, TALK-18).
- **Covered by tests:** `TryAgainAndChangesTests.Research_that_did_not_finish_is_tried_again_once_with_its_estimate_first`; `TryAgainAndChanges.test.tsx` ("offers to research again when research did not finish…"); `WorkflowTests.A_judge_without_a_verdict_document_fails_the_research_rather_than_guessing`.

### VERD-13 Read a decision already taken
- **Who:** Viewer or above.
- **Starts at:** `/ideas/{id}` after a decision.
- **Needs:** a decision.
- **Level:** Foundation. **Learn first:** VERD-05.
- **What you learn:** every decision says who took it and when.
- **Steps:**
  1. The panel shows one of: "You chose to build it", "You asked for the idea to be changed and researched again", "You overruled the verdict and chose to build it", "You dropped the idea" (or "Auto-mode chose…" / "Auto-mode asked…"), followed by "on {date}." Above it, a tag says what is true now. For a build (or an overrule, beside its grey "Overruled"), it is the build as it stands, read live from its log: "Starting", "Building", "Waiting for you", "Waiting for budget" (paused before it could go on), "Paused", "Built" (only once it has finished), "Did not pass", "Stopped by its budget" or "Stopped" — never "Built" for a build that has only begun. For a change it is "Researched again"; for a drop, "Dropped".
  2. **"Watch the work that followed"** opens the build run, or the new research run for a change.
- **You know it worked when:** the panel is shown instead of the buttons.
- **Variations and refusals:** after "change", the panel shows until the new verdict lands; then the decision is cleared and kept under "Earlier decisions" (VERD-07). A stopped build shows the try-again panel under it (CHG-03).
- **Where:** `VerdictView.tsx` (`Decisions`, `BuildState`); `status.tsx` (`buildDecisionStatus`).
- **Reachable from:** UI.
- **Covered by tests:** `VerdictView.test.tsx` ("says where the build a decision started stands — building, waiting for budget, built…").

## Following and controlling runs (RUN)

### RUN-01 Open a run and follow it live
- **Who:** Viewer or above.
- **Starts at:** `/runs/{id}`, reached from the start screen, a decision, **"Watch the work"** on the org chart, a home **"Waiting for you"** card, an employee page, or "See how it got there".
- **Needs:** a run.
- **Level:** Foundation. **Learn first:** IDEA-01.
- **What you learn:** every step of the work is visible as it happens, and a dropped connection loses nothing.
- **Steps:**
  1. The page loads (skeleton, "Loading the work").
  2. The breadcrumb runs from the organisation through the division and project the work is in to the work ("Northwind / Learning / Club Reading List / Build: …"). The header shows the status badge in the console's one status vocabulary (ARCH-011): "Not started", "Working", "Waiting for you", "Paused", "Done", "Did not pass", "Stopped by its budget" (amber, for work its budget stopped), "Stopped" (grey, for cancelled work), or "Declined by you" for work declined at its start checkpoint, a plan you declined, or a conversation whose every ask you declined), what kind of work it is only when the heading does not already open with it ("Research", "Work", "Conversation"; a "Build: …", "Change: …" or "Memory review: …" heading says it once), the stream state ("Connecting…" or "Reconnecting…" beside the tag; while it is followed live, a small breathing dot inside the "Working" tag itself — only while the work is moving: never on paused or ended work, and never while it waits for your answer), a short name for the work as the heading ("Build: A reading list for the supper club" — the kind and the first clause of the request, never cut mid-word, its lines balanced, quotes typographic, taking the row's width), with **"Pause"** and **"Cancel"** at the right of the heading's row (a finished build's **"Open {app}"** and **"Manage {app}"** sit under the heading instead, so a long title keeps the row); under them the whole request, two lines with **"Show all of it"**, and "Started {date}, {time}" (with "· ended {time}" once it has ended). Until the work ends, **"Now"** sits under the heading, so the page shows its progress without scrolling: who is working on it (the employee leading it, by avatar, name and role, with "with {n} researchers at work" or the others on it), what they are doing right now in one line with a breathing dot ("3 researchers searching the web at the same time", "Weighing what the researchers found in 12 sources", "Drawing up the plan", "Building {part}: changing the code", "Checking {part}", "Running the tests"; a file or a command only in technical mode) — amber and still while it waits for you ("Waiting for your answer: {question}") or is paused ("Waiting for budget", "Paused") — and "Latest:" the newest step it told you about, with its first sentence and its time. Paused for budget, it says why and offers **"Top up or raise the budget"** (RUN-09); the heading's **"Resume"** is the one way to resume here.
  3. Steps arrive under "Step by step". Before the first one: "Waiting for the first step". An ended run's steps are read in before any is shown ("Reading what the work did"), so its first events never make it look as if it were still working. Events are taken in together, a batch at a time, so a long build's thousands of events draw at once rather than one by one.
  4. Every step is one row: its mark, who did what, what it cost and when, the cost and the time in the same two right-hand columns on every row. A build's steps are gathered under the part of the plan they are for — "Getting ready", "Part {n} of {m} {the part's words}", "Review and finish" — each a line with its state — the same tag its part has in "The plan" — ("Done", "Working", "Waiting for you" while the work waits on an answer, in the tone of the approval card's own "Waiting for you", "Being fixed" for a part sent back for repair, "Did not pass" for a part that failed or where the work failed, "Stopped" where the work was cancelled), how many steps it holds ("8 steps"), what it cost and when; the part the work is on is open and the others are folded, one click to open. Every part of the plan before the last one the log reached has its line, in order: one this attempt recorded nothing for reads "Done" or "Not reached", with nothing to open. A piece of the work with no steps yet says "Starting…" and offers nothing to open; the steps inside a piece of work show their cost muted, as part of the piece's own figure, never as a second one to add. A line the work wrote in Markdown (bold, code, a link) is drawn from it, as the outcome is; cut to three lines, its marks are taken out. A part's lines sit indented under it. A part's figure is what it was charged, with "+{n} not charged" under it for what its repairs used; when pieces of work under it show figures of their own, the part's figures are marked "in all" (never an abbreviation) and are the sum of what those lines show, its own calls outside them a line of their own ("Its own calls, outside the pieces above"). An estimate is said in words on its step ("About 120 credits"), never in the charges column. A line under "Step by step" says the parts add up: "Each part shows what it was charged; together {x} credits, and {y} more its repairs used, never billed." — the same {x} and {y} as the cost's "Spent" and "Not charged", which are summed from the parts as shown. "Scored the estimate" says the same as the cost's "Against estimate": "Estimated {e}, cost {c} ({n}% under)" for finished work; for work that stopped, "Stopped after {c} credits (estimate {e})" when it was under (never a saving), or the figure over it with that same line as its caption — never "{c} of {e}", which read as an impossible fraction when {c} was more. Under a part its lines say "this part" for the part's own words, which its heading says once. The same line said again in a row is one line with "×{n}"; the progress a long build reports every ten actions ("Still building. … {n} actions so far.") is kept only as the latest in each part, with "latest of {n}"; a run of actions whose tests failed is marked as a failure is ("Ran the tests — 1 of 11 failed"); the tasks a plan makes at once are one line, "{n} new tasks". A part with more than 200 lines shows the latest 200, under "{n} earlier steps folded away; the latest 200 are below." with **"Show 200 earlier steps"** (or as many as are left); in technical mode a folded part draws none of its lines until it is opened.
  5. The stream closes when the run finishes. An ended run says how it ended in one card: "Outcome" (for a run that did not succeed, "It did not succeed" in the attention colour, the card edged in it), and, when it stopped, why and **"Try again"** (RUN-10, RUN-11); a cancel, a decline or a budget stop is said once, by that offer. An outcome that mentions "Try again" on a run that cannot be tried again has that sentence left out, so it never offers a control the page does not have.
  6. How it ended (and an approval it waits on) leads the page at every width, so a failure is never read beside a green plan. Where the page itself is at least 1,180 px wide (measured: beside the docked conversation a wide window leaves the page less), it is two columns: how it ended, "The plan" and then "Step by step" at the left, at the width their words need; the cost (two by two) and **"Its parts"** at the right, in view under the header while the page scrolls — every part of the plan with its state ("Done", "Did not pass", "Not reached"…), and a press on a part with steps takes the page to it, opened. Narrower, one column: how it ended, the cost, the plan, the steps. Where the page column has the room (60 rem), how it ended puts what it said and **"Try again"** side by side, and an approval card its question beside its note and answers. The cost's four figures are four across only where the page column has the room (60 rem), two by two otherwise. "Tasks" appears only for tasks the plan does not show (RUN-14): from 1280 wide beside the page, narrower in the page after the plan.
- **You know it worked when:** the live dot shows beside "Working" and new steps appear without reloading.
- **Variations and refusals:**
  - Six failed reconnects: "The live connection to this work could not be kept open. What is shown is everything received so far." with **"Reconnect"**.
  - A missing run: "This work could not be found" — with "This was not found, or you cannot see it." and "Back to the org chart" in place of "Try again" (a not-found is an answer, so it does not say "Nothing here is known until it loads."). A failed read: "This work could not be loaded" with a retry.
  - A finished run with no steps: "This work recorded no steps."
  - On a phone an approval waiting comes straight under the heading, before **"Pause"** and **"Cancel"**, its note field before **"Approve"** and **"Decline"**, which stay pinned above the bottom bar, on a bar with a firm top edge, while the card is on screen; once scrolled out of sight it leaves the bar "Waiting for your approval" pinned at the top, whose **"Answer"** scrolls back to it. The cost tiles are two by two; "The plan" and "Tasks" are folded rows saying how far they got; every step's time and cost are one quiet line under its words, so the words take the width; a part's lines show twelve at a time, with **"Show 12 earlier steps"** above them.
- **Where:** `RunView.tsx`, `RunNow.tsx`, `useRunStream.ts`, `conversation/activityModel.ts` (`nowOf`, `latestStep`); `GET /api/runs/{id}`, `GET /api/runs/{id}/events?after=`.
- **Reachable from:** UI; MCP `run_get`, `run_events`.
- **Covered by tests:** `RunView.test.tsx` (including "draws a long build promptly, folding its earlier steps…"); `RunLong.test.tsx` (about 2,000 events: never "Working" or "Live" while the log arrives, gathered by part, drawn promptly); `tests-demo/runs.spec.ts` (one grid at every width, by part, never "Live" on a failed run, the parts adding up to the spent figure, no side panel when the plan holds every task, the plan above the steps and how it ended beside them where the page has the room, a waiting run never live or working, a failed run saying so first, a budget stop said once in its own tag, the controls on the heading's row, a phone's decision first); `useRunStream.test.ts`; `RunsAndTasksTests.The_event_stream_is_server_sent_events_resumable…`.

### RUN-02 Read a run in normal mode
- **Who:** Viewer or above.
- **Starts at:** `/runs/{id}` with normal mode on.
- **Needs:** a run.
- **Level:** Foundation. **Learn first:** RUN-01.
- **What you learn:** normal mode tells the work in plain words and never names infrastructure.
- **Steps:**
  1. The count line reads "{n} actions taken" (", {n} refused by your rules" when a rule refused any without asking, ", {n} declined by you" when you declined any at an approval). A run that took no action, such as a conversation that only answered, shows no count. Technical mode adds " · {n} declined by you" after the denials.
  2. Messages appear as "{speaker} · {title}".
  3. Contractor and agent groups fold away once done, for example "Built", "Checked", "Checked again, after repair {n}", "Checked again, by a second checker", "Repaired, round {n}", "Drew up the plan" — under a part the part's words are its heading's, said once, so its lines say only what happened ("Theo took on the build", "Nadia took on the check", "Checked — did not pass", "Sent back for repair"), never the requirement again on row after row and never "this part"; a checker whose check did not pass is tagged "Did not pass" (red), never a green "Done"; "Show its {n} steps" unfolds one. Each says what it came back with beside its state ("Found it works", "Found it does not work yet" with "Sent back"). A group still under way is titled in the present tense ("Looking for existing products", "Building: {part}") with "Working"; once the run has ended, a group that never reported back reads "Stopped". A factory agent's id is never read out as words: one with no plain name reads "Checked the work", "Built part of the work" or "A contractor's piece of the work".
  4. The mechanics are summarised, for example "Read 4 files · Changed 2 files · Ran the tests — 12 passed".
  5. An action a rule refused without asking reads "An action was refused by your rules" / "It was not carried out. The work continues without it." One you declined at an approval reads as yours, in the words of the question: "You declined: search the web for what they leave undone", "You declined: change part of the app" / "It was not done. The work continues without it." (technical mode: "Declined by you: {tool}"). An older run's decline, which carried only its rule, reads "You declined: search the web" or "You declined: a step the work asked you about".
  6. **"Outcome"** shows the closing plain message. A conversation's outcome is its reply, drawn from its markdown (bold, lists, inline code).
- **You know it worked when:** no ids, file names or model names appear.
- **Variations and refusals:** a line that would name infrastructure is hidden.
- **Where:** `timeline.ts`, `runModel.ts`.
- **Reachable from:** UI.
- **Covered by tests:** `timeline.test.ts`; `plainLanguage.test.ts`; `breadth.spec.ts` ("a normal-mode run never prints a key, an id, a model or a file…").

### RUN-03 Read a run in technical mode
- **Who:** Viewer or above.
- **Starts at:** the same page with technical mode on.
- **Needs:** a run.
- **Level:** Advanced. **Learn first:** RUN-02.
- **What you learn:** every model call, tool call and permission decision is in the log.
- **Steps:**
  1. The heading changes to "Trace", with "{n} model calls · {n} tool calls · {n} denials".
  2. Each event shows ("Model call: …", "Tool: …", "Allowed: …", "Denied: …", "Result: …"); a call and its answer are one line — a model call with " · replied", its tokens and its cost; a tool call with " · allowed" and its result, or its refusal — each with **"Event #{seq}"** (or "Event #{seq} and #{seq}") on the line, which opens the events as recorded.
  3. The header adds "{kind} run {id} · scope … · last event #{n}".
- **You know it worked when:** "Event #{seq}" opens the event as recorded.
- **Variations and refusals:** none.
- **Where:** `runModel.describeEvent`.
- **Reachable from:** UI; MCP `run_events`.
- **Covered by tests:** `RunView.test.tsx` ("shows the raw detail in technical mode"); `console.spec.ts`.

### RUN-04 Pause a run
- **Who:** Builder.
- **Starts at:** **"Pause"** on a run that is not finished.
- **Needs:** a run that is queued, running or waiting.
- **Level:** Core. **Learn first:** RUN-01.
- **What you learn:** a paused run stops between steps and loses nothing.
- **Steps:**
  1. Press **"Pause"**. The badge changes to "Paused" at once.
  2. The step "Paused" is logged, and the Runner stops at its next step boundary.
- **You know it worked when:** the badge reads "Paused" and the button now reads "Resume".
- **Variations and refusals:** if refused, the badge goes back and the page says "Could not pause: {reason} The work carries on as it was." (409 "A {status} run cannot be paused.").
- **Where:** `POST /api/runs/{id}/pause`; `RunService.PauseAsync`.
- **Reachable from:** UI; MCP `run_control`. A `reason` can only be sent through API or MCP.
- **Covered by tests:** `RunView.test.tsx` ("pauses optimistically and rolls back…"); `RunsAndTasksTests.Pause_resume_and_cancel…`; `RunnerIntegrationTests.Pause_stops_the_run_between_steps…`; `console.spec.ts`.

### RUN-05 Resume a paused run
- **Who:** Builder.
- **Starts at:** **"Resume"**.
- **Needs:** a paused run.
- **Level:** Core. **Learn first:** RUN-04.
- **What you learn:** a resumed run picks up from its log, not from the beginning.
- **Steps:**
  1. Press **"Resume"**. The run goes back into the queue.
  2. A Runner claims it, replays the log, and the step "Resumed" appears.
- **You know it worked when:** the badge reads "Working".
- **Variations and refusals:** only a paused run can be resumed (409). A run paused for budget may pause again (IDEA-04).
- **Where:** `POST /api/runs/{id}/resume`.
- **Reachable from:** UI; MCP.
- **Covered by tests:** as RUN-04.

### RUN-06 Cancel a run
- **Who:** Builder.
- **Starts at:** **"Cancel"**.
- **Needs:** a run that is not finished.
- **Level:** Core. **Learn first:** RUN-01.
- **What you learn:** cancelling ends the work for good, releases the credits it was holding, and closes every contractor it briefed.
- **Steps:**
  1. Press **"Cancel"** (outlined, in the attention colour). The actions stay where they are.
  2. A card opens straight under the run's header, anchored to the right edge under "Cancel" (on a phone it comes first, above the run's actions): "Stop this work for good?" with **"Yes, cancel it"** and an outlined **"Keep going"** of the same size.
  3. Press **"Yes, cancel it"**. The badge changes to "Cancelled" and the step "Cancelled" is logged.
- **You know it worked when:** the control buttons disappear and the badge reads "Cancelled".
- **Variations and refusals:**
  - An already finished run gives 409.
  - A cancelled build, change or research can be started again from the run page's **"Try again"** (CHG-03, VERD-12).
  - Every contractor the run briefed finishes with it, however the run ended (cancelled, failed, budget-stopped or finished): it leaves the organisation band, the graph and its briefer's "working now". One left open by an older run is closed by the next sweep.
  - A build cancelled (or failed) before anything was published withdraws its open hire proposals — declined by Endgame, not a person, with the reason "Withdrawn: the build of {app} was cancelled before anything was built. Trying the build again proposes this hire again." Its project and app are kept, and read "Not built — the build was cancelled." (`notBuilt`), so "Try again" still works.
- **Where:** `POST /api/runs/{id}/cancel`; `RunService` (`run.finished`), `LeaseSweep`.
- **Reachable from:** UI; MCP.
- **Covered by tests:** `RunView.test.tsx` ("asks before cancelling"); `RunsAndTasksTests.Pause_resume_and_cancel…`; `WalkTwoServerTests.Cancelling_a_run_closes_every_contractor_it_briefed…`, `A_build_cancelled_before_anything_was_built_withdraws_its_hires…`.

### RUN-07 Answer an approval a run is waiting on
- **Who:** Builder at the run's scope.
- **Starts at:** the run page's section "Waiting for your approval", the home **"Waiting for you"** card, or the conversation itself (TALK-17).
- **Needs:** a pending approval.
- **Level:** Core. **Learn first:** RUN-01, AUTO-03.
- **What you learn:** a checkpoint pauses the work for your word, your note goes back to the work, and declining is told truthfully.
- **Steps:**
  1. The card shows the tag **"Needs you"** (a hand, in the waiting blue, never the alarm red), what will happen if you approve, in plain words, and under it why it asks ("Your rules for this stage ask for your sign-off before this is done. …", "This waits for your sign-off before it is done. …", "{h} credits are left in the budget."). In technical mode the tool line is added ("change_app: … Checkpoint: change_app."). An approval asked before the plain words existed reads the same way: its stored tool line is served as the technical detail, the plain sentence takes its place, and a setting change is titled by what approving does (`OlderApprovals`), on the card, in "Needs you", in its notice and in the run's log.
  2. Optionally type into **"Add a note (optional)"**.
  3. Under the buttons: "Declining skips only this step; the work goes on without it." or, for the start and plan checkpoints, "Declining stops this work."
  4. Press **"Approve"** or **"Decline"**. The card reads "Approved. Sending…" or "Declined. Sending…", then "Approved. The work carries on from here.", "Declined. It was not done; the work continues without it." or "Declined. It was not done, so the work has stopped."
  5. The step "You answered: approved" or "declined" is logged, with your note beneath it; the note is given back to the agent ("Their note: …"). In the steps an approval is marked with a hand, never a red shield: the asking step "Asked for your approval" in the waiting blue, the answer in a neutral grey.
- **You know it worked when:** the card disappears from the list and the badge leaves "Waiting for you".
- **Variations and refusals:**
  - A failed answer: "Your answer was not recorded: {reason}" and the buttons come back. A second answer gives 409. A note is at most 2000 characters.
  - When the run ends — finished, failed or cancelled — before anyone answers, every approval it still waits on is closed with it (status `expired`, the note "The work ended before this was answered."), in the same transaction; it leaves "Needs you" and its notice reads "No longer waiting: … — the work ended before it was answered", marked "Closed" (NOTE-01). On the run page it moves to a section "No longer waiting", after how the work ended (several are one line, "{n} asks closed before anyone answered", that opens): a quiet card with the badge **"No longer waiting"**, the question and "The work ended before this was answered.", and no buttons. Answering one then gives 409, and the card says "Your answer was not recorded: The work ended before this was answered, so there is nothing left to approve." The sweep closes any left open from before (R3-2).
  - What each approval means: RUN-08 (start), BLD-04 (plan), TALK-07/TALK-17 (conversation), AUTO-05 (an "Asks you first" rule).
- **Where:** `runs/ApprovalCard.tsx`, `runModel.answeredText`; `POST /api/runs/{id}/approvals/{approvalId} {decision, note}`; `ApprovalService` (`onDecline`, `comment`); `AgentLoop.AskAsync`.
- **Reachable from:** UI; MCP `approval_answer` (with `note`).
- **Covered by tests:** `RunView.test.tsx` ("streams… an inline approval", "rolls an approval back…"); `RoundThree.test.tsx` ("shows on the run page closed…", "says the server's sentence when an answer arrives after the work ended"); `roundThree.test.ts` (the demo); `TryAgainAndChanges.test.tsx` ("tells the truth after a decline"); `PermissionTests.An_asks_you_first_rule_raises_an_approval_even_unattended_and_a_decline_carries_the_note`; `RunsAndTasksTests.A_run_waits_on_an_approval…`; `RoundThreeServerTests.Approvals_of_a_run_that_ended_stop_waiting_and_the_sweep_closes_ones_left_open`; `console.spec.ts`.

### RUN-08 Approve the estimate before work starts
- **Who:** Builder.
- **Starts at:** any new run's page.
- **Needs:** autonomy `checkpoints` and the checkpoint "Before work starts" on.
- **Level:** Advanced. **Learn first:** RUN-07, AUTO-03.
- **What you learn:** with the start checkpoint on, you approve the cost before anything begins.
- **Steps:**
  1. The card asks "Start this work? Estimated {n} credits." The detail reads "{h} credits are left in the budget." Both figures are shown with at most two decimals ("277.32").
  2. Press **"Approve"** to start.
  3. Press **"Decline"** (optionally with a note), then **"Yes, decline"** on "Decline and stop this work?" (**"Keep it"** goes back; a decline that only skips a step is not asked twice), to end the run. The card says "Declined. It was not done, so the work has stopped." The badge reads "You declined to start this" (not a failure), the outcome "You declined to start this work at its estimate, so nothing was done and nothing was charged." with your note, the cost reads "Charged" with no estimate score, and **"Try again"** is offered. In technical mode the run ends as cancelled with the reason `declined_at_start`.
- **You know it worked when:** after approving, "Work started" and the work appear. "Step by step" reads in the order it happened, in every run: "Estimated the cost", "Asked for your approval", "You answered: approved", then "Work started"; a declined start never says "Work started".
- **Variations and refusals:** this applies to research, build, change, task and suggest runs. A conversation is never held here: a chat message is answered without "Start this work?" (the budget still pauses it, IDEA-04, and each action it takes asks on its own).
- **Where:** `RunExecutor.GateAsync`.
- **Reachable from:** UI.
- **Covered by tests:** `EstimateTests.With_a_start_checkpoint_the_owner_approves_the_estimate_first`, `…A_conversation_is_never_held_at_the_start_checkpoint_but_still_waits_for_budget`.

### RUN-09 See a run waiting for budget, and get it moving
- **Who:** Viewer reads; Builder resumes; Admin or Owner raises budgets.
- **Starts at:** a run with the badge "Paused".
- **Needs:** an estimate larger than the headroom, in any autonomy mode. This is checked at the start, and again for a build once the plan has been estimated.
- **Level:** Core. **Learn first:** IDEA-04.
- **What you learn:** the credit budget is the limit that is always on.
- **Steps:**
  1. The message "Endgame · Waiting for budget" explains the figures (IDEA-04; for a plan: "The plan is estimated at … so building has not started. A top-up or a budget raise starts it again at once.").
  2. "Now", under the title (RUN-01), says "Waiting for budget" in amber with the same sentence and **"Top up or raise the budget"** (the credits page); the run aside's **"See credits"** opens it too. In the conversation the research's post says the same, with **"Try it now"** beside it (TALK-24).
  3. Top up or raise the budget: the run starts again at once on its own (IDEA-04 step 3). **"Resume"** runs the check again by hand.
- **You know it worked when:** the badge reads "Working" without Resume being pressed.
- **Variations and refusals:** as IDEA-04.
- **Where:** `RunExecutor.GateAsync`; `BuildWorkflow` (estimate.plan); `RunService.ResumeWaitingForBudgetAsync` (called by `POST /api/credits/top-ups` and by setting or removing a budget, `PUT`/`DELETE /api/cascade` and the assistant's `cascade_set`, `cascade_remove`, `budget_set`).
- **Reachable from:** UI.
- **Covered by tests:** `EstimateTests.In_every_autonomy_mode_work_whose_estimate_would_break_the_budget_does_not_begin`; `WorkflowTests.A_plan_whose_estimate_would_break_the_budget_waits_for_budget_in_every_autonomy_mode`; `ControlPlaneDebtsTests.A_top_up_or_a_budget_raise_restarts_work_waiting_for_budget_at_once_and_nothing_else`; `scenarios.s3.test.ts` ("a top-up or a budget raise restarts work waiting for budget at once").

### RUN-10 See a run stop because the budget ran out mid-way, and try it again
- **Who:** Viewer reads; Builder tries again.
- **Starts at:** a run "Stopped by its budget".
- **Needs:** headroom exhausted during the work.
- **Level:** Core. **Learn first:** RUN-09.
- **What you learn:** credits are held before every model call, so a cap is never exceeded, and what was finished is kept.
- **Steps:**
  1. The gateway refuses to hold credits for the next call, and the run is marked budget-exhausted.
  2. A message reads "The credit budget is exhausted, so this run cannot call a model again. Top up or raise the budget; what was finished is kept, and the work can then be tried again." (it shows as "Update", because no speaker is set).
  3. The run fails with "The credit budget ran out, so the work stopped. Top up or raise the budget, then try it again; what was finished is kept." Its last step reads "Stopped: the budget ran out" (`run.finished` carries the reason `budget_exhausted`), never "Stopped: it did not succeed".
  4. Above the cost panel: "The credit budget ran out, so this work stopped. What was finished is kept, and nothing more was charged." with **"See credits"** and, for research, a build or a change, **"Try again"** (CHG-03).
- **You know it worked when:** the badge reads "Stopped by its budget", the panel says the budget ran out (once: the outcome does not repeat it), and "Try again" is offered.
- **Variations and refusals:** for other kinds of work (a conversation, a review) only "See credits" is offered.
- **Where:** `RunService.MarkBudgetExhaustedAsync`; `WorkflowOutcome.FromAgent`; `RunView.tsx` `StoppedPanel`.
- **Reachable from:** UI.
- **Covered by tests:** `RunnerIntegrationTests.A_refused_budget_reaches_the_harness_as_terminal`; `TryAgainAndChanges.test.tsx` ("says a budget stop plainly…").

### RUN-11 Read a failed run
- **Who:** Viewer or above.
- **Starts at:** a run with the badge "Did not pass".
- **Needs:** a failed run.
- **Level:** Core. **Learn first:** RUN-02.
- **What you learn:** a failed run says why in plain words, and keeps the work it did.
- **Steps:**
  1. The step "Stopped: it did not succeed" is logged.
  2. "Endgame · Stopped" gives the reason. Examples:
     - "Planning did not produce a plan that covers everything the idea asks for, so nothing was built. “Try again” plans it afresh."
     - "\"{part}\" still did not work after 3 rounds of repair, each on a stronger model, so the app was not published. Its work so far is saved and the repairs were not charged; “Try again” carries on from it."
     - "\"{part}\" could not be checked: “{requirement}” could not be shown working in a way Endgame’s own check can verify, even after a second look at the same build. Nothing in it was shown not to work, so it was not sent for repair, and the app was not published. Its work so far is saved; “Try again” carries on from it." (BLD-07)
     - "\"{part}\" was stopped because the check needs a look: the checker who used the app found it working, Endgame’s own reading of the same calls disagreed twice, and the repair between found nothing in the app to change. Nothing in it was shown not to work, so it was not sent to another repair on a stronger model, and the app was not published. Technical mode shows the calls the check read. Its work so far is saved and the repair was not charged; “Try again” carries on from it." (BLD-07)
     - "\"{part}\" failed its check three times in a row for the same reason — “{requirement}” could not be shown working in the running app — so it was stopped rather than repaired again, and the app was not published. Its work so far is saved and the repairs were not charged; “Try again” carries on from it."
     - "The security review still found problems after one repair, so the app was not published. Its work is saved, technical mode lists each finding, and “Try again” carries on from it." ("after 2 repairs" when a second was earned)
     - "You declined the plan, so nothing was built. “Try again” plans it afresh."
     - "The work stopped on an unexpected fault, which has been recorded. Nothing was lost; use “Try again” to carry on from where it stopped." (other kinds: "…Nothing was lost.")
  3. The card that says how it ended opens with **"It did not succeed"** and gives the reason. Technical mode shows the technical summary. A run that cannot be tried again leaves out the reason's sentence about "Try again".
- **You know it worked when:** the card names the reason under "It did not succeed".
- **Variations and refusals:** every message that promises a restart points at **"Try again"** on the same page (CHG-03).
- **Where:** `RunExecutor.FinishAsync`; `BuildWorkflow`.
- **Reachable from:** UI.
- **Covered by tests:** `WorkflowTests.Repair_rounds_are_capped…`, `…A_security_finding_blocks_publishing_after_one_repair`, `…Work_that_never_passes_its_check_fails_its_task…`, `…A_part_that_fails_the_same_way_three_times_stops_before_a_fourth_round`.

### RUN-12 See a run recover after the Runner was interrupted
- **Who:** nobody acts.
- **Starts at:** any run.
- **Needs:** a Runner that dies, or shuts down cleanly, part-way.
- **Level:** Advanced. **Learn first:** RUN-01.
- **What you learn:** work is resumed from its log; finished stages are not repeated or re-billed.
- **Steps:**
  1. The lease lapses, or is released at the next step boundary on a clean shutdown.
  2. Another Runner claims the run and replays the log. Placement, the plan, finished parts, hires and tasks are skipped.
  3. A builder told the workspace was recreated is warned "The workspace was recreated from the last commit; anything uncommitted from before was lost."
- **You know it worked when:** the run continues and finishes, with no repeated "Placed" or "The plan" messages.
- **Variations and refusals:** a Runner that is refused its lease stops quietly.
- **Where:** `RunExecutor`, `WorkflowJournal`, `LeaseKeeper`; `POST /internal/runs/claim`.
- **Reachable from:** none (automatic).
- **Covered by tests:** `RunnerIntegrationTests.A_runner_killed_mid_run_is_resumed…`, `…A_graceful_shutdown_suspends…`; `WorkflowTests.A_build_killed_part_way_resumes…`, `…A_resumed_build_keeps_its_tasks…`.

### RUN-13 Read what a run cost, and what was not charged
- **Who:** Viewer or above.
- **Starts at:** the run page's "Cost" row.
- **Needs:** a run.
- **Level:** Core. **Learn first:** RUN-01.
- **What you learn:** an estimate is shown first and scored against what the work really cost.
- **Steps:**
  1. **"Estimate"** shows "Not yet made" or the figure shown before the work began, with "Before it began"; once the plan re-estimates it, the big number is the plan's figure — the one the tiles beside it compare against — and the caption keeps the first: "{n} before planning". Every caption is one short line. The server gives the two apart (`firstEstimateCredits`, `planEstimateCredits`; `estimateCredits` is the latest); an older run without them reads them from its log.
  2. While the work runs, **"Spent so far"** shows what it has been charged, a bar and "{p}% of" the figure it is held against: "{p}% of {n}" (the estimate beside it), or, once planned, "{p}% of {n} planned". Once the work has finished the tile says **"Spent"**, with the same caption and no bar. It is the run's own cost: the billable settlements in its log, counted as the ledger counts them, so a free repair is not in it and the figure matches "cost {y}" once scored. The percentage is the true one ("130% of 12"); the bar stops at full and turns to the attention colour only above 100%. Against an estimate under 1 credit there is no percentage and no bar: while the work runs the caption reads "Estimated {x}"; once finished, "Under 1 credit, as estimated" only within 10% of it, otherwise the real pair, "Estimated {x}, cost {y}" (real-stack 9). Every figure follows the one number rule: whole from 10, up to two decimals below 10 ("7.47", "0.05"), "<0.01" for under a hundredth, so a small amount never reads 0, and "1 credit" only when exactly 1 is shown.
  3. While running, **"Held for calls"** shows "Until settled".
  4. When finished, **"Against estimate"** shows "Exact", "{n}% over" or "{n}% under", with "Cost {y} against {x}"; work that stopped part-way (failed or cancelled) under its estimate is not scored: "Stopped early", with "After {y} (estimate {x})"; over it, the figure with "Stopped after {y} credits (estimate {x})" — every figure as the page shows it, {y} the same as "Spent", and every percentage taken between figures as shown. Against an estimate under 1 credit it shows "As estimated", with "Under 1 credit, as estimated", only within 10% of it, otherwise "Too small", with the real pair, "Estimated 0.03, cost 0.05" — never a dash beside two real figures. **"Not charged"** shows the credits the work used repairing its own mistakes, "Repairs, never billed".
  5. One line under the figures says "Held before each call, settled at its real cost; repairs of its own mistakes are never billed." with the link **"See credits"**; and under "Step by step" each part's figure is what it was charged, the line there saying they add up to the spent figure, with what repairs used said apart (RUN-01).
  6. Free repairs are named in the steps: "Sent back for repair, at no charge: …", and "Fixed what the security review found, at no charge".
- **You know it worked when:** "Against estimate" appears on a finished run.
- **Variations and refusals:** "Not charged" appears once the run has finished (from `estimate.scored.nonBillableCredits`); while it runs, each free repair is named in the steps. Work declined at its start never began, so it shows only "Estimate" and "Charged" ("Never begun"), with no score.
- **Where:** `RunView.tsx` `CostPanel`, `CreditsNote`; `timeline.ts` (`partCredits`); `Estimator.Score`.
- **Reachable from:** UI; MCP `credits_get`.
- **Covered by tests:** `runModel.test.ts` (a free repair is not in what was spent); `RunView.test.tsx` ("…says one cost the log and the run agree on"); `TryAgainAndChanges.test.tsx` ("…shows what was not charged…"); `EstimateTests.An_estimate_is_made_before_work_and_scored…`.

### RUN-14 Follow the tasks of a run
- **Who:** Viewer or above.
- **Starts at:** "The plan" on the run's page: each part's tasks are said under it.
- **Needs:** a run that creates tasks (a build).
- **Level:** Core. **Learn first:** RUN-01.
- **What you learn:** each part of the work is a task claimed by a named employee.
- **Steps:**
  1. Under each part of the plan one line says its tasks: what each is for that part ("Build", "Check", "Check {n}" for each check after a repair, "Check again"), how it stands ("to do", "in progress", "done", "sent back" for a check that found the part not working, "did not pass" for the last such check before the work stopped, "did not succeed"; once a run has failed, "stopped" for a task it was in the middle of and "not reached" for one it never began) and who holds it — "Build: done by Rosa · Check: in progress, Kasper". Checks in a row that ended the same way for the same holder are said once ("3 checks: sent back by QA engineer · Check 4: did not pass by QA engineer"); a task that did not pass or succeed is in the attention colour. A part the work ended before reaching reads "Not reached" in the plan, never "To do".
  2. **"What it found"** (or **"What each found ({n})"**) opens what each task came to under the part ("Built and handed over: …", "The check of … is finished: it works.").
  3. Tasks that are no part's (a review, or work with no plan yet) are the **"Tasks"** card: beside the page from 1280 wide, in the page after the plan below that; one row each, its words wrapping to two lines, its state at the right edge, who holds it under it, its note on press. Its state is true to what the task found: a review that found problems is never a green "Done". The card is not drawn until there is such a task.
- **You know it worked when:** a part's line reads "done" with what each found.
- **Variations and refusals:** none yet: the line says "Build: to do".
- **Where:** `RunView.tsx` `PartTasks`, `TasksCard`.
- **Reachable from:** UI; MCP `tasks_list`.
- **Covered by tests:** `WorkflowTests.Each_plan_item_is_a_task_the_engineer_claims…`.

## Plan, build, evaluate, review, publish (BLD)

Each of these happens inside one build run "Build: {title}" and is followed on its run page.

### BLD-01 See where the new app is placed
- **Who:** nobody acts; you watch.
- **Starts at:** a build run.
- **Needs:** a build decision.
- **Level:** Core. **Learn first:** VERD-05.
- **What you learn:** Endgame finds the app a home (a division, a project and the app itself) without asking, and a new idea is always a new app: nothing that already exists is built over.
- **Steps:**
  1. The division is the idea's own one if it was proposed to a division (from the console, or from a division's, a project's or an app's conversation, which proposes it to the division it is in; a portfolio suggestion likewise). Otherwise it is the verdict's proposed division, defaulting to "labs"; it is created if it is new.
  2. A **new project of its own** is made, and a new app in it. The verdict's project slug is a suggestion: when another project already has it, the next free address is taken (`dive-club-tools-2`, then `-3`, …) and the existing project is not touched (R9-1). An existing project is never joined by a build from an idea; growing an existing product is a change asked for on its app (CHG-01).
  3. "The builder · Placed" reads "{name} is a new app. It will live in a new division, {Division}, as a new project of its own." (or "…It will live in {Division} as a new project of its own."; when the suggested address was taken, it ends "…, beside {that project}.").
  4. **Enforced below the model.** The control plane refuses to record a build's placement in an app that is not new — one that work making or changing an app was ever on (a change, a task, another idea's build; a conversation about it does not count), or one that was published, has a version or holds end users while no earlier attempt of the same idea made it — with `409 placement_taken`, in the same transaction; the run does not move and the app is untouched. The build then stops before any hire, workspace or plan: "This build was about to be placed in an app that already exists, so it stopped before anything was planned or built. That app is untouched. “Try again” places it as a new app."
  5. From that moment the build is the app's work: the run moves to the app's scope, so the project's card shows it under way (stage "building", its progress and spend) and every later model call is charged — and capped — at the app, the project and the division, even though the Runner still names the scope it started at.
- **You know it worked when:** the message appears, and the org chart shows the new project with the build under way; the workspace is the new app's own, started from the kit's template.
- **Variations and refusals:**
  - **No person confirms or edits the placement.** There is no checkpoint for it; with the plan checkpoint on, the plan's approval says where it goes first (BLD-04).
  - The start screen's "A home for it — Endgame suggests a division and a name." is closer to "decides".
- **Where:** `BuildWorkflow.PlaceAsync`; `POST /internal/tree/nodes`.
- **Reachable from:** internal.
- **Covered by tests:** `WorkflowTests.Build_places_plans_builds…`, `…A_new_idea_whose_suggested_project_and_app_already_exist_is_placed_as_a_new_app…`, `…Every_taken_address_is_passed_over…`, `…A_placement_the_control_plane_refuses_stops_the_build…`, `…A_runner_that_dies_after_making_the_project…`; `PlacementGuardTests` (another idea's live app refused, a published or changed app refused, every way an idea starts, a stranded run); `placement.r9.test.ts` (the demo); `factory.spec.ts` step 3; `WalkTwoServerTests.A_placed_build_is_the_work_of_its_project_and_its_spend_lands_there`.

### BLD-02 See hires the factory proposes or makes
- **Who:** nobody acts in auto-mode; an Admin decides a proposal.
- **Starts at:** a research or build run.
- **Needs:** a need raised by the factory:
  - "Iris", market researcher (research reaching a scope);
  - "Sol", division lead (a new division);
  - a software engineer and a QA engineer for each project entering its build, named from a pool ("Theo", "Nadia", "Ines", "Marek", …) with the first names nobody in the organisation already has, so a second project never gets another Theo and Nadia;
  - "Ravi", operations engineer (a recurring job).
- **Level:** Core. **Learn first:** BLD-01; hiring and the workforce (another reader's area).
- **What you learn:** the workforce is hired as needs appear: at once within budget, or waiting for you.
- **Steps:**
  1. Within budget, with no hire checkpoint: "Endgame · Hired {Name}": "{Name} joins as a {role}, at up to {n} credits a month: {reason}" ("an" before a role that starts with a vowel: "joins as an operations engineer").
  2. Otherwise: "Endgame · {Name} is proposed": "…It waits for you; the work goes ahead meanwhile." The home page shows a **"Waiting for you"** card for the hire, which leads to `/hires/{id}` (another reader's area).
- **You know it worked when:** the employee appears on the org chart, or the proposal waits under Hiring.
- **Variations and refusals:**
  - A failed raise: "Endgame · A hire could not be raised" / "…The work goes ahead without one."
  - The work never stops for a hire; it is unattributed until the hire is accepted.
  - Someone already covers it: an employee with that role who works at the need's level or above it ("Works at … and everything beneath it") does the work, and nobody is proposed (the answer is `covered`). An employee of another project does not cover this one, so a second project still proposes its own engineer.
  - A build that stops before anything is published withdraws the proposals it raised (RUN-06); trying it again raises them again (CHG-03).
  - The start screen says how hires happen at the place chosen: in auto-mode "hired as they are needed, inside the budget"; with the hire checkpoint on, "proposed with a cost, and waits for you" (IDEA-02).
- **Where:** `Workforce.HireAsync`; `HireService` (auto-accept); `POST /internal/hires`.
- **Reachable from:** UI for deciding (another reader); MCP `hire_decide`.
- **Covered by tests:** `WorkflowTests.A_new_division_and_a_recurring_job_raise_their_hires…`; `WorkforceTests.A_need_within_budget_is_hired_at_once…`, `…Over_budget_or_at_a_hire_checkpoint…`; `WalkTwoServerTests.A_need_someone_above_already_covers_proposes_nobody_and_a_siblings_employee_does_not_cover_it`.

### BLD-03 Read the plan: what you asked for, what was left out and why
- **Who:** Viewer or above.
- **Starts at:** the build run's **"The plan"** panel.
- **Needs:** a plan proposed.
- **Level:** Core. **Learn first:** BLD-01.
- **What you learn:** the plan is a contract: every requirement is covered or left out with a reason.
- **Steps:**
  1. The panel shows the badge "Waiting for you", then "Agreed" (or "Stopped" once the work ended without it, a declined plan included), and "{done} of {n} parts done" — or, for work that failed after every part passed, "{n} of {n} parts built · stopped at review and finish", with a last row naming that stage, tagged "Did not pass".
  2. The summary.
  3. **"What you asked for"**: the requirements in your words. On a change to an app, the parts it already had are listed apart, under **"What it already did, checked again"**.
  4. **"Parts of the plan"**: each with the same tag as its part in "Step by step" — "Not started", "Working" for the part under way, "Done", "Being fixed", "Did not pass" — and a plain outcome line. In technical mode: the id, detail, "Covers …", "Check: …" and evidence.
  5. **"Left out, on purpose"**: each requirement with its reason.
  6. Technical mode shows the files, tests and check behind each part; a part the planner wrote no plain words for says "The files and tests behind each part are in technical mode."
  7. "The builder · The plan" message: "{summary}. {n} parts, each built, then checked in the running app against what you asked for. All {n} things the idea asks for are covered." (or "Left out: … because …").
- **You know it worked when:** the badge reads "Agreed".
- **Variations and refusals:**
  - A plan that never validates fails the run (RUN-11).
  - **The plan cannot be edited by a person.** There is only approve or reject, and only with the checkpoint on (BLD-04).
  - Something people do without signing in ("open a trip link with no account") is planned and built, and the plan message ends: "People can use it without signing in only once you make the app public, which only you can do on its page." The plan panel repeats that sentence beneath the plan's summary. A private app admits only signed-in members until then (ARCH-005).
- **Where:** `RunView.tsx` `PlanPanel`; `BuildWorkflow` (planner, `plan.accepted`).
- **Reachable from:** UI.
- **Covered by tests:** `RunView.test.tsx` ("shows each plan item in plain words…"); `WorkflowTests.Build_places_plans_builds…`.

### BLD-04 Approve or reject the plan
- **Who:** Builder.
- **Starts at:** the approval card "Accept this plan?" on the build run.
- **Needs:** autonomy `checkpoints` and "Before the plan is carried out" on.
- **Level:** Advanced. **Learn first:** BLD-03, RUN-07.
- **What you learn:** with the plan checkpoint on, nothing is built until you agree the plan.
- **Steps:**
  1. Read where it goes, first on the card: "{name} is a new app. It will live in {Division} as a new project of its own." (a change: "This changes {app}, the app already built and running in {Division}. Nothing else is touched."). Then the plan (the card's detail, folded to four lines on a phone with "Read all of it", and the plan panel).
  2. Press **"Approve"**: the plan becomes "Agreed" and building begins.
  3. Press **"Decline"** (optionally with a note), then **"Yes, decline"** on "Decline and stop this work?": the card says "Declined. It was not done, so the work has stopped." and the run fails with "You declined the plan, so nothing was built. Your note: “…” “Try again” plans it afresh."
- **You know it worked when:** after approving, the badge reads "Agreed".
- **Variations and refusals:** after a decline, **"Try again"** on the run or the idea page plans afresh (CHG-03). A change's plan asks "Accept this plan for the change?".
- **Where:** `BuildWorkflow` (`Checkpoint(run,"plan")`).
- **Reachable from:** UI; MCP.
- **Covered by tests:** `WorkflowTests.A_declined_plan_says_so_and_a_try_again_plans_afresh`, `…A_new_idea_whose_suggested_project…` (where it goes, first on the card), `…A_change_names_the_app_it_changes_on_the_plan_approval`; `placement.r9.test.ts`.

### BLD-05 See the build re-estimated from the plan
- **Who:** nobody acts.
- **Starts at:** a build run after the plan is agreed.
- **Needs:** a plan.
- **Level:** Advanced. **Learn first:** BLD-03, RUN-13.
- **What you learn:** the estimate is refined once the plan's size is known.
- **Steps:**
  1. The step "Estimated the cost again, from the plan" appears with its credits.
  2. Over budget, the run pauses (RUN-09), in auto-mode and checkpoints mode alike.
- **You know it worked when:** the "Estimate" figure updates.
- **Variations and refusals:** none: the budget holds in every mode.
- **Where:** `BuildWorkflow`, `Estimator.EstimateAsync`.
- **Reachable from:** internal.
- **Covered by tests:** `WorkflowTests.Before_any_history_a_build_is_estimated…`, `…A_plans_estimate_grows…`, `…A_plan_whose_estimate_would_break_the_budget_waits_for_budget_in_every_autonomy_mode`.

### BLD-06 Follow the build, one part at a time
- **Who:** Viewer or above.
- **Starts at:** a build run.
- **Needs:** an agreed plan.
- **Level:** Core. **Learn first:** BLD-03.
- **What you learn:** each part is built, committed and checked before the next one starts.
- **Steps:**
  1. For each part, under its heading, the group "Built" shows activity such as "Changed 3 files · Ran the tests — … passed".
  2. A task "Working" moves to "Done".
  3. Progress is recorded in the app's history.
- **You know it worked when:** the part's badge in the plan reads "Done".
- **Variations and refusals:** a refused action shows "An action was refused by your rules".
- **Where:** `BuildWorkflow.BuildItemAsync`.
- **Reachable from:** internal.
- **Covered by tests:** `WorkflowTests.Build_places_plans_builds…`.

### BLD-07 See each part checked in the running app
- **Who:** Viewer or above.
- **Starts at:** a build run, the group "Checked: {part}".
- **Needs:** a built part.
- **Level:** Core. **Learn first:** BLD-06.
- **What you learn:** a separate checker proves each requirement in a private preview with its own data.
- **Steps:**
  1. The plan card's part reads "Checked and working: {part} ({x} of {y} of your requirements shown working in the running app)." beside "Done"; the step "Checked — passed" does not say it again. The step "Checked — did not pass" reads "Sent back for repair, at no charge: …", and under it each requirement that was not shown working, quoted, with how it failed: "“{requirement}”: it does not work yet." (or "the checker said it works, but nothing it gave shows it in the running app", or "it was not checked in the running app"). What the checker saw is its own notes ("Test asserts …") and is left to technical mode; the requirement and how it failed are always said. An older check that carries only its faults says "The checker found {n} problems; technical mode shows its notes.".
  2. A requirement shown by the screen's own test says so beneath the step: "Shown by the screen’s own test: “{test title}”." A second look reads "Checked again by a second checker, at no charge." In technical mode the step lists the evidence, what the checker saw of each requirement not shown working ("What the checker saw (r4): …"), each test by file and title ("Test (r4): … > …"), and the failing list ("Failing: r4:unshown").
  3. Each round's check is the QA engineer's own task "Check: {part}", said under its part in the plan (its step row reads the control plane's short line, "Checked — passed" or "Sent back for repair, round {n} of {m}"; **"What each found"** under the part opens each task's own line), finished with its own line: "The check of “{part}” is finished: it works." (after a repair: "… after repair {n} is finished: …"; sent back: "…: it goes back for repair, at no charge."; the last: "…: it still does not work, and no repair follows."). The part's own task says "Built and handed over: {part}." (a change's re-check: "Still works after the change: {part}.").
  4. The preview and its test data are destroyed afterwards. Any e-mail the preview sent was held, never delivered (KIT-12): a check never reaches a real inbox.
  2. The preview and its test data are destroyed afterwards. Any e-mail the preview sent was held, never delivered (KIT-12): a check never reaches a real inbox.
- **You know it worked when:** "Checked — passed" (the control plane's step line; a check that did not pass reads "Checked — did not pass: …", its checker's piece "Did not pass" in red).
- **Variations and refusals:**
  - An image that does not build is a failed check.
  - No signed-in caller, or no verdict from the evaluator, means a failed check.
  - Code fails the part unless every requirement has evidence from a real call and every promised test id is present. A part for people who do not sign in is shown with calls made signed out on the preview; a requirement for people with no account is shown only that way.
  - A requirement about how a screen presents something ("make the readiness view the product", "on their phone") is shown by the screen's own test, which code runs itself and counts only if it passes; a requirement about data never is.
  - **A form holds up against bad input.** For a part that adds a page with a form, code runs the page's own tests itself and needs each form field's bad-input test ("holds up against bad input: {field}", the app kit's `holdsUpAgainstBadInput`) to pass: a field fed a six-digit year, a date before any limit, a huge number, an option that is not there, a blank required field or text past its limit must leave the page whole and be refused beside the field. A field whose test failed reads beneath the step "Its form did not hold up when a field was given a bad value, such as a date no calendar has: the page must stay whole and say what is wrong beside the field."; a field with none, "Its form has a field nobody has yet tried with a bad value, such as a date no calendar has, so it is not known to hold up." Either goes to repair, unbilled ("Fix the page, not the test"); technical mode shows `Failing: form:{field}:broken` (or `:untested`). A part with no form is not asked. If the checker found it working and the repair between changed only tests, a repeat stops as "the check needs a look", reading "…Endgame’s own run of the page’s tests disagreed twice…" (R7-1, `FormInputs`).
  - **Coming back later.** A requirement where a signed-in person makes or joins something of their own ("members join a trip", "sign up", "RSVP", "tick off their kit") is shown by the same member making the same call again, signed in afresh (every `call_app` is), then reading it back, all while the record is still theirs. Code reads the calls themselves, in order — the evidence has to name only the join: a second 201, or another record's id, with nothing given up between, fails the part and sends it to repair however the checker marked it ("… made a second record (id m1, then id m2), with nothing given up between …"); no repeat, or no read after it, is checked again. Giving the record up (a DELETE of it, or a read showing it gone) starts afresh, so joining again after that rightly makes a new one. Not for a part for people who do not sign in (R3-5, R6, `EvaluationGate.ComingBack`).
  - When the checker said it works but code could not verify how it was shown, the same part is looked at again once, free, before anything is sent back; the step then carries "rechecked". If the second look is still refused only on how it was shown, nothing is sent back: the step reads "Not sent back for repair: code could not verify how it was shown, after a second look at the same build, and nothing in it was shown not to work: {part} …", its task line "…: how it was shown could not be verified, so no repair follows.", and the run ends with "\"{part}\" could not be checked: “{requirement}” could not be shown working in a way Endgame’s own check can verify, even after a second look at the same build. Nothing in it was shown not to work, so it was not sent for repair, and the app was not published. Its work so far is saved; “Try again” carries on from it." (R6).
  - **The check needs a look.** When the checker marked a requirement met and only code's own check decided otherwise (coming back later is the one such check), the part goes to repair as usual. If the repair changes nothing in the app — only tests or documents, or nothing — or its builder says the code is already right, and code then decides the same again, nothing more is repaired or moved up a tier: the step reads "Not sent back for repair: the check needs a look. The checker found it working, Endgame's own reading of its calls disagreed twice, and the repair between found nothing in the app to change, so nothing in it was shown not to work: {part} …", beneath it "“{requirement}”: the checker found it working; only Endgame’s own reading of its calls disagreed." and "The check needs a look: …", and the run ends with "\"{part}\" was stopped because the check needs a look: the checker who used the app found it working, Endgame’s own reading of the same calls disagreed twice, and the repair between found nothing in the app to change. Nothing in it was shown not to work, so it was not sent to another repair on a stronger model, and the app was not published. …". Technical mode lists the calls code read ("Needs a look (r3): member-a PUT … → 201 (id …) · …") (R7-4, `BuildWorkflow.NeedsLook`).
  - Each check's own task line says only that the check is finished ("The check of “{part}” is finished: it works."); the result is said once, in the step above.
- **Where:** `BuildWorkflow.EvaluateAsync`, `BuildWorkflow.NeedsLook`, `EvaluationGate.cs`, `ScreenTests.cs`, `FormInputs.cs`; `runModel.evaluationDetail` (`CHECK_LINES.formBroke`, `formUntested`, `needsLookForm`).
- **Reachable from:** internal.
- **Covered by tests:** `RoundThree.test.tsx` ("quotes, under “Sent back for repair”…", "says a second look, an early stop and a screen's own test plainly…", "says a part's passing sentence once…"); `plainLanguage.test.ts`; `roundThree.test.ts` ("a check is the QA engineer's own task"); `WorkflowTests.The_evaluator_works_on_a_preview…`; `ComingBackTests` (fixture apps that join twice, as 201, as 200 and wrapped, and fail on return, against ones that find the person again or refuse with 409; a seat joined by PUT, found again with the same id, nested, or with no body and a read; given up and joined afresh; two members, two dives, two paths); `ComingBackRealRunTests` (the four failed checks of run 67018a21, replayed from its log, all pass); `CheckNeedsLookTests` (that run's code-decided faults and the repairs between, replayed: the part stops before its third round); `WorkflowTests.A_code_decided_fault_that_repeats_after_a_repair_that_changed_only_tests_stops_as_the_check_needing_a_look`, `…The_same_fault_after_a_repair_that_changed_the_app_is_repaired_again_one_tier_up`; `NeedsLook.test.ts`; `FormInputsTests` (the fragile "Add a dive" page fails on its date field, the robust one passes, a part with no form is not asked, a repeat over a test-only repair needs a look); `WorkflowTests.A_form_that_breaks_on_a_bad_date_fails_its_part_by_the_tests_code_ran`, `…A_form_that_holds_up_passes_its_part`, `…A_part_with_no_form_is_not_asked_and_its_tests_are_not_run_for_it`; `FormCheck.test.ts`; `WorkflowTests.A_part_for_people_who_do_not_sign_in_passes_on_signed_out_calls_cited_with_placeholders`, `A_plan_part_for_people_who_do_not_sign_in_must_be_checked_signed_out`; `…Part_three_passes_on_the_evidence_it_really_gave_once_code_runs_the_screens_test`, `…A_screen_claim_code_cannot_verify_still_fails`, `…A_check_that_cannot_verify_how_it_was_shown_is_looked_at_again_not_sent_to_the_builder`, `…A_check_that_still_cannot_verify_how_it_was_shown_after_its_second_look_is_never_sent_to_the_builder`, `…An_evaluator_that_passes_an_item_without_showing_it_in_the_running_app_is_overruled_and_the_item_never_passes`, `…A_check_reports_its_result_once_not_again_as_its_task`.

### BLD-08 See a failed part repaired, free, on a stronger model
- **Who:** Viewer or above.
- **Starts at:** a build run.
- **Needs:** a failed check.
- **Level:** Core. **Learn first:** BLD-07.
- **What you learn:** fixing the agent's own mistake is never billed, and each retry uses a stronger model.
- **Steps:**
  1. "Repaired, round {n}" (under the part, whose heading names it once) runs one tier up (build, build-t1, build-t2, build-t3).
  2. Then "Checked: …" runs again.
  3. At most 3 repair rounds.
- **You know it worked when:** "Checked — passed" follows a "Sent back for repair".
- **Variations and refusals:** still failing after 3 rounds, the run fails and the app is not published (RUN-11). Failing three checks running for the same reason, it stops before the last round, with that said plainly (RUN-11); the last check's step adds "Stopped early: the same requirement failed the same way three times." The repair is told which requirement failed and what the checker saw, quoted, and what earlier rounds did; after two checks failing the same way, it is told to change its approach. The fault is kept as a "lesson" in the engineer's memory. A check refused only on how it showed the work, even after its free second look, is never repaired and never moves up a tier (BLD-07).
- **Where:** `BuildItemAsync`, `BuildWorkflow.RepairBrief`.
- **Reachable from:** internal.
- **Covered by tests:** `WorkflowTests.A_failed_evaluation_is_repaired_not_billed…`, `…Repair_rounds_are_capped…`, `…The_repair_brief_quotes_the_failed_requirement_what_the_checker_saw_and_what_earlier_rounds_did`, `…A_part_that_fails_the_same_way_three_times_stops_before_a_fourth_round`.

### BLD-09 See the security review, and its one free fix
- **Who:** Viewer or above.
- **Starts at:** a build run.
- **Needs:** every part passed.
- **Level:** Core. **Learn first:** BLD-07.
- **What you learn:** a security finding blocks publishing; a document that only says less than the code does never does.
- **Steps:**
  1. The group "Reviewed the app for misuse of the platform" runs.
  2. "Security review · Nothing found that blocks publishing" ("…found nothing that blocks publishing.") or "Security review · Found {n} problem(s) that block(s) publishing" ("…it is (they are) being fixed now, at no charge."): the heading says what was found, never "Security review" twice (real-stack 14).
  3. On findings: "Fixed what the security review found, at no charge", then "Reviewed the fixes". The fix is told to bring the app's documents in line with every endpoint it changes.
- **You know it worked when:** "Nothing found that blocks publishing".
- **Variations and refusals:**
  - Only a document says less than the code does (it says an endpoint needs no sign-in that requires it): "Nothing blocks publishing; a document is corrected" with "The security review found nothing in the app that blocks publishing. One line of its documents says less than the code does, and it is being corrected now, at no charge."; the group "Corrected what the app’s documents say, at no charge" runs, and the app is published.
  - The fix cleared its finding and the next review finds a different, smaller one: "The fix cleared what the security review found before. It found {n} different problem(s), which are being fixed now, at no charge." — once more at most.
  - Still failing (the same finding, or more): "The security review still found {n} problems after the fix, so the app is not published." and the run fails.
- **Where:** `BuildWorkflow.ReviewAsync`, `SecurityFindings`.
- **Reachable from:** internal.
- **Covered by tests:** `WorkflowTests.A_security_finding_blocks_publishing_after_one_repair`, `…The_security_review_is_the_reviewers_work…`, `…Replaying_the_real_runs_reviews_ends_published_after_a_free_fix_of_the_document`, `…A_second_review_that_finds_a_different_narrower_problem…`, `…A_finding_in_a_document_about_a_secret_still_blocks_publishing`; `timeline.test.ts` (the agents' titles).

### BLD-10 See the app published privately
- **Who:** Viewer or above.
- **Starts at:** a build run.
- **Needs:** the review passed.
- **Level:** Foundation. **Learn first:** BLD-09.
- **What you learn:** a new app runs privately; only a person can make it public.
- **Steps:**
  1. "The builder · Running privately": "{name} is built and running privately. Only you and the people you choose can open it until you make it public."
  2. "Done".
  3. At the top, beside the title, the way to what it built: **"Open {name}"** (the app itself, in a new tab, at the address its page shows) and **"Manage {name}"** (its page here, APP-01). On a phone both are full width, under the title. A finished change to an app leads to it the same way.
  4. The app appears on the org chart. Sharing it belongs to another reader's area.
- **You know it worked when:** the badge reads "Done", "Open {name}" and "Manage {name}" lead to the app, and the app row appears on the org chart.
- **Variations and refusals:** if it cannot start: "{name} is built and its work is saved, but it could not be started: …", and the run fails. A run that failed or was cancelled, work that has no app (research, a conversation), or an app the reader cannot open shows neither "Open" nor "Manage".
- **Where:** `BuildWorkflow.PublishAsync`; `RunView.tsx` `BuiltAppActions` (the app from the run's placement step, `runModel.deriveRun` → `app`; its address from `GET /api/apps/{id}`).
- **Reachable from:** internal; the run page (UI).
- **Covered by tests:** `WorkflowTests.Build_places_plans_builds…`; `factory.spec.ts` steps 3 and 4; `BuiltAppActions.test.tsx`.

### BLD-11 See an operations hire for a recurring job
- **Who:** nobody acts.
- **Starts at:** the end of a build.
- **Needs:** an app that declares a schedule.
- **Level:** Advanced. **Learn first:** BLD-10, BLD-02.
- **What you learn:** recurring work brings its own watcher.
- **Steps:** "Ravi", operations engineer, is hired or proposed as in BLD-02.
- **You know it worked when:** "Hired Ravi" (or "Ravi is proposed").
- **Variations and refusals:** none.
- **Where:** `BuildWorkflow.RecurringJobsAsync`.
- **Reachable from:** internal.
- **Covered by tests:** `WorkflowTests.A_new_division_and_a_recurring_job_raise_their_hires…`.

### BLD-12 Design (icons and brand assets): not present
- **Who:** not applicable. **Starts at:** not applicable. **Needs:** not applicable.
- **Level:** not applicable. **Learn first:** not applicable. **What you learn:** not applicable. **You know it worked when:** not applicable.
- **Steps:** none. The spec's design stage has no separate stage in code, and the start screen says so: its step reads "Build, check, review". The build goes placement → plan → build → evaluate → review → publish.
- **Variations and refusals:** not applicable.
- **Where:** `BuildWorkflow.cs` (no design stage).
- **Reachable from:** nowhere.
- **Covered by tests:** none found.

## Autonomy and rule sets (AUTO)

### AUTO-01 Read the autonomy in effect at a level
- **Who:** Viewer or above.
- **Starts at:** the home page's **"Autonomy for {node}"**, which opens `/autonomy?scope=…`.
- **Needs:** an organisation.
- **Level:** Core. **Learn first:** IDEA-02.
- **What you learn:** a setting made higher up holds for everything beneath it, and each value says where it was set.
- **Steps:**
  1. The heading reads "How much {name} does on its own", with "Set once for the organisation, narrowed for a division, project or app. The credit budget is the limit that is always on."
  2. Pick a level under **"Level"**: indented, each named with what it is ("Technologies (division)", "Court booking (project)", "Court booking (app)"). Where two places share a name the heading says which ("How much the Court booking app does on its own").
  3. Each value says "Set here", "Inherited from {name}", "Not set anywhere: auto-mode by default" or "Not set anywhere: off".
  4. "Rules for each stage" is one table with the columns "Stage", "May not", "Asks you first" and "May do": a row per stage ("Every stage", "Research", "Planning", "Building", "Checking the work", "Security review", "The conversation"), with where the stage's rules were set under its name. Where its column is narrow the rows become a list of cards, each list named beside its rules. A tool with several rules in a list is one line ("Run commands and tests, limited"); technical mode lists each rule beneath it as the harness reads it. A list with nothing in it shows "—". The stages with no rules of their own — none in any list, none set at this level — are not rows: they are one line at the table's foot, "No rules of their own: Research, Planning and …" (for an Admin, "No rules of their own. Set some for:" and a button per stage, each opening that stage's row with its form open; "No stage has rules of its own yet" when none has). An Admin sees one action at the end of each row: **"Change"** where rules are set at this level, **"Set rules here"** where they are not.
  5. The side panel: "One rule, used everywhere", and "What never changes": "The credit budget is always on.", "No one may make an app public but a person.", "Nothing is built over a red line.", "Repairing its own mistake is never billed."
- **You know it worked when:** the origin labels show.
- **Variations and refusals:** non-admins see "You can read these. An Admin or the Owner sets them." and disabled controls. Loading and failure: "The autonomy settings could not be loaded".
- **Where:** `features/autonomy/AutonomyView.tsx`; `GET /api/autonomy`.
- **Reachable from:** UI; MCP `autonomy_get` (returns raw settings, not the same view).
- **Covered by tests:** `AutonomyView.test.tsx` ("shows each value with the level that set it…", "a Viewer reads but cannot change").

### AUTO-02 Switch between auto-mode and checkpoints
- **Who:** Admin or Owner.
- **Starts at:** `/autonomy`, **"How it works"**.
- **Needs:** Admin.
- **Level:** Core. **Learn first:** AUTO-01.
- **What you learn:** auto-mode runs the whole lifecycle; checkpoints stop it where you choose.
- **Steps:**
  1. Choose **"Auto-mode"** ("The workforce runs the whole lifecycle on its own, inside the budget. A verdict of “do not build” still waits for you.") or **"Checkpoints"** ("The workforce stops for your sign-off at the checkpoints you switch on below.").
  2. It changes at once.
- **You know it worked when:** the choice is outlined and "Set here" shows.
- **What it changes:**
  - **Checkpoints mode:** no auto-build after a verdict (VERD-11); the three checkpoints take effect. The budget pause at the start and the plan holds in both modes (IDEA-04, BLD-05).
  - **Auto-mode:** auto-build on build and change verdicts.
- **Variations and refusals:** refused: "Not changed: {reason}" and the change is rolled back.
- **Where:** `PUT /api/autonomy`.
- **Reachable from:** UI; MCP `autonomy_set`; the conversation (AUTO-07).
- **Covered by tests:** `AutonomyView.test.tsx`.

### AUTO-03 Turn a checkpoint on or off
- **Who:** Admin.
- **Starts at:** `/autonomy`, **"Checkpoints"**.
- **Needs:** Admin.
- **Level:** Core. **Learn first:** AUTO-02.
- **What you learn:** checkpoints only stop work in checkpoints mode.
- **Steps:**
  1. Toggle one of (each switch sits before its title, and where the value was set at the row's end):
     - **"Before work starts"** ("Wait for your word once the estimate is known."), see RUN-08;
     - **"Before the plan is carried out"** ("Show you the plan and wait for you to agree it."), see BLD-04;
     - **"Before anyone is hired"** ("Every hire waits for you, even inside the budget."), see BLD-02.
  2. In auto-mode the page notes "Checkpoints stop work only in checkpoints mode. They are kept for when you switch."
- **You know it worked when:** the switch shows On and "Set here".
- **Variations and refusals:** refused: "Not changed: …".
- **Where:** `PUT /api/autonomy {checkpoints}`.
- **Reachable from:** UI; MCP; the conversation.
- **Covered by tests:** `AutonomyView.test.tsx` ("switches a checkpoint at once, and back with the reason when refused"); `EstimateTests.With_a_start_checkpoint…`.

### AUTO-04 Go back to the inherited setting
- **Who:** Admin.
- **Starts at:** **"Use the inherited setting"**, shown beside a value set at this level (at the organisation, where nothing is above it, **"Use the default"**).
- **Needs:** a value set here.
- **Level:** Core. **Learn first:** AUTO-02.
- **What you learn:** removing a setting lets the one from above apply again.
- **Steps:**
  1. Press **"Use the inherited setting"**.
  2. The origin changes to "Inherited from …" or, at the organisation, "Not set anywhere…".
- **You know it worked when:** "Set here" disappears.
- **Variations and refusals:** refused: "Not changed: …".
- **Where:** `DELETE /api/autonomy?key=`.
- **Reachable from:** UI; MCP `cascade_remove`.
- **Covered by tests:** `AutonomyView.test.tsx`.

### AUTO-05 Set rules for a stage
- **Who:** Admin.
- **Starts at:** `/autonomy`, **"Rules for each stage"**: a row per stage, "Every stage", "Research", "Planning", "Building", "Checking the work", "Security review", "The conversation".
- **Needs:** Admin.
- **Level:** Advanced. **Learn first:** AUTO-01.
- **What you learn:** a stage's own rules add to those for every stage, and the nearest level's rules win.
- **Steps:**
  1. Press **"Set rules here"**, or **"Change"** if rules are already set here — the row's one action, at its end. Its editor opens across the row, under it. A stage with no rules of its own has no row: press its name on the line "No rules of their own. Set some for:" at the table's foot, and its row appears with the editor open.
  2. In each of the lists **"May not"**, **"Asks you first"** and **"May do"**:
     - in normal mode, pick a tool from **"Choose…"** and press **"Add"**;
     - in technical mode, type `tool` or `tool(pattern)` (each list's placeholder is an example: "run(rm -rf *)", "run(npm install*)", "edit_file") and press **"Add"** or Enter;
     - remove a rule with the × chip.
  3. Press **"Save for {level}"**, or **"Cancel"**. Where rules are set at this level, **"Remove here"** sits on the same line, at its end (AUTO-06).
- **You know it worked when:** the stage's row shows your rules and "Set here". Overriding a higher level shows "Replaces the rules set at …".
- **What it changes:** every agent's permission check at that stage. "May not" is refused whatever else applies. "May do" is allowed.
- **Variations and refusals:**
  - Refused: "The rules were not saved: {reason} They are as they were." (400 for a malformed rule or stage).
  - **"Asks you first" asks.** A matching call raises an approval (RUN-07) and the work waits for your answer, even though nobody watches the run; declined, the step is not taken and the work goes on without it. **"Search the web"** (`web_search`) is the AI model's own ability, and the same rules hold for it: under "May not" it is not offered at all, and under "Asks you first" each step asks once before its first search and works without searching if declined. On the run page a step a rule refused reads "An action was refused by your rules"; one you declined reads "You declined: search the web for …" (RUN-02). The rule set's separate `checkpoints` list is kept as it was ("Also stops for you at: …") and is API/MCP only.
  - An empty list shows "—" under its column; a tool named by two rules in one list is said once.
- **Where:** `AutonomyView.tsx` `StageRules`; `PUT /api/autonomy/rule-sets`; `PermissionPolicy.Decide`.
- **Reachable from:** UI (deny, ask, allow); API/MCP `rule_set_set` (adds `checkpoints`).
- **Covered by tests:** `AutonomyView.test.tsx` ("sets a stage's rules here and removes them again", "technical mode shows the rules as the harness reads them"); `PermissionTests` (all, including `An_asks_you_first_rule_raises_an_approval_even_unattended_and_a_decline_carries_the_note`).

### AUTO-06 Remove the rules set here
- **Who:** Admin.
- **Starts at:** **"Remove here"**, inside the form that **"Change"** opens on a stage's row (AUTO-05); it is shown only where rules are set at this level.
- **Needs:** rules set at this level.
- **Level:** Advanced. **Learn first:** AUTO-05.
- **What you learn:** removing rules lets the inherited ones apply again.
- **Steps:**
  1. Press **"Change"** on the stage's row, then **"Remove here"** at the end of the form's buttons. There is no confirmation.
  2. The row shows the inherited rules or "No rules set for this stage"; it stays a row until you leave the page, then joins the line of stages with no rules of their own.
- **You know it worked when:** "Set here" disappears.
- **Variations and refusals:** refused: "Not removed: …"; 404 if nothing is set.
- **Where:** `DELETE /api/autonomy/rule-sets`.
- **Reachable from:** UI; MCP `cascade_remove`.
- **Covered by tests:** `AutonomyView.test.tsx`.

### AUTO-07 Change autonomy by asking the conversation
- **Who:** Builder (the conversation needs Builder) who approves the change.
- **Starts at:** the docked conversation.
- **Needs:** none.
- **Level:** Advanced. **Learn first:** IDEA-05, AUTO-02.
- **What you learn:** an agent may change only a short list of settings, and only on your word.
- **Steps:**
  1. Ask for the change, for example "turn on the plan checkpoint here".
  2. The approval appears in the conversation itself, titled with what will change, for example "Turn on the “Before the plan is carried out” checkpoint here?" (TALK-17). Approve it.
  3. The setting is written as made by an agent.
- **You know it worked when:** the autonomy page shows the value "Set here".
- **Variations and refusals:**
  - Only `autonomy`, the three checkpoints, `sleep.*` and `workforce.idle_days` can be changed. Anything else gives 403 `setting_not_allowed`.
  - **A Builder can change autonomy this way although the autonomy page requires Admin** (`PUT /internal/cascade` checks no person role).
- **Where:** `AdjustSettingTool`; `PUT /internal/cascade`.
- **Reachable from:** UI (conversation); MCP `conversation_post`.
- **Covered by tests:** `RunnerContractTests…changes_only_the_settings_an_agent_may` (per UC-114).

## Changing an app after it is built (CHG)

### CHG-01 Ask for a change to an app from its page
- **Who:** Builder at the app.
- **Starts at:** the app page `/apps/{id}`, the panel **"Change {app}"** (`features/apps/ChangeRequest.tsx`, mounted by the app page).
- **Needs:** an app that has been built and published, with no other build or change of it under way.
- **Level:** Core. **Learn first:** BLD-10.
- **What you learn:** a change goes through the same stages as a build — but research is not repeated — and what the app already does is checked again before the new version goes out.
- **Steps:**
  1. The panel reads "Describe the change in your own words. It is checked against FrostAura’s red lines, planned from your words, built and checked part by part in a private preview, and everything {app} does now is checked again before the new version is published. Who may open it does not change."
  2. Type into **"What should change?"** and press **"See what it costs"** ("Working it out…").
  3. Read **"Estimated {credits}"** and the basis. Press **"Make this change"** ("Starting…") or **"Not now"**. Editing the text throws the estimate away.
  4. You are taken to the change's run, titled "Change: {first line}" (RUN-01).
  5. On the run: the request is screened against the red lines; "The builder · The plan" lists what the change asks for, quoted, and a last part **"Everything the app did before still works"**; each part is built and "Checked: …" in a private preview; the old parts are checked again with nothing built first; then the security review (BLD-09).
  6. "The builder · New version running": "The new version of {app} is running, with the change and everything it did before checked in the running app. Who may open it has not changed. Its history shows the change."
- **You know it worked when:** the run reads "Done", and the app's history (CHG-04) shows the change's versions by the employee who made them, the newest live.
- **Variations and refusals:**
  - Never built: 409 "This app has not been built yet". Another build or change under way: 409 "This app is already being worked on". The panel says "The change was not started: {reason}".
  - An employee who works on the app is paused: 409 "{Name}, who works on this app, is paused, so no new work is started for them. Resume them first."
  - A request that crosses a red line: the run stops with "This change crosses a red line ({line}). FrostAura never builds it, and no one can overrule that, so nothing was changed."
  - Something that worked before is broken by the change: "Sent back for repair, at no charge: Everything the app did before still works…", repaired one tier up, at most 3 rounds; still broken, the run stops and the app keeps running its previous version.
  - With the plan checkpoint on, "Accept this plan for the change?" waits for you (BLD-04).
  - A change that stopped can be tried again (CHG-03).
- **Where:** `ChangeRequest.tsx`; `POST /api/apps/{id}/changes/estimate`, `POST /api/apps/{id}/changes` (WorkEndpoints); `ChangeService`; `TaskWorkflow` → `BuildWorkflow.ChangeAsync`; `Prompts/change-screen.md`.
- **Reachable from:** UI; MCP `app_change_estimate`, `app_change`; the conversation (CHG-02).
- **Covered by tests:** `WorkflowTests.A_change_is_screened_planned_from_the_request_built_checked_with_what_worked_before_reviewed_and_republished`, `…A_change_that_breaks_what_worked_before_is_repaired_unbilled_before_it_is_published`, `…A_change_over_a_red_line_changes_nothing`; `TryAgainAndChangesTests.A_built_app_is_changed_by_a_run_that_shows_its_estimate_first_and_one_change_at_a_time`; `TryAgainAndChanges.test.tsx` ("changing a built app").

### CHG-02 Ask the conversation to change an app
- **Who:** Builder.
- **Starts at:** the conversation about an app (TALK-04), or any conversation, naming the app.
- **Needs:** a built app inside the conversation's part of the tree.
- **Level:** Core. **Learn first:** CHG-01, TALK-07.
- **What you learn:** the conversation asks for the change on your word, and the change then runs as in CHG-01.
- **Steps:**
  1. Describe the change, for example "Let members reset a counter back to zero."
  2. The assistant calls `change_app`. In the conversation a card asks **"Change {app name}: {your words}?"** with **"Approve"** / **"Decline"** and **"Add a note (optional)"** (TALK-17).
  3. Approve. The change's run starts with its estimate first; the assistant replies that it has started.
- **You know it worked when:** a "Change: …" run appears and the reply says so.
- **Variations and refusals:** declined: "Declined. It was not done; the work continues without it." and the assistant says it was not done. An app outside the conversation's scope is refused by the tool. The refusals of CHG-01 come back as "The change could not be started (409): …".
- **Where:** `RunnerTools.ChangeAppTool`; `POST /internal/apps/changes`; `ConversationWorkflow`.
- **Reachable from:** UI (conversation); MCP `conversation_post`.
- **Covered by tests:** `WorkflowTests.The_conversation_asks_in_plain_words_before_changing_an_app_or_trying_work_again_and_a_decline_is_told_truthfully`; `TryAgainAndChangesTests` (the internal change).

### CHG-03 Try again after a failed, cancelled, budget-stopped or declined build
- **Who:** Builder.
- **Starts at:** the stopped run's page, or the idea page under "You chose to build it…".
- **Needs:** the idea's latest build (or a change's run) that failed, was cancelled, stopped for budget or had its plan declined.
- **Level:** Core. **Learn first:** RUN-11.
- **What you learn:** trying again carries on from where the work stopped: what was placed, agreed and finished is kept, not rebuilt or charged again.
- **Steps:**
  1. The panel says why it stopped: "This work stopped before it finished. What was finished is kept.", "This work was cancelled. What was finished is kept.", "The credit budget ran out, so this work stopped. What was finished is kept, and nothing more was charged." (with **"See credits"**) or "The plan was declined, so nothing was built." or, for a run that stopped with `answer_cut_off`, "An answer the work needed was too long to finish, even when asked again with twice the room, so the work stopped. What was finished is kept."
  2. Press **"Try again"** ("Working it out…"). It reads, for example, "1 of its 2 parts is already built and checked; it is kept, not built or charged again." (with "are … they are" for more than one part; or "The plan agreed before is kept, and all {n} of its parts are built." / "It is planned afresh, then built part by part."; when every part passed and the app was not published: "Every part is built and checked. What is left is the security review and publishing." — "… and the new version." for a change), **"Estimated {credits}"** — priced for what is left, with nothing left to build priced as one part's share — and the basis ("Only {n} of its {m} parts are left to build, so it is priced for those; …", or with none left "Every part is built and checked. What is left is the security review and publishing, so it is priced as one part's share; …").
  3. Press **"Start it again"** ("Starting…") or **"Not now"**. You are taken to the new run.
  4. The new run says "Endgame · Carrying on": "This picks up where the earlier attempt stopped: {n} of {m} parts were already built and checked, so they are kept, not rebuilt or charged again." (with one part: "1 of {m} parts was already built and checked, so it is kept, …") The plan shows those parts as "Built and checked in the earlier attempt; kept, not built or charged again."
- **You know it worked when:** the new run finishes; the idea's "Watch the work that followed" now opens it.
- **Variations and refusals:** a build that stopped before anything was published raises its hires again (its earlier proposals were withdrawn, RUN-06); a start the owner declined says so ("start-declined"); a declined plan is planned afresh; a part that failed is built again with fresh repair rounds; a try again finds the earlier attempt's own app again — never another app: an attempt that was placed in an app that already existed (a build from before R9-1) is placed afresh as a new app, planned from the start, its workspace from the kit's template, and says "Endgame · Placed afresh": "The earlier attempt was placed in an app that already existed and is not this idea's, so it is left as it is. This attempt builds a new app, planned from the start."; that earlier attempt's hires for the other app are withdrawn when it stops, and the app keeps its status, its version and its data; only the latest attempt can be tried, once (409); work that has not stopped is "409 not_retryable". While an employee on the project is paused, a build or change is not started again: "It was not started again: {Name}, who works on this app, is paused…".
- **Where:** `runs/TryAgain.tsx`, `RunView.tsx` `StoppedPanel`, `VerdictView.tsx`; `POST /api/runs/{id}/retry/estimate`, `POST /api/runs/{id}/retry`; `RetryService`, `IdeaService.RetryBuildAsync`, `FactoryEstimates`; `BuildWorkflow.CarryOverAsync`.
- **Reachable from:** UI; MCP `run_retry_estimate`, `run_retry`; the conversation (`try_again`, TALK-18).
- **Covered by tests:** `WorkflowTests.A_build_tried_again_keeps_its_placement_plan_and_finished_parts_and_builds_only_the_rest`, `…A_declined_plan_says_so_and_a_try_again_plans_afresh`, `…Try_again_on_a_build_of_a_new_app_keeps_that_same_app`, `…Try_again_on_a_build_placed_in_another_apps_project_before_the_fix_is_placed_afresh…`; `PlacementGuardTests.Try_again_finds_the_same_ideas_own_app…`, `…A_build_wrongly_placed_in_a_live_app_before_the_rule_leaves_it_untouched_when_it_stops`; `TryAgainAndChangesTests.A_stopped_build_is_built_again_priced_for_what_is_left_and_carrying_on_from_the_earlier_attempt`; `RetryEstimateWordingTests` (nothing, one or every part left); `TryAgainAndChanges.test.tsx`; `RoundThree.test.tsx` ("what a try again keeps").

### CHG-04 Restore an earlier version
- **Who:** Builder (another reader covers the details).
- **Starts at:** the app page's history.
- **Needs:** an app with versions.
- **Level:** Core. **Learn first:** BLD-10.
- **What you learn:** going back is a person's change too; a change by the factory (CHG-01) appears in the same history.
- **Steps:** see the other reader's entry (`POST /api/apps/{id}/versions/{commit}/restore`; a public app becomes private).
- **You know it worked when:** see the other reader's entry.
- **Variations and refusals:** see the other reader's entry.
- **Where:** BreadthEndpoints.
- **Reachable from:** UI; MCP `app_restore`.
- **Covered by tests:** `breadth.spec.ts` ("history names who made each version…"); `VersionsAndExportTests`.

### CHG-05 Give an employee a task on an app (internal only)
- **Who:** not reachable by a person; a person's change is CHG-01.
- **Starts at:** `POST /internal/runs {kind:"task", scope: app}` (service token only), with an owner message that is not a change.
- **Needs:** an app scope.
- **Level:** Developer. **Learn first:** CHG-01.
- **What you learn:** the Runner keeps a plain task for internal work; anything a person asks for goes through CHG-01's stages.
- **Steps:** a builder agent works in the app's workspace on the request and commits; nothing is published.
- **You know it worked when:** a commit lands in the app's history.
- **Variations and refusals:** an owner message with `kind: change` makes it a change (CHG-01).
- **Where:** `Endgame.Runner/Workflows/TaskWorkflow.cs`; `InternalEndpoints` `POST /internal/runs`.
- **Reachable from:** internal/test only.
- **Covered by tests:** `RunnerIntegrationTests`, `RunnerContractTests`.

### CHG-06 Change how an app runs or who may open it
This is another reader's area (app settings, sharing, going public): `POST /api/apps/{id}/settings`. Listed only so this section is complete.

---

## Gaps and oddities found
1. **Fixed on 2026-11-25 (lane C):** changing a built app (CHG-01, CHG-02); trying again (CHG-03, VERD-12, RUN-10, RUN-11); the second verdict's buttons and the agreed change reaching the build (VERD-06, VERD-07, VERD-11); "Asks you first" asking (AUTO-05); "The work carries on from here." after a decline (RUN-07); the run page's not-charged amount and budget stop (RUN-10, RUN-13); MCP suggestion dismiss and estimate.
2. ~~The checkpoints mode skips the budget pause~~ — fixed: the budget pause at the start and at the plan holds in every mode (IDEA-04, BLD-05).
3. ~~The console cannot target a division~~ — fixed (IDEA-02): the start screen chooses the organisation or a division.
4. ~~The estimate shown can differ from the one recorded~~ — fixed: both name the same place (IDEA-02).
5. ~~Some start-screen copy is untrue in auto-mode~~ — fixed: the steps follow the autonomy at the place chosen (IDEA-02).
6. **Some fields are written but never shown.** "Change it: {label}", "Estimated {n}" under "What would change the verdict", and the method rows "Argued" and "Briefed" never render, because the Runner does not write those fields.
7. **Endpoints or tools with no screen.** The `reason` on pause and cancel, constraints on taking a suggestion, and rule-set checkpoints have no screen. The internal `POST /internal/runs` for task runs is only used by tests.
8. **Doc mismatches.** The spec's design stage (icons, brand assets) does not exist (BLD-12). The spec says a person can "step in and change anything at any point"; a person can pause, cancel, approve or decline with a note, try again, or ask for a change, but cannot edit a plan or a placement.
9. **Smaller permission and refusal oddities.**
    - The conversation lets a Builder change autonomy and checkpoints, which the autonomy page reserves for Admins (AUTO-07).
    - ~~A Viewer sees the full form and is refused only on submit~~ — fixed (IDEA-02); the home screen's "New idea" button is still shown to a Viewer.
    - An auto-mode decision other than "build" returns 403, while UC-104 lists every auto-mode refusal as 409.
10. **A change's check of what worked before reads the progress file.** Parts built before the progress file existed, or by hand, are not re-checked by name; the evaluator still runs the app's own tests.
