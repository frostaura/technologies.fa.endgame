using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Endgame.Domain;
using Endgame.Domain.Runs;

namespace Endgame.Infrastructure.Runs;

/// <summary>A piece of a build's work in the task graph: the build of a part, or one round's check of it.</summary>
/// <param name="Kind"><c>build</c> or <c>check</c>.</param>
/// <param name="Part">The plan item it belongs to.</param>
/// <param name="Round">The check's round: 0 for the first check, n for the check after repair n.</param>
public sealed record StepTask(string Kind, string Part, int Round);

/// <summary>What a run's log says beyond one page of it: which task is which part, each check's judgement, each contractor.</summary>
public sealed class RunStepContext
{
    /// <summary>How many repair rounds a part is allowed (the Runner's <c>MaxRepairRounds</c>; every run so far used 3).</summary>
    public const int DefaultRounds = 3;

    public Dictionary<string, StepTask> Tasks { get; } = new(StringComparer.Ordinal);

    /// <summary>Each check's judgement, by its check task's id.</summary>
    public Dictionary<string, JsonObject> JudgementsByCheck { get; } = new(StringComparer.Ordinal);

    /// <summary>Each check's judgement, by part and round (an older judgement named no check task).</summary>
    public Dictionary<(string Part, int Round), JsonObject> JudgementsByRound { get; } = [];

    /// <summary>Each contractor briefed in the run, by the title it was given: its agent id and who briefed it.</summary>
    public Dictionary<string, (string Agent, string? Briefer)> Contractors { get; } = new(StringComparer.Ordinal);

    public int Rounds { get; set; } = DefaultRounds;

    /// <summary>Reads the context from the run's own events (any subset that holds the steps, judgements and contractors).</summary>
    public static RunStepContext From(IEnumerable<(string Type, JsonObject Payload)> events, IReadOnlyDictionary<string, string>? names = null)
    {
        ArgumentNullException.ThrowIfNull(events);
        var context = new RunStepContext();
        foreach (var (type, p) in events)
        {
            switch (type)
            {
                case RunEventTypes.Message when Text(p, "kind") == "workflow.step" && Text(p, "step") is { } step && (p["data"] as JsonObject) is { } data && Text(data, "taskId") is { } taskId:
                    if (RunStepWords.TaskOf(step) is { } task)
                    {
                        context.Tasks[taskId] = task;
                    }

                    break;
                case "evaluation.passed" or "evaluation.failed":
                    var judgement = (JsonObject)p.DeepClone();
                    judgement["passed"] = type == "evaluation.passed";
                    if (Text(p, "checkTaskId") is { } check)
                    {
                        context.JudgementsByCheck[check] = judgement;
                    }

                    if (Text(p, "item") is { } item && Number(p, "round") is { } round)
                    {
                        context.JudgementsByRound[(item, round)] = judgement;
                    }

                    if (Number(p, "rounds") is { } rounds && rounds > 0)
                    {
                        context.Rounds = rounds;
                    }

                    break;
                case "subagent.started" when Text(p, "title") is { } title && Text(p, "subagent") is { } agent:
                    var briefer = Text(p, "briefedBy") is { } by && names is not null && names.TryGetValue(by, out var name) ? name : null;
                    context.Contractors.TryAdd(title, (agent, briefer));
                    break;
            }
        }

        return context;
    }

    internal static string? Text(JsonObject p, string key) =>
        p[key] is JsonValue v && v.GetValueKind() == JsonValueKind.String ? v.GetValue<string>() : null;

    internal static int? Number(JsonObject p, string key) =>
        p[key] is JsonValue v && v.GetValueKind() == JsonValueKind.Number && v.TryGetValue<int>(out var n) ? n : null;
}

/// <summary>
/// A build's step log in short lines, said once (real-stack review 8, #16, #17, #23). The log restated the part's whole
/// requirement on every row of every repair round ("Theo took on: A diver opens a trip's share link…", "Sent back for repair,
/// at no charge: A diver opens…"), finished a check that did not pass as a task "done", and said an older run's web-search
/// ask as two strings spliced ("Let this step search the web: Looked for what they leave undone?").
/// On read, every run — older ones included, whose events are never rewritten — gets, on each task and judgement event:
/// <c>part</c> (the plan item it belongs to, whose own text says the requirement once), <c>step</c> (a short line for the
/// row: "Built and checked", "Checked — did not pass: “Tick off their own kit” was not shown working", "Sent back for
/// repair, round 2 of 3"), and on a check <c>round</c> and <c>rounds</c>. A check that did not pass is finished as
/// <c>task.failed</c>, with its <c>outcome</c> (<c>sent-back</c> or <c>did-not-pass</c>). An ask is one question naming
/// who searches and what for, and names the contractor that asked (<c>agent</c>) so the log keeps it with its cause.
/// The words as written stay in <c>summary</c>, for technical mode.
/// </summary>
public static partial class RunStepWords
{
    /// <summary>The fields of an event a person reads, where an older run may still say "the factory" (#49).</summary>
    private static readonly string[] SaidKeys = ["text", "title", "summary", "question", "detail", "reason"];

    /// <summary>"task:check:checklist-api:2" → a check of checklist-api, round 2; "task:build:checklist-api" → its build.</summary>
    public static StepTask? TaskOf(string step)
    {
        ArgumentNullException.ThrowIfNull(step);
        var parts = step.Split(':');
        if (parts.Length < 3 || parts[0] != "task")
        {
            return null;
        }

        return parts[1] switch
        {
            "build" => new StepTask("build", string.Join(':', parts[2..]), 0),
            "check" when parts.Length >= 4 && int.TryParse(parts[^1], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var round)
                => new StepTask("check", string.Join(':', parts[2..^1]), round),
            _ => null,
        };
    }

    /// <summary>The page with each task, judgement and ask said as above; events it does not touch are returned as they were.</summary>
    public static List<RunEventView> Annotate(IReadOnlyList<RunEventView> page, RunStepContext context)
    {
        ArgumentNullException.ThrowIfNull(page);
        ArgumentNullException.ThrowIfNull(context);
        var result = new List<RunEventView>(page.Count);
        foreach (var view in page)
        {
            if (view.Payload is not JsonObject p)
            {
                result.Add(view);
                continue;
            }

            // A person's own words are theirs, whatever they call it.
            foreach (var key in RunStepContext.Text(p, "from") == "owner" ? [] : SaidKeys)
            {
                if (RunStepContext.Text(p, key) is { } said && PlainWords.WithoutFactory(said) is var now && !ReferenceEquals(now, said))
                {
                    p[key] = now;
                }
            }

            var type = view.Type;
            switch (type)
            {
                case RunEventTypes.TaskCreated or RunEventTypes.TaskClaimed or RunEventTypes.TaskDone or RunEventTypes.TaskFailed:
                    type = Task(type, p, context);
                    break;
                case "evaluation.passed" or "evaluation.failed":
                    Judgement(type == "evaluation.passed", p, context);
                    break;
                case RunEventTypes.ApprovalRequested:
                    Ask(p, context);
                    break;
                case "plan.proposed" or "plan.accepted":
                    EarlierParts(p);
                    break;
            }

            result.Add(type == view.Type ? view : view with { Type = type });
        }

        return result;
    }

    private static string Task(string type, JsonObject p, RunStepContext context)
    {
        if (RunStepContext.Text(p, "taskId") is not { } id || !context.Tasks.TryGetValue(id, out var task))
        {
            return type;
        }

        p["part"] = task.Part;
        var holder = RunStepContext.Text(p, "holder");
        var summary = RunStepContext.Text(p, "summary") ?? "";
        if (task.Kind == "build")
        {
            p["step"] = type switch
            {
                RunEventTypes.TaskCreated => "Ready to build",
                RunEventTypes.TaskClaimed => holder is null ? "The build was taken on" : $"{holder} took on the build",
                RunEventTypes.TaskDone => summary.StartsWith("Still works after the change", StringComparison.Ordinal) ? "Still works after the change" : "Built and checked",
                _ => BuildStopped(summary),
            };
            return type;
        }

        var rounds = context.Rounds;
        p["round"] = task.Round;
        p["rounds"] = rounds;
        var again = task.Round == 0 ? "" : $" again, after repair {task.Round} of {rounds}";
        switch (type)
        {
            case RunEventTypes.TaskCreated:
                p["step"] = $"Ready to check{again}";
                return type;
            case RunEventTypes.TaskClaimed:
                p["step"] = holder is null ? $"The check{again} was taken on" : $"{holder} took on the check{again}";
                return type;
        }

        var judgement = context.JudgementsByCheck.GetValueOrDefault(id) ?? context.JudgementsByRound.GetValueOrDefault((task.Part, task.Round));
        if (judgement is null)
        {
            return type;
        }

        if (judgement["passed"]?.GetValue<bool>() == true)
        {
            p["step"] = "Checked — passed";
            return type;
        }

        // A check that did not pass is not work done: it is finished as failed, and says what follows it.
        var final = Final(judgement, task.Round, rounds);
        p["outcome"] = final ? "did-not-pass" : "sent-back";
        p["step"] = final ? NoRepair(judgement) : $"Sent back for repair, round {task.Round + 1} of {rounds}";
        p["reason"] ??= p["step"]!.GetValue<string>();
        return RunEventTypes.TaskFailed;
    }

    private static void Judgement(bool passed, JsonObject p, RunStepContext context)
    {
        if (RunStepContext.Text(p, "item") is { } item)
        {
            p["part"] = item;
        }

        var round = RunStepContext.Number(p, "round") ?? 0;
        p["round"] = round;
        p["rounds"] = RunStepContext.Number(p, "rounds") ?? context.Rounds;
        var again = p["rechecked"] is JsonValue r && r.GetValueKind() == JsonValueKind.True ? "Checked again by a second checker" : "Checked";
        p["step"] = passed ? $"{again} — passed" : $"{again} — did not pass: {OneLine(p)}";
    }

    /// <summary>
    /// What did not pass, in one line: the first requirement not shown working, quoted, and how many more —
    /// "“Tick off their own kit for a trip” and 1 more requirement were not shown working".
    /// </summary>
    public static string OneLine(JsonObject judgement)
    {
        ArgumentNullException.ThrowIfNull(judgement);
        var requirements = (judgement["requirements"] as JsonArray ?? []).OfType<JsonObject>().ToList();
        var failing = (judgement["failing"] as JsonArray ?? []).OfType<JsonValue>().Select(v => v.GetValueKind() == JsonValueKind.String ? v.GetValue<string>() : "").ToList();
        var unmet = requirements.Where(r => r["met"] is not JsonValue v || v.GetValueKind() != JsonValueKind.True).ToList();
        // Code's gate may decide a requirement the checker marked met (`r2:unshown`): that one counts too.
        foreach (var f in failing)
        {
            var id = f.Split(':')[0];
            if (requirements.FirstOrDefault(r => RunStepContext.Text(r, "id") == id) is { } decided && !unmet.Contains(decided))
            {
                unmet.Add(decided);
            }
        }

        if (unmet.Count == 0)
        {
            var faults = (judgement["faults"] as JsonArray)?.Count ?? 0;
            return faults switch
            {
                0 => "it does not work yet",
                1 => "the checker found one problem",
                _ => $"the checker found {faults} problems",
            };
        }

        var first = unmet[0];
        var text = (RunStepContext.Text(first, "text") ?? "").Trim().TrimEnd('.', '!', '?');
        var quoted = text.Length > 0 && PlainWords.IsPlain(text) ? Words.Quoted(text, 90) : "A requirement";
        var how = failing.FirstOrDefault(f => f.StartsWith($"{RunStepContext.Text(first, "id")}:", StringComparison.Ordinal))?.Split(':')[1];
        var many = unmet.Count > 1;
        var said = how switch
        {
            "not-met" => many ? "do not work yet" : "does not work yet",
            "unchecked" => many ? "were not checked in the running app" : "was not checked in the running app",
            _ => many ? "were not shown working" : "was not shown working",
        };
        var more = unmet.Count - 1;
        return many ? $"{quoted} and {more} more {(more == 1 ? "requirement" : "requirements")} {said}" : $"{quoted} {said}";
    }

    /// <summary>
    /// What a change's last part checks again — the app's earlier parts (<c>k1</c>, <c>k2</c>…) — in plain words: an older
    /// build wrote some in the builder's words ("Delete web/src/notes/ entirely. Update api.tests/AppShellTests.cs: …", real-stack
    /// review 8, #21). Such a part is named by its place, its words kept as <c>technical</c> for technical mode.
    /// </summary>
    private static void EarlierParts(JsonObject plan)
    {
        var index = 0;
        foreach (var requirement in (plan["requirements"] as JsonArray ?? []).OfType<JsonObject>())
        {
            if (RunStepContext.Text(requirement, "id") is not { } id || !EarlierPart().IsMatch(id))
            {
                continue;
            }

            index++;
            if (RunStepContext.Text(requirement, "text") is { } text && !PlainWords.IsPlain(text))
            {
                requirement["technical"] ??= text;
                requirement["text"] = $"Part {index} of what the app did before still works";
            }
        }
    }

    private static bool Final(JsonObject judgement, int round, int rounds) =>
        Flag(judgement, "final") || Flag(judgement, "stoppedEarly") || Flag(judgement, "unverified") || Flag(judgement, "needsLook") || round >= rounds;

    private static string NoRepair(JsonObject judgement) =>
        Flag(judgement, "unverified") ? "Not sent for repair: how it was shown could not be verified"
        : Flag(judgement, "needsLook") ? "Not sent for repair: the check needs a look"
        : Flag(judgement, "stoppedEarly") ? "Not sent for repair: it failed the same way three times running"
        : "Did not pass, with no repair rounds left";

    private static string BuildStopped(string summary)
    {
        var first = (Sentences().Match(summary.Trim()) is { Success: true } m ? m.Groups[1].Value : summary.Trim()).TrimEnd(';', '.', ' ');
        return first.Length > 0 && PlainWords.IsPlain(first) ? Words.Clamp(first, 160) : "Did not pass its check";
    }

    private static bool Flag(JsonObject p, string key) => p[key] is JsonValue v && v.GetValueKind() == JsonValueKind.True;

    /// <summary>
    /// An ask: an older run's spliced web-search question said as one ("Let Iris search the web to find what existing products
    /// leave undone?"), and the contractor that asked named (<c>agent</c>), so the log keeps the ask with its cause.
    /// </summary>
    private static void Ask(JsonObject p, RunStepContext context)
    {
        var title = RunStepContext.Text(p, "title");
        if (title is null)
        {
            return;
        }

        if (Spliced().Match(title) is { Success: true } spliced)
        {
            var step = spliced.Groups[1].Value.Trim();
            var asked = context.Contractors.TryGetValue(step, out var contractor) ? contractor : default;
            var strand = asked.Agent is { } agent && agent.StartsWith("contractor-", StringComparison.Ordinal) ? agent["contractor-".Length..] : null;
            var purpose = strand is not null && StepWords.SearchPurposes.TryGetValue(strand, out var said) ? said : null;
            var question = StepWords.WebSearchQuestion(step, asked.Briefer, purpose);
            p["title"] = question;
            p["question"] = question;
            if (asked.Agent is { } by)
            {
                p["agent"] ??= by;
            }

            return;
        }

        if (p["agent"] is null)
        {
            // A new ask names its purpose: the contractor whose strand searches for it asked.
            foreach (var (strand, purpose) in StepWords.SearchPurposes)
            {
                if (title.EndsWith($" search the web to {purpose}?", StringComparison.Ordinal)
                    && context.Contractors.Values.FirstOrDefault(c => c.Agent == $"contractor-{strand}") is { Agent: { } agent })
                {
                    p["agent"] = agent;
                    return;
                }
            }
        }
    }

    [GeneratedRegex(@"^k\d+$")]
    private static partial Regex EarlierPart();

    [GeneratedRegex(@"^Let this step search the web: (.+?)\?$", RegexOptions.Singleline)]
    private static partial Regex Spliced();

    [GeneratedRegex(@"^(.+?[.;])(\s|$)")]
    private static partial Regex Sentences();
}
