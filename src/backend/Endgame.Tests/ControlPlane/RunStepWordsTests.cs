using System.Text.Json.Nodes;
using Endgame.Domain.Runs;
using Endgame.Infrastructure.Runs;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Real-stack review 8, #16, #17 and #23, on the events of the real run 81b029f2 (a build that failed its check four times):
/// the step log restated the whole requirement on every row of every round, finished each failed check as "done" (then "Task
/// done"), and an older research run asked "Let this step search the web: Looked for what they leave undone?".
/// </summary>
public sealed class RunStepWordsTests
{
    private const string Requirement = "A diver opens a trip's share link, enters their name, and ticks off items — all without signing in.";
    private const string Theo = "4fe70749-9bbf-4fab-89de-d3b067252f60";

    private static RunEventView E(long seq, string type, string json) => new(seq, type, DateTimeOffset.Parse("2026-11-26T13:36:07Z", System.Globalization.CultureInfo.InvariantCulture), JsonNode.Parse(json));

    private static JsonObject Judgement(int round, bool final, string check) => JsonNode.Parse($$"""
        {"item":"checklist-api","text":"{{Requirement}}","round":{{round}}{{(final ? ",\"final\":true" : "")}},"checkTaskId":"{{check}}",
         "summary":"Sent back for repair again, at no charge: {{Requirement}} (0 of 2 of your requirements shown working in the running app).",
         "requirements":[{"id":"r2","met":false,"text":"Tick off their own kit for a trip"},{"id":"r5","met":false,"text":"Let members open a one-off trip link with no account (the leader signs in, not the members)"}],
         "faults":["Requirement r2 (\"Tick off their own kit for a trip\") is marked met, but its evidence names no call_app call that was made (calls made: POST api/trips)."]}
        """)!.AsObject();

    /// <summary>The run's log as the real stack holds it: the build task, four check rounds, three sent back, the last final.</summary>
    private static List<RunEventView> Log()
    {
        var log = new List<RunEventView>
        {
            E(15, "task.created", $$"""{"taskId":"b","summary":"{{Requirement}}"}"""),
            E(16, "message", """{"kind":"workflow.step","step":"task:build:checklist-api","agent":"workflow","data":{"taskId":"b"}}"""),
            E(17, "task.claimed", $$"""{"taskId":"b","holder":"Theo","summary":"{{Requirement}}","employeeId":"{{Theo}}"}"""),
        };
        long seq = 300;
        for (var round = 0; round <= 3; round++)
        {
            var check = $"c{round}";
            log.Add(E(seq++, "task.created", $$"""{"taskId":"{{check}}","summary":"Check: {{Requirement}}"}"""));
            log.Add(E(seq++, "message", $$$"""{"kind":"workflow.step","step":"task:check:checklist-api:{{{round}}}","agent":"workflow","data":{"taskId":"{{{check}}}"}}"""));
            log.Add(E(seq++, "task.claimed", $$"""{"taskId":"{{check}}","holder":"Nadia","summary":"Check: {{Requirement}}"}"""));
            log.Add(new RunEventView(seq++, "evaluation.failed", DateTimeOffset.UnixEpoch, Judgement(round, round == 3, check)));
            log.Add(E(seq++, "task.done", $$"""{"taskId":"{{check}}","summary":"Sent back for repair, at no charge: {{Requirement}} (0 of 2 of your requirements shown working in the running app)."}"""));
        }

        log.Add(E(seq, "task.failed", """{"taskId":"b","summary":"Still did not work after 3 rounds of repair, each on a stronger model; the repairs were not charged."}"""));
        return log;
    }

    private static List<RunEventView> Annotated()
    {
        var log = Log();
        var context = RunStepContext.From(log.Select(v => (v.Type, (JsonObject)v.Payload!)));
        return RunStepWords.Annotate(log, context);
    }

    private static string Step(RunEventView v) => v.Payload!["step"]!.GetValue<string>();

    [Fact]
    public void Every_row_names_its_part_and_no_row_restates_the_requirement()
    {
        var rows = Annotated().Where(v => v.Type != RunEventTypes.Message).ToList();
        Assert.All(rows, v => Assert.Equal("checklist-api", v.Payload!["part"]!.GetValue<string>()));
        Assert.All(rows, v => Assert.DoesNotContain("share link", Step(v), StringComparison.Ordinal));
        Assert.All(rows, v => Assert.True(Step(v).Length <= 160, Step(v)));
    }

    [Fact]
    public void A_failed_check_is_failed_and_says_what_follows_it()
    {
        var rows = Annotated();
        var finishes = rows.Where(v => v.Payload?["taskId"]?.GetValue<string>() is "c0" or "c1" or "c2" or "c3" && v.Type is "task.done" or "task.failed").ToList();
        Assert.Equal(4, finishes.Count);
        Assert.All(finishes, v => Assert.Equal(RunEventTypes.TaskFailed, v.Type));
        Assert.Equal(
            ["Sent back for repair, round 1 of 3", "Sent back for repair, round 2 of 3", "Sent back for repair, round 3 of 3", "Did not pass, with no repair rounds left"],
            finishes.Select(Step));
        Assert.Equal(["sent-back", "sent-back", "sent-back", "did-not-pass"], finishes.Select(v => v.Payload!["outcome"]!.GetValue<string>()));
        // A failed task's reader looks for why under "reason"; the words as written stay in "summary" for technical mode.
        Assert.Equal("Sent back for repair, round 1 of 3", finishes[0].Payload!["reason"]!.GetValue<string>());
        Assert.StartsWith("Sent back for repair, at no charge: A diver", finishes[0].Payload!["summary"]!.GetValue<string>(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_judgement_says_in_one_line_what_did_not_pass()
    {
        var judgements = Annotated().Where(v => v.Type == "evaluation.failed").ToList();
        Assert.All(judgements, v => Assert.Equal("Checked — did not pass: “Tick off their own kit for a trip” and 1 more requirement were not shown working", Step(v)));
        Assert.Equal([0, 1, 2, 3], judgements.Select(v => v.Payload!["round"]!.GetValue<int>()));
        Assert.All(judgements, v => Assert.Equal(3, v.Payload!["rounds"]!.GetValue<int>()));
    }

    [Fact]
    public void Who_took_on_what_is_short()
    {
        var rows = Annotated();
        Assert.Equal("Theo took on the build", Step(rows.Single(v => v.Seq == 17)));
        var claims = rows.Where(v => v.Type == "task.claimed" && v.Payload!["taskId"]!.GetValue<string>().StartsWith('c')).Select(Step).ToList();
        Assert.Equal(["Nadia took on the check", "Nadia took on the check again, after repair 1 of 3", "Nadia took on the check again, after repair 2 of 3", "Nadia took on the check again, after repair 3 of 3"], claims);
        Assert.Equal("Still did not work after 3 rounds of repair, each on a stronger model", Step(rows[^1]));
    }

    [Fact]
    public void A_passed_check_stays_done()
    {
        var log = new List<RunEventView>
        {
            E(1, "message", """{"kind":"workflow.step","step":"task:check:books:0","data":{"taskId":"c"}}"""),
            E(2, "evaluation.passed", """{"item":"books","round":0,"checkTaskId":"c","requirements":[{"id":"r1","met":true,"text":"Add a book"}]}"""),
            E(3, "task.done", """{"taskId":"c","summary":"The check of “Add a book” is finished: it works."}"""),
        };
        var rows = RunStepWords.Annotate(log, RunStepContext.From(log.Select(v => (v.Type, (JsonObject)v.Payload!))));
        Assert.Equal(RunEventTypes.TaskDone, rows[2].Type);
        Assert.Equal("Checked — passed", Step(rows[2]));
        Assert.Equal("Checked — passed", Step(rows[1]));
    }

    /// <summary>Real run 30457245: an older ask spliced two strings; it is one question naming who searches and what for.</summary>
    [Fact]
    public void An_older_spliced_web_search_ask_is_one_question_kept_with_the_contractor_that_asked()
    {
        var iris = "3d8f1876-c26a-4082-8713-4ef0117f0e51";
        var log = new List<RunEventView>
        {
            E(13, "subagent.started", $$"""{"role":"research contractor","title":"Looked for what they leave undone","subagent":"contractor-gap","briefedBy":"{{iris}}"}"""),
            E(18, "approval.requested", """{"title":"Let this step search the web: Looked for what they leave undone?","question":"Let this step search the web: Looked for what they leave undone?","detail":"Your rules for this stage ask before the web is searched.","approvalId":"a"}"""),
            E(19, "approval.requested", """{"title":"Let this step search the web: Drew up the plan?","approvalId":"b"}"""),
        };
        var context = RunStepContext.From(log.Select(v => (v.Type, (JsonObject)v.Payload!)), new Dictionary<string, string> { [iris] = "Iris" });
        var rows = RunStepWords.Annotate(log, context);
        Assert.Equal("Let Iris search the web to find what existing products leave undone?", rows[1].Payload!["title"]!.GetValue<string>());
        Assert.Equal(rows[1].Payload!["title"]!.GetValue<string>(), rows[1].Payload!["question"]!.GetValue<string>());
        Assert.Equal("contractor-gap", rows[1].Payload!["agent"]!.GetValue<string>());
        // With no contractor to name, still one sentence, never two spliced.
        Assert.Equal("Let this step search the web while drawing up the plan?", rows[2].Payload!["title"]!.GetValue<string>());
    }

    [Fact]
    public void A_new_ask_names_the_contractor_whose_strand_asked()
    {
        var log = new List<RunEventView>
        {
            E(12, "subagent.started", """{"title":"Looked for evidence people will pay","subagent":"contractor-demand"}"""),
            E(20, "approval.requested", """{"title":"Let Iris search the web to find evidence people will pay for it?","approvalId":"a"}"""),
        };
        var rows = RunStepWords.Annotate(log, RunStepContext.From(log.Select(v => (v.Type, (JsonObject)v.Payload!))));
        Assert.Equal("contractor-demand", rows[1].Payload!["agent"]!.GetValue<string>());
        Assert.Equal("Let Iris search the web to find evidence people will pay for it?", rows[1].Payload!["title"]!.GetValue<string>());
    }

    /// <summary>Real run b42d7a1e: "What it already did" read "Delete web/src/notes/ entirely. Update api.tests/AppShellTests.cs: …".</summary>
    [Fact]
    public void An_earlier_part_written_in_the_builders_words_is_named_by_its_place()
    {
        var log = new List<RunEventView>
        {
            E(81, "plan.accepted", """
                {"items":[],"requirements":[
                  {"id":"r1","text":"Add an optional field for the year a book was published"},
                  {"id":"k1","text":"Delete web/src/notes/ entirely. Update api.tests/AppShellTests.cs: change operation-id set to {listBooks, getBook}."},
                  {"id":"k2","text":"Members can add a book and see the list"}]}
                """),
        };
        var plan = RunStepWords.Annotate(log, new RunStepContext())[0].Payload!["requirements"]!.AsArray();
        Assert.Equal("Add an optional field for the year a book was published", plan[0]!["text"]!.GetValue<string>());
        Assert.Equal("Part 1 of what the app did before still works", plan[1]!["text"]!.GetValue<string>());
        Assert.StartsWith("Delete web/src/notes/", plan[1]!["technical"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Equal("Members can add a book and see the list", plan[2]!["text"]!.GetValue<string>());
    }
}
