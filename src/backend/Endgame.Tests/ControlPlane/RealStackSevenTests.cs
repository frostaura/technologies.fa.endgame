using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Endgame.Harness.Platform;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Platform;
using Endgame.Infrastructure.Sweeps;
using Endgame.Infrastructure.Tenancy;
using Endgame.Tests.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// The seventh real-stack review's functional findings, each held on the real control plane and a real PostgreSQL with the
/// exact inputs the reviewer saw: hires left waiting after their build finished and four identical titles (#3), a crash
/// notice still needing someone on a recovered app (#7), "Started" after the first step (#8), "Work accepted 2 of 2" beside
/// six finished pieces of research (#5), private apps listed without sign-in (#6), repeated memory headings all "About
/// FrostAura" (#22), and "Change Web:" (#18).
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class RealStackSevenTests(PostgresServer postgres) : IAsyncLifetime
{
    private const string Division = "frostaura/community";
    private const string Seats = "frostaura/community/dive-seat-sheet";
    private const string Lost = "frostaura/community/lost-and-found";
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;
    private ControlPlaneClient runner = null!;
    private Guid seatsApp;
    private Guid lostApp;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "community", "Community");
        await owner.ProjectAsync(Division, "dive-seat-sheet", "Dive Seat Sheet");
        await owner.ProjectAsync(Division, "lost-and-found", "Dive Club Lost and Found");
        seatsApp = await owner.AppAsync(Seats, "web", "Dive Seat Sheet");
        lostApp = await owner.AppAsync(Lost, "web", "Dive Club Lost and Found");
        // The hire checkpoint is on, as on the reviewed stack: a proposal waits for the owner.
        await owner.SetAsync("frostaura", "setting", "autonomy", "checkpoints");
        await owner.SetAsync("frostaura", "setting", "checkpoint.hire", true);
        service = app.Internal();
        runner = new ControlPlaneClient(app.Internal());
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<Guid> RunAsync(string scope, string kind, string title, Guid? ideaId = null) =>
        Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope, kind, title, ideaId })))["id"]!.GetValue<string>());

    private Task AppendAsync(Guid run, string type, JsonObject payload) => runner.AppendAsync(run, null, [new(type, payload)], CancellationToken.None);

    private static JsonObject Placement(string name, string project, Guid app) => new()
    {
        ["kind"] = "workflow.step",
        ["step"] = "placement",
        ["data"] = new JsonObject { ["name"] = name, ["division"] = Division, ["projectPath"] = project, ["appPath"] = $"{project}/web", ["appId"] = app.ToString() },
    };

    /// <summary>A build placed in <paramref name="appId"/> that raises the engineer "Theo" for its project, as the factory does.</summary>
    private async Task<(Guid Build, string Hire)> BuildRaisingTheoAsync(string project, string name, Guid appId)
    {
        var build = await RunAsync(Division, "build", $"Build {name}");
        await runner.LeaseAsync(build, "runner-test", 120, CancellationToken.None);
        await AppendAsync(build, "message", Placement(name, project, appId));
        var raised = await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/hires", new
        {
            scope = project,
            trigger = "stage",
            needKey = $"stage:build:{project}",
            reason = $"{name} is entering its build, and somebody must build and maintain it.",
            name = "Theo",
            role = "Software engineer",
            jobDescription = new { mandate = $"Build {name}.", modelTier = "build", monthlyCreditLimit = 1500m },
            expectedMonthlyCredits = 1500m,
            runId = build,
        }));
        Assert.Equal("proposed", raised["hire"]!["status"]!.GetValue<string>());
        return (build, raised["hire"]!["id"]!.GetValue<string>());
    }

    private async Task<IReadOnlyList<string>> HireTitlesAsync() =>
        [.. (await ControlPlaneApp.Ok(owner.GetAsync("/api/tree")))["needsYou"]!.AsArray().Where(n => n!["kind"]!.GetValue<string>() == "hire").Select(n => n!["title"]!.GetValue<string>()).Order(StringComparer.Ordinal)];

    private async Task<JsonArray> FeedAsync() => (await ControlPlaneApp.Ok(owner.GetAsync("/api/notifications")))["notifications"]!.AsArray();

    // ---------------------------------------------------------------- #3, #19

    [Fact]
    public async Task The_same_role_proposed_in_two_places_names_each_and_a_build_that_finished_withdraws_the_hire_it_was_for()
    {
        var (seatsBuild, seatsHire) = await BuildRaisingTheoAsync(Seats, "Dive Seat Sheet", seatsApp);
        var (_, lostHire) = await BuildRaisingTheoAsync(Lost, "Dive Club Lost and Found", lostApp);

        // The same role waiting in two places names each place; and the second project's engineer is never another Theo (v17).
        Assert.Equal(["Hire Nadia as Software engineer for Dive Club Lost and Found?", "Hire Theo as Software engineer for Dive Seat Sheet?"], await HireTitlesAsync());
        await app.Services.GetRequiredService<NotificationSweep>().RunOnceAsync(CancellationToken.None);
        Assert.Equal(
            ["Hire Nadia as Software engineer for Dive Club Lost and Found?", "Hire Theo as Software engineer for Dive Seat Sheet?"],
            (await FeedAsync()).Where(n => n!["kind"]!.GetValue<string>() == "hire").Select(n => n!["title"]!.GetValue<string>()).Order(StringComparer.Ordinal));

        // Dive Seat Sheet is built, checked and published, and its build finishes: "entering its build" has passed.
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/published", new { version = "v1" }));
        await AppendAsync(seatsBuild, "run.finished", new JsonObject { ["outcome"] = "succeeded", ["summary"] = "Dive Seat Sheet is built and running privately." });

        var withdrawn = await ControlPlaneApp.Ok(owner.GetAsync($"/api/hires/{seatsHire}"));
        Assert.Equal("declined", withdrawn["status"]!.GetValue<string>());
        Assert.True(withdrawn["withdrawn"]!.GetValue<bool>());
        Assert.Equal("Endgame", withdrawn["decision"]!["by"]!.GetValue<string>());
        Assert.StartsWith("Withdrawn: Dive Seat Sheet was built, checked and published while this hire waited", withdrawn["decision"]!["note"]!.GetValue<string>(), StringComparison.Ordinal);

        // The other waits, and alone it needs no place in its title.
        Assert.Equal("proposed", (await ControlPlaneApp.Ok(owner.GetAsync($"/api/hires/{lostHire}")))["status"]!.GetValue<string>());
        Assert.Equal(["Hire Nadia as Software engineer?"], await HireTitlesAsync());
        var feed = await FeedAsync();
        var settled = feed.Single(n => n!["subject"]!["id"]!.GetValue<string>() == seatsHire)!;
        Assert.True(settled["resolved"]!.GetValue<bool>());
        Assert.Equal("Hiring Theo as Software engineer was withdrawn", settled["title"]!.GetValue<string>());
        Assert.Equal("Hire Nadia as Software engineer?", feed.Single(n => n!["subject"]!["id"]!.GetValue<string>() == lostHire)!["title"]!.GetValue<string>());
    }

    [Fact]
    public async Task The_sweep_withdraws_a_stage_hire_left_waiting_by_a_build_that_finished_before_the_rule()
    {
        var (seatsBuild, seatsHire) = await BuildRaisingTheoAsync(Seats, "Dive Seat Sheet", seatsApp);
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/published", new { version = "v1" }));
        // Finished behind the rule's back, as rows from before it were.
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            await db.Runs.Where(r => r.Id == seatsBuild).ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "succeeded").SetProperty(r => r.FinishedAt, DateTimeOffset.UtcNow).SetProperty(r => r.LeaseHolder, (string?)null).SetProperty(r => r.LeaseExpiresAt, (DateTimeOffset?)null));
        }

        Assert.Equal(["Hire Theo as Software engineer?"], await HireTitlesAsync());
        var sweep = app.Services.GetRequiredService<LeaseSweep>();
        Assert.Equal(1, (await sweep.SweepOnceAsync(CancellationToken.None)).HiresWithdrawn);
        Assert.Equal(0, (await sweep.SweepOnceAsync(CancellationToken.None)).HiresWithdrawn);
        Assert.True((await ControlPlaneApp.Ok(owner.GetAsync($"/api/hires/{seatsHire}")))["withdrawn"]!.GetValue<bool>());
        Assert.Empty(await HireTitlesAsync());
    }

    [Fact]
    public async Task A_notice_raised_as_gap_researcher_as_gap_researcher_reads_as_home_asks_it()
    {
        var raised = await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/hires", new
        {
            scope = "frostaura",
            trigger = "promotion",
            needKey = "promotion:frostaura:gap researcher",
            reason = "Gap researcher contractors were briefed 12 times here in the last 30 days.",
            name = "Gap researcher",
            role = "Gap researcher",
            expectedMonthlyCredits = 24m,
        }));
        var id = raised["hire"]!["id"]!.GetValue<string>();
        await app.Services.GetRequiredService<NotificationSweep>().RunOnceAsync(CancellationToken.None);
        // The notice as an older stack raised it, before the role was said once.
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            await db.Notifications.Where(n => n.DedupeKey == $"hire:{Guid.Parse(id):N}").ExecuteUpdateAsync(s => s.SetProperty(n => n.Title, "Hire Gap researcher as Gap researcher?"));
        }

        Assert.Equal("Hire a Gap researcher?", (await FeedAsync()).Single(n => n!["subject"]!["id"]!.GetValue<string>() == id)!["title"]!.GetValue<string>());
        await ControlPlaneApp.Ok(owner.PostAsJsonAsync($"/api/hires/{id}/decline", new { note = "Not now." }));
        Assert.Equal("A Gap researcher was not hired", (await FeedAsync()).Single(n => n!["subject"]!["id"]!.GetValue<string>() == id)!["title"]!.GetValue<string>());
    }

    // ---------------------------------------------------------------- #7

    [Fact]
    public async Task An_app_that_recovered_marks_its_crash_notice_recovered_and_it_needs_nobody()
    {
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/published", new { version = "v1" }));
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/state", new { status = "failed" }));
        var crashed = (await FeedAsync()).Single(n => n!["kind"]!.GetValue<string>() == "app.crashed")!;
        Assert.Equal(("Dive Seat Sheet stopped working", false, false), (crashed["title"]!.GetValue<string>(), crashed["read"]!.GetValue<bool>(), crashed["resolved"]!.GetValue<bool>()));
        Assert.Null(crashed["resolvedAt"]);

        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/state", new { status = "running" }));
        var body = await ControlPlaneApp.Ok(owner.GetAsync("/api/notifications"));
        var recovered = body["notifications"]!.AsArray().Single(n => n!["kind"]!.GetValue<string>() == "app.crashed")!;
        Assert.Equal("Dive Seat Sheet stopped working, and has recovered", recovered["title"]!.GetValue<string>());
        Assert.True(recovered["resolved"]!.GetValue<bool>());
        Assert.True(recovered["read"]!.GetValue<bool>());
        Assert.NotNull(recovered["resolvedAt"]);
        Assert.Equal(0, body["unread"]!.GetValue<int>());

        // A notice from before recoveries were recorded, whose app runs now: recovered, at a time nobody recorded.
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            await db.Database.ExecuteSqlRawAsync("UPDATE notifications SET subject = subject - 'recoveredAt' WHERE kind = 'app.crashed'");
        }

        var older = (await FeedAsync()).Single(n => n!["kind"]!.GetValue<string>() == "app.crashed")!;
        Assert.True(older["resolved"]!.GetValue<bool>());
        Assert.Null(older["resolvedAt"]);

        // Down again: the newest notice needs someone again.
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/state", new { status = "failed" }));
        Assert.Contains((await FeedAsync()).Where(n => n!["kind"]!.GetValue<string>() == "app.crashed"), n => !n!["resolved"]!.GetValue<bool>());
    }

    // ---------------------------------------------------------------- #8

    [Fact]
    public async Task A_runs_started_time_is_its_first_events_never_after_it()
    {
        var run = await RunAsync(Seats, "task", "Add a buddy field");
        await AppendAsync(run, "estimate.made", new JsonObject { ["credits"] = 0.5m, ["basis"] = "start" });
        await Task.Delay(1200);
        await runner.LeaseAsync(run, "runner-test", 120, CancellationToken.None);

        var events = (await ControlPlaneApp.Ok(service.GetAsync($"/internal/runs/{run}/events"))).AsArray();
        Assert.Equal(["estimate.made", "run.started"], events.Select(e => e!["type"]!.GetValue<string>()).Take(2));
        var first = events[0]!["at"]!.GetValue<DateTimeOffset>().ToUniversalTime();
        var leased = events[1]!["at"]!.GetValue<DateTimeOffset>().ToUniversalTime();
        Assert.True(leased - first > TimeSpan.FromSeconds(1));
        var view = await ControlPlaneApp.Ok(owner.GetAsync($"/api/runs/{run}"));
        Assert.Equal(first, view["startedAt"]!.GetValue<DateTimeOffset>().ToUniversalTime());

        // A run from before the rule: its stored start is later than its first event, and it still reads from the event.
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            await db.Runs.Where(r => r.Id == run).ExecuteUpdateAsync(s => s.SetProperty(r => r.StartedAt, leased));
        }

        Assert.Equal(first, (await ControlPlaneApp.Ok(owner.GetAsync($"/api/runs/{run}")))["startedAt"]!.GetValue<DateTimeOffset>().ToUniversalTime());
    }

    // ---------------------------------------------------------------- #5

    [Fact]
    public async Task Work_accepted_counts_the_finished_research_the_employees_recent_work_lists()
    {
        var iris = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura", name = "Iris", role = "Market researcher", modelTier = "research" })))["id"]!.GetValue<string>());
        // Two research runs Iris led by briefing contractors, as the factory runs research: neither is "hers" by owner.
        foreach (var title in new[] { "Research: a cylinder fill log", "Research: a lost-and-found board" })
        {
            var research = await RunAsync("frostaura", "research", title);
            await runner.LeaseAsync(research, "runner-test", 120, CancellationToken.None);
            await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/contractors", new { scope = "frostaura", briefedBy = iris, role = "Gap researcher", name = "Gap researcher (contractor)", brief = "Find the gaps.", runId = research }));
            await AppendAsync(research, "run.finished", new JsonObject { ["outcome"] = "succeeded", ["summary"] = "Research finished." });
        }

        var detail = await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{iris}"));
        var listed = detail["recentRuns"]!.AsArray().Count(r => r!["status"]!.GetValue<string>() == "finished");
        Assert.Equal(2, listed);
        var work = detail["trackRecord"]!["work"]!;
        Assert.Equal((listed, 0), (work["accepted"]!.GetValue<int>(), work["sentBack"]!.GetValue<int>()));
    }

    // ---------------------------------------------------------------- #6

    [Fact]
    public async Task A_published_private_app_uses_sign_in_in_the_data_flow_and_a_public_one_only_when_someone_signs_in()
    {
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{seatsApp}/published", new { version = "v1" }));
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{lostApp}/published", new { version = "v1" }));
        await owner.SetAsync($"{Lost}/web", "setting", "access", "public");

        var flow = await ControlPlaneApp.Ok(owner.GetAsync("/api/ontology?scope=frostaura&view=data-flow"));
        bool Uses(Guid appId) => flow["edges"]!.AsArray().Any(e => e!["from"]!.GetValue<string>() == $"app:{appId}" && e["to"]!.GetValue<string>() == "service:identity" && e["type"]!.GetValue<string>() == "depends-on");
        // Private: everyone who opens it, its owner too, signs in at the door — though no session row is left for a member.
        Assert.True(Uses(seatsApp));
        Assert.False(Uses(lostApp));
    }

    // ---------------------------------------------------------------- #22

    [Fact]
    public async Task A_second_entry_under_the_same_heading_merges_into_the_first_and_research_notes_move_to_the_app_the_idea_became()
    {
        var iris = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura", name = "Iris", role = "Market researcher", modelTier = "research" })))["id"]!.GetValue<string>());
        var idea = Guid.Parse((await ControlPlaneApp.Created(owner.PostAsJsonAsync("/api/ideas", new { text = "A lost-and-found board for the dive club", constraints = Array.Empty<string>() })))["id"]!.GetValue<string>());
        var research = await RunAsync("frostaura", "research", "Research: a lost-and-found board", idea);
        const string Heading = "Looked for existing products: A lost-and-found board for the dive club";

        // What a contractor's finish writes: up to three findings of one strand, under one heading.
        await ControlPlaneApp.Created(service.PostAsJsonAsync($"/internal/employees/{iris}/memory", new
        {
            runId = research,
            entries = new[]
            {
                new { title = Heading, body = "Facebook groups serve as the de facto lost-and-found board for many clubs.", kind = "fact" },
                new { title = Heading, body = "Posts are chronological and search is weak, so older found-gear posts are lost.", kind = "fact" },
                new { title = Heading, body = "Facebook groups serve as the de facto lost-and-found board for many clubs.", kind = "fact" },
            },
        }));

        async Task<IReadOnlyList<JsonNode>> EntriesAsync() => [.. (await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{iris}/memory"))).AsArray().Select(e => e!)];
        var entry = Assert.Single(await EntriesAsync());
        Assert.Equal(Heading, entry["title"]!.GetValue<string>());
        Assert.Equal(3, entry["times"]!.GetValue<int>());
        Assert.Contains("de facto lost-and-found board", entry["body"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Contains("older found-gear posts are lost", entry["body"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Equal("frostaura", entry["scope"]!.GetValue<string>());

        // The idea is built and placed in its app: what research learned about it is about that app now.
        var build = await RunAsync(Division, "build", "Build Dive Club Lost and Found", idea);
        await runner.LeaseAsync(build, "runner-test", 120, CancellationToken.None);
        await AppendAsync(build, "message", Placement("Dive Club Lost and Found", Lost, lostApp));
        Assert.Equal($"{Lost}/web", Assert.Single(await EntriesAsync())["scope"]!.GetValue<string>());
    }

    [Fact]
    public async Task The_sweep_folds_entries_kept_from_before_into_one_per_heading_and_place()
    {
        var iris = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura", name = "Iris", role = "Market researcher", modelTier = "research" })))["id"]!.GetValue<string>());
        var at = DateTimeOffset.UtcNow.AddDays(-2);
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            var org = await db.Organisations.Select(o => o.Id).SingleAsync();
            EmployeeMemoryRecord Row(string title, string body, int minutes) => new()
            {
                Id = Guid.NewGuid(),
                OrganisationId = org,
                EmployeeId = iris,
                Title = title,
                Body = body,
                Gist = title,
                Kind = "fact",
                CreatedAt = at.AddMinutes(minutes),
                UpdatedAt = at.AddMinutes(minutes),
            };
            db.EmployeeMemories.AddRange(
                Row("Looked for what they leave undone: A lost-and-found board", "Posts are chronological and search is weak.", 0),
                Row("Looked for what they leave undone: A lost-and-found board", "Looked for what they leave undone: A lost-and-found board", 1),
                Row("Looked for what they leave undone: a lost-and-found board.", "Non-members cannot see the group's posts.", 2),
                Row("Looked for evidence people will pay: A lost-and-found board", "No live demand evidence was collected.", 3));
            await db.SaveChangesAsync();
        }

        var sweep = app.Services.GetRequiredService<LeaseSweep>();
        Assert.Equal(2, (await sweep.SweepOnceAsync(CancellationToken.None)).MemoriesMerged);
        Assert.Equal(0, (await sweep.SweepOnceAsync(CancellationToken.None)).MemoriesMerged);
        var entries = (await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{iris}/memory"))).AsArray();
        Assert.Equal(2, entries.Count);
        var gap = entries.Single(e => e!["title"]!.GetValue<string>().StartsWith("Looked for what", StringComparison.Ordinal))!;
        Assert.Equal(3, gap["times"]!.GetValue<int>());
        Assert.Equal("Posts are chronological and search is weak. Non-members cannot see the group's posts.", gap["body"]!.GetValue<string>());
        // Real-stack review 8, #31: folding entries kept from before is housekeeping, not news. The entry keeps the time of the
        // latest of the entries it holds, never the moment of the sweep ("Last review, 6 days ago" over changes "16 minutes ago").
        Assert.Equal(at.AddMinutes(2), gap["updatedAt"]!.GetValue<DateTimeOffset>(), TimeSpan.FromMilliseconds(1));
        var log = (await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{iris}/memory/changes"))).AsArray();
        Assert.Contains(log, c => c!["action"]!.GetValue<string>() == "merged" && c["by"]!.GetValue<string>() == "platform");
    }

    // ---------------------------------------------------------------- #18

    [Fact]
    public async Task A_change_approval_raised_as_change_web_names_its_app_when_read()
    {
        var conversation = await RunAsync("frostaura", "conversation", "Change the Dive Seat Sheet app");
        await runner.LeaseAsync(conversation, "runner-test", 120, CancellationToken.None);
        await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/approvals", new
        {
            runId = conversation,
            title = "Change Web: Each service record should now include a short \"Done by\" text field",
            detail = "Approving starts this change.",
            technical = $"change_app: {Seats}/web: Each service record should now include a short \"Done by\" text field. Asks you first. Checkpoint: change_app.",
        }));

        var asked = (await runner.ReadEventsAsync(conversation, 0, 50, CancellationToken.None)).Single(e => e.Type == "approval.requested");
        Assert.StartsWith("Change Dive Seat Sheet: Each service record", asked.Payload["title"]!.GetValue<string>(), StringComparison.Ordinal);
        var need = (await ControlPlaneApp.Ok(owner.GetAsync("/api/tree")))["needsYou"]!.AsArray().Single(n => n!["kind"]!.GetValue<string>() == "approval")!;
        Assert.StartsWith("Change Dive Seat Sheet: ", need["title"]!.GetValue<string>(), StringComparison.Ordinal);
    }
}
