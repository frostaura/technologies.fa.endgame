using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Endgame.Domain.Platform;
using Endgame.Tests.Fixtures;
using Microsoft.Extensions.DependencyInjection;

namespace Endgame.Tests.ControlPlane;

/// <summary>
/// Hosted-app rebuilds (founder decision, v17): each published version records the shared services' versions it was built
/// against; when a service the app uses moves on, the app reads "Update available" with what changed; its owner rebuilds it,
/// estimate first, through the normal change pipeline — never automatically.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class AppUpdateTests(PostgresServer postgres) : IAsyncLifetime
{
    /// <summary>A catalog a test can move on, as a new Endgame release does.</summary>
    private sealed class MovingCatalog : SharedServiceCatalog
    {
        public List<SharedServiceRelease> All { get; } = [.. new SharedServiceCatalog().Releases];

        public override IReadOnlyList<SharedServiceRelease> Releases => All;
    }

    private readonly MovingCatalog catalog = new();
    private ControlPlaneApp app = null!;
    private HttpClient service = null!;

    public async Task InitializeAsync()
    {
        app = await ControlPlaneApp.StartAsync(postgres, services: s => s.AddSingleton<SharedServiceCatalog>(catalog));
        service = app.Internal();
    }

    public async Task DisposeAsync() => await app.DisposeAsync();

    [Fact]
    public async Task A_service_the_app_uses_moving_on_marks_it_and_its_owner_rebuilds_it_estimate_first()
    {
        var owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "labs");
        await owner.ProjectAsync("frostaura/labs", "dives");
        var appId = await owner.AppAsync("frostaura/labs/dives", "web");

        // Nothing published: nothing to update, and a rebuild is refused plainly.
        Assert.Null((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{appId}")))["update"]);
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{appId}/published", new { version = "abc123" }));
        Assert.Null((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{appId}")))["update"]);
        var refused = await ControlPlaneApp.Expect(await owner.PostAsync($"/api/apps/{appId}/rebuild/estimate", null), HttpStatusCode.Conflict);
        Assert.Equal("no_update", refused["code"]!.GetValue<string>());

        // A release of a service it does not use (it sends no mail) marks nothing; one of a service it uses (a private app signs
        // everyone in) does, with what changed.
        catalog.All.Add(new("email", "1.1", "Replies go to the person who signed in."));
        Assert.Null((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{appId}")))["update"]);
        catalog.All.Add(new("identity", "1.1", "A passkey can be added from a second device."));
        var update = (await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{appId}")))["update"]!;
        var moved = Assert.Single(update["services"]!.AsArray())!;
        Assert.Equal(("identity", "1.0", "1.1"), (moved["service"]!.GetValue<string>(), moved["builtWith"]!.GetValue<string>(), moved["current"]!.GetValue<string>()));
        Assert.Equal("A passkey can be added from a second device.", Assert.Single(moved["changes"]!.AsArray())!.GetValue<string>());

        // Its owner sees the estimate, then starts it: a change run through the normal pipeline, titled as a rebuild.
        var estimate = await ControlPlaneApp.Ok(owner.PostAsync($"/api/apps/{appId}/rebuild/estimate", null));
        Assert.True(estimate["credits"]!.GetValue<decimal>() > 0);
        var run = await ControlPlaneApp.Created(owner.PostAsync($"/api/apps/{appId}/rebuild", null));
        Assert.Equal(("factory", "Rebuild: on the newest Sign-in", "frostaura/labs/dives/web"),
            (run["kind"]!.GetValue<string>(), run["title"]!.GetValue<string>(), run["scope"]!.GetValue<string>()));
        var events = (await ControlPlaneApp.Ok(service.GetAsync($"/internal/runs/{run["id"]}/events?after=0&limit=500"))).AsArray();
        var message = events.First(e => e!["type"]!.GetValue<string>() == "message")!["payload"]!;
        Assert.Equal(("change", true), (message["kind"]!.GetValue<string>(), message["rebuild"]!.GetValue<bool>()));
        Assert.Contains("Sign-in 1.0 → 1.1: A passkey can be added from a second device.", message["text"]!.GetValue<string>(), StringComparison.Ordinal);
        // One piece of work on an app at a time.
        await ControlPlaneApp.Expect(await owner.PostAsync($"/api/apps/{appId}/rebuild", null), HttpStatusCode.Conflict);

        // The rebuilt version runs: it was built on today's versions, so the mark goes. Bringing the old version back brings it back.
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{appId}/published", new { version = "def456" }));
        Assert.Null((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{appId}")))["update"]);
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{appId}/published", new { version = "abc123" }));
        Assert.NotNull((await ControlPlaneApp.Ok(owner.GetAsync($"/api/apps/{appId}")))["update"]);
    }

    [Fact]
    public async Task Only_a_builder_rebuilds_and_a_viewer_still_reads_the_mark()
    {
        var owner = await app.OwnerWithOrganisationAsync();
        await owner.DivisionAsync("frostaura", "labs");
        await owner.ProjectAsync("frostaura/labs", "dives");
        var appId = await owner.AppAsync("frostaura/labs/dives", "web");
        await ControlPlaneApp.Ok(service.PostAsJsonAsync($"/internal/apps/{appId}/published", new { version = "abc123" }));
        catalog.All.Add(new("identity", "1.1", "A passkey can be added from a second device."));
        await ControlPlaneApp.Ok(owner.PostAsJsonAsync("/api/members", new { scope = "frostaura/labs", email = "viewer@example.com", role = "viewer" }));
        var viewer = await app.SignInAsync("viewer@example.com");

        Assert.NotNull((await ControlPlaneApp.Ok(viewer.GetAsync($"/api/apps/{appId}")))["update"]);
        await ControlPlaneApp.Expect(await viewer.PostAsync($"/api/apps/{appId}/rebuild/estimate", null), HttpStatusCode.Forbidden);
        await ControlPlaneApp.Expect(await viewer.PostAsync($"/api/apps/{appId}/rebuild", null), HttpStatusCode.Forbidden);
    }
}
