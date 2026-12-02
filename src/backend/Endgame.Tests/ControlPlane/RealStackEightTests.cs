using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Endgame.Tests.Fixtures;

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
}
