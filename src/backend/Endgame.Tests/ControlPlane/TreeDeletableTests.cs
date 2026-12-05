using System.Diagnostics;
using System.Net.Http.Json;
using Endgame.Domain.Tree;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Tenancy;
using Endgame.Infrastructure.Tree;
using Endgame.Tests.Fixtures;
using Microsoft.Extensions.DependencyInjection;
using Xunit.Abstractions;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// v17, the <c>/api/tree</c> cost: whether each division, project and app could be deleted was worked out by a rolled-back trial
/// delete per node on every request. It is now one read per level of what refers to the nodes (<see cref="DeletionRule"/>); these
/// prove it answers exactly as the trial delete did, in every case the old rule decided, and measure both.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class TreeDeletableTests(PostgresServer postgres, ITestOutputHelper output) : IAsyncLifetime
{
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        service = app.Internal();
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<(Guid Organisation, List<(NodeLevel Level, Guid? DivisionId, Guid? ProjectId, Guid? AppId)> Nodes)> NodesAsync()
    {
        var tree = await ControlPlaneApp.Ok(owner.GetAsync("/api/tree"));
        var nodes = new List<(NodeLevel, Guid?, Guid?, Guid?)>();
        foreach (var d in tree["divisions"]!.AsArray())
        {
            var division = Guid.Parse(d!["id"]!.GetValue<string>());
            nodes.Add((NodeLevel.Division, division, null, null));
            foreach (var p in d["projects"]!.AsArray())
            {
                var project = Guid.Parse(p!["id"]!.GetValue<string>());
                nodes.Add((NodeLevel.Project, division, project, null));
                nodes.AddRange(p["apps"]!.AsArray().Select(a => (NodeLevel.App, (Guid?)division, (Guid?)project, (Guid?)Guid.Parse(a!["id"]!.GetValue<string>()))));
            }
        }

        return (Guid.Parse(tree["organisation"]!["id"]!.GetValue<string>()), nodes);
    }

    private async Task<(HashSet<Guid> Rule, HashSet<Guid> Trial)> BothAsync(Guid organisation, IReadOnlyList<(NodeLevel, Guid?, Guid?, Guid?)> nodes)
    {
        await using var scope = app.Scope();
        var tree = scope.ServiceProvider.GetRequiredService<TreeService>();
        scope.ServiceProvider.GetRequiredService<TenantSession>().UseOrganisation(organisation);
        var rule = await tree.DeletableAsync(organisation, nodes, CancellationToken.None);
        var trial = await tree.TrialDeletableAsync(organisation, nodes, CancellationToken.None);
        return (rule, trial);
    }

    [Fact]
    public async Task The_read_gives_the_trial_deletes_answer_for_every_kind_of_node_and_everything_that_holds_one()
    {
        // Empty at each level: deletable.
        var empty = await owner.DivisionAsync("frostaura", "empty");
        var bare = await owner.DivisionAsync("frostaura", "bare");
        var spare = await owner.ProjectAsync("frostaura/bare", "spare");
        var parts = await owner.DivisionAsync("frostaura", "parts");
        var shell = await owner.ProjectAsync("frostaura/parts", "shell");
        var unused = await owner.AppAsync("frostaura/parts/shell", "unused");

        // Settings and budgets set on a node go with it: still deletable.
        var configured = await owner.DivisionAsync("frostaura", "configured");
        await owner.SetAsync("frostaura/configured", "budget", "monthly_credits", 300m);
        var tuned = await owner.AppAsync("frostaura/parts/shell", "tuned");
        await owner.SetAsync("frostaura/parts/shell/tuned", "budget", "monthly_credits", 50m);

        // Work, people or history of its own: kept.
        var staffed = await owner.DivisionAsync("frostaura", "staffed");
        await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura/staffed", name = "Ada", role = "Division lead" }));
        var busy = await owner.ProjectAsync("frostaura/parts", "busy");
        await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope = "frostaura/parts/busy", kind = "task", title = "Plan it" }));
        var used = await owner.AppAsync("frostaura/parts/shell", "used");
        await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope = "frostaura/parts/shell/used", kind = "task", title = "Change it" }));
        var asked = await owner.DivisionAsync("frostaura", "asked");
        await ControlPlaneApp.Created(owner.PostAsJsonAsync("/api/ideas", new { text = "A tide-table board for the club", constraints = Array.Empty<string>(), scope = "frostaura/asked" }));

        var (organisation, nodes) = await NodesAsync();

        // A build record cascades with its app: read through, it holds nothing on its own.
        var built = await owner.AppAsync("frostaura/parts/shell", "built");
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseOrganisation(organisation);
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            db.AppBuilds.Add(new AppBuildRecord { Id = Guid.NewGuid(), OrganisationId = organisation, AppId = built, Version = "v1", ServicesJson = "{}", BuiltAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
        }

        (_, nodes) = await NodesAsync();
        var (rule, trial) = await BothAsync(organisation, nodes);
        Assert.Equal(trial.Order(), rule.Order());

        // And the answers themselves, so parity cannot pass with both wrong.
        Assert.Subset(rule, new HashSet<Guid> { empty, spare, unused, configured, tuned, built });
        foreach (var held in new[] { bare, parts, shell, staffed, busy, used, asked })
        {
            Assert.DoesNotContain(held, rule);
        }

    }

    [Fact]
    public async Task Every_restricting_reference_to_a_division_project_or_app_is_read_and_every_cascade_is_read_through()
    {
        await using var scope = app.Scope();
        var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
        var references = await DeletionRule.ReferencesAsync(db, CancellationToken.None);
        // The tree's own children and the tables that hang off apps, projects and divisions are all among them.
        foreach (var table in new[] { "projects", "apps", "runs", "employees", "credit_entries", "ideas", "telemetry_events", "app_end_users" })
        {
            Assert.Contains(references, r => r.Table == table);
        }

        var rule = DeletionRule.Build(references);
        Assert.True(rule.Exact, "A cascade that leads into another cascade: the trial delete answers until DeletionRule reads through it.");
        // An app's build records cascade with it: they are read through, never held against the app themselves.
        Assert.Contains(references, r => r.Table == "app_builds" && r.Target == "apps" && r.OnDelete == 'c');
        Assert.DoesNotContain("\"app_builds\" x WHERE", rule.QueryFor("apps"), StringComparison.Ordinal);
        Assert.DoesNotContain("cascade_entries", rule.QueryFor("apps"), StringComparison.Ordinal);
        Assert.Contains("\"runs\"", rule.QueryFor("apps"), StringComparison.Ordinal);
    }

    /// <summary>The bench: a tree of a few hundred nodes, read both ways. The read must answer the same and not cost more.</summary>
    [Fact]
    public async Task A_tree_of_a_few_hundred_nodes_is_answered_the_same_and_faster()
    {
        for (var d = 0; d < 6; d++)
        {
            await owner.DivisionAsync("frostaura", $"d{d}");
            for (var p = 0; p < 8; p++)
            {
                await owner.ProjectAsync($"frostaura/d{d}", $"p{p}");
                for (var a = 0; a < 4; a++)
                {
                    await owner.AppAsync($"frostaura/d{d}/p{p}", $"a{a}");
                }

                if (p % 3 == 0)
                {
                    await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope = $"frostaura/d{d}/p{p}/a0", kind = "task", title = "Change it" }));
                }
            }
        }

        var (organisation, nodes) = await NodesAsync();
        Assert.True(nodes.Count >= 240, $"{nodes.Count} nodes");
        await BothAsync(organisation, nodes); // warm both paths

        await using var scope = app.Scope();
        var tree = scope.ServiceProvider.GetRequiredService<TreeService>();
        scope.ServiceProvider.GetRequiredService<TenantSession>().UseOrganisation(organisation);
        var read = Stopwatch.StartNew();
        var rule = await tree.DeletableAsync(organisation, nodes, CancellationToken.None);
        read.Stop();
        var tried = Stopwatch.StartNew();
        var trial = await tree.TrialDeletableAsync(organisation, nodes, CancellationToken.None);
        tried.Stop();
        output.WriteLine($"{nodes.Count} nodes: read {read.ElapsedMilliseconds} ms, trial deletes {tried.ElapsedMilliseconds} ms.");
        Assert.Equal(trial.Order(), rule.Order());
        Assert.True(read.Elapsed < tried.Elapsed, $"read {read.ElapsedMilliseconds} ms, trial {tried.ElapsedMilliseconds} ms");
    }
}
