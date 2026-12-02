using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Endgame.Infrastructure.Persistence;
using Endgame.Infrastructure.Persistence.Migrations;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Tenancy;
using Endgame.Tests.Fixtures;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Real-stack review 8: what the console needed from the control plane to say one thing in one place.
/// #34 (and console-small 8, #19): Delete was disabled on an app's page ("Only an empty app can be deleted") and enabled on
/// Manage for the same app — the tree carried no answer, so Manage guessed. #35: Manage showed the slug path an app is filed
/// under ("dive-club-tools-2") as its address.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class RealStackEightTests(PostgresServer postgres) : IAsyncLifetime
{
    private const string Division = "frostaura/community";
    private const string Tools = "frostaura/community/dive-club-tools-2";
    private ControlPlaneApp app = null!;
    private HttpClient owner = null!;
    private HttpClient service = null!;
    private Guid used;
    private Guid empty;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres);
        owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "community", "Community");
        await owner.ProjectAsync(Division, "dive-club-tools-2", "Compressor Service Log");
        used = await owner.AppAsync(Tools, "web", "Compressor Service Log");
        await owner.ProjectAsync(Division, "spare", "Spare");
        empty = await owner.AppAsync($"{Division}/spare", "web", "Spare");
        service = app.Internal();
        await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/runs", new { scope = $"{Tools}/web", kind = "task", title = "Change Compressor Service Log" }));
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    private async Task<JsonObject> TreeAsync() => (await ControlPlaneApp.Ok(owner.GetAsync("/api/tree"))).AsObject();

    private static IEnumerable<JsonNode> Projects(JsonObject tree) => tree["divisions"]!.AsArray().SelectMany(d => d!["projects"]!.AsArray())!;

    private static JsonNode AppIn(JsonObject tree, Guid id) => Projects(tree).SelectMany(p => p!["apps"]!.AsArray()).Single(a => a!["id"]!.GetValue<string>() == id.ToString())!;

    [Fact]
    public async Task Manage_and_the_apps_page_read_one_answer_to_whether_it_can_be_deleted()
    {
        var tree = await TreeAsync();
        foreach (var id in new[] { used, empty })
        {
            var page = await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{id}"));
            var node = AppIn(tree, id);
            Assert.Equal(page["deletable"]!.GetValue<bool>(), node["deletable"]!.GetValue<bool>());
            Assert.Equal(page["keptBecause"]?.GetValue<string>(), node["keptBecause"]?.GetValue<string>());
        }

        Assert.False(AppIn(tree, used)["deletable"]!.GetValue<bool>());
        Assert.Equal("Only an empty app can be deleted, and this one has work, history or credits of its own. Archive it instead.", AppIn(tree, used)["keptBecause"]!.GetValue<string>());
        Assert.True(AppIn(tree, empty)["deletable"]!.GetValue<bool>());
        Assert.Null(AppIn(tree, empty)["keptBecause"]);

        // A level holding others says what it holds; asking deleted nothing.
        var division = tree["divisions"]!.AsArray().Single()!;
        Assert.False(division["deletable"]!.GetValue<bool>());
        Assert.Equal("Only an empty division can be deleted, and this one holds 2 projects. Archive it instead.", division["keptBecause"]!.GetValue<string>());
        var spare = Projects(tree).Single(p => p!["slug"]!.GetValue<string>() == "spare")!;
        Assert.Equal("Only an empty project can be deleted, and this one holds 1 app. Archive it instead.", spare["keptBecause"]!.GetValue<string>());
        var after = await TreeAsync();
        Assert.Equal(2, Projects(after).Count());
        Assert.Equal(2, Projects(after).Sum(p => p!["apps"]!.AsArray().Count));
    }

    [Fact]
    public async Task An_app_carries_the_address_people_open_it_at_not_its_slug_path()
    {
        var node = AppIn(await TreeAsync(), used);
        var address = node["address"]!.GetValue<string>();
        var page = await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{used}"));
        Assert.Equal(page["addresses"]!["subdomain"]!.GetValue<string>(), address);
        Assert.StartsWith("http", address, StringComparison.Ordinal);
    }

    /// <summary>
    /// #28: Club Reading List's cap read "↑300 from Community" while its own child rows showed 1,500 and 600 — caps that can
    /// never be reached. Each row carries the cap that holds it and where it is set, and a flag when its own is out of reach.
    /// </summary>
    [Fact]
    public async Task Each_budget_row_says_the_cap_that_holds_it_and_flags_one_it_can_never_reach()
    {
        await owner.SetAsync(Division, "budget", "monthly_credits", 300m);
        await owner.SetAsync(Tools, "budget", "monthly_credits", 1500m);
        await owner.SetAsync($"{Division}/spare", "budget", "monthly_credits", 200m);
        var lines = (await ControlPlaneApp.Ok(owner.GetAsync("/api/credits?scope=frostaura")))["budgets"]!.AsArray();
        JsonNode Row(string scope, string level) => lines.Single(l => l!["scope"]!.GetValue<string>() == scope && l["level"]!.GetValue<string>() == level)!;

        var tools = Row(Tools, "project");
        Assert.Equal(1500m, tools["capCredits"]!.GetValue<decimal>());
        Assert.Equal(300m, tools["effectiveCapCredits"]!.GetValue<decimal>());
        Assert.Equal(Division, tools["effectiveCapFrom"]!.GetValue<string>());
        Assert.True(tools["capUnreachable"]!.GetValue<bool>());

        // An app with no cap of its own is held by the nearest smallest one above it.
        var web = Row($"{Tools}/web", "app");
        Assert.Null(web["capCredits"]);
        Assert.Equal((300m, Division), (web["effectiveCapCredits"]!.GetValue<decimal>(), web["effectiveCapFrom"]!.GetValue<string>()));
        Assert.False(web["capUnreachable"]!.GetValue<bool>());

        // A cap under a larger one is its own, and reachable.
        var spare = Row($"{Division}/spare", "project");
        Assert.Equal(200m, spare["effectiveCapCredits"]!.GetValue<decimal>());
        Assert.Null(spare["effectiveCapFrom"]);
        Assert.False(spare["capUnreachable"]!.GetValue<bool>());
    }

    /// <summary>
    /// #31: the real stack's Iris read "Last review, 6 days ago" over entries all "16 minutes ago": the fold sweep had stamped
    /// every entry it kept with its own moment. The repair gives each the latest real change to it or to an entry folded into it.
    /// </summary>
    [Fact]
    public async Task The_repair_gives_each_entry_the_sweep_restamped_its_true_time()
    {
        var iris = Guid.Parse((await ControlPlaneApp.Created(service.PostAsJsonAsync("/internal/employees", new { scope = "frostaura", name = "Iris", role = "Market researcher", modelTier = "research" })))["id"]!.GetValue<string>());
        var added = DateTimeOffset.Parse("2026-11-27T02:05:12Z", System.Globalization.CultureInfo.InvariantCulture);
        var folded = DateTimeOffset.Parse("2026-12-02T07:59:26Z", System.Globalization.CultureInfo.InvariantCulture);
        var (kept, untouched, gone) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await using (var scope = app.Scope())
        {
            scope.ServiceProvider.GetRequiredService<TenantSession>().UseSystem();
            var db = scope.ServiceProvider.GetRequiredService<EndgameDbContext>();
            var org = await db.Organisations.Select(o => o.Id).SingleAsync();
            EmployeeMemoryRecord Entry(Guid id, string title, DateTimeOffset created, DateTimeOffset updated) => new()
            {
                Id = id,
                OrganisationId = org,
                EmployeeId = iris,
                Title = title,
                Body = "From prior knowledge only.",
                Gist = title,
                Kind = "fact",
                CreatedAt = created,
                UpdatedAt = updated,
            };
            EmployeeMemoryChangeRecord Change(Guid memory, string action, string by, DateTimeOffset at, string detail = "{}") => new()
            {
                Id = Guid.NewGuid(),
                OrganisationId = org,
                EmployeeId = iris,
                MemoryId = memory,
                Action = action,
                By = by,
                DetailJson = detail,
                At = at,
            };
            db.EmployeeMemories.AddRange(
                Entry(kept, "Looked for evidence people will pay: A cylinder fill log", added, folded),
                Entry(untouched, "Looked for existing products: A cylinder fill log", added, added.AddMinutes(1)));
            db.EmployeeMemoryChanges.AddRange(
                Change(kept, "added", "employee", added),
                Change(gone, "added", "employee", added.AddMinutes(7)),
                Change(untouched, "added", "employee", added.AddMinutes(1)),
                Change(kept, "merged", "platform", folded, $$"""{"from":[{"id":"{{gone}}","title":"t","body":"b"}],"why":"The same heading about the same place, kept once."}"""));
            await db.SaveChangesAsync();
            Assert.Equal(1, await db.Database.ExecuteSqlRawAsync(MemoryTrueTimes.RepairSql));
            // Run again, it changes nothing.
            Assert.Equal(0, await db.Database.ExecuteSqlRawAsync(MemoryTrueTimes.RepairSql));
        }

        var entries = (await ControlPlaneApp.Ok(owner.GetAsync($"/api/employees/{iris}/memory"))).AsArray();
        DateTimeOffset Updated(Guid id) => entries.Single(e => e!["id"]!.GetValue<string>() == id.ToString())!["updatedAt"]!.GetValue<DateTimeOffset>();
        Assert.Equal(added.AddMinutes(7), Updated(kept));
        Assert.Equal(added.AddMinutes(1), Updated(untouched));
    }

    /// <summary>
    /// Console-small 8, #38: God mode said an organisation had 5 apps where its own Home said 6. Both count every app in the
    /// organisation's tree, archived ones included (Home lists them, marked archived): one definition, read here from both.
    /// </summary>
    [Fact]
    public async Task God_mode_and_home_count_the_same_apps()
    {
        await ControlPlaneApp.Ok(owner.PatchAsJsonAsync($"/api/apps/{empty}", new { status = "archived" }));
        var tree = await TreeAsync();
        var home = Projects(tree).Sum(p => p!["apps"]!.AsArray().Count);
        var godMode = (await ControlPlaneApp.Ok(owner.GetAsync("/api/operator/organisations"))).AsArray()
            .Single(o => o!["slug"]!.GetValue<string>() == "frostaura")!["apps"]!.GetValue<int>();
        Assert.Equal(2, home);
        Assert.Equal(home, godMode);
        Assert.Contains("2 apps", tree["organisation"]!["summary"]!.GetValue<string>(), StringComparison.Ordinal);
    }
}
