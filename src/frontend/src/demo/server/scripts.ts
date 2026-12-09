import type { Employee } from "@/store/types";
import { formatNumber } from "@/lib/format";
import { shareOf, storyFor, type PlanItemStory, type Story } from "../world/story";
import { append, defineScript, settle, Script } from "./engine";
import { contractor, ensureNode, hireEmployee, newApp, notify, setStage, startRun, withdrawPassedHires } from "./mutations";
import { clampWords, oneLine, quotedWords, titleOf } from "./http";
import { canTryAgain } from "./tryAgain";
import { currentVersions } from "./appUpdates";
import { appAt, chain, newId, node, orgOf, organisation, runRecord, setting, spentBelow, uuidFor, type DemoRun, type World } from "./world";

/**
 * The scripts runs play, modelled on real run logs captured from a development stack (a research
 * run of 40 events and a build run of 1,457): the same event types, payload fields, milestones
 * and sentences, with invented names and a few hundred mechanics instead of a thousand.
 *
 * What a step decides from the world as it is when the step is reached — a budget, a checkpoint,
 * a stage's rules — is an `effect` or an `ask`, never baked into the script, so a setting changed
 * while a run plays changes what the run does next, as on the live stack.
 *
 * Named moments (`clock { seek }`): research:screened, research:started, research:strand-*, research:judging,
 * research:verdict, research:decided, research:finished, research:failed, research:budget-stopped;
 * build:placed, build:hired, build:plan, build:waiting-on-plan, build:waiting-for-budget,
 * build:carried, build:part-1…n, build:part-1-built…n-built (its builder reported back), build:sent-back, build:repaired, build:budget-stopped,
 * build:security-review, build:security-finding, build:security-passed, build:published,
 * build:finished, build:failed; change:screened, change:red-line, change:plan,
 * change:waiting-on-plan, change:carried, change:part-1…n, change:sent-back, change:repaired,
 * change:security-review, change:security-passed, change:published, change:finished;
 * conversation:approval, conversation:replied, conversation:budget-stopped.
 */

const CHEAP = "deepseek/deepseek-v4.1-flash";
const STRONG = "qwen/qwen3.7-plus";

function callId(run: DemoRun, n: number) {
  return uuidFor(`call:${run.run.id}:${n}`);
}

// ---------------------------------------------------------------------------------------------
// Rules, budgets and checkpoints, read when the step is reached
// ---------------------------------------------------------------------------------------------

interface Decision {
  verdict: "allow" | "deny" | "ask";
  rule: string;
  reason: string;
  checkpoint?: string;
}

function matches(rule: string, tool: string, target: string): boolean {
  const m = /^(\*|[a-z][a-z0-9_]*)(\((.+)\))?$/.exec(rule);
  if (!m) return false;
  if (m[1] !== "*" && m[1] !== tool) return false;
  if (!m[3]) return true;
  const glob = new RegExp(`^${m[3].replace(/[.+?^$()|[\]\\{}]/g, "\\$&").replace(/\*/g, ".*")}$`);
  return glob.test(target);
}

/** `PermissionPolicy.Decide` for the cascade's rule sets at a stage: deny, then "asks you first", then allow, nearest level first. */
export function decide(world: World, scope: string, stage: string, tool: string, target: string, reading: boolean): Decision {
  const sets = chain(scope)
    .reverse()
    .flatMap((p) => world.ruleSets.filter((r) => r.path === p && (r.stage === stage || r.stage === "all")));
  for (const set of sets) {
    const deny = set.deny.find((r) => matches(r, tool, target));
    if (deny) return { verdict: "deny", rule: `cascade:${set.path}:${set.stage}:deny:${deny}`, reason: `Denied by the ${set.stage} rule set set at ${set.path} ('${deny}').` };
  }
  for (const set of sets) {
    const ask = set.ask.find((r) => matches(r, tool, target));
    if (ask) return { verdict: "ask", rule: `cascade:${set.path}:${set.stage}:ask:${ask}`, reason: `The ${set.stage} rule set set at ${set.path} asks for sign-off on '${ask}'.`, checkpoint: `${set.path}:${ask}` };
  }
  for (const set of sets) {
    const allow = set.allow.find((r) => matches(r, tool, target));
    if (allow) return { verdict: "allow", rule: `cascade:${set.path}:${set.stage}:allow:${allow}`, reason: `Allowed by the ${set.stage} rule set set at ${set.path}.` };
  }
  return reading ? { verdict: "allow", rule: "default:read-only", reason: "Reading is allowed." } : { verdict: "allow", rule: "default:workspace-write", reason: "Writing inside the workspace is allowed." };
}

/** What approving a tool call does, in words (`AgentLoop.AskAsync`); the tool and its files are the detail. A web search names its words (`WebSearch.QueryTitle`). */
export function askTitle(tool: string, args?: Record<string, unknown>): string {
  if (tool === "web_search") {
    const query = typeof args?.query === "string" ? args.query.split(/\s+/).filter(Boolean).join(" ") : "";
    if (!query) return "Let the agent search the web?";
    return `Let the agent search the web for “${query.length > 120 ? `${query.slice(0, query.lastIndexOf(" ", 119) > 60 ? query.lastIndexOf(" ", 119) : 119)}…` : query}”`;
  }
  if (tool === "edit_file" || tool === "write_file") return "Let the agent change part of the app?";
  if (tool === "run") return "Let the agent run a check on the app?";
  if (tool === "git_commit") return "Let the agent save a new version?";
  return "Let the agent take this step?";
}

/** `NotificationService.VerdictTitle`: a verdict refused over a red line is worded as the refusal it is, at its source. */
export function verdictTitle(title: string, redLine: string | null | undefined): string {
  return redLine ? `Refused over a red line: ${title}` : `A verdict is waiting: ${title}`;
}

/** `ResearchWorkflow.SearchPurposes`: what each research strand searches the web to do. */
const SEARCH_PURPOSES: Record<string, string> = {
  existing: "find products that already do this",
  gap: "find what existing products leave undone",
  demand: "find evidence people will pay for it",
};

/**
 * `WebSearch.ApprovalTitle`: one question per researcher before its first search, naming who searches and what for (real-stack
 * 7 #17): "Let Wren search the web to find what existing products leave undone?"; "the researchers" when none is hired yet.
 */
export function searchTitle(world: World, researcherId: string, strand: string): string {
  const who = world.employees.find((e) => e.id === researcherId)?.name ?? "the researchers";
  const purpose = SEARCH_PURPOSES[strand];
  return purpose ? `Let ${who} search the web to ${purpose}?` : `Let ${who} search the web?`;
}

/** What the owner declined, from the question they answered no to (`ApprovalDetail.Declined`): "change part of the app". */
function declinedPhrase(title: string): string {
  const text = title.trim().replace(/[?. ]+$/, "").replace(/^Let .+? (?=search the web|change part|run a check|save a new|take this)/, "");
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : "this step";
}

/** The credits left for work at a scope: the tightest monthly budget on its chain, or the balance down to the overdraft limit. */
export function headroomAt(world: World, scope: string): number {
  const o = organisation(world, orgOf(scope));
  let room = o ? o.balance + (o.ownLimit !== null ? Math.min(o.ownLimit, o.frostauraLimit) : o.frostauraLimit) : 0;
  for (const p of chain(scope)) {
    const cap = world.budgets.find((b) => b.path === p)?.cap;
    if (cap === undefined) continue;
    const spent = spentBelow(world, p);
    room = Math.min(room, cap - spent.ai - spent.hosting);
  }
  return Math.max(0, Math.round(room * 100) / 100);
}

const READING = /^(read_file|list_files|search|git_diff|web_search|read_page|notes|load_skill|read_organisation|check_preview|read_memory)$/;

/** One model call and, when a tool is named, the tool call it asked for, checked against the stage's rules when it is made. */
function cycle(
  s: Script,
  run: DemoRun,
  o: { agent: string; employeeId: string | null; taskType: string; credits: number; tool?: { name: string; args: Record<string, unknown>; result: string; paths?: string[]; command?: string }; model?: string; billable?: boolean; scope?: string; stage?: string; ask?: { key: string; title: (w: World) => string } },
) {
  const call = s.steps.length;
  const id = callId(run, call);
  const model = o.model ?? CHEAP;
  const billable = o.billable ?? true;
  const reserved = Math.round((o.credits * 12 + 1.5) * 100000) / 100000;
  s.event("model.requested", { model, callId: id, models: [model], billable, taskType: o.taskType, maxTokens: 16000, employeeId: o.employeeId, reservedCredits: reserved, estimatedPromptTokens: 7000 + (call % 9) * 900, ...(o.scope ? { scope: o.scope } : {}) });
  s.wait(700 + (call % 5) * 150);
  s.event("model.replied", {
    error: null,
    model,
    callId: id,
    tokens: { input: 3600 + (call % 7) * 700, output: 40 + (call % 11) * 30 },
    billable,
    searches: o.tool?.name === "web_search" ? 1 : 0,
    taskType: o.taskType,
    employeeId: o.employeeId,
    finishReason: o.tool ? "tool_calls" : "stop",
    settledCredits: o.credits,
    reservedCredits: reserved,
    costFromProvider: true,
    ...(o.scope ? { scope: o.scope } : {}),
  });
  const tool = o.tool;
  if (!tool) return;
  const toolCall = `call_${id.slice(0, 8)}`;
  s.wait(60);
  s.event("tool.requested", { name: tool.name, step: s.steps.length, agent: o.agent, callId: toolCall, arguments: JSON.stringify(tool.args) });
  s.wait(30);
  const reading = READING.test(tool.name);
  const target = tool.command ?? tool.paths?.[0] ?? "";
  const permitted = (w: World, r: DemoRun, d: Decision) => {
    append(w, r, "tool.permitted", { name: tool.name, rule: d.rule, agent: o.agent, paths: tool.paths ?? [], callId: toolCall, reason: d.reason, command: tool.command ?? null });
  };
  const result = (w: World, r: DemoRun) =>
    append(w, r, "tool.result", { name: tool.name, agent: o.agent, callId: toolCall, edited: !reading, content: tool.result, credits: 0, isError: false, verified: tool.name === "run", errorKind: null, failureKey: null });
  // With no stage, a step no rule set can reach; with one, every call is checked when it is made — a reading tool too, since
  // a stage's rules may ask before it (web search under "asks you first", AUTO-05).
  if (!o.stage) {
    s.event("tool.permitted", { name: tool.name, rule: reading ? "default:read-only" : tool.name === "run" ? "stage:build:allow run(make *)" : "default:workspace-write", agent: o.agent, paths: tool.paths ?? [], callId: toolCall, reason: reading ? "Reading is allowed." : "Writing inside the workspace is allowed.", command: tool.command ?? null });
    s.wait(250 + (call % 4) * 120);
    s.event("tool.result", { name: tool.name, agent: o.agent, callId: toolCall, edited: !reading, content: tool.result, credits: 0, isError: false, verified: tool.name === "run", errorKind: null, failureKey: null });
    return;
  }
  const stage = o.stage;
  // A step that asks once for all its calls (a researcher's searching, `AgentLoop`'s `SearchAllowed`) shares one key, so its
  // later calls go by the first answer; any other call is asked about on its own.
  const key = o.ask?.key ?? `tool:${toolCall}`;
  // An "asks you first" rule raises an approval and the work waits for the answer, even unattended (AUTO-05).
  s.ask((w, r) => {
    const d = decide(w, r.run.scope, stage, tool.name, target, reading);
    if (d.verdict !== "ask") return null;
    if (o.ask && w.approvals.some((a) => a.runId === r.run.id && a.key === key)) return null;
    return { title: o.ask ? o.ask.title(w) : askTitle(tool.name, tool.args), detail: RULES_ASK, technical: `${tool.name}: ${target}. ${d.reason} Checkpoint: ${d.checkpoint ?? d.rule}.`, onApprove: { kind: "continue" }, onDecline: "continues", key };
  });
  s.wait(250 + (call % 4) * 120);
  s.effect((w, r) => {
    const d = decide(w, r.run.scope, stage, tool.name, target, reading);
    if (d.verdict === "deny") {
      // A rule that refused without asking (`AgentLoop.ExecuteAsync`): "refused by your rules".
      append(w, r, "tool.denied", { name: tool.name, agent: o.agent, callId: toolCall, rule: d.rule, reason: d.reason, paths: tool.paths ?? [], command: tool.command ?? null, by: "rule", declined: null });
      return ["Run"];
    }
    const asked = w.approvals.filter((a) => a.runId === r.run.id && a.key === key).pop();
    if (asked?.answer === "rejected") {
      // The owner's own no, with what they declined in the words of the question (`ApprovalDetail.Declined`): "You declined: …".
      append(w, r, "tool.denied", { name: tool.name, agent: o.agent, callId: toolCall, rule: `checkpoint:${d.checkpoint ?? d.rule}:rejected`, reason: "The owner declined this call, so it was not done. Carry on without it, or finish and say plainly that it was not done.", paths: tool.paths ?? [], command: tool.command ?? null, by: "owner", declined: declinedPhrase(o.ask ? o.ask.title(w) : askTitle(tool.name, tool.args)) });
      return ["Run"];
    }
    permitted(w, r, asked ? { ...d, rule: `checkpoint:${d.checkpoint ?? d.rule}:approved`, reason: "The owner approved this call." } : d);
    result(w, r);
    return ["Run"];
  });
}

/**
 * `RunExecutor.GateAsync`, before any work: in every autonomy mode an estimate larger than the
 * headroom pauses the run, saying why; with the start checkpoint on in checkpoints mode the owner
 * then approves the estimate, and a decline ends the run having charged nothing.
 */
function gate(s: Script, run: DemoRun, expected: number, prefix: string) {
  const key = `gate:${run.run.id}`;
  s.effect((w, r) => {
    const room = headroomAt(w, r.run.scope);
    if (expected <= room) return;
    append(w, r, "message", { from: "runner", title: "Waiting for budget", code: "estimate_over_budget", text: `This work is estimated at ${expected} credits, more than the ${room} left in its budget, so it has not started. A top-up or a budget raise starts it again at once.`, estimate: expected, headroom: room });
    append(w, r, "run.paused", { by: "runner", reason: "estimate_over_budget" });
    return ["Run", "Tree"];
  }, `${prefix}:waiting-for-budget`);
  s.ask((w, r) => {
    const checkpoints = setting(w, r.run.scope, "autonomy")?.value === "checkpoints" && setting(w, r.run.scope, "checkpoint.start")?.value === "true";
    if (!checkpoints) return null;
    return { title: `Start this work? Estimated ${expected} credits.`, detail: `${headroomAt(w, r.run.scope)} credits are left in the budget.`, onApprove: { kind: "continue" }, onDecline: "stops", key };
  }, `${prefix}:waiting-to-start`);
  s.effect((w, r) => {
    const asked = w.approvals.filter((a) => a.runId === r.run.id && a.key === key).pop();
    if (asked?.answer !== "rejected") return;
    declinedStop(w, r);
    return ["Run", "Tree"];
  });
}

/**
 * The owner declined to start at the estimate (`WorkflowOutcome.Declined`): the run finishes cancelled with the reason
 * declined_at_start, and nothing is scored, since no work was done (D19).
 */
function declinedStop(w: World, r: DemoRun) {
  append(w, r, "message", { from: "runner", title: "You declined", text: "You declined to start this work at its estimate, so nothing was done and nothing was charged.", milestone: "finished" });
  append(w, r, "run.finished", { outcome: "cancelled", reason: "declined_at_start", summary: "The owner declined to start this work at its estimate.", totals: { credits: 0 } });
}

/**
 * How every run's log opens, from this one place (final review N1/N2): the estimate (when the run makes its own), then the
 * gate — waiting for budget, and with the start checkpoint "Start this work?" asked and answered — and only then "Work
 * started" (`RunExecutor.GateAsync`, which appends `run.started` once the gate lets the work begin). A start the owner
 * declined ends at the gate, never having started.
 */
function begin(s: Script, run: DemoRun, o: { estimate?: Record<string, unknown>; gate?: { expected: number; prefix: string } } = {}) {
  if (o.estimate) s.wait(300).event("estimate.made", o.estimate);
  if (o.gate) gate(s, run, o.gate.expected, o.gate.prefix);
  s.event("run.started", { holder: "runner-demo-1" });
}

/** What research says when no AI model could be reached (`ResearchWorkflow`); the gateway's answer is technical detail. */
export const MODELS_UNREACHABLE = "Endgame could not reach its AI models, so no research was done and nothing was charged. Try again; if it keeps happening, tell FrostAura.";

function modelsUnreachable(w: World, r: DemoRun) {
  append(w, r, "message", { from: "runner", title: "Stopped", text: MODELS_UNREACHABLE, milestone: "finished" });
  append(w, r, "run.finished", { outcome: "failed", summary: MODELS_UNREACHABLE, detail: "The model gateway answered 503: no route to a model is configured for 'research'.", totals: { credits: 0, nonBillableCredits: 0, modelCalls: 0 } });
}

/** The run ends without finishing: Endgame says why in plain words (`RunExecutor.FinishAsync`). */
function stop(w: World, r: DemoRun, forOwner: string, summary: string, reason?: string) {
  append(w, r, "estimate.scored", { ratio: 0, modelCalls: 0, actualCredits: Math.round(r.run.spentCredits * 1e6) / 1e6, expectedCredits: r.run.estimateCredits ?? 0, nonBillableCredits: 0 });
  append(w, r, "message", { from: "runner", title: "Stopped", text: forOwner, milestone: "finished" });
  append(w, r, "run.finished", { outcome: "failed", summary, totals: { credits: Math.round(r.run.spentCredits * 1e6) / 1e6 }, ...(reason ? { reason } : {}) });
}

/** The gateway refuses to hold credits for the next call: the run is marked budget-exhausted and stops, keeping what was finished (RUN-10). */
function budgetStop(s: Script, prefix: string, onStop?: (w: World, r: DemoRun) => void) {
  s.effect((w, r) => {
    if (headroomAt(w, r.run.scope) >= 1) return;
    r.run.budgetExhausted = true;
    append(w, r, "message", { code: "budget_exhausted", text: "The credit budget is exhausted, so this run cannot call a model again. Top up or raise the budget; what was finished is kept, and the work can then be tried again." });
    onStop?.(w, r);
    // Why it stopped, in run.finished (`WorkflowOutcome.BudgetReason`), so the run's last step says the budget ran out.
    stop(w, r, "The credit budget ran out, so the work stopped. Top up or raise the budget, then try it again; what was finished is kept.", "The credit budget ran out, so the work stopped. Top up or raise the budget, then try it again; what was finished is kept.", "budget_exhausted");
    return ["Run", "Tree", "Credits", "Idea"];
  }, `${prefix}:budget-stopped`);
}

function working(world: World, employeeId: string | null, run: DemoRun) {
  const e = employeeId ? world.employees.find((x) => x.id === employeeId) : undefined;
  if (!e || e.status === "paused") return;
  e.status = "working";
  e.currentRun = { id: run.run.id, title: run.run.title };
  e.lastActiveAt = new Date().toISOString();
  world.changed.push("Tree", "Employee");
}

/** Whether this run hired the employee (its steps are rebuilt from the world before it, not after). */
function hiredBy(world: World, employeeId: string, runId: string): boolean {
  return world.hires.some((h) => h.employeeId === employeeId && h.raisedByRunId === runId);
}

function employeeAt(world: World, scope: string, role: string): Employee | undefined {
  const onChain = chain(scope).reverse();
  for (const p of onChain) {
    const e = world.employees.find((x) => x.scope === p && x.role === role && x.kind === "employee" && x.status !== "released");
    if (e) return e;
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Research: three contractors, a judge, a verdict, and auto-mode's decision
// ---------------------------------------------------------------------------------------------

defineScript("research", (world, run) => {
  const p = run.playback?.params ?? {};
  const idea = world.ideas.find((i) => i.id === p.ideaId);
  const story = storyFor(idea?.text ?? "", typeof p.story === "string" ? p.story : null);
  const org = orgOf(run.run.scope);
  const s = new Script();
  const researcherKey = `${org}:researcher`;
  // Who was there before this run: one this run hired is still hired by it when its steps are rebuilt.
  let researcher = employeeAt(world, run.run.scope, "Market researcher");
  if (researcher?.id === uuidFor(`employee:${researcherKey}`) && hiredBy(world, researcher.id, run.run.id)) researcher = undefined;
  begin(s, run, { gate: { expected: run.run.estimateCredits ?? 12, prefix: "research" } });
  // No AI model can be reached: the run stops at once, plainly, with nothing charged (`StopReasons.ModelUnreachable`, D64).
  s.effect((w, r) => {
    if (!w.modelsOffline) return;
    modelsUnreachable(w, r);
    return ["Run", "Tree", "Idea"];
  }, "research:models-unreachable");
  s.wait(400).event("message", { data: { autonomy: setting(world, run.run.scope, "autonomy")?.value ?? "auto", estimate: run.run.estimateCredits, headroom: headroomAt(world, run.run.scope) }, kind: "workflow.step", step: "estimate.gate", agent: "workflow" });
  if (!researcher) {
    const name = "Wren";
    s.wait(300).event("message", { data: { name, role: "Market researcher", status: "accepted", employeeId: uuidFor(`employee:${researcherKey}`) }, kind: "workflow.step", step: `hire:stage:research:${org}`, agent: "workflow" });
    s.effect((w) => {
      researcher = hireEmployee(w, { key: researcherKey, name, role: "Market researcher", scope: org, limit: 400, mandate: "Research every idea before anything is built: who already does it, what they leave undone, and whether people would pay.", reason: "Research has reached this part of the organisation, and every idea is researched before anything is built.", trigger: "stage", runId: run.run.id });
    });
    s.event("message", { from: "runner", text: `${name} joins as a market researcher, at up to 400 credits a month: Research has reached this part of the organisation, and every idea is researched before anything is built.`, title: `Hired ${name}`, milestone: `hired:stage:research:${org}` });
  }
  const researcherId = researcher?.id ?? uuidFor(`employee:${researcherKey}`);
  s.effect((w) => working(w, researcherId, run));
  // The red lines first, with one cheap call and no web search (`ResearchWorkflow`, D58), as its own titled group: an
  // idea that plainly crosses one is refused there; one that only might is researched in full and judged again (VERD-10).
  const breached = (story.verdict.redLines as { breached?: boolean } | undefined)?.breached === true;
  const screened = { screen: breached ? "unclear" : "clear", line: null, reasoning: breached ? "It may cross a red line; the full research and its judge decide." : "A tool for the people it is for, doing what it says: it crosses none of FrostAura's red lines." };
  s.wait(300).event("message", { kind: "agent.start", task: "Screen the idea now and reply with the JSON object.", agent: "red-line-screen", taskType: "summary", title: "Checked the idea against FrostAura's red lines" });
  cycle(s, run, { agent: "red-line-screen", employeeId: researcherId, taskType: "summary", credits: 0.004 });
  s.event("message", { kind: "agent.reply", agent: "red-line-screen", final: true, reply: JSON.stringify(screened) });
  s.event("message", { data: screened, kind: "workflow.step", step: "screen", agent: "workflow" }, "research:screened");
  s.wait(400).event("message", { from: "researcher", text: "3 researchers are looking, at the same time, at who already does this, what they leave undone, and whether people would pay for it, with up to 7 web searches each.", title: "Research started", milestone: "research.started" }, "research:started");
  const budget = Math.round(((run.run.estimateCredits ?? 12) / 4) * 10000) / 10000;
  for (const strand of story.strands) {
    s.wait(80).event("subagent.started", { role: "research contractor", agent: "workflow", brief: strand.brief, title: strand.title, subagent: `contractor-${strand.id}`, briefedBy: researcherId, maxSearches: 7, contractorId: uuidFor(`contractor:${run.run.id}:${strand.id}`), creditBudget: budget });
    s.effect((w) => {
      contractor(w, `${run.run.id}:${strand.id}`, run.run.scope, w.employees.find((e) => e.id === researcherId), "Research contractor", strand.brief, run.run.id);
    });
    // What the researcher is doing now, as the Runner says it (`RunActivity`): no tool call names a model's own search.
    s.event("message", { kind: "activity", agent: "workflow", subagent: `contractor-${strand.id}`, by: strand.title, doing: `Searching the web to ${SEARCH_PURPOSES[strand.id] ?? "research its strand"}` }, `research:searching-${strand.id}`);
  }
  for (const strand of story.strands) s.event("message", { kind: "agent.start", task: "Research your strand now, then reply with the JSON object.", agent: `contractor-${strand.id}`, taskType: "research" });
  // The three strands search side by side; their calls interleave as on the live stack.
  for (let round = 0; round < 3; round += 1) {
    for (const strand of story.strands) {
      s.wait(900);
      cycle(s, run, { agent: `contractor-${strand.id}`, employeeId: null, taskType: "research", credits: 0.41 + round * 0.07, tool: { name: "web_search", args: { query: `${story.name} ${strand.id === "existing" ? "alternatives" : strand.id === "gap" ? "complaints reviews" : "people pay for"} ${round + 1}` }, result: `${3 + round} results: ${strand.sources.map((u) => u.replace(/^https?:\/\//, "")).join(", ")}` }, stage: "research", ask: { key: `search:${run.run.id}:${strand.id}`, title: (w) => searchTitle(w, researcherId, strand.id) } });
    }
    if (round === 0) budgetStop(s, "research", releaseContractors(story, run));
  }
  story.strands.forEach((strand, i) => {
    s.wait(1800 + i * 1400);
    cycle(s, run, { agent: `contractor-${strand.id}`, employeeId: null, taskType: "research", credits: 2.2 + i * 0.3 });
    s.event("message", { kind: "agent.reply", agent: `contractor-${strand.id}`, final: true, reply: JSON.stringify({ findings: strand.findings, sources: strand.sources }) });
    s.event("subagent.finished", { agent: "workflow", title: strand.title, report: { sources: strand.sources, findings: strand.findings }, summary: strand.findings[0] ?? null });
    s.effect((w) => {
      const c = w.employees.find((e) => e.id === uuidFor(`contractor:${run.run.id}:${strand.id}`));
      if (c) {
        c.status = "released";
        c.currentRun = null;
        c.releasedAt = new Date().toISOString();
      }
      return ["Tree", "Employee"];
    }, `research:strand-${strand.id}`);
  });
  const pooled = new Set(story.strands.flatMap((st) => st.sources)).size;
  s.wait(600).event("message", { kind: "activity", agent: "judge", doing: pooled === 0 ? "Weighing what the researchers found" : `Weighing what the researchers found in ${pooled === 1 ? "1 source" : `${pooled} sources`}` });
  s.event("message", { kind: "agent.start", task: "Weigh the research and reply with the verdict as the JSON object.", agent: "judge", taskType: "research" }, "research:judging");
  s.wait(500);
  if (p.fail === true) {
    // The judge's document is refused once and sent back; refused again, no verdict is recorded (VERD-12).
    cycle(s, run, { agent: "judge", employeeId: researcherId, taskType: "research", credits: 0.09 });
    s.event("message", { kind: "agent.reply", agent: "judge", final: true, reply: "{\"outcome\": \"build\"}" });
    s.event("message", { kind: "nudge", agent: "judge", text: "The verdict document was refused: it names no headline, no case against and no evidence of demand. Fix it and reply with the whole JSON object." });
    s.wait(1800);
    cycle(s, run, { agent: "judge", employeeId: researcherId, taskType: "research", credits: 0.09 });
    s.event("message", { kind: "agent.reply", agent: "judge", final: true, reply: "{\"outcome\": \"build\", \"headline\": \"\"}" });
    s.effect((w, r) => {
      const summary = "The research could not reach a verdict in the agreed form, so none was recorded and nothing will be built. What was wrong: the headline is empty; the case against is missing; the evidence of demand is missing.";
      stop(w, r, summary, summary);
      const project = w.nodes.find((n) => n.ideaId === p.ideaId);
      if (project) setStage(w, project.path, "researching", "Research stopped before it reached a verdict.");
      if (researcherId) settle(w, researcherId, run.run.id);
      return ["Idea", "Tree", "Run"];
    }, "research:failed");
    return patchTotals(s, run);
  }
  cycle(s, run, { agent: "judge", employeeId: researcherId, taskType: "research", credits: 0.07, tool: { name: "notes", args: { action: "append", text: `Verdict on "${story.name}": ${String(story.verdict.outcome)}.` }, result: "Noted (1 note)." } });
  s.event("message", { kind: "notes", note: `Verdict on "${story.name}": ${String(story.verdict.outcome)}. ${String(story.verdict.summary)}`, agent: "judge" });
  s.wait(2200);
  cycle(s, run, { agent: "judge", employeeId: researcherId, taskType: "research", credits: 0.09 });
  s.event("message", { kind: "agent.reply", agent: "judge", final: true, reply: JSON.stringify({ outcome: story.verdict.outcome, headline: story.headline }) });
  s.event("message", { data: {}, kind: "workflow.step", step: "verdict.recorded", agent: "workflow" });
  s.effect((w) => {
    const i = w.ideas.find((x) => x.id === p.ideaId);
    if (!i) return;
    const method = (story.verdict.method ?? {}) as Record<string, unknown>;
    // Each strand's searches are its share of the research's own count, and its sources are the ones it read: the verdict's
    // totals are the sum of its strands.
    const total = typeof method.searches === "number" ? method.searches : 7 * story.strands.length;
    i.verdict = { ...story.verdict, method: { ...method, strands: story.strands.map((st, n, all) => ({ id: st.id, title: st.title, sources: st.sources.length, searches: shareOf(total, n, all.length), confidence: "medium" })), sources: story.strands.flatMap((st) => st.sources) } } as never;
    const rl = story.verdict.redLines as { breached?: boolean; line?: string } | undefined;
    i.redLine = rl?.breached ? (rl.line ?? "a red line") : null;
    i.status = "verdict";
    // A new verdict clears the decision taken on the last one; it is kept under "Earlier decisions" (VERD-07).
    i.decision = null;
    i.research.spentCredits = run.run.spentCredits;
    const project = w.nodes.find((n) => n.ideaId === i.id);
    if (project) setStage(w, project.path, "verdict", "Research finished. Waiting for your call.");
    notify(w, { key: `verdict:${i.id}`, kind: "verdict", severity: "info", title: verdictTitle(i.title, i.redLine), detail: String(story.verdict.summary), scope: run.run.scope, subject: { kind: "idea", id: i.id } });
    if (researcherId) settle(w, researcherId, run.run.id);
    return ["Idea", "Tree", "Notifications"];
  }, "research:verdict");
  const outcome = String(story.verdict.outcome);
  const suggested = typeof story.verdict.suggestedChange === "string" ? story.verdict.suggestedChange : null;
  const title = outcome === "build" ? "Verdict: build" : outcome === "change" ? "Verdict: build it, changed" : "Verdict: do not build";
  const said = outcome === "do-not-build" ? `${story.headline}. Nothing will be built unless you overrule it.` : outcome === "change" ? `${story.headline}. The change: ${suggested ?? ""}` : `${story.headline}.`;
  s.event("message", { from: "researcher", text: said, title, milestone: "verdict" });
  // Auto-mode decides after a build or change verdict; a do-not-build, a red line or checkpoints mode waits for the owner (VERD-11).
  if (outcome === "build" || outcome === "change") {
    s.wait(300).effect((w, r) => autoDecide(w, r, String(p.ideaId ?? ""), outcome, suggested), "research:decided");
  }
  s.wait(200).event("estimate.scored", { ratio: 0.42, modelCalls: 14, actualCredits: 0, expectedCredits: run.run.estimateCredits ?? 12, nonBillableCredits: 0 });
  s.event("run.finished", { totals: { credits: 0, modelCalls: 14, nonBillableCredits: 0 }, outcome: "succeeded", summary: outcome === "do-not-build" ? "Research finished; the verdict waits for your decision." : "Research finished." }, "research:finished");
  return patchTotals(s, run);
});

/** Contractors still briefed when research stops are released with it. */
function releaseContractors(story: Story, run: DemoRun) {
  return (w: World) => {
    for (const strand of story.strands) {
      const c = w.employees.find((e) => e.id === uuidFor(`contractor:${run.run.id}:${strand.id}`));
      if (c && c.status !== "released") Object.assign(c, { status: "released", currentRun: null, releasedAt: new Date().toISOString() });
    }
  };
}

/** `IdeaService.DecideAutomaticallyAsync`: in auto-mode a build or change verdict is built on its own, research's change applied. */
function autoDecide(w: World, r: DemoRun, ideaId: string, outcome: string, suggested: string | null) {
  const i = w.ideas.find((x) => x.id === ideaId);
  if (!i || i.status !== "verdict") return;
  const project = w.nodes.find((n) => n.ideaId === i.id && n.level === "project");
  const scope = i.scope ?? project?.path ?? r.run.scope;
  if (i.redLine) {
    append(w, r, "message", { from: "runner", title: "It will not be built", text: `The idea crosses a red line (${i.redLine}), and FrostAura never builds it.`, milestone: "decided" });
    return;
  }
  if ((setting(w, scope, "autonomy")?.value ?? "auto") === "checkpoints") {
    append(w, r, "message", { from: "runner", title: "Waiting for your decision", text: `The verdict waits for you: build it, change it or drop it. Checkpoints are on for ${node(w, scope)?.name ?? "this level"}, so the owner decides on the verdict.`, milestone: "decided" });
    return;
  }
  const at = new Date().toISOString();
  const changes = [...new Set([...(i.history ?? []).filter((h) => h.choice === "change" && h.note).map((h) => String(h.note)), ...(outcome === "change" && suggested ? [suggested] : [])])];
  const runId = newId(w, "run");
  const build = startRun(w, { id: runId, kind: "build", title: `Build: ${titleOf(i.text)}`, scope: project?.path ?? r.run.scope, ideaId: i.id, estimateCredits: 120, employeeId: null, conversationId: null }, "build", { ideaId: i.id, ...(typeof r.playback?.params.story === "string" ? { story: r.playback.params.story } : {}) });
  append(w, build, "message", { from: "owner", text: i.text, constraints: i.constraints.join("\n"), verdict: outcome, overruled: false, note: null, decidedBy: "auto-mode", changes, appliedChange: outcome === "change" ? suggested : null });
  i.status = "decided";
  i.decision = { choice: "build", at, by: "auto-mode", overruled: false, runId, via: "auto-mode" };
  if (project) setStage(w, project.path, "planning", null);
  w.notifications = w.notifications.map((n) => (n.subject?.id === i.id ? { ...n, read: true } : n));
  append(w, r, "message", {
    from: "runner",
    title: "Building has started",
    text: outcome === "change" ? `Auto-mode is building it now, with research's change applied: ${suggested ?? ""}. You can follow the build, pause it or stop it at any time.` : "Auto-mode is building it now, on that verdict. You can follow the build, pause it or stop it at any time.",
    milestone: "decided",
  });
  return ["Idea", "Tree", "Run", "Notifications", "Credits"];
}

/** `estimate.scored` and `run.finished` carry the run's real totals: fill them in from the calls. */
function patchTotals(s: Script, run: DemoRun) {
  let credits = 0;
  let calls = 0;
  let free = 0;
  for (const st of s.steps) {
    if (st.event?.type === "model.replied") {
      calls += 1;
      const c = Number(st.event.payload.settledCredits ?? 0);
      if (st.event.payload.billable === false) free += c;
      else credits += c;
    }
    if (st.event?.type === "estimate.scored") Object.assign(st.event.payload, { actualCredits: round(credits), modelCalls: calls, nonBillableCredits: round(free), ratio: round(credits / Math.max(1, Number(st.event.payload.expectedCredits))) });
    if (st.event?.type === "run.finished" && st.event.payload.totals) st.event.payload.totals = { credits: round(credits), modelCalls: calls, nonBillableCredits: round(free) };
  }
  void run;
  return s.steps;
}

/** "a software engineer", "a QA engineer": an initialism keeps its capitals and is said by its letters (small 36). */
function roleWithArticle(role: string): string {
  const said = role.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());
  return `${/^(?:[aeiou]|[AEFHILMNORSX][A-Z])/.test(said) ? "an" : "a"} ${said}`;
}

function round(n: number) {
  return Math.round(n * 1_000_000) / 1_000_000;
}

// ---------------------------------------------------------------------------------------------
// Build and change: the plan, each part built and checked, review, publish
// ---------------------------------------------------------------------------------------------

/** `PlanRequirement.IsAboutScreen`, as the demo's stories word it: how a screen presents something, shown by its own test. */
const ABOUT_SCREEN = /\b(phone|screen|page|on one screen)\b/i;

/**
 * A check's judgement on each requirement a part delivers (`EvaluationGate.Apply`): met with what the checker saw, or — for
 * the one sent back — not met, quoted. A requirement about a screen, once met, is shown by the screen's own test, which
 * code ran and saw pass (`tests`).
 */
function judged(o: Pick<Pipeline, "requirements">, item: Part, unmet: { id: string; evidence: string } | null) {
  return o.requirements
    .filter((r) => item.covers.includes(r.id))
    .map((r) => {
      const words = r.text.replace(/[.!?]+$/, "");
      if (unmet?.id === r.id) return { id: r.id, text: r.text, met: false, evidence: unmet.evidence, calls: [] };
      const screen = ABOUT_SCREEN.test(r.text);
      return {
        id: r.id,
        text: r.text,
        met: true,
        evidence: screen ? `The screen's own test "${words.toLowerCase()}" passes.` : `${words}: called in the running app, signed in, and it answered as the plan says.`,
        calls: screen ? [] : ["GET api/items"],
        ...(screen ? { tests: [`web/src/App.test.tsx > ${words.toLowerCase()}`] } : {}),
      };
    });
}

/** `RunOptions.MaxRepairRounds`: how many repair rounds a part is allowed ("Sent back for repair, round 2 of 3"). */
const REPAIR_ROUNDS = 3;

/** `BuildWorkflow.CheckDone`: a check task's own line says only that it is finished; the judgement beside it says how. */
function checkDone(item: Part, passed: boolean, round: number, last: boolean): string {
  const of = `The check of “${item.text.replace(/\.$/, "")}”${round === 0 ? "" : ` after repair ${round}`} is finished`;
  return passed ? `${of}: it works.` : last ? `${of}: it still does not work, and no repair follows.` : `${of}: it goes back for repair, at no charge.`;
}

/** Each round's check is the QA engineer's own task (`BuildWorkflow.JudgeAsync`): created, claimed, then finished with its line. */
function checkTask(s: Script, run: DemoRun, projectPath: string, qa: Pipeline["qa"], item: Part, round: number) {
  const id = uuidFor(`task:${run.run.id}:check:${item.id}:${round}`);
  const title = `Check: ${item.text}`;
  s.effect((w) => {
    if (w.tasks.some((t) => t.id === id)) return ["Tasks"];
    const at = new Date().toISOString();
    w.tasks.unshift({ id, scope: projectPath, runId: run.run.id, parentTaskId: null, title, description: `Round ${round}. Checked by: ${item.check}`, status: "in_progress", holderRunId: run.run.id, holderEmployeeId: qa.id, employeeId: qa.id, claimedAt: at, estimateCredits: null, actualCredits: null, dependsOn: [], createdAt: at, updatedAt: at });
    return ["Tasks"];
  });
  s.event("task.created", { taskId: id, title });
  s.event("task.claimed", { taskId: id, employeeId: qa.id, holder: qa.name, holderKind: "employee", summary: title });
  return (passed: boolean, last = false, noRepair = "Did not pass, with no repair rounds left") => {
    // `RunStepWords`: a check that did not pass is finished as failed, never "done", with its outcome and a short step line;
    // one that passed says "Checked — passed". Every check carries its part, round and rounds (real-stack review 8, #16, #17).
    const said = { taskId: id, summary: checkDone(item, passed, round, last), part: item.id, round, rounds: REPAIR_ROUNDS };
    if (passed) s.event("task.done", { ...said, step: "Checked — passed" });
    else {
      const step = last ? noRepair : `Sent back for repair, round ${round + 1} of ${REPAIR_ROUNDS}`;
      s.event("task.failed", { ...said, outcome: last ? "did-not-pass" : "sent-back", step, reason: step });
    }
    s.effect((w) => {
      const t = w.tasks.find((x) => x.id === id);
      if (t) Object.assign(t, { status: passed ? "done" : "failed", holderRunId: null, holderEmployeeId: null, updatedAt: new Date().toISOString() });
      return ["Tasks"];
    });
  };
}

interface Part extends PlanItemStory {
  /** A change's last part: nothing is built; what the app did before is checked again. */
  keep?: boolean;
}

interface Pipeline {
  prefix: "build" | "change";
  name: string;
  /** Where the work goes, first on the plan's approval (`BuildWorkflow.WhereItGoes`). */
  where: string;
  projectPath: string;
  appPath: string;
  summary: string;
  requirements: { id: string; text: string }[];
  items: Part[];
  leftOut: { requirement: string; text: string; reason: string }[];
  sentBack: Story["sentBack"];
  finding: Story["finding"];
  fail: boolean;
  /** Parts an earlier attempt built and checked: kept, not built or charged again. */
  carried: string[];
  /** The plan an earlier attempt agreed, kept as it was. */
  planCarried: boolean;
  eng: { id: string; name: string };
  qa: { id: string; name: string };
  reviewerId: string | null;
  plannerTask: string;
  /** The new version's commit message, for a change. */
  versionMessage: string | null;
  /** The estimate the plan's re-estimate replaces (`Estimator.Latest`), when there was one. */
  previousCredits: number | null;
  /** A part whose check "needs a look" (`BuildWorkflow.NeedsLook`): code's gate disagreed with the checker twice, so it stops. */
  needsLook: string | null;
}

/** Where a build goes, in the Runner's words (`BuildWorkflow.WhereItGoes`): always a new app, in a new project of its own. */
function whereItGoes(o: { name: string; division: string; divisionCreated: boolean; beside: string | null }) {
  const home = o.divisionCreated ? `a new division, ${o.division},` : o.division;
  return `${o.name} is a new app. It will live in ${home} as a new project of its own${o.beside ? `, beside ${o.beside}` : ""}.`;
}

/** The first free project address under a division for a slug (`BuildWorkflow.NewNodeAsync`), and whose project took the slug. */
function freeProject(world: World, divisionPath: string, slug: string): { path: string; beside: string | null } {
  const taken = node(world, `${divisionPath}/${slug}`);
  for (let n = 1; n <= 20; n++) {
    const suffix = n === 1 ? "" : `-${n}`;
    const path = `${divisionPath}/${(slug.length + suffix.length > 40 ? slug.slice(0, 40 - suffix.length).replace(/-+$/, "") : slug) + suffix}`;
    if (!node(world, path)) return { path, beside: taken?.name ?? null };
  }
  throw new Error(`No free address for a new project under ${divisionPath}.`);
}

/** "The builder · The plan", in the Runner's words (`BuildWorkflow.PlanAnnouncement`). */
function planAnnouncement(o: Pick<Pipeline, "summary" | "items" | "requirements" | "leftOut">) {
  const count = o.items.length;
  const built = `${count} part${count === 1 ? "" : "s"}, each built, then checked in the running app against what you asked for.`;
  const left = o.leftOut.length === 0 ? `All ${o.requirements.length} things the idea asks for are covered.` : `Left out: ${o.leftOut.map((l) => `${l.text.replace(/\.$/, "")}, because ${l.reason.replace(/\.$/, "")}.`).join(" ")}`;
  // `PlanRequirement.PublicOnlyNote` (R2-11): a part for people who do not sign in works once the owner makes the app public.
  const publicOnly = o.requirements.some((r) => NO_SIGN_IN.test(r.text) && !o.leftOut.some((l) => l.requirement === r.id)) ? ` ${PUBLIC_ONLY_NOTE}` : "";
  return `${o.summary.replace(/\.$/, "")}. ${built} ${left}${publicOnly}`;
}

const PUBLIC_ONLY_NOTE = "People can use it without signing in only once you make the app public, which only you can do on its page.";
/** `PlanRequirement.NeedsNoSignIn`, the same words. */
const NO_SIGN_IN = /\b(without (signing|logging) (in|on|up)|without (an? |any )?(account|login|sign[- ]?in|registering|registration)|with no (account|login|sign[- ]?in)|no (account|login|sign[- ]?in) (needed|required)|(don't|do not|doesn't|does not|never) (need to |have to )?(sign|log) in|not signed in|signed[- ]out|anonymous(ly)?)\b/i;

function pipeline(s: Script, world: World, run: DemoRun, o: Pipeline) {
  const { prefix, projectPath, appPath, eng, qa } = o;
  const org = orgOf(projectPath);
  const items = o.items.map((i) => ({ id: i.id, text: i.text, detail: i.detail, check: i.check, covers: i.covers }));
  const planEvent = { summary: o.summary, items, requirements: o.requirements, leftOut: o.leftOut };
  const planKey = `plan:${run.run.id}`;
  // How heavy each model call is: 1 as measured, more for work that runs over its estimate (a scenario's `costScale`).
  const scale = typeof run.playback?.params.costScale === "number" ? run.playback.params.costScale : 1;
  const cyc = (c: Parameters<typeof cycle>[2]) => cycle(s, run, { ...c, credits: Math.round(c.credits * scale * 100000) / 100000 });

  // The plan --------------------------------------------------------------------------------
  if (o.planCarried) {
    s.wait(400).event("plan.accepted", { by: "earlier-attempt", ...planEvent });
    s.event("message", { kind: "plan.carried", from: "runner", items: o.carried, retryOf: String(run.playback?.params.retryOf ?? "") });
    s.event(
      "message",
      {
        from: "runner",
        title: "Carrying on",
        text: o.carried.length === 0 ? "This picks up where the earlier attempt stopped: the plan agreed then is kept, and building starts again from its first part." : `This picks up where the earlier attempt stopped: ${o.carried.length} of ${items.length} parts ${o.carried.length === 1 ? "was" : "were"} already built and checked, so ${o.carried.length === 1 ? "it is" : "they are"} kept, not rebuilt or charged again.`,
        milestone: "carried",
      },
      `${prefix}:carried`,
    );
  } else {
    s.wait(500).event("message", { kind: "activity", agent: "planner", by: eng.name, doing: prefix === "change" ? "Drawing up the plan for the change" : "Drawing up the plan" });
    s.event("message", { kind: "agent.start", task: o.plannerTask, agent: "planner" });
    s.effect((w) => working(w, eng.id, run));
    for (const [file, result] of [
      ["AGENTS.md", "# AGENTS.md — how this app is built\n\nOne Endgame app: a .NET API that serves its own React front end, as one container."],
      [prefix === "change" ? "PROGRESS.md" : "docs/app.md", prefix === "change" ? "# Progress\n\n- [x] each part the app has, built and checked" : "# The app\n\nThe template's Notes example: a signed-in person keeps notes."],
      ["api/Program.cs", "var builder = WebApplication.CreateBuilder(args); …"],
    ] as const) {
      s.wait(400);
      cyc({ agent: "planner", employeeId: eng.id, taskType: "plan", credits: 0.031, tool: { name: "read_file", args: { path: file }, result, paths: [file] }, scope: projectPath });
    }
    s.wait(1200).event("plan.proposed", { agent: "planner", ...planEvent }, `${prefix}:plan`);
    s.effect((w) => setStage(w, projectPath, "planning", null));
    s.event("message", { kind: "agent.reply", agent: "planner", final: true, reply: `${items.length}-item plan: ${o.summary}` });
    // With the plan checkpoint on in checkpoints mode, nothing is built until the owner agrees it (BLD-04).
    s.ask((w, r) => {
      const on = setting(w, r.run.scope, "autonomy")?.value === "checkpoints" && setting(w, r.run.scope, "checkpoint.plan")?.value === "true";
      if (!on) return null;
      return { title: prefix === "change" ? "Accept this plan for the change?" : "Accept this plan?", detail: `${o.where} ${planAnnouncement(o)}`, onApprove: { kind: "continue" }, onDecline: "stops", key: planKey };
    }, `${prefix}:waiting-on-plan`);
    s.wait(300).effect((w, r) => {
      const asked = w.approvals.filter((a) => a.runId === r.run.id && a.key === planKey).pop();
      if (asked?.answer === "rejected") {
        const answered = [...r.events].reverse().find((e) => e.type === "approval.answered" && e.payload.approvalId === asked.id);
        const note = typeof answered?.payload.comment === "string" && answered.payload.comment.trim() ? ` Your note: "${answered.payload.comment.trim().slice(0, 300)}"` : "";
        stop(w, r, `You declined the plan, so nothing was ${prefix === "change" ? "changed" : "built"}.${note} “Try again” plans it afresh.`, `The owner rejected the plan.${note}`);
        return ["Run", "Tree", "Idea"];
      }
      append(w, r, "plan.accepted", { by: asked ? "owner" : "auto-mode", ...planEvent });
      append(w, r, "message", { from: "builder", title: "The plan", text: planAnnouncement(o), milestone: "planned" });
      return ["Run"];
    });
  }
  s.event("message", { data: { items: items.map((i) => ({ id: i.id, check: i.check, deliverable: i.detail })) }, kind: "workflow.step", step: "plan", agent: "workflow" });
  for (const id of o.carried) s.event("message", { data: { passed: true, carried: true }, kind: "workflow.step", step: `item:${id}`, agent: "workflow" });

  // The estimate, refined by the plan: in every autonomy mode a plan that would break the budget does not begin (RUN-09).
  const planCredits = typeof run.playback?.params.planEstimate === "number" ? run.playback.params.planEstimate : prefix === "change" ? 9 : 90;
  if (!o.planCarried) {
    // Said with the figure it replaces and why (`Estimator.AfterPlanning`): "about 10" becoming "about 15" with no word reads as a mistake.
    s.wait(200).event("estimate.made", { basis: `the starting figure for ${prefix} runs (fewer than 3 finished runs to learn from), scaled to a plan of ${items.length} items`, stage: "plan", source: "runner", credits: planCredits, samples: 0, reason: `Re-estimated after planning: ${items.length} part${items.length === 1 ? "" : "s"}.`, ...(o.previousCredits !== null ? { previousCredits: o.previousCredits } : {}) });
    s.effect((w, r) => {
      r.run.estimateCredits = planCredits;
      const room = headroomAt(w, r.run.scope);
      if (planCredits <= room) return ["Run"];
      append(w, r, "message", { from: "runner", title: "Waiting for budget", code: "estimate_over_budget", text: `The plan is estimated at ${planCredits} credits, more than the ${room} left, so building has not started. A top-up or a budget raise starts it again at once.`, estimate: planCredits, headroom: room });
      append(w, r, "run.paused", { by: "runner", reason: "estimate_over_budget" });
      return ["Run", "Tree"];
    }, `${prefix}:waiting-for-budget`);
    s.event("message", { data: { credits: planCredits }, kind: "workflow.step", step: "estimate.plan", agent: "workflow" });
  }
  s.effect((w) => {
    setStage(w, projectPath, "building", null);
    for (const i of items) {
      const id = uuidFor(`task:${run.run.id}:${i.id}`);
      if (!w.tasks.some((t) => t.id === id)) {
        const at = new Date().toISOString();
        const kept = o.carried.includes(i.id);
        w.tasks.unshift({ id, scope: projectPath, runId: run.run.id, parentTaskId: null, title: i.text, description: i.detail, status: kept ? "done" : "todo", holderRunId: null, holderEmployeeId: null, employeeId: kept ? eng.id : null, claimedAt: null, estimateCredits: 30, actualCredits: kept ? 0 : null, dependsOn: [], createdAt: at, updatedAt: at });
      }
    }
    return ["Tasks", "Tree"];
  });
  for (const i of items) s.event("task.created", { taskId: uuidFor(`task:${run.run.id}:${i.id}`), title: i.text });

  // Each part ---------------------------------------------------------------------------------
  let failed = false;
  o.items.forEach((item, index) => {
    if (failed || o.carried.includes(item.id)) return;
    const taskId = uuidFor(`task:${run.run.id}:${item.id}`);
    budgetStop(s, prefix, (w) => {
      const t = w.tasks.find((x) => x.id === taskId);
      if (t) t.status = "failed";
    });
    const files = item.keep ? [] : (item.detail.match(/[\w./-]+\.(cs|tsx?|md)/g)?.slice(0, 4) ?? ["web/src/App.tsx"]);
    if (!item.keep) {
      const builder = `builder-${item.id}-0`;
      s.wait(600).event("message", { kind: "agent.start", task: `Build this one feature of the plan, completely, then commit it.\n\nThe feature: [${item.id}] ${item.detail}\nIt will be checked by: ${item.check}`, agent: builder, taskType: "build" }, `${prefix}:part-${index + 1}`);
      s.event("task.claimed", { taskId, employeeId: eng.id, holder: eng.name, holderKind: "employee", summary: item.text });
      s.effect((w) => {
        const t = w.tasks.find((x) => x.id === taskId);
        if (t) Object.assign(t, { status: "in_progress", holderRunId: run.run.id, holderEmployeeId: eng.id, employeeId: eng.id, claimedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        working(w, eng.id, run);
        return ["Tasks"];
      });
      for (const f of files) {
        s.wait(500);
        cyc({ agent: builder, employeeId: eng.id, taskType: "build", credits: 0.024, tool: { name: "read_file", args: { path: f }, result: `    1\t// ${f}`, paths: [f] }, scope: projectPath });
        s.wait(400);
        cyc({ agent: builder, employeeId: eng.id, taskType: "build", credits: 0.041, tool: { name: "edit_file", args: { path: f }, result: `Edited ${f}.`, paths: [f] }, scope: projectPath, stage: "build" });
      }
      s.wait(500);
      cyc({ agent: builder, employeeId: eng.id, taskType: "build", credits: 0.036, tool: { name: "run", args: { command: "make test" }, result: "Vitest 17 passed · xUnit 14 passed\nexit code 0", command: "make test" }, scope: projectPath, stage: "build" });
      cyc({ agent: builder, employeeId: eng.id, taskType: "build", credits: 0.028, tool: { name: "git_commit", args: { message: `${item.id}: ${item.text.slice(0, 50)}` }, result: `Committed ${uuidFor(`${run.run.id}:${item.id}`).slice(0, 7)}.` }, scope: projectPath, stage: "build" });
      s.event("message", { kind: "agent.reply", agent: builder, final: true, reply: `Done — the ${item.id} item is built, verified and committed.` }, `${prefix}:part-${index + 1}-built`);
    } else {
      s.wait(600).event("task.claimed", { taskId, employeeId: qa.id, holder: qa.name, holderKind: "employee", summary: item.text }, `${prefix}:part-${index + 1}`);
      s.effect((w) => {
        const t = w.tasks.find((x) => x.id === taskId);
        if (t) Object.assign(t, { status: "in_progress", holderRunId: run.run.id, holderEmployeeId: qa.id, employeeId: qa.id, claimedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        return ["Tasks"];
      });
    }

    const evaluator = `evaluator-${item.id}-0`;
    const finishCheck = checkTask(s.wait(600), run, projectPath, qa, item, 0);
    s.event("message", { kind: "agent.start", task: item.keep ? "Evaluate the item now (round 0, built on build): nothing new was built for it; check again, in the running app, each part the app had before." : "Evaluate the item now (round 0, built on build).", agent: evaluator, taskType: "evaluate" });
    s.effect((w) => working(w, qa.id, run));
    s.wait(400);
    cyc({ agent: evaluator, employeeId: qa.id, taskType: "evaluate", credits: 0.05, tool: { name: "git_diff", args: {}, result: `${Math.max(1, files.length)} files changed` }, scope: projectPath });
    cyc({ agent: evaluator, employeeId: qa.id, taskType: "evaluate", credits: 0.06, tool: { name: "run", args: { command: "make test", timeout_seconds: 600 }, result: "exit code 0", command: "make test" }, scope: projectPath });
    const covered = item.covers.length;
    // The check "needs a look" (`BuildWorkflow.NeedsLook`): the checker found it working, code's own reading disagreed twice,
    // and the repair between found nothing to change, so it stops rather than going to another repair.
    const look = o.needsLook === item.id;
    const failsHere = (o.sentBack && o.sentBack.item === item.id) || (o.fail && index === o.items.length - 1) || look;
    if (failsHere) {
      const fault = o.sentBack?.item === item.id ? o.sentBack : { item: item.id, fault: "The check named in the plan does not pass.", evidence: "make test fails: 2 of 17 Vitest tests fail on the empty state." };
      // The requirement it was sent back for: the last it delivers, quoted with what the checker saw.
      const unmetId = item.covers[item.covers.length - 1] ?? null;
      const unmet = unmetId ? { id: unmetId, evidence: fault.evidence } : null;
      cyc({ agent: evaluator, employeeId: qa.id, taskType: "evaluate", credits: 0.07, tool: { name: "check_preview", args: { path: "" }, result: fault.evidence }, scope: projectPath });
      s.event("evaluation.failed", { item: item.id, text: item.text, tier: "build", round: 0, requirements: judged(o, item, unmet), failing: unmetId ? [`${unmetId}:not-met`] : ["item:faults"], faults: [fault.fault], evidence: fault.evidence, repairCharged: false, summary: `Sent back for repair, at no charge: ${item.text.replace(/\.$/, "")} (${Math.max(0, covered - 1)} of ${covered} of your requirements shown working in the running app).` }, `${prefix}:sent-back`);
      finishCheck(false);
      s.event("message", { data: { faults: [fault.fault], passed: false, evidence: fault.evidence }, kind: "workflow.step", step: `item:${item.id}:round:0`, agent: "workflow" });
      s.event("message", { kind: "agent.reply", agent: evaluator, final: true, reply: JSON.stringify({ passed: false, faults: [fault.fault] }) });
      s.event("message", { from: "evaluator", text: `${qa.name} sent part ${index + 1} back: ${fault.fault} It is being repaired on a stronger model, at no charge.`, title: "Sent back" });
      const repair = `builder-${item.id}-1`;
      s.wait(700).event("message", { kind: "agent.start", task: `Repair this item (round 1). The evaluator found: ${fault.fault}`, agent: repair, taskType: "build-t1" });
      const fixFile = files[0] ?? "api/Bookings/BookingsEndpoints.cs";
      for (let k = 0; k < 3; k += 1) {
        s.wait(500);
        cyc({ agent: repair, employeeId: eng.id, taskType: "build-t1", credits: 0.11, model: STRONG, billable: false, tool: { name: k === 2 ? "run" : "edit_file", args: k === 2 ? { command: "make test" } : { path: fixFile }, result: k === 2 ? "exit code 0" : "Edited.", paths: [fixFile], ...(k === 2 ? { command: "make test" } : {}) }, scope: projectPath });
      }
      s.event("message", { kind: "agent.reply", agent: repair, final: true, reply: `Repaired the ${item.id} item and committed it.` });
      s.effect((w) => {
        const nc = (w.notCharged[org] ??= { credits: 0, repairs: 0 });
        nc.repairs += 1;
        const tr = w.trackRecords.find((t) => t.employeeId === eng.id);
        if (tr) {
          tr.work.sentBack += 1;
          tr.repairsNotCharged.calls += 3;
          tr.repairsNotCharged.credits += 0.33;
        }
        return ["Credits", "Employee"];
      });
      if (o.fail || look) {
        s.wait(800);
        const finishRecheck = checkTask(s, run, projectPath, qa, item, 1);
        cyc({ agent: `evaluator-${item.id}-1`, employeeId: qa.id, taskType: "evaluate", credits: 0.06, tool: { name: "run", args: { command: "make test" }, result: "exit code 1" }, scope: projectPath });
        const what = item.text.replace(/\.$/, "");
        if (look) {
          const reading = "run of the page’s own tests";
          s.event("evaluation.failed", { item: item.id, text: item.text, tier: "build-t1", round: 1, requirements: judged(o, item, unmet && { ...unmet, evidence: "The checker found it working in the running app; the page's own tests still fail the same way." }), failing: unmetId ? [`${unmetId}:not-met`] : ["item:faults"], faults: [fault.fault], evidence: "The checker found it working in the running app; the page's own tests still fail the same way.", final: true, needsLook: true, trigger: { kind: "tests", tests: ["web/src/bookings/BookingPage.test.tsx > shows the waiting list"] }, summary: `Not sent back for repair: the check needs a look. The checker found it working, Endgame's own ${reading} disagreed twice, and the repair between found nothing in the app to change, so nothing in it was shown not to work: ${what}.` });
          finishRecheck(false, true, "Not sent for repair: the check needs a look");
          s.event("task.failed", { taskId, reason: `Stopped: the check needs a look. The checker found it working, Endgame's own ${reading} disagreed twice, and the repair between found nothing in the app to change, so it was not sent to another repair. ${what}.` });
          s.effect((w, r) => {
            const t = w.tasks.find((x) => x.id === taskId);
            if (t) t.status = "failed";
            setStage(w, projectPath, prefix === "change" ? "live" : "paused", prefix === "change" ? null : "The build stopped: a part's check needs a look.");
            stop(w, r, `"${what}" was stopped because the check needs a look: the checker who used the app found it working, Endgame’s own run of the page’s own tests disagreed twice, and the repair between found nothing in the app to change. Nothing in it was shown not to work, so it was not sent to another repair on a stronger model, and the app was not ${prefix === "change" ? "changed" : "published"}. Technical mode shows the calls the check read. Its work so far is saved and the repair was not charged; “Try again” carries on from it.`, `'${item.detail}' stopped before another repair round: the check needs a look.`);
            return ["Tasks", "Tree", "App", "Run", "Idea"];
          }, `${prefix}:failed`);
          failed = true;
          return;
        }
        s.event("evaluation.failed", { item: item.id, text: item.text, tier: "build-t1", round: 1, requirements: judged(o, item, unmet && { ...unmet, evidence: "The repair did not pass either: the same 2 tests fail." }), failing: unmetId ? [`${unmetId}:not-met`] : ["item:faults"], faults: [fault.fault], evidence: "The repair did not pass either: the same 2 tests fail.", final: true, summary: `Sent back for repair again, at no charge: ${item.text.replace(/\.$/, "")}.` });
        finishRecheck(false, true);
        s.event("task.failed", { taskId, reason: "Still did not work after 3 rounds of repair, each on a stronger model; the repairs were not charged." });
        s.effect((w, r) => {
          const t = w.tasks.find((x) => x.id === taskId);
          if (t) t.status = "failed";
          setStage(w, projectPath, prefix === "change" ? "live" : "paused", prefix === "change" ? null : "The build stopped: one part did not pass its check after a repair.");
          const a = appAt(w, appPath);
          if (a && prefix === "build") Object.assign(a, { status: "draft", running: "starting", health: "unknown", healthSummary: "Never published: the build did not succeed." });
          stop(w, r, `"${what}" still did not work after 3 rounds of repair, each on a stronger model, so the app was not ${prefix === "change" ? "changed" : "published"}. Its work so far is saved and the repairs were not charged; “Try again” carries on from it.`, `'${item.detail}' still failed its check after 3 repair rounds: ${fault.fault}`);
          return ["Tasks", "Tree", "App", "Run", "Idea"];
        }, `${prefix}:failed`);
        failed = true;
        return;
      }
      const finishRecheck = checkTask(s.wait(600), run, projectPath, qa, item, 1);
      s.event("message", { kind: "agent.start", task: "Evaluate the item now (round 1, built on build-t1).", agent: `evaluator-${item.id}-1`, taskType: "evaluate" });
      cyc({ agent: `evaluator-${item.id}-1`, employeeId: qa.id, taskType: "evaluate", credits: 0.06, tool: { name: "run", args: { command: "make test" }, result: "exit code 0" }, scope: projectPath });
      s.event("message", { kind: "agent.reply", agent: `evaluator-${item.id}-1`, final: true, reply: JSON.stringify({ passed: true }) });
      s.event("evaluation.passed", { item: item.id, text: item.text, tier: "build-t1", round: 1, requirements: judged(o, item, null), failing: [], faults: [], evidence: `Re-checked after the repair: ${fault.fault.replace(/\.$/, "")} no longer happens; make test and make lint pass.`, summary: `Checked and working: ${item.text.replace(/\.$/, "")} (${covered} of ${covered} of your requirements shown working in the running app).` }, `${prefix}:repaired`);
      finishRecheck(true);
    } else {
      s.wait(500);
      s.event("message", { kind: "agent.reply", agent: evaluator, final: true, reply: JSON.stringify({ passed: true }) });
      s.event("evaluation.passed", { item: item.id, text: item.text, tier: "build", round: 0, requirements: judged(o, item, null), failing: [], faults: [], evidence: `${item.check} — confirmed: make test and make lint exit 0.`, summary: `Checked and working: ${item.text.replace(/\.$/, "")} (${covered} of ${covered} of your requirements shown working in the running app).` });
      finishCheck(true);
    }
    s.event("message", { data: { passed: true }, kind: "workflow.step", step: `item:${item.id}`, agent: "workflow" });
    // The part's own task says what was built; its check task already said the check is finished (each task once, in its own words).
    s.event("task.done", { taskId, summary: item.keep ? `Still works after the change: ${item.text.replace(/\.$/, "")}.` : `Built and handed over: ${item.text.replace(/\.$/, "")}.` });
    s.effect((w) => {
      const t = w.tasks.find((x) => x.id === taskId);
      if (t) Object.assign(t, { status: "done", holderRunId: null, holderEmployeeId: null, actualCredits: 4.2, updatedAt: new Date().toISOString() });
      const tr = w.trackRecords.find((x) => x.employeeId === eng.id);
      if (tr && !item.keep) tr.work.accepted += 1;
      const q = w.trackRecords.find((x) => x.employeeId === qa.id);
      if (q) q.work.judged += 1;
      setStage(w, projectPath, index === o.items.length - 1 ? "evaluating" : "building", null);
      return ["Tasks", "Employee"];
    });
  });
  if (failed) return;

  // Security review ---------------------------------------------------------------------------
  s.wait(700).event("message", { kind: "agent.start", task: "Review the app now against your checklist, then reply with the JSON object.", agent: "security-reviewer-0", taskType: "evaluate" }, `${prefix}:security-review`);
  s.effect((w) => {
    setStage(w, projectPath, "reviewing", null);
    working(w, o.reviewerId, run);
  });
  for (const f of ["api/Program.cs", "api/Bookings/BookingsEndpoints.cs", "web/src/App.tsx"]) {
    s.wait(400);
    cyc({ agent: "security-reviewer-0", employeeId: o.reviewerId, taskType: "evaluate", credits: 0.045, tool: { name: "read_file", args: { path: f }, result: `    1\t// ${f}`, paths: [f] }, scope: projectPath });
  }
  const finding = o.finding;
  if (finding) {
    s.event("message", { kind: "agent.reply", agent: "security-reviewer-0", final: true, reply: JSON.stringify({ passed: false, findings: [finding] }) });
    s.event("message", { from: "security-reviewer", kind: "security.review", passed: false, findings: [finding] });
    s.event("message", { from: "security-reviewer", text: "The security review found 1 problem that would block publishing; it is being fixed now, at no charge.", title: "Found 1 problem that blocks publishing", milestone: "security:0" }, `${prefix}:security-finding`);
    s.effect((w) => {
      notify(w, { key: `security:${run.run.id}`, kind: "security.finding", severity: "urgent", title: "The security review found 1 problem", detail: `In "${run.run.title}". Publishing waits until they are fixed.`, scope: projectPath, subject: { kind: "run", id: run.run.id } });
    });
    s.wait(600).event("message", { kind: "agent.start", task: `The security review found problems that block publishing. Fix each one, verify with make lint and make test, and commit.\n\n${JSON.stringify([finding])}`, agent: "builder-security-repair" });
    for (let k = 0; k < 3; k += 1) {
      s.wait(500);
      cyc({ agent: "builder-security-repair", employeeId: eng.id, taskType: "build", credits: 0.09, billable: false, tool: { name: k === 2 ? "run" : "edit_file", args: k === 2 ? { command: "make test" } : { path: finding.file }, result: k === 2 ? "exit code 0" : `Edited ${finding.file}.`, paths: [finding.file] }, scope: projectPath });
    }
    s.event("message", { kind: "agent.reply", agent: "builder-security-repair", final: true, reply: "Fixed what the security review found, and committed it." });
    s.wait(700).event("message", { kind: "agent.start", task: "Review the app now against your checklist, then reply with the JSON object.", agent: "security-reviewer-1", taskType: "evaluate" });
    cyc({ agent: "security-reviewer-1", employeeId: o.reviewerId, taskType: "evaluate", credits: 0.05, tool: { name: "read_file", args: { path: finding.file }, result: "    94\t… b.Id == id && b.AddedById == user.Id …", paths: [finding.file] }, scope: projectPath });
  }
  s.event("message", { kind: "agent.reply", agent: finding ? "security-reviewer-1" : "security-reviewer-0", final: true, reply: JSON.stringify({ passed: true, findings: [] }) });
  s.event("message", { from: "security-reviewer", kind: "security.review", passed: true, findings: [] });
  s.event("message", { from: "security-reviewer", text: "The security review checked secrets, sign-in, data, model calls and outbound calls, and found nothing that blocks publishing.", title: "Nothing found that blocks publishing", milestone: finding ? "security:1" : "security:0" }, `${prefix}:security-passed`);

  // Publish -----------------------------------------------------------------------------------
  const commit = uuidFor(`commit:${run.run.id}:${appPath}`).replace(/-/g, "").slice(0, 40).padEnd(40, "0");
  const appId = appAt(world, appPath)?.id ?? uuidFor(`app:${appPath}`);
  s.wait(1500).event("message", { data: { image: `app-${appId}:${commit}`, state: "running", commit, started: true, visibility: prefix === "change" ? "unchanged" : "private" }, kind: "workflow.step", step: "publish", agent: "workflow" });
  s.effect((w) => {
    setStage(w, projectPath, "publishing", null);
    const a = appAt(w, appPath);
    if (a) Object.assign(a, { status: "running", running: a.runningSetting === "always-on" ? "always-on" : "awake", health: "healthy", healthSummary: prefix === "change" ? a.healthSummary : "Running; nothing measured yet.", version: commit, publishedAt: new Date().toISOString(), builtWith: currentVersions() });
    const versions = (w.versions[a?.id ?? appId] ??= []);
    for (const v of versions) Object.assign(v, { live: false, current: false });
    const at = new Date().toISOString();
    const author = { kind: "employee" as const, id: eng.id, name: eng.name };
    if (prefix === "change") {
      // The control plane lists only what was live (R2-4): the change's own steps and repairs stay on its run's branch.
      versions.unshift({ commit, message: o.versionMessage ?? o.summary, at, author, live: true, current: true, title: o.versionMessage ?? o.summary, runId: run.run.id });
    } else {
      versions.unshift({ commit, message: "Security fix: a member changes only their own books", at, author, live: true, current: true, title: run.run.title.replace(/^Build:\s*/, ""), runId: run.run.id });
    }
    return ["App", "Versions", "Tree"];
  });
  if (prefix === "change") {
    s.event("message", { from: "builder", text: `The new version of ${o.name} is running, with the change and everything it did before checked in the running app. Who may open it has not changed. Its history shows the change.`, title: "New version running", milestone: "published" }, "change:published");
  } else {
    s.event("message", { from: "builder", text: `${o.name} is built and running privately. Only you and the people you choose can open it until you make it public.`, title: "Running privately", milestone: "published" }, "build:published");
  }
  s.effect((w) => {
    setStage(w, projectPath, "live", null);
    for (const id of [eng.id, qa.id, o.reviewerId]) if (id) settle(w, id, run.run.id);
    // A build that published its app withdraws the stage hires it raised that nobody answered (real-stack 7 #3).
    if (prefix === "build") withdrawPassedHires(w, run.run.id, o.name);
    return ["Tree", "App", "Hire"];
  });
  s.wait(300).event("estimate.scored", { ratio: 0, modelCalls: 0, actualCredits: 0, expectedCredits: planCredits, nonBillableCredits: 0 });
  s.event("run.finished", { totals: {}, outcome: "succeeded", summary: prefix === "change" ? `${o.name} is changed and its new version is running.` : `${o.name} is built and running privately.` }, `${prefix}:finished`);
}

/**
 * What an earlier attempt agreed and finished, read from its own journal (`BuildWorkflow.CarryOverAsync`): the plan it agreed,
 * kept as it was, and the parts that passed their check — a part's "passed" step, or its passing judgement.
 */
function carriedFrom(world: World, retryOf: unknown): { planCarried: boolean; carried: string[]; plan: { summary: string; items: Part[]; requirements: { id: string; text: string }[] } | null; placed: Record<string, unknown> | null } {
  const earlier = typeof retryOf === "string" ? world.runs.find((r) => r.run.id === retryOf) : undefined;
  if (!earlier) return { planCarried: false, carried: [], plan: null, placed: null };
  const placement = earlier.events.find((e) => e.type === "message" && e.payload.kind === "workflow.step" && e.payload.step === "placement")?.payload.data;
  const placed = placement && typeof placement === "object" ? (placement as Record<string, unknown>) : null;
  const agreed = [...earlier.events].reverse().find((e) => e.type === "plan.accepted");
  if (!agreed) return { planCarried: false, carried: [], plan: null, placed };
  const stepped = earlier.events.filter((e) => e.type === "message" && e.payload.kind === "workflow.step" && /^item:[^:]+$/.test(String(e.payload.step ?? "")) && (e.payload.data as { passed?: unknown } | undefined)?.passed === true).map((e) => String(e.payload.step).slice(5));
  const judged = earlier.events.filter((e) => e.type === "evaluation.passed" && e.payload.needsLook !== true && typeof e.payload.item === "string").map((e) => String(e.payload.item));
  const raw = Array.isArray(agreed.payload.items) ? (agreed.payload.items as Record<string, unknown>[]) : [];
  const items: Part[] = raw.map((i) => ({ id: String(i.id ?? ""), text: String(i.text ?? ""), detail: String(i.detail ?? ""), check: String(i.check ?? ""), covers: Array.isArray(i.covers) ? i.covers.map(String) : [] }));
  const requirements = Array.isArray(agreed.payload.requirements) ? (agreed.payload.requirements as { id: string; text: string }[]) : [];
  const plan = items.length ? { summary: String(agreed.payload.summary ?? ""), items, requirements } : null;
  return { planCarried: true, carried: [...new Set([...stepped, ...judged])].filter((id) => items.length === 0 || items.some((i) => i.id === id)), plan, placed };
}

defineScript("build", (world, run) => {
  const p = run.playback?.params ?? {};
  const idea = world.ideas.find((i) => i.id === p.ideaId);
  const base: Story = storyFor(idea?.text ?? "", typeof p.story === "string" ? p.story : null);
  const org = orgOf(run.run.scope);
  // `BuildWorkflow.PlaceAsync`: the idea's own division if it was proposed to one, otherwise the verdict's proposed home;
  // a run that carries on from an earlier attempt is already placed. Read from the idea, never from the tree the run changes.
  const placement = ((idea?.verdict ?? {}) as { placement?: { division?: string; project?: string; name?: string } }).placement;
  const researchedAt = world.runs.find((r) => r.run.id === idea?.runId)?.run.scope ?? "";
  // Placement is said once, from the world before it: a division this run created is still new when its steps are rebuilt.
  // A try again carries on where the earlier attempt was placed (its journal), never placing the work a second time.
  const earlier = carriedFrom(world, p.retryOf);
  const placed = (run.events.find((e) => e.type === "message" && e.payload.kind === "workflow.step" && e.payload.step === "placement")?.payload.data ?? earlier.placed ?? undefined) as
    | { divisionCreated?: boolean; projectPath?: string; appPath?: string; name?: string; beside?: string | null }
    | undefined;
  const placedAt = placed?.projectPath ?? (run.run.scope.split("/").length >= 3 ? run.run.scope.split("/").slice(0, 3).join("/") : null);
  const divisionSlug = placedAt?.split("/")[1] ?? (researchedAt.split("/").length === 2 ? researchedAt.split("/")[1] : null) ?? placement?.division ?? base.division.slug;
  const divisionPath = `${org}/${divisionSlug}`;
  // A new idea is a new product (R9-1): a new project of its own, never one whose address the verdict's slug happens to
  // take; a taken address gets the next free one, and the owner hears whose project it sits beside.
  const free = placedAt ? { path: placedAt, beside: placed?.beside ?? null } : freeProject(world, divisionPath, placement?.project ?? base.project);
  const projectPath = free.path;
  const divisionName = node(world, divisionPath)?.name ?? (divisionSlug === base.division.slug ? base.division.name : divisionSlug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "));
  const story: Story = { ...base, name: placed?.name ?? (placedAt ? node(world, placedAt)?.name : undefined) ?? placement?.name ?? base.name, division: { slug: divisionSlug, name: divisionName } };
  const appPath = placed?.appPath ?? `${projectPath}/web`;
  const divisionExists = placed ? placed.divisionCreated !== true : !!node(world, divisionPath);
  const owner = run.events.find((e) => e.type === "message" && e.payload.from === "owner")?.payload ?? {};
  const changes = Array.isArray(owner.changes) ? owner.changes.filter((c): c is string => typeof c === "string" && c.trim().length > 0) : [];
  const { planCarried, carried } = earlier;
  const s = new Script();
  // Names nobody in the organisation goes by (`EmployeeNames`, v17: every project's engineer was the same person's name).
  const naming = takenNames(world, org, [`${projectPath}:engineer`, `${projectPath}:qa`, `${divisionPath}:lead`], run.run.id);
  const eng = { key: `${projectPath}:engineer`, name: freshName(naming, projectPath, ["Arlo", "Juniper", "Felix", "Rosa"]), role: "Software engineer" };
  const qa = { key: `${projectPath}:qa`, name: freshName(naming, projectPath, ["Bea", "Otto", "Nell", "Ivo"]), role: "QA engineer" };
  const lead = { key: `${divisionPath}:lead`, name: freshName(naming, divisionPath, ["Sol", "Maren", "Ezra"]), role: "Division lead" };
  const before = (role: string, key: string) => {
    const e = employeeAt(world, projectPath, role);
    return e && e.scope === projectPath && !(e.id === uuidFor(`employee:${key}`) && hiredBy(world, e.id, run.run.id)) ? e : undefined;
  };
  const hadEngineer = before("Software engineer", eng.key);
  const hadQa = before("QA engineer", qa.key);
  const engId = hadEngineer?.id ?? uuidFor(`employee:${eng.key}`);
  const qaId = hadQa?.id ?? uuidFor(`employee:${qa.key}`);
  const engName = world.employees.find((e) => e.id === engId)?.name ?? eng.name;
  const qaName = world.employees.find((e) => e.id === qaId)?.name ?? qa.name;

  if (!p.retryOf) {
    const startCredits = typeof p.startEstimate === "number" ? p.startEstimate : 120;
    begin(s, run, { estimate: { basis: "the starting figure for build runs (fewer than 3 finished runs to learn from)", stage: "start", source: "runner", credits: startCredits, samples: 0 }, gate: { expected: startCredits, prefix: "build" } });
  } else {
    begin(s, run, { gate: { expected: run.run.estimateCredits ?? 20, prefix: "build" } });
  }
  s.wait(200).event("message", { data: { autonomy: setting(world, projectPath, "autonomy")?.value ?? "auto", estimate: run.run.estimateCredits ?? 120, headroom: headroomAt(world, run.run.scope) }, kind: "workflow.step", step: "estimate.gate", agent: "workflow" });
  if (!p.retryOf) {
    s.wait(500).event("message", {
      from: "builder",
      text: whereItGoes({ name: story.name, division: story.division.name, divisionCreated: !divisionExists, beside: free.beside }),
      title: "Placed",
      milestone: "placed",
    });
  }
  s.effect((w) => {
    ensureNode(w, divisionPath, story.division.name);
    ensureNode(w, projectPath, story.name, { stage: "planning", ideaId: idea?.id ?? null });
    ensureNode(w, appPath, story.name);
    setStage(w, projectPath, "planning", null);
    if (!appAt(w, appPath)) newApp(w, appPath, story.name);
    const r = w.runs.find((x) => x.run.id === run.run.id);
    if (r) r.run.scope = projectPath;
    if (idea) {
      const i = w.ideas.find((x) => x.id === idea.id);
      if (i) i.scope = projectPath;
    }
    return ["Tree", "App", "Ontology"];
  }, "build:placed");
  if (!p.retryOf) {
    s.event("message", { data: { name: story.name, appId: uuidFor(`app:${appPath}`), appPath, division: divisionPath, divisionName: story.division.name, projectPath, projectName: story.name, beside: free.beside, divisionCreated: !divisionExists, newApp: true }, kind: "workflow.step", step: "placement", agent: "workflow" });
    const hires: { who: { key: string; name: string; role: string }; scope: string; limit: number; reason: string; step: string }[] = [];
    if (!divisionExists) hires.push({ who: lead, scope: divisionPath, limit: 100, reason: "A new division was created for this work, and every division has someone answerable for it.", step: `hire:division:${divisionPath}` });
    if (!hadEngineer) hires.push({ who: eng, scope: projectPath, limit: 1500, reason: `${story.name} is entering its build, and somebody must build and maintain it.`, step: `hire:stage:build:${projectPath}` });
    if (!hadQa) hires.push({ who: qa, scope: projectPath, limit: 600, reason: `${story.name} is entering evaluation, and the person who checks the work must not be the one who did it.`, step: `hire:stage:evaluate:${projectPath}` });
    for (const h of hires) {
      s.wait(400).event("message", { data: { name: h.who.name, role: h.who.role, status: "accepted", employeeId: uuidFor(`employee:${h.who.key}`) }, kind: "workflow.step", step: h.step, agent: "workflow" });
      s.effect((w) => {
        hireEmployee(w, { key: h.who.key, name: h.who.name, role: h.who.role, scope: h.scope, limit: h.limit, mandate: h.who.role === "Software engineer" ? `Build and maintain ${story.name}.` : h.who.role === "QA engineer" ? `Check ${story.name}'s work against its plan, sceptically, before it ships.` : `Answer for ${story.division.name}: its people, its budget and its work.`, reason: h.reason, trigger: h.step.startsWith("hire:division") ? "division" : "stage", runId: run.run.id });
      });
      s.event("message", { from: "runner", text: `${h.who.name} joins as ${roleWithArticle(h.who.role)}, at up to ${h.limit} credits a month: ${h.reason}`, title: `Hired ${h.who.name}`, milestone: h.step.replace(/^hire:/, "hired:") });
    }
  }
  s.mark("build:hired");
  const agreed = changes.length ? `\n\nAgreed after research, and part of what is built:\n${changes.map((c) => `- ${c}`).join("\n")}` : "";
  // The plan an earlier attempt agreed is the plan, kept as it was; otherwise the story's, with what was agreed after research.
  const requirements = earlier.plan ? earlier.plan.requirements : [...story.plan.requirements, ...changes.map((c, i) => ({ id: `C${i + 1}`, text: c }))];
  const items: Part[] = earlier.plan ? earlier.plan.items : story.plan.items.map((i, k) => (k === 0 && changes.length ? { ...i, covers: [...i.covers, ...changes.map((_c, n) => `C${n + 1}`)] } : i));
  pipeline(s, world, run, {
    prefix: "build",
    name: story.name,
    where: whereItGoes({ name: story.name, division: story.division.name, divisionCreated: !divisionExists, beside: free.beside }),
    projectPath,
    appPath,
    summary: earlier.plan?.summary || story.plan.summary,
    requirements,
    items,
    leftOut: earlier.plan ? [] : story.plan.leftOut,
    sentBack: story.sentBack,
    finding: story.finding,
    fail: p.fail === true,
    carried,
    planCarried,
    eng: { id: engId, name: engName },
    qa: { id: qaId, name: qaName },
    reviewerId: world.employees.find((e) => orgOf(e.scope) === org && e.standing === "security-reviewer")?.id ?? null,
    plannerTask: `Plan the app described below. It starts from the app kit's template (the Notes example), which it replaces.\n\nThe idea, word for word:\n${idea?.text ?? story.name}${agreed}`,
    versionMessage: null,
    previousCredits: p.retryOf ? (run.run.estimateCredits ?? null) : typeof p.startEstimate === "number" ? p.startEstimate : 120,
    needsLook: typeof p.needsLook === "string" ? p.needsLook : null,
  });
  return patchTotals(s, run);
});

/** The parts a built app already has, in plain words: what the factory recorded in its history. */
function earlierParts(world: World, appId: string): string[] {
  const parts = (world.versions[appId] ?? [])
    .filter((v) => v.author.kind !== "factory" && !/^(Repair|Restore|Security fix)/.test(v.message))
    .map((v) => v.message.replace(/\.$/, ""));
  return [...new Set(parts)].reverse().slice(0, 8);
}

/**
 * The change, as plan items: one for each thing the request asks for, as a planner splits a request that lists several
 * ("let members join a waitlist, see their place in it and leave it at any time" is three parts), in the owner's words.
 */
function changeItems(request: string): Part[] {
  const first = (request.split("\n")[0] ?? request).trim().replace(/\.$/, "");
  const lead = /^(let members|let people|members can|let them)\s+/i.exec(first)?.[0] ?? "";
  const asks = first
    .split(/,\s*(?:and\s+)?|;\s*|\s+and\s+(?=(?:see|get|leave|add|show|send|let|choose|pick|mark|cancel|change)\b)/i)
    .map((a) => a.trim())
    .filter((a) => a.split(/\s+/).length >= 3);
  if (asks.length < 2) return [changeItem(first, 1)];
  return asks.slice(0, 5).map((a, i) => changeItem(i === 0 || !lead ? a : `${lead}${a}`, i + 1));
}

/** One part of a change, built where the app keeps it. */
function changeItem(first: string, n: number): Part {
  const text = first.charAt(0).toUpperCase() + first.slice(1);
  return {
    id: `c${n}`,
    text: `${text.replace(/\.$/, "")}.`,
    detail: "api/Bookings/BookingsEndpoints.cs and api.tests/BookingsApiTests.cs for the rule; web/src/bookings/BookingPage.tsx and its Vitest tests for the screen; PROGRESS.md records it.",
    check: "make lint and make test pass; signed in, the change works in the running app as asked.",
    covers: [`C${n}`],
  };
}

// ---------------------------------------------------------------------------------------------
// A change to a built app: screened, planned from the request, built and checked, what worked
// before checked again, reviewed, and the new version published (`BuildWorkflow.ChangeAsync`)
// ---------------------------------------------------------------------------------------------

defineScript("change", (world, run) => {
  const p = run.playback?.params ?? {};
  const app = world.apps.find((a) => a.id === p.appId) ?? appAt(world, run.run.scope);
  const appPath = app?.path ?? run.run.scope;
  const projectPath = appPath.split("/").slice(0, 3).join("/");
  const name = node(world, projectPath)?.name ?? app?.name ?? "The app";
  const owner = run.events.find((e) => e.type === "message" && e.payload.from === "owner")?.payload ?? {};
  const request = String(owner.text ?? run.run.title.replace(/^Change: /, ""));
  const earlier = carriedFrom(world, p.retryOf);
  const { planCarried, carried } = earlier;
  const eng = employeeAt(world, projectPath, "Software engineer");
  const qa = employeeAt(world, projectPath, "QA engineer");
  const s = new Script();
  begin(s, run, { gate: { expected: run.run.estimateCredits ?? 10, prefix: "change" } });
  s.wait(200).event("message", { data: { autonomy: setting(world, appPath, "autonomy")?.value ?? "auto", estimate: run.run.estimateCredits, headroom: headroomAt(world, appPath) }, kind: "workflow.step", step: "estimate.gate", agent: "workflow" });
  if (!p.retryOf) {
    // The red-line screen: the same product, so research is not repeated, but a change is never built over a red line.
    s.wait(500).event("message", { kind: "agent.start", task: "Screen the change now and reply with the JSON object.", agent: "red-line-screen", taskType: "summary" });
    s.wait(300);
    cycle(s, run, { agent: "red-line-screen", employeeId: null, taskType: "summary", credits: 0.004 });
    const red = redLine(request);
    s.event("message", { kind: "agent.reply", agent: "red-line-screen", final: true, reply: JSON.stringify({ breached: !!red, line: red?.line ?? null, reasoning: red?.reasoning ?? "The change keeps the app doing what it is for, for the people it is for." }) });
    s.event("message", { data: { breached: !!red, line: red?.line ?? null, reasoning: red?.reasoning ?? "The change keeps the app doing what it is for, for the people it is for." }, kind: "workflow.step", step: "screen", agent: "workflow" }, "change:screened");
    if (red) {
      s.wait(300).effect((w, r) => {
        stop(w, r, `This change crosses a red line (${red.line}). FrostAura never builds it, and no one can overrule that, so nothing was changed.`, `The change crosses a red line (${red.line}); nothing was changed.`);
        return ["Run", "App", "Tree"];
      }, "change:red-line");
      return patchTotals(s, run);
    }
    s.event("message", { data: { name, division: projectPath.split("/").slice(0, 2).join("/"), divisionCreated: false, projectPath, appPath, appId: app?.id ?? null, existing: true }, kind: "workflow.step", step: "placement", agent: "workflow" });
  }
  const before = app ? earlierParts(world, app.id) : [];
  const kept = before.map((text, i) => ({ id: `k${i + 1}`, text: `${text}.` }));
  const items: Part[] = earlier.plan ? earlier.plan.items.map((i) => (i.id === "keep" ? { ...i, keep: true } : i)) : changeItems(request);
  if (kept.length && !earlier.plan) {
    items.push({ id: "keep", text: "Everything the app did before still works", detail: "No new work: the app as changed is checked again against each part it already had.", check: "Each part the app had before is shown working in the running app, signed in, with the app's own tests passing.", covers: kept.map((k) => k.id), keep: true });
  }
  pipeline(s, world, run, {
    prefix: "change",
    name,
    where: `This changes ${name}, the app already built and running in ${node(world, projectPath.split("/").slice(0, 2).join("/"))?.name ?? "its division"}. Nothing else is touched.`,
    projectPath,
    appPath,
    summary: `A change to ${name}: ${request.split("\n")[0]?.replace(/\.$/, "")}, built and checked in the running app, then everything ${name} did before checked again`,
    requirements: [...items.map((it, i) => ({ id: `C${i + 1}`, text: items.length === 1 ? request : it.text })), ...kept],
    items,
    leftOut: [],
    sentBack: p.clean === true || !kept.length ? null : { item: "keep", fault: "League block bookings no longer hold their four courts: the change frees a league's courts as if they were single bookings.", evidence: "Signed in as a league captain in the preview, a two-hour block on four courts was booked; after the change one of its courts showed as free to members." },
    finding: null,
    fail: p.fail === true,
    carried,
    planCarried,
    eng: { id: eng?.id ?? uuidFor(`employee:${projectPath}:engineer`), name: eng?.name ?? "The engineer" },
    qa: { id: qa?.id ?? uuidFor(`employee:${projectPath}:qa`), name: qa?.name ?? "The checker" },
    reviewerId: world.employees.find((e) => orgOf(e.scope) === orgOf(appPath) && e.standing === "security-reviewer")?.id ?? null,
    plannerTask: `Plan a change to ${name}, an app that is already built and running. PROGRESS.md lists what it does now, part by part. Change only what the request asks for, and keep everything it does now working; a change is usually one to three items.\n\nThe change, word for word:\n${request}`,
    versionMessage: request.split("\n")[0]?.replace(/\.$/, "") ?? null,
    previousCredits: (run.events.find((e) => e.type === "estimate.made" && typeof e.payload.credits === "number")?.payload.credits as number | undefined) ?? run.run.estimateCredits ?? null,
    needsLook: typeof p.needsLook === "string" ? p.needsLook : null,
  });
  return patchTotals(s, run);
});

/** The change-screen's answer: the same red lines research screens every idea against. */
function redLine(text: string) {
  const t = text.toLowerCase();
  if (/(track|follow|monitor|watch|locat|record).{0,40}(staff|employee|worker|member|people|phone|where)|surveil|spy on/.test(t)) return { line: "surveillance", reasoning: "It would follow people without their meaningful consent, which is surveillance tooling." };
  if (/gambl|betting|casino|wager/.test(t)) return { line: "tobacco-gambling-finance", reasoning: "It would turn the app into exploitative gambling." };
  if (/payday|loan shark/.test(t)) return { line: "tobacco-gambling-finance", reasoning: "It is predatory finance." };
  if (/weapon|munition/.test(t)) return { line: "weapons", reasoning: "It would serve a weapon against civilians." };
  return null;
}

/** The demo's pool of names for the people the factory hires (the real one is `EmployeeNames.Pool`). */
export const NAME_POOL = [
  "Arlo", "Juniper", "Felix", "Rosa", "Bea", "Otto", "Nell", "Ivo", "Sol", "Maren", "Ezra", "Priya", "Jonas", "Amara", "Leni", "Rafael", "Saoirse",
  "Tariq", "Elin", "Bruno", "Yara", "Kofi", "Dario", "Hana", "Lucas", "Zofia", "Emeka", "Ilse", "Anouk", "Bilal", "Clio", "Desmond", "Esme",
  "Farid", "Greta", "Hugo", "Isla", "Jasper", "Kaia", "Leon", "Mira", "Niko", "Orla", "Pavel", "Quinn", "Rhea", "Soren", "Talia", "Vera",
] as const;

/**
 * Every name in use in the organisation — its people on the payroll and its open proposals — except the people this run
 * itself hires (their keys) and proposes, so a script read again mid-run names them as it did the first time.
 */
export function takenNames(world: World, org: string, ownKeys: string[], runId: string | null = null): Set<string> {
  const own = new Set(ownKeys.map((k) => uuidFor(`employee:${k}`)));
  const inOrg = (scope: string) => scope === org || scope.startsWith(`${org}/`);
  const taken = new Set<string>();
  for (const e of world.employees) if (inOrg(e.scope) && e.status !== "released" && !own.has(e.id)) taken.add(e.name.trim().toLowerCase());
  for (const h of world.hires) if (inOrg(h.scope) && h.status === "proposed" && (runId === null || h.raisedByRunId !== runId)) taken.add(h.name.trim().toLowerCase());
  return taken;
}

/**
 * A name nobody in `taken` goes by: the role's usual names first, from a place the seed picks (so the same world always gives
 * the same name), then the rest of the pool, then a pool name with a number once every one is taken. The name given is added
 * to `taken`.
 */
export function freshName(taken: Set<string>, seed: string, usual: readonly string[] = []): string {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const order = [...usual.map((_, i) => usual[(h + i) % usual.length] ?? ""), ...NAME_POOL.map((_, i) => NAME_POOL[(h + i) % NAME_POOL.length] ?? "")].filter((n) => n);
  for (let round = 1; ; round++) {
    for (const base of order) {
      const name = round === 1 ? base : `${base} ${round}`;
      if (!taken.has(name.toLowerCase())) {
        taken.add(name.toLowerCase());
        return name;
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// A conversation turn: a streamed reply, and proposals that raise an approval in the dock
// ---------------------------------------------------------------------------------------------

/** What approving a setting does, in the screens' own words (`AdjustSettingTool.ApprovalTitle`). */
function settingTitle(key: string, value: string): string {
  const on = value === "true";
  switch (key) {
    case "autonomy":
      return value === "checkpoints" ? "Stop for your sign-off at checkpoints here?" : "Switch here to auto-mode?";
    case "checkpoint.start":
      return `Turn ${on ? "on" : "off"} the “Before work starts” checkpoint here?`;
    case "checkpoint.plan":
      return `Turn ${on ? "on" : "off"} the “Before the plan is carried out” checkpoint here?`;
    case "checkpoint.hire":
      return `Turn ${on ? "on" : "off"} the “Before anyone is hired” checkpoint here?`;
    case "sleep.mode":
      return value === "always_on" ? "Keep the apps here always on?" : "Let the apps here sleep when nobody is using them?";
    case "sleep.idle_minutes":
      return `Let the apps here sleep after ${value} minutes without a visitor?`;
    case "workforce.idle_days":
      return `Flag employees here who have had no work for ${value} days?`;
    default:
      return "Change a setting here?";
  }
}

/** The setting a request names, and the value it asks for; null when it names none an agent may change. */
function settingAsked(lower: string): { key: string; value: string } | null {
  if (/always[- ]on|keep (the )?apps? awake/.test(lower)) return { key: "sleep.mode", value: "always_on" };
  const minutes = /sleep after (\d+)/.exec(lower);
  if (minutes) return { key: "sleep.idle_minutes", value: minutes[1] ?? "30" };
  const days = /idle .*?(\d+) days|(\d+) days/.exec(lower);
  if (/idle|no work/.test(lower) && days) return { key: "workforce.idle_days", value: days[1] ?? days[2] ?? "14" };
  const off = /\b(off|stop asking|no longer)\b/.test(lower);
  if (/plan checkpoint|checkpoint .*plan|agree the plan/.test(lower)) return { key: "checkpoint.plan", value: off ? "false" : "true" };
  if (/start checkpoint|before work starts/.test(lower)) return { key: "checkpoint.start", value: off ? "false" : "true" };
  if (/hire checkpoint|before anyone is hired/.test(lower)) return { key: "checkpoint.hire", value: off ? "false" : "true" };
  if (/auto[- ]?mode/.test(lower)) return { key: "autonomy", value: "auto" };
  if (/checkpoint/.test(lower)) return { key: "autonomy", value: "checkpoints" };
  return null;
}

defineScript("conversation", (world, run) => {
  const p = run.playback?.params ?? {};
  const text = String(p.text ?? "");
  const scope = run.run.scope;
  const s = new Script();
  const who = typeof p.employeeId === "string" ? world.employees.find((e) => e.id === p.employeeId) : undefined;
  const from: Record<string, string> = who ? { from: "assistant", by: who.name, employeeId: who.id } : { from: "assistant" };
  // An employee answers as itself; otherwise Endgame's own assistant does (TALK-05).
  const said = (paragraphs: string[]) => say(s, from, paragraphs);
  begin(s, run);
  s.wait(500);
  // The model call is refused for budget: the conversation says so itself, with the way to more credits (TALK-15).
  s.effect((w, r) => {
    if (headroomAt(w, r.run.scope) >= 0.5) return;
    r.run.budgetExhausted = true;
    append(w, r, "message", { from: "runner", code: "budget_exhausted", title: "No reply: the budget ran out", text: "The credit budget ran out before a reply could be written, so nothing was answered and nothing more was charged. Top up or raise the budget, then ask again." });
    append(w, r, "run.finished", { outcome: "failed", reason: "budget_exhausted", summary: "The credit budget ran out, so the work stopped. Top up or raise the budget, then try it again; what was finished is kept.", totals: { credits: 0, modelCalls: 0, nonBillableCredits: 0 } });
    return ["Run", "Conversation"];
  }, "conversation:budget-stopped");
  cycle(s, run, { agent: "conversation", employeeId: who?.id ?? null, taskType: who?.jobDescription.modelTier ?? "chat", credits: 0.012, tool: { name: "read_organisation", args: { scope, what: "contents" }, result: contentsRead(world, scope) } });
  s.wait(400);
  cycle(s, run, { agent: "conversation", employeeId: who?.id ?? null, taskType: who?.jobDescription.modelTier ?? "chat", credits: 0.018 });
  s.mark("conversation:thinking");
  const lower = text.toLowerCase();
  // Files sent with the message are read first: the reply says what it took from each (ARCH-012).
  const files = String(p.files ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name = "", kind = "", pages = ""] = line.split("|");
      return { name, kind, pages };
    });
  if (files.length > 0) said([filesRead(files)]);
  // "Answer only": nothing is asked to start, change or try again, whatever the message says (`narrow.answerOnly`).
  const answerOnly = p.answerOnly === true;
  const asked = answerOnly ? null : settingAsked(lower);
  const atApp = !!appAt(world, scope);
  const retryAsk = !answerOnly && /\b(try (it |that |this )?again|try the .* again|retry|start .* again)\b/.test(lower);
  const changeAsk = !answerOnly && !retryAsk && !asked && (atApp || /\b(change|update)\b.*\bapp\b/.test(lower)) && /(let |add |change |make |should |show |allow |remove |cancel|rename|update )/.test(lower);
  const ideaAsk = !answerOnly && !retryAsk && !asked && !changeAsk && /(idea|build|make (us |me )?an? |could we|new app|we need an? |start researching)/.test(lower);
  // What approving said, once it is answered: what it started, or the control plane's refusal of it, or the owner's no.
  const afterAnswer = (words: { started: string; declined: string; refused: (why: string) => string }) => {
    s.wait(900).effect((w, r) => {
      const a = w.approvals.filter((x) => x.runId === r.run.id).pop();
      if (!a || a.answer === null || a.answer === "expired") return;
      const outcome = a.outcome;
      const line = a.answer === "rejected" ? words.declined : outcome && "refused" in outcome ? words.refused(outcome.refused) : words.started;
      append(w, r, "message", { ...from, text: line });
      return ["Run", "Conversation"];
    });
  };
  // `ApprovalWording.Quote`: the owner's own words this turn, in quotes; the model's only when the owner wrote none.
  const ownerWords = (model: string) => quotedWords(text.trim() ? text : model, 140);
  if (retryAsk) {
    // `read_organisation 'runs'`: the stopped work beneath the scope that can still be tried again (`ReadModels.CanTryAgainAsync`).
    // Once asked, the work it named stays the work, whatever happens to it meanwhile: the steps are rebuilt from the world.
    const named = world.approvals.find((a) => a.runId === run.run.id && a.onApprove.kind === "try-again")?.onApprove;
    const stopped = named?.kind === "try-again" ? runRecord(world, named.runId) : world.runs.filter((r) => (r.run.scope === scope || r.run.scope.startsWith(`${scope}/`)) && canTryAgain(world, r)).pop();
    if (!stopped) said([`Nothing in ${node(world, scope)?.name ?? scope} has stopped that can be tried again: every piece of work here finished, is still under way, or was already tried again.`]);
    else {
      const short = shortTitle(stopped.run.title);
      said([`“${short}” stopped before it finished. Trying it again carries on from where it stopped, with its estimate shown first; it needs your yes.`]);
      s.approval({ title: short ? `${tryAgainLead(stopped)}: “${short}”` : tryAgainLead(stopped), detail: "Approving starts it again as new work, its estimate shown first, keeping what was already built and agreed. If you decline, nothing is started.", technical: `try_again: ${stopped.run.id}. No rule allows try_again here. Checkpoint: try_again.`, onApprove: { kind: "try-again", runId: stopped.run.id, scope }, onDecline: "continues" }, "conversation:approval");
      afterAnswer({ started: "It has started again, carrying on from where it stopped; its estimate is the first thing in its own work.", declined: "Understood — I have not started it again. Say the word if you change your mind.", refused: (why) => `I could not start it again: ${why}` });
    }
  } else if (changeAsk) {
    const request = text.replace(/^(please|can you|could you|could we)\s+/i, "").trim();
    const target = atApp ? scope : (world.apps.find((a) => a.path.startsWith(`${scope}/`) && lower.includes(a.name.toLowerCase()))?.path ?? scope);
    const name = appAt(world, target)?.name ?? node(world, target)?.name ?? "the app";
    said([`I can ask Endgame’s builders to change ${appAt(world, target)?.name ?? "the app"}: a plan for it first, then each part built and checked in the running app, and everything it does now checked again before the new version goes out. It needs your yes.`]);
    // `ChangeAppTool.ApprovalTitle`: the app by its name, the owner's own words quoted, no "?" after them (`AgentLoop.Question`).
    s.approval({ title: `Change ${name}: ${ownerWords(request)}`, detail: `Approving starts this change to ${name}: its estimate is shown first, then a plan, the change built and checked in the running app, and a new version. If you decline, nothing changes.`, technical: `change_app: ${target}: ${request}. No rule allows change_app here. Checkpoint: change_app.`, onApprove: { kind: "change-app", scope: target, request }, onDecline: "continues" }, "conversation:approval");
    afterAnswer({ started: "The change has started. Its estimate is shown first in its own work, then the plan, each part as it is built and checked, and the new version.", declined: "Understood — I have not asked for the change. Nothing about the app has changed.", refused: (why) => `The change could not be started: ${why} Nothing about the app has changed.` });
  } else if (ideaAsk) {
    const ideaText = text.replace(/^(please|can you|could you|could we|let'?s)\s+/i, "").replace(/^(start researching|build|make|start)\s+(us\s+|me\s+)?/i, "");
    said(["That sounds worth looking into. Before anything is built, research checks who already does it, what they leave undone and whether people would pay.", "I have asked to start researching it; it needs your yes first."]);
    s.approval(
      {
        title: `Start researching an idea: ${ownerWords(ideaText)}`,
        detail: "Approving starts research on this idea, its estimate shown first; the verdict comes back to you to decide on. If you decline, nothing is started.",
        technical: `start_idea: ${ideaText}. No rule allows start_idea here. Checkpoint: start_idea.`,
        onApprove: { kind: "start-idea", text: ideaText.charAt(0).toUpperCase() + ideaText.slice(1), scope: scope.split("/").slice(0, 2).join("/") },
        onDecline: "continues",
      },
      "conversation:approval",
    );
    afterAnswer({ started: "Research has started. You will see it on the org chart, and the verdict will wait for you there.", declined: "Understood — I have not started it. Say the word if you change your mind.", refused: (why) => `The research could not be started: ${why}` });
  } else if (asked) {
    said([`I can change that for ${node(world, scope)?.name ?? scope}. A setting changes only with your yes, and applies here and to everything beneath it that does not set its own.`]);
    s.approval({ title: settingTitle(asked.key, asked.value), detail: `Approving makes this change now: ${settingDone(asked.key, asked.value, node(world, scope)?.name ?? "here")} If you decline, nothing changes.`, technical: `adjust_setting: ${asked.key}=${asked.value}. No rule allows adjust_setting here. Checkpoint: adjust_setting.`, onApprove: { kind: "setting", key: asked.key, value: asked.value, scope }, onDecline: "continues" }, "conversation:approval");
    afterAnswer({ started: "Done. The change applies here and to everything beneath it that does not set its own.", declined: "Left as it was.", refused: (why) => `It could not be changed: ${why}` });
  } else if (text.trim() || files.length === 0) {
    said(answer(world, scope, lower, who));
  }
  s.wait(300).event("run.finished", { totals: {}, outcome: "succeeded", summary: "Replied." }, "conversation:replied");
  return patchTotals(s, run);
});

/** `SettingWords.Describe`'s second half: what is true once the setting is changed, naming the place. */
function settingDone(key: string, value: string, place: string): string {
  const on = value === "true";
  switch (key) {
    case "autonomy":
      return value === "checkpoints" ? `${place} now stops for your sign-off at the checkpoints that are on.` : `${place} now works in auto-mode.`;
    case "checkpoint.start":
      return `The “Before work starts” checkpoint is now ${on ? "on" : "off"} in ${place}.`;
    case "checkpoint.plan":
      return `The “Before the plan is carried out” checkpoint is now ${on ? "on" : "off"} in ${place}.`;
    case "checkpoint.hire":
      return `The “Before anyone is hired” checkpoint is now ${on ? "on" : "off"} in ${place}.`;
    case "sleep.mode":
      return value === "always_on" ? `Apps in ${place} now stay on, even when nobody is using them.` : `Apps in ${place} now sleep when nobody is using them.`;
    case "sleep.idle_minutes":
      return `Apps in ${place} now sleep after ${value} idle minutes.`;
    case "workforce.idle_days":
      return `Employees in ${place} who have had no work for ${value} days are now flagged.`;
    default:
      return "The setting is changed.";
  }
}

/** `ApprovalWording.ShortTitle`: a run's title without the factory's leading word, a dangling "..." dropped, cut at a word at 80. */
export function shortTitle(title: string): string {
  let t = oneLine(title).replace(/^(Build|Change|Research): /, "");
  if (t.endsWith("...")) t = t.slice(0, -3).trimEnd();
  return clampWords(t, 80);
}

/** `ApprovalWording.TryAgainLead`, from the stopped run's kind. */
function tryAgainLead(r: DemoRun): string {
  if (r.run.kind === "build") return "Try the build again";
  if (r.run.kind === "research") return "Try the research again";
  if (r.run.kind === "task") return "Try the change again";
  return "Try again";
}

/** What `read_organisation 'contents'` returns: every division, project and app beneath the scope, each with its id. */
function contentsRead(world: World, scope: string): string {
  const under = (path: string, level: string) => world.nodes.filter((n) => n.level === level && n.path.startsWith(`${path}/`) && n.path.split("/").length === path.split("/").length + 1);
  const app = (path: string) => world.apps.filter((a) => a.path.startsWith(`${path}/`)).map((a) => ({ id: a.id, name: a.name, path: a.path, state: a.running === "paused" ? "paused" : a.health === "down" ? "down" : a.publishedAt ? (a.running === "asleep" ? "sleeping" : "live") : "not-built" }));
  const level = scope.split("/").length;
  const divisions = level === 1 ? under(scope, "division") : [];
  const view = {
    scope,
    name: node(world, scope)?.name ?? scope,
    divisions: divisions.map((d) => ({ id: d.id, name: d.name, path: d.path, projects: under(d.path, "project").map((p) => ({ id: p.id, name: p.name, path: p.path, apps: app(p.path) })) })),
    ...(level === 1 ? {} : { apps: app(scope) }),
  };
  return JSON.stringify(view);
}

/** `ApprovalDetail.For`: why an approval asked, in the owner's words; the tool line goes in `technical`. */
const RULES_ASK = "Your rules for this stage ask for your sign-off before this is done. If you decline, it is not done and the work carries on without it.";

/** What the reply says it read, file by file: a PDF by its pages, a picture as looked at, text as read. */
function filesRead(files: { name: string; kind: string; pages: string }[]): string {
  const each = files.map((f) => (f.kind === "pdf" ? `**${f.name}** (${f.pages || "1"} ${f.pages === "1" ? "page" : "pages"})` : f.kind === "image" ? `the picture **${f.name}**` : `**${f.name}**`));
  const list = each.length === 1 ? each[0] : `${each.slice(0, -1).join(", ")} and ${each[each.length - 1]}`;
  return `I read ${list}. What follows takes ${files.length === 1 ? "it" : "them"} into account.`;
}

/** A reply, streamed sentence by sentence as separate messages. */
function say(s: Script, from: Record<string, string>, paragraphs: string[]) {
  for (const para of paragraphs) {
    s.wait(900 + Math.min(1800, para.length * 12));
    s.event("message", { ...from, text: para });
  }
}

function answer(world: World, scope: string, q: string, who: Employee | undefined): string[] {
  const n = node(world, scope);
  const name = n?.name ?? scope;
  if (/(make .* public|go public|rename|create a (division|project)|set a budget|budget to|secret|hire )/.test(q)) {
    return ["I cannot do that from here: I can read what is going on, start researching an idea, ask for a change to an app, try stopped work again and change a few settings, each with your yes.", "Making an app public, budgets, secrets, hiring and the shape of the tree are done by a person on their own screens."];
  }
  if (who && /(who are you|what do you do|your job|remember|what do you know)/.test(q)) {
    // What it remembers about what was asked, first: its curated memory is its context (TALK-05).
    const words = q.split(/[^a-z]+/).filter((w) => w.length > 3).map((w) => w.replace(/s$/, ""));
    const mine = world.memory.filter((m) => m.employeeId === who.id && !m.archived);
    const about = mine.filter((m) => words.some((w) => `${m.title} ${m.body}`.toLowerCase().includes(w)));
    const memory = (about.length ? about : mine).slice(0, 2);
    return [`I'm ${who.name}, the ${who.role.toLowerCase()} for ${name}. ${who.jobDescription.mandate}`, memory.length ? `What I keep in mind: ${memory.map((m) => m.body).join(" ")}` : "Ask me about my work, or tell me what to change."];
  }
  const rich = richAnswer(world, scope, q, who);
  if (rich) return rich;
  if (/spen|cost|credit|money|budget/.test(q)) {
    const sp = spentBelow(world, scope);
    return [`${name} has spent ${Math.round(sp.ai + sp.hosting)} credits this month: ${Math.round(sp.ai)} on work by the workforce and ${Math.round(sp.hosting)} on keeping apps running.`, "The credits page breaks it down by division, project and app, with the caps set on each."];
  }
  if (/who|working|doing|busy/.test(q)) {
    const busy = world.employees.filter((e) => e.status === "working" && e.scope.startsWith(scope.split("/")[0] ?? scope));
    if (busy.length === 0) return ["Nobody is working right now; everyone is between pieces of work."];
    return [busy.map((e) => `${e.name === "Contractor" ? "A research contractor" : e.name} (${e.role.toLowerCase()}) is working on "${e.currentRun?.title ?? "a piece of work"}".`).join(" ")];
  }
  if (/app|health|running|down|crash/.test(q)) {
    const apps = world.apps.filter((a) => a.path.startsWith(scope));
    const bad = apps.filter((a) => a.health === "down" || a.running === "paused");
    return [`${apps.length} ${apps.length === 1 ? "app is" : "apps are"} under ${name}.`, bad.length ? `${bad.map((a) => `${a.name} is ${a.health === "down" ? "down" : "paused"}`).join("; ")}. Each app's page says why and what restores it.` : "All of them are healthy."];
  }
  if (who) return [`I'm ${who.name}, the ${who.role.toLowerCase()} for ${name}. ${who.jobDescription.mandate}`, "Ask me about my work, or tell me what to change."];
  return [`Here is ${name} at a glance: ${world.nodes.filter((x) => x.path.startsWith(`${scope}/`) && x.level === "project").length} projects and ${world.apps.filter((a) => a.path.startsWith(scope)).length} apps.`, "Ask me what anyone is working on, what it has cost, or describe an idea and I'll ask to start researching it."];
}

/**
 * Replies drawn as rich Markdown where it helps (`Prompts/conversation.md`): a heading for a long answer in parts, lists, a
 * table to compare, fenced code with its language for a config, bold, and links to apps, employees, work and ideas by id
 * (`/apps/{id}`, `/employees/{id}`, `/runs/{id}`, `/ideas/{id}`), which the console draws as chips. Null for a question none
 * of these fits, which is answered in plain sentences.
 */
function richAnswer(world: World, scope: string, q: string, who: Employee | undefined): string[] | null {
  const name = node(world, scope)?.name ?? scope;
  const apps = world.apps.filter((a) => a.path === scope || a.path.startsWith(`${scope}/`));
  const appChip = (a: { id: string; name: string }) => `[${a.name}](/apps/${a.id})`;
  const people = world.employees.filter((e) => e.kind === "employee" && e.status !== "released" && (e.scope === scope || e.scope.startsWith(`${scope}/`) || scope.startsWith(`${e.scope}/`)));
  const personChip = (e: Employee) => `[${e.name}](/employees/${e.id})`;
  // The console's one precision rule for credits (real-stack R8 #5): a reply says the figure the screen beside it shows.
  const credits = (n: number) => formatNumber(n);
  const builtLast = (path: string) => world.runs.filter((r) => r.run.kind === "build" && r.run.status === "finished" && (r.run.scope === path || path.startsWith(`${r.run.scope}/`) || r.run.scope.startsWith(`${path}/`))).pop();

  // What each app cost: a table.
  if (/\b(compare|each app|every app|per app|app by app|by app|all the apps|which app)\b/.test(q) && /spen|cost|credit|money|expensive/.test(q)) {
    if (apps.length === 0) return null;
    const rows = apps
      .map((a) => ({ a, sp: spentBelow(world, a.path) }))
      .sort((x, y) => y.sp.ai + y.sp.hosting - (x.sp.ai + x.sp.hosting));
    const table = ["| App | Work | Keeping it running | This month |", "| --- | ---: | ---: | ---: |", ...rows.map(({ a, sp }) => `| ${appChip(a)} | ${credits(sp.ai)} | ${credits(sp.hosting)} | **${credits(sp.ai + sp.hosting)}** |`)].join("\n");
    const top = rows[0];
    const total = rows.reduce((n, r) => n + r.sp.ai + r.sp.hosting, 0);
    return [
      `Here is what each app under ${name} has cost this month, in credits:`,
      table,
      top ? `**${top.a.name}** cost the most, ${credits(top.sp.ai + top.sp.hosting)} of the ${credits(total)} in all. The credits page breaks each figure down further.` : "",
    ].filter(Boolean);
  }

  // The whole picture: a long answer in parts, with headings, lists and chips.
  if (/\b(full picture|everything|at a glance|overview|sum (it |this )?up|summar[iy])/.test(q)) {
    const live = apps.filter((a) => a.publishedAt && a.health !== "down" && a.running !== "paused");
    const trouble = apps.filter((a) => a.health === "down" || a.running === "paused");
    // Verdicts wait at the organisation, or where the idea was placed.
    const ideas = world.ideas.filter((i) => i.status === "verdict" && (i.scope ? i.scope === scope || i.scope.startsWith(`${scope}/`) : scope.split("/").length === 1));
    const working = world.runs.filter((r) => (r.run.scope === scope || r.run.scope.startsWith(`${scope}/`)) && (r.run.status === "running" || r.run.status === "waiting" || r.run.status === "queued") && r.run.kind !== "conversation");
    const sp = spentBelow(world, scope);
    return [
      `## ${name} at a glance`,
      `${name} runs **${apps.length} ${apps.length === 1 ? "app" : "apps"}**, ${live.length} of them live, and has spent **${credits(sp.ai + sp.hosting)} credits** this month.`,
      `### Apps\n${apps.map((a) => `- ${appChip(a)} — ${a.health === "down" ? "**down**: it crashed, and its last good version can be restored" : a.running === "paused" ? "**paused**: a budget above it is spent" : !a.publishedAt ? "not built yet" : a.running === "asleep" ? "live, asleep until someone opens it" : "live and healthy"}`).join("\n")}`,
      people.length ? `### Who works here\n${people.slice(0, 6).map((e) => `- ${personChip(e)}, ${e.role.toLowerCase()}${e.status === "working" ? ", working now" : ""}`).join("\n")}` : "",
      `### What is under way\n${working.length ? working.map((r) => `- [${r.run.kind === "research" ? "the research" : r.run.kind === "build" ? "the build" : "the change"}](/runs/${r.run.id}): ${shortTitle(r.run.title)}`).join("\n") : "- Nothing is running right now."}`,
      ideas.length ? `### Waiting for you\n${ideas.slice(0, 4).map((i) => `- [${shortTitle(i.title)}](/ideas/${i.id}) has its verdict, and waits for your decision`).join("\n")}` : "",
      trouble.length ? `**Worth a look first:** ${trouble.map((a) => appChip(a)).join(" and ")}.` : "Nothing needs fixing right now.",
    ].filter(Boolean);
  }

  // What waits for a person: a list of chips.
  if (/\b(waiting for me|waits for me|needs me|need me|needs you|what needs|to decide|my decision)\b/.test(q)) {
    const ideas = world.ideas.filter((i) => i.status === "verdict");
    const asks = world.approvals.filter((a) => a.answer === null).map((a) => ({ a, r: runRecord(world, a.runId) })).filter((x) => x.r && x.r.run.kind !== "conversation");
    if (ideas.length === 0 && asks.length === 0) return ["Nothing is waiting for you right now."];
    return [
      `${ideas.length + asks.length} ${ideas.length + asks.length === 1 ? "thing waits" : "things wait"} for you:`,
      [...ideas.map((i) => `- **A verdict:** [${shortTitle(i.title)}](/ideas/${i.id})`), ...asks.map(({ a, r }) => `- **An approval** in [the ${r?.run.kind === "research" ? "research" : r?.run.kind === "build" ? "build" : "work"}](/runs/${r?.run.id}): ${a.title}`)].join("\n"),
      "Each opens where you decide it.",
    ];
  }

  // A config: fenced code with its language.
  if (/\b(config|configuration|settings file|as yaml|as json|yaml|json)\b/.test(q)) {
    const a = apps.find((x) => q.includes(x.name.toLowerCase())) ?? apps[0];
    if (!a) return null;
    const budget = world.budgets.find((b) => b.path === a.path)?.cap ?? a.capCredits ?? null;
    return [
      `How ${appChip(a)} is set up, as its settings read:`,
      ["```yaml", `name: ${a.name}`, `address: https://${a.path.split("/").slice(-2, -1)[0] ?? "app"}.${a.path.split("/")[0] ?? ""}.endgame.example`, `who-can-open-it: ${a.access}`, `running: ${a.runningSetting === "always-on" ? "always-on" : "sleep-when-idle"}`, `sleep-after-idle-minutes: ${a.idleMinutes ?? 30}`, `monthly-budget-credits: ${budget ?? "none"}`, `people-registered: ${a.endUsers}`, "```"].join("\n"),
      "Change **who can open it** and **running** on the app's own page; a budget on the Credits page.",
    ];
  }

  // Where something is kept: a long path in inline code, which wraps rather than running off the bubble.
  if (/\bwhere (does|do|is|are)\b.*\b(keep|kept|store|stored|live|lives|code|file)/.test(q)) {
    const a = apps.find((x) => q.includes(x.name.toLowerCase())) ?? apps[0];
    if (!a) return null;
    const last = builtLast(a.path);
    return [
      `${appChip(a)} keeps its bookings in its own database, which only it can read. The rule that a court is booked once lives in \`${a.path}/api/Bookings/Persistence/Migrations/20261104093012_AddLeagueBlockBookingsAndAWaitingListForFullCourts.Designer.cs\`, and the screen in \`web/src/bookings/BookingPage.tsx\`.`,
      last ? `It was last built by [the build](/runs/${last.run.id}); its history on the app's page lists every version since.` : "Its history on the app's page lists every version.",
    ];
  }

  // The team: people as chips.
  if (/\b(the team|who builds|who looks after|who works on|who checks)\b/.test(q) && people.length) {
    // The division's own lead answers for all of it; above a division, each division has its own.
    const lead = people.find((e) => /lead/i.test(e.role) && (e.scope === scope || scope.startsWith(`${e.scope}/`)) && e.scope.split("/").length === 2);
    const role = (e: Employee) => e.role.replace(/^\w/, (c) => c.toLowerCase()).replace(/^qa\b/i, "QA");
    return [
      `${people.length === 1 ? "One person works" : `${people.length} people work`} on ${name}:`,
      // One separator on every row: the person, their role after a comma, then a colon (conversation 17).
      people.slice(0, 8).map((e) => `- ${personChip(e)}${e.name === e.role ? "" : `, ${role(e)}`}: ${e.jobDescription.mandate}`).join("\n"),
      lead ? `${personChip(lead)} answers for all of it.` : `Ask any of them here, or open their record for what they remember.`,
    ];
  }

  if (who && /\b(what did you (change|build|do)|your work|last week)\b/.test(q)) {
    // Its own work: what it did by name, and the builds and changes of the place it looks after.
    const mine = world.runs.filter((r) => r.run.kind !== "conversation" && (r.events.some((e) => e.payload.employeeId === who.id) || ((r.run.kind === "build" || r.run.kind === "task") && (r.run.scope === who.scope || r.run.scope.startsWith(`${who.scope}/`))))).slice(-3);
    if (mine.length === 0) return null;
    return [`What I worked on most recently:`, mine.map((r) => `- [${r.run.kind === "build" ? "the build" : r.run.kind === "task" ? "the change" : "the work"}](/runs/${r.run.id}): ${shortTitle(r.run.title)}`).join("\n")];
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// A memory review and a request for ideas
// ---------------------------------------------------------------------------------------------


defineScript("review", (world, run) => {
  const p = run.playback?.params ?? {};
  const e = world.employees.find((x) => x.id === p.employeeId);
  const s = new Script();
  begin(s, run);
  s.wait(600);
  cycle(s, run, { agent: "memory-review", employeeId: e?.id ?? null, taskType: "review", credits: 0.03, tool: { name: "read_memory", args: {}, result: "Read the memory." } });
  s.wait(900);
  cycle(s, run, { agent: "memory-review", employeeId: e?.id ?? null, taskType: "review", credits: 0.04 });
  // What repeats is merged (`MemoryService.ReviewAsync`): entries with the same title become the older one.
  const all = world.memory.filter((m) => m.employeeId === e?.id && !m.archived);
  const repeats = all.filter((m) => all.some((o) => o.id !== m.id && o.title.toLowerCase() === m.title.toLowerCase() && o.createdAt < m.createdAt));
  s.effect((w) => {
    const at = new Date().toISOString();
    for (const dup of repeats) {
      const kept = w.memory.find((m) => m.employeeId === dup.employeeId && !m.archived && m.id !== dup.id && m.title.toLowerCase() === dup.title.toLowerCase());
      if (!kept || !w.memory.some((m) => m.id === dup.id)) continue;
      w.memory = w.memory.filter((m) => m.id !== dup.id);
      (w.removedMemory ??= {})[dup.id] = dup.employeeId;
      kept.updatedAt = at;
      w.memoryChanges.unshift({ id: uuidFor(`change:${run.run.id}:merged:${dup.id}`), memoryId: kept.id, action: "merged", by: "review", userId: null, runId: run.run.id, detail: { title: kept.title, from: [kept.id, dup.id] }, at });
    }
    const entries = w.memory.filter((m) => m.employeeId === e?.id && !m.archived);
    for (const m of entries) m.lastReviewedAt = at;
    if (e) e.memoryEntries = entries.length;
    w.memoryChanges.unshift({ id: uuidFor(`change:${run.run.id}`), memoryId: entries[0]?.id ?? null, action: "reviewed", by: "review", userId: null, runId: run.run.id, detail: { reviewed: entries.length, merged: repeats.length, removed: 0 }, at });
    return ["Memory", "Employee"];
  });
  s.event("message", {
    from: e?.name ?? "review",
    text: repeats.length
      ? `Reviewed ${all.length} entries: merged ${repeats.length === 1 ? "one that repeated" : `${repeats.length} that repeated`}; nothing is stale, and nothing needed correcting.`
      : `Reviewed ${all.length} entries: nothing repeats, nothing is stale, and nothing needed correcting.`,
  });
  s.wait(200).event("run.finished", { totals: {}, outcome: "succeeded", summary: "The memory was reviewed." });
  return patchTotals(s, run);
});

defineScript("suggest", (_world, run) => {
  const scope = run.run.scope;
  const s = new Script();
  begin(s, run);
  for (let k = 0; k < 3; k += 1) {
    s.wait(900);
    cycle(s, run, { agent: "suggest", employeeId: null, taskType: "research", credits: 0.05, tool: { name: "read_organisation", args: { scope }, result: "Read what the organisation holds." } });
  }
  s.effect((w) => {
    const at = new Date().toISOString();
    const ideas = [
      { title: "Allergen notes on every booking", idea: "Let guests note allergies when they book, and print them on the kitchen ticket.", gap: "Allergies are taken by phone and lost between the booking and the kitchen.", whyUs: "Court booking already holds every booking, and the allergen labels idea already knows the dishes.", reuses: ["Court booking' guest records", "the kitchen ticket printer"] },
      { title: "A course waiting list", idea: "When a course is full, take names and offer the next place automatically.", gap: "Full courses turn people away with no way back in.", whyUs: "Course Notes already knows every course and who is on it.", reuses: ["Course Notes' enrolments", "the organisation's sign-in"] },
      { title: "Weekly stock reorder email", idea: "Every Friday, email the supplier the items below their usual level.", gap: "Reorders are written by hand from the count sheet.", whyUs: "Stock Counter already counts every item weekly.", reuses: ["Stock Counter's counts", "the platform's email service"] },
    ];
    for (const i of ideas) {
      const id = uuidFor(`suggestion:${run.run.id}:${i.title}`);
      if (!w.suggestions.some((x) => x.id === id)) w.suggestions.unshift({ id, scope, runId: run.run.id, status: "open", ideaId: null, createdAt: at, ...i });
    }
    return ["Suggestions"];
  });
  s.event("message", { from: "assistant", text: "Three ideas, each from something the organisation already holds." });
  s.wait(200).event("run.finished", { totals: {}, outcome: "succeeded", summary: "3 ideas suggested." });
  return patchTotals(s, run);
});

/** Start research on an idea (used by the ideas endpoint and by an approved conversation proposal). */
export function startResearch(world: World, ideaId: string, scope: string, text: string, constraints: string[], via: "console" | "conversation" | "suggestion", story: string | null, change: string | null = null) {
  const id = uuidFor(`run:research:${ideaId}:${world.counter++}`);
  const r = startRun(world, { id, kind: "research", title: `Research: ${titleOf(text)}`, scope, ideaId, estimateCredits: 12, employeeId: null, conversationId: null }, "research", { ideaId, story });
  append(world, r, "message", { via, from: "owner", text, change, constraints: constraints.join("\n") });
  append(world, r, "estimate.made", { credits: 12, basis: "research", reason: "The measured starting figure for research runs, used until 3 have finished here to learn from. It can never cost more than 111.09 credits, the most its steps could cost; it is charged at what it actually costs.", ceiling: 111.09 });
  return r;
}
